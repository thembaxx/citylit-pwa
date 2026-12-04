import * as THREE from 'three';
import {
  buildCinematicWaypoints,
  findClosestSplineParameter,
  validateCameraCollisionVector,
  type CameraCollisionConfig,
  type Vec3,
} from '../../lib/cinematicCameraMath.ts';
import type { AabbBox } from '../../lib/dioramaPhysics.ts';

export interface CinematicCameraDebugState {
  readonly active: boolean;
  readonly progress: number;
  readonly blend: number;
  readonly waypointCount: number;
  readonly obstacleCount: number;
}

/**
 * Smooth, slow, spline-interpolated orbital camera around the active landmark diorama.
 *
 * Uses a closed centripetal Catmull-Rom spline for both camera eye position and
 * subtle look-at breathing, validating every sampled camera position and sightline
 * against scene bounding boxes and plinth floor clearance to prevent clipping or
 * under-diorama "flying geometry" artifacts.
 */
export class CinematicCamera {
  private positionCurve: THREE.CatmullRomCurve3 | null = null;
  private targetCurve: THREE.CatmullRomCurve3 | null = null;
  private readonly rawWaypoints: Vec3[] = [];
  private readonly obstacles: AabbBox[] = [];
  private colliderMeshes: THREE.Object3D[] = [];
  private collisionConfig: CameraCollisionConfig = {
    minFloorY: 1.0,
    minTargetDistance: 6.5,
    maxTargetDistance: 40,
    clearanceRadius: 0.75,
    maxElevationY: 28,
  };

  private active = false;
  private u = 0;
  private blend = 0;
  private cyclesPerSecond = 0.026; // ~38.5s full serene establishing sweep

  // Pre-allocated per-frame scratch state (zero GC allocations during render loop)
  private readonly splinePosTmp = new THREE.Vector3();
  private readonly splineTargetTmp = new THREE.Vector3();
  private readonly desiredVecTmp: Vec3 = { x: 0, y: 0, z: 0 };
  private readonly targetVecTmp: Vec3 = { x: 0, y: 0, z: 0 };
  private readonly validatedVecTmp: Vec3 = { x: 0, y: 0, z: 0 };
  private readonly rayOriginTmp = new THREE.Vector3();
  private readonly rayDirTmp = new THREE.Vector3();
  private readonly raycaster = new THREE.Raycaster();
  private readonly rayHitsTmp: THREE.Intersection[] = [];
  private readonly meshBoxTmp = new THREE.Box3();
  private readonly meshSizeTmp = new THREE.Vector3();

  configure(
    boundsBox: THREE.Box3,
    heroCenter: THREE.Vector3,
    baseDistance: number,
    aspect: number,
    compactViewport: boolean,
    rootGroup: THREE.Group | null,
    minDistance: number,
    maxDistance: number
  ): void {
    this.obstacles.length = 0;
    this.colliderMeshes.length = 0;

    if (rootGroup) {
      rootGroup.updateWorldMatrix(true, true);
      rootGroup.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh) || !obj.visible) return;
        if (
          obj.userData.noShadow ||
          obj.userData.cannotReceiveAO ||
          obj.userData.noDissolve ||
          obj.userData.standGeometry ||
          obj.userData.isWaterSurface
        ) {
          return;
        }
        this.meshBoxTmp.setFromObject(obj);
        if (this.meshBoxTmp.isEmpty()) return;
        this.meshBoxTmp.getSize(this.meshSizeTmp);
        // Only structural obstacles tall enough to block a camera view
        if (this.meshSizeTmp.y < 0.45) return;
        this.obstacles.push({
          minX: this.meshBoxTmp.min.x,
          minY: this.meshBoxTmp.min.y,
          minZ: this.meshBoxTmp.min.z,
          maxX: this.meshBoxTmp.max.x,
          maxY: this.meshBoxTmp.max.y,
          maxZ: this.meshBoxTmp.max.z,
        });
        this.colliderMeshes.push(obj);
      });
    }

    const safeBounds: AabbBox = boundsBox.isEmpty()
      ? { minX: -5, minY: 0, minZ: -5, maxX: 5, maxY: 4, maxZ: 5 }
      : {
          minX: boundsBox.min.x,
          minY: boundsBox.min.y,
          minZ: boundsBox.min.z,
          maxX: boundsBox.max.x,
          maxY: boundsBox.max.y,
          maxZ: boundsBox.max.z,
        };

    const { cameraPoints, targetPoints } = buildCinematicWaypoints({
      bounds: safeBounds,
      heroCenter: { x: heroCenter.x, y: heroCenter.y, z: heroCenter.z },
      baseDistance,
      aspect,
      compactViewport,
    });

    this.rawWaypoints.length = 0;
    const camVectors: THREE.Vector3[] = [];
    const targetVectors: THREE.Vector3[] = [];
    const minFloorY = Math.max(0.85, safeBounds.minY + 1.05);

    this.collisionConfig = {
      minFloorY,
      minTargetDistance: Math.max(4.5, minDistance),
      maxTargetDistance: Math.max(24, maxDistance),
      clearanceRadius: 0.75,
      maxElevationY: Math.max(18, heroCenter.y + baseDistance * 1.45),
    };

    for (let i = 0; i < cameraPoints.length; i++) {
      const cp = cameraPoints[i];
      const tp = targetPoints[i];
      validateCameraCollisionVector(
        tp,
        cp,
        this.obstacles,
        this.collisionConfig,
        this.validatedVecTmp
      );
      const validPt = {
        x: this.validatedVecTmp.x,
        y: this.validatedVecTmp.y,
        z: this.validatedVecTmp.z,
      };
      this.rawWaypoints.push(validPt);
      camVectors.push(new THREE.Vector3(validPt.x, validPt.y, validPt.z));
      targetVectors.push(new THREE.Vector3(tp.x, tp.y, tp.z));
    }

    this.positionCurve = new THREE.CatmullRomCurve3(camVectors, true, 'centripetal', 0.5);
    this.targetCurve = new THREE.CatmullRomCurve3(targetVectors, true, 'centripetal', 0.5);
  }

  start(currentCamPos: THREE.Vector3, currentTarget?: THREE.Vector3): void {
    this.active = true;
    this.blend = 0;
    if (this.rawWaypoints.length > 0) {
      this.u = findClosestSplineParameter(this.rawWaypoints, {
        x: currentCamPos.x,
        y: currentCamPos.y,
        z: currentCamPos.z,
      });
    } else {
      this.u = 0;
    }
    if (currentTarget && this.targetCurve) {
      this.targetCurve.getPointAt(this.u, this.splineTargetTmp);
    }
  }

  stop(): void {
    this.active = false;
    this.blend = 0;
  }

  isActive(): boolean {
    return this.active;
  }

  /**
   * Advance the cinematic spline and write collision-validated position & target
   * into `camera` and `controlsTarget`. Returns true if camera was driven this frame.
   */
  update(
    dt: number,
    motionScale: number,
    camera: THREE.PerspectiveCamera,
    controlsTarget: THREE.Vector3
  ): boolean {
    if (!this.active || !this.positionCurve || !this.targetCurve) return false;

    const safeDt = Math.max(0, Math.min(0.05, dt));
    if (motionScale > 0) {
      this.u = (this.u + safeDt * this.cyclesPerSecond * motionScale) % 1;
      if (this.u < 0) this.u += 1;
    }

    this.positionCurve.getPointAt(this.u, this.splinePosTmp);
    this.targetCurve.getPointAt(this.u, this.splineTargetTmp);

    this.desiredVecTmp.x = this.splinePosTmp.x;
    this.desiredVecTmp.y = this.splinePosTmp.y;
    this.desiredVecTmp.z = this.splinePosTmp.z;
    this.targetVecTmp.x = this.splineTargetTmp.x;
    this.targetVecTmp.y = this.splineTargetTmp.y;
    this.targetVecTmp.z = this.splineTargetTmp.z;

    validateCameraCollisionVector(
      this.targetVecTmp,
      this.desiredVecTmp,
      this.obstacles,
      this.collisionConfig,
      this.validatedVecTmp
    );

    // Secondary exact mesh-ray sightline guard so even non-box rocky spires
    // cannot intersect near-plane sightlines.
    if (this.colliderMeshes.length > 0) {
      this.rayOriginTmp.copy(this.splineTargetTmp);
      this.rayDirTmp.set(
        this.validatedVecTmp.x - this.rayOriginTmp.x,
        this.validatedVecTmp.y - this.rayOriginTmp.y,
        this.validatedVecTmp.z - this.rayOriginTmp.z
      );
      const dist = this.rayDirTmp.length();
      if (dist > 1e-4) {
        this.rayDirTmp.divideScalar(dist);
        this.raycaster.set(this.rayOriginTmp, this.rayDirTmp);
        this.raycaster.near = dist * 0.55;
        this.raycaster.far = dist + this.collisionConfig.clearanceRadius;
        this.rayHitsTmp.length = 0;
        this.raycaster.intersectObjects(this.colliderMeshes, false, this.rayHitsTmp);
        if (this.rayHitsTmp.length > 0) {
          const hit = this.rayHitsTmp[0];
          // Lift gracefully above outer blocker to maintain sweeping scenic line-of-sight.
          const liftedY = Math.min(
            this.collisionConfig.maxElevationY,
            Math.max(
              this.validatedVecTmp.y,
              hit.point.y + this.collisionConfig.clearanceRadius * 1.4
            )
          );
          this.validatedVecTmp.y = liftedY;
        }
      }
    }

    this.splinePosTmp.set(this.validatedVecTmp.x, this.validatedVecTmp.y, this.validatedVecTmp.z);

    if (motionScale === 0) {
      camera.position.copy(this.splinePosTmp);
      controlsTarget.copy(this.splineTargetTmp);
      this.blend = 1;
      return true;
    }

    // Exponential blend-in on entry + silky continuous tracking
    this.blend = 1 - (1 - this.blend) * Math.exp(-safeDt * 2.4);
    const followRate = 1 - Math.exp(-safeDt * (2.6 + 4.4 * this.blend));
    camera.position.lerp(this.splinePosTmp, followRate);
    controlsTarget.lerp(this.splineTargetTmp, followRate);

    // Final floor guard directly on live camera position
    if (camera.position.y < this.collisionConfig.minFloorY) {
      camera.position.y = this.collisionConfig.minFloorY;
    }
    return true;
  }

  getDebugState(): CinematicCameraDebugState {
    return {
      active: this.active,
      progress: this.u,
      blend: this.blend,
      waypointCount: this.rawWaypoints.length,
      obstacleCount: this.obstacles.length,
    };
  }
}
