import { intersectGround } from './groundRaycast.ts';
import * as THREE from 'three';
import {
  createPhysicsScratch,
  stepPhysicsConstraints,
  type AabbBox,
  type PhysicsBodyCategory,
  type PlinthXZBounds,
  type RigidBodyState,
} from '../lib/dioramaPhysics.ts';
import {
  PHYSICS_BODY_DOUBLES,
  PHYSICS_HEADER_DOUBLES,
  PHYSICS_OBSTACLE_DOUBLES,
  PHYSICS_OUTPUT_BODY_DOUBLES,
  createPhysicsSession,
  isRustWasmReady,
  type WasmPhysicsSession,
} from '../lib/rustWasmBridge.ts';

interface MountedBodyEntry {
  readonly object: THREE.Object3D;
  readonly body: RigidBodyState;
  readonly isVehicle: boolean;
  readonly directChildOfGroup: boolean;
  readonly localHalfX: number;
  readonly localHalfZ: number;
}

interface GroundCandidate {
  readonly mesh: THREE.Mesh;
  readonly box: AabbBox;
  readonly isWater: boolean;
}

export interface PhysicsStats {
  readonly dynamicBodies: number;
  readonly staticObstacles: number;
  readonly groundSurfaces: number;
  readonly lastCorrections: number;
}

/**
 * Lightweight rigid-body constraint runtime for mounted Three.js dioramas.
 *
 * Derives tight AABB colliders from every moving vehicle and animated animal mesh,
 * probes terrain/road/bridge deck geometry beneath them, resolves body-vs-body and
 * body-vs-obstacle intersections, and keeps every moving asset grounded inside the
 * plinth bounds with zero per-frame heap allocations.
 */
export class DioramaPhysicsController {
  private group: THREE.Group | null = null;
  private readonly entries: MountedBodyEntry[] = [];
  private readonly bodyList: RigidBodyState[] = [];
  private readonly staticObstacles: AabbBox[] = [];
  private readonly groundCandidates: GroundCandidate[] = [];
  private plinthBounds: PlinthXZBounds = {
    minX: -7.5,
    maxX: 7.5,
    minZ: -7.5,
    maxZ: 7.5,
    floorY: 0.02,
  };
  private lastCorrections = 0;

  private readonly scratch = createPhysicsScratch();
  private wasmSession: WasmPhysicsSession | null = null;
  private readonly raycaster = new THREE.Raycaster();
  private readonly rayOrigin = new THREE.Vector3();
  private readonly rayDown = new THREE.Vector3(0, -1, 0);
  private readonly rayHits: THREE.Intersection[] = [];
  private readonly boxTmp = new THREE.Box3();
  private readonly sizeTmp = new THREE.Vector3();
  private readonly unrotSizeTmp = new THREE.Vector3();
  private readonly quatTmp = new THREE.Quaternion();
  private readonly fwdTmp = new THREE.Vector3();
  private readonly worldPosTmp = new THREE.Vector3();
  private readonly localPosTmp = new THREE.Vector3();
  private readonly parentInvTmp = new THREE.Matrix4();

  private headingAbsCos = 1;
  private headingAbsSin = 0;

  private updatePlanarHeadingAbsCosSin(object: THREE.Object3D): void {
    this.fwdTmp.set(1, 0, 0).applyQuaternion(object.quaternion);
    const lenSq = this.fwdTmp.x * this.fwdTmp.x + this.fwdTmp.z * this.fwdTmp.z;
    if (lenSq < 1e-8) {
      const yaw = object.rotation.y;
      this.headingAbsCos = Math.abs(Math.cos(yaw));
      this.headingAbsSin = Math.abs(Math.sin(yaw));
      return;
    }
    const invLen = 1 / Math.sqrt(lenSq);
    this.headingAbsCos = Math.abs(this.fwdTmp.x * invLen);
    this.headingAbsSin = Math.abs(this.fwdTmp.z * invLen);
  }

  private readonly probeGround = (
    x: number,
    z: number,
    fromY: number,
    category: PhysicsBodyCategory = 'vehicle'
  ): number | null => {
    const group = this.group;
    if (!group) return null;

    // Convert group-local XZ + fromY into world space for Three.js Raycaster.
    this.rayOrigin.set(x, fromY, z).applyMatrix4(group.matrixWorld);
    this.rayDown.set(0, -1, 0);
    const scaleY = Math.max(1e-4, group.scale.y);
    this.raycaster.set(this.rayOrigin, this.rayDown);
    this.raycaster.near = 0;
    this.raycaster.far = 3.2 * scaleY;

    let bestGroupY: number | null = null;
    for (let i = 0; i < this.groundCandidates.length; i++) {
      const cand = this.groundCandidates[i];
      if (!cand.mesh.visible) continue;
      // Ground vehicles and land animals should not snap onto ocean/river surfaces below decks.
      if (cand.isWater && category !== 'watercraft') continue;
      if (
        x < cand.box.minX - 0.08 ||
        x > cand.box.maxX + 0.08 ||
        z < cand.box.minZ - 0.08 ||
        z > cand.box.maxZ + 0.08
      ) {
        continue;
      }
      this.rayHits.length = 0;
      // On an upright stand the nearest downward hit is the highest
      // support. Keep all hits for tilted groups and custom raycasters.
      const upright = this.parentInvTmp.elements[5] > 0;
      const distance = intersectGround(this.raycaster, cand.mesh, this.rayHits, upright);
      if (distance !== undefined && Number.isFinite(distance)) {
        this.raycaster.ray.at(distance, this.localPosTmp).applyMatrix4(this.parentInvTmp);
        const hitY = this.localPosTmp.y;
        if (hitY <= fromY + 0.04 && (bestGroupY === null || hitY > bestGroupY)) bestGroupY = hitY;
      }
      for (let h = 0; h < this.rayHits.length; h++) {
        this.localPosTmp.copy(this.rayHits[h].point).applyMatrix4(this.parentInvTmp);
        const hitY = this.localPosTmp.y;
        // Pick the highest surface at or just under the probe window so cars on bridges
        // stick to the deck and never drop onto terrain below.
        if (hitY <= fromY + 0.04 && (bestGroupY === null || hitY > bestGroupY)) {
          bestGroupY = hitY;
        }
      }
    }
    return bestGroupY;
  };

  mount(group: THREE.Group | null, fallbackWorldHalfXZ?: number): void {
    this.group = group;
    this.entries.length = 0;
    this.bodyList.length = 0;
    this.staticObstacles.length = 0;
    this.groundCandidates.length = 0;
    this.lastCorrections = 0;
    if (!group) return;

    group.updateWorldMatrix(true, true);
    this.parentInvTmp.copy(group.matrixWorld).invert();

    // 1. Collect dynamic rigid bodies: vehicles, watercraft, and animated land animals.
    const dynamicSubtreeSet = new Set<THREE.Object3D>();
    const dynamicObjects: Array<{
      object: THREE.Object3D;
      category: PhysicsBodyCategory;
      isVehicle: boolean;
    }> = [];

    group.traverse((obj) => {
      if (obj === group) return;
      const isWatercraft = obj.userData?.isWatercraft === true;
      const isVehicle = obj.userData?.isVehicle === true;
      const isQuadruped =
        typeof obj.userData?.animate === 'function' &&
        (obj.name.startsWith('quadruped:') ||
          obj.name.includes('elephant') ||
          obj.name.includes('penguin') ||
          obj.name.includes('hippo') ||
          obj.name.includes('flamingo') ||
          obj.name.includes('dassie') ||
          obj.name.includes('gemsbok'));

      if (!isVehicle && !isWatercraft && !isQuadruped) return;
      let ancestor: THREE.Object3D | null = obj.parent;
      while (ancestor && ancestor !== group) {
        if (dynamicSubtreeSet.has(ancestor)) return;
        ancestor = ancestor.parent;
      }

      obj.traverse((child) => dynamicSubtreeSet.add(child));
      dynamicObjects.push({
        object: obj,
        category: isWatercraft ? 'watercraft' : isVehicle ? 'vehicle' : 'animal',
        isVehicle: isVehicle || isWatercraft,
      });
    });

    let nextId = 1;
    for (const item of dynamicObjects) {
      const box = this.measureMeshBoundsInGroupSpace(item.object, group);
      if (box.isEmpty()) continue;
      box.getSize(this.sizeTmp);

      // Measure unrotated local half-extents and ground contact offset by temporarily
      // resetting the full 3D quaternion (pitch/roll on steep hills would otherwise push
      // world box.min.y downward and fool solveGroundingConstraint into lifting the car).
      this.quatTmp.copy(item.object.quaternion);
      item.object.quaternion.identity();
      const localBox = this.measureMeshBoundsInGroupSpace(item.object, group);
      this.getObjectPositionInGroup(item.object, group, this.localPosTmp);
      const footOffsetY = localBox.isEmpty() ? 0 : localBox.min.y - this.localPosTmp.y;
      item.object.quaternion.copy(this.quatTmp);
      item.object.updateMatrixWorld(true);

      const unrotSize = localBox.isEmpty() ? this.sizeTmp : localBox.getSize(this.unrotSizeTmp);
      const localHalfX = Math.max(0.06, unrotSize.x * 0.43);
      const localHalfZ = Math.max(0.06, unrotSize.z * 0.43);

      this.updatePlanarHeadingAbsCosSin(item.object);
      const cosA = this.headingAbsCos;
      const sinA = this.headingAbsSin;
      const halfX = cosA * localHalfX + sinA * localHalfZ;
      const halfY = Math.max(0.06, unrotSize.y * 0.5);
      const halfZ = sinA * localHalfX + cosA * localHalfZ;

      const body: RigidBodyState = {
        id: nextId++,
        label: item.object.name || `${item.category}#${item.object.id}`,
        category: item.category,
        x: this.localPosTmp.x,
        y: this.localPosTmp.y,
        z: this.localPosTmp.z,
        prevX: this.localPosTmp.x,
        prevY: this.localPosTmp.y,
        prevZ: this.localPosTmp.z,
        vx: 0,
        vy: 0,
        vz: 0,
        halfX,
        halfY,
        halfZ,
        footOffsetY,
        inverseMass: item.isVehicle ? 0.35 : 1.0,
        restitution: 0.08,
        grounded: true,
        maxHoverGap: 0.025,
        maxStepUp: item.isVehicle ? 0.2 : 0.25,
        maxSnapDown: item.isVehicle ? 0.48 : 0.42,
        kinematic: true,
        collideStatic: true,
        clampToPlinth: true,
      };
      this.entries.push({
        object: item.object,
        body,
        isVehicle: item.isVehicle,
        directChildOfGroup: item.object.parent === group,
        localHalfX,
        localHalfZ,
      });
      this.bodyList.push(body);
    }

    // 2. Collect ground candidates and plinth bounds in `group` space.
    let minX = -7.5;
    let maxX = 7.5;
    let minZ = -7.5;
    let maxZ = 7.5;
    let hasPlinth = false;
    let floorY = 0.02;

    const rawObstacles: AabbBox[] = [];

    group.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh) || !obj.visible) return;
      if (dynamicSubtreeSet.has(obj)) return;
      if (obj.userData.noDissolve || obj.userData.cannotReceiveAO) return;

      this.boxTmp.setFromObject(obj);
      if (this.boxTmp.isEmpty()) return;

      this.localPosTmp.copy(this.boxTmp.min).applyMatrix4(this.parentInvTmp);
      const bMinX = this.localPosTmp.x;
      const bMinY = this.localPosTmp.y;
      const bMinZ = this.localPosTmp.z;
      this.localPosTmp.copy(this.boxTmp.max).applyMatrix4(this.parentInvTmp);
      const bMaxX = this.localPosTmp.x;
      const bMaxY = this.localPosTmp.y;
      const bMaxZ = this.localPosTmp.z;

      const box: AabbBox = {
        minX: Math.min(bMinX, bMaxX),
        minY: Math.min(bMinY, bMaxY),
        minZ: Math.min(bMinZ, bMaxZ),
        maxX: Math.max(bMinX, bMaxX),
        maxY: Math.max(bMinY, bMaxY),
        maxZ: Math.max(bMinZ, bMaxZ),
      };

      const sizeX = box.maxX - box.minX;
      const sizeY = box.maxY - box.minY;
      const sizeZ = box.maxZ - box.minZ;
      const spanXZ = Math.max(sizeX, sizeZ);

      if (obj.userData.standGeometry && spanXZ > 6) {
        if (!hasPlinth) {
          minX = box.minX;
          maxX = box.maxX;
          minZ = box.minZ;
          maxZ = box.maxZ;
          // Contoured pilot plinths have outer hills taller than valley roads; only
          // flat base slabs should derive floorY from maxY - 0.15.
          floorY = Math.max(0.02, sizeY > 0.35 ? box.minY + 0.05 : box.maxY - 0.15);
          hasPlinth = true;
        }
      }

      if (
        !obj.userData.noGroundHit &&
        !(obj instanceof THREE.InstancedMesh) &&
        !this.hasAncestorFlag(obj, group, 'noGroundHit')
      ) {
        this.groundCandidates.push({
          mesh: obj,
          box,
          isWater: obj.userData.isWaterSurface === true,
        });
      }

      if (
        obj.userData.standGeometry ||
        obj.userData.isWaterSurface ||
        obj.userData.noShadow ||
        obj.userData.noPhysicsObstacle ||
        this.hasAncestorFlag(obj, group, 'noPhysicsObstacle') ||
        (spanXZ > 9.0 && sizeY < 1.3) ||
        (spanXZ > 4.2 && sizeY > 1.0) ||
        sizeY < 0.28 ||
        obj instanceof THREE.InstancedMesh
      ) {
        return;
      }

      rawObstacles.push(box);
    });

    for (let i = 0; i < rawObstacles.length; i++) {
      const obs = rawObstacles[i];
      let enclosesDynamic = false;
      for (let b = 0; b < this.bodyList.length; b++) {
        const body = this.bodyList[b];
        if (
          body.x >= obs.minX - 0.05 &&
          body.x <= obs.maxX + 0.05 &&
          body.z >= obs.minZ - 0.05 &&
          body.z <= obs.maxZ + 0.05 &&
          body.y + body.footOffsetY < obs.maxY - 0.1
        ) {
          enclosesDynamic = true;
          break;
        }
      }
      if (!enclosesDynamic) {
        this.staticObstacles.push(obs);
      }
    }

    if (!hasPlinth && typeof fallbackWorldHalfXZ === 'number' && fallbackWorldHalfXZ > 1) {
      this.localPosTmp
        .set(-fallbackWorldHalfXZ, 0, -fallbackWorldHalfXZ)
        .applyMatrix4(this.parentInvTmp);
      const c1x = this.localPosTmp.x;
      const c1z = this.localPosTmp.z;
      this.localPosTmp
        .set(fallbackWorldHalfXZ, 0, fallbackWorldHalfXZ)
        .applyMatrix4(this.parentInvTmp);
      const c2x = this.localPosTmp.x;
      const c2z = this.localPosTmp.z;
      minX = Math.min(c1x, c2x);
      maxX = Math.max(c1x, c2x);
      minZ = Math.min(c1z, c2z);
      maxZ = Math.max(c1z, c2z);
    }

    this.plinthBounds = {
      minX: minX + 0.06,
      maxX: maxX - 0.06,
      minZ: minZ + 0.06,
      maxZ: maxZ - 0.06,
      floorY,
    };
  }

  /**
   * Enforce rigid-body constraints right after the landmark's tick callback moves assets.
   */
  step(dt: number): void {
    const group = this.group;
    if (!group || this.entries.length === 0) return;

    group.updateWorldMatrix(true, true);
    this.parentInvTmp.copy(group.matrixWorld).invert();

    for (let i = 0; i < this.entries.length; i++) {
      const entry = this.entries[i];
      this.getObjectPositionInGroup(entry.object, group, this.localPosTmp);
      entry.body.x = this.localPosTmp.x;
      entry.body.y = this.localPosTmp.y;
      entry.body.z = this.localPosTmp.z;

      this.updatePlanarHeadingAbsCosSin(entry.object);
      const cosA = this.headingAbsCos;
      const sinA = this.headingAbsSin;
      entry.body.halfX = cosA * entry.localHalfX + sinA * entry.localHalfZ;
      entry.body.halfZ = sinA * entry.localHalfX + cosA * entry.localHalfZ;
    }

    const wasmCorrections = this.stepWithWasm(dt);
    if (wasmCorrections !== null) {
      this.lastCorrections = wasmCorrections;
    } else {
      this.lastCorrections = stepPhysicsConstraints(
        this.bodyList,
        this.staticObstacles,
        this.probeGround,
        this.plinthBounds,
        dt,
        this.scratch
      );
    }

    for (let i = 0; i < this.entries.length; i++) {
      const entry = this.entries[i];
      if (!entry.object.visible) continue;
      if (entry.directChildOfGroup) {
        entry.object.position.set(entry.body.x, entry.body.y, entry.body.z);
      } else {
        const parent = entry.object.parent;
        if (parent) {
          this.worldPosTmp
            .set(entry.body.x, entry.body.y, entry.body.z)
            .applyMatrix4(group.matrixWorld);
          parent.worldToLocal(this.worldPosTmp);
          entry.object.position.copy(this.worldPosTmp);
        }
      }
      entry.object.updateMatrixWorld(true);
    }
  }

  private stepWithWasm(dt: number): number | null {
    if (!isRustWasmReady()) return null;
    const bodyCount = this.bodyList.length;
    const obstacleCount = this.staticObstacles.length;
    if (bodyCount === 0) return 0;

    if (!this.wasmSession || !this.wasmSession.isWasmBacked) {
      this.wasmSession?.dispose();
      this.wasmSession = createPhysicsSession(bodyCount, obstacleCount);
    }
    const session = this.wasmSession;
    if (!session.isWasmBacked) return null;

    session.ensureCapacity(bodyCount, obstacleCount);
    session.sync();
    const input = session.input;
    const bounds = this.plinthBounds;
    const safeDt = Math.max(0, Math.min(0.05, dt));

    input[0] = dt;
    input[1] = bounds.minX;
    input[2] = bounds.maxX;
    input[3] = bounds.minZ;
    input[4] = bounds.maxZ;
    input[5] = bounds.floorY;
    input[6] = bodyCount;
    input[7] = obstacleCount;

    for (let i = 0; i < bodyCount; i++) {
      const body = this.bodyList[i];
      // Predict horizontal position before probing ground so rays stay over valid terrain.
      let probeX = body.x;
      let probeZ = body.z;
      if (!body.kinematic && safeDt > 0) {
        probeX += body.vx * safeDt;
        probeZ += body.vz * safeDt;
      }
      if (body.clampToPlinth) {
        const marginX = Math.min(body.halfX, (bounds.maxX - bounds.minX) * 0.25);
        const marginZ = Math.min(body.halfZ, (bounds.maxZ - bounds.minZ) * 0.25);
        const loX = bounds.minX + marginX;
        const hiX = bounds.maxX - marginX;
        const loZ = bounds.minZ + marginZ;
        const hiZ = bounds.maxZ - marginZ;
        if (probeX < loX) probeX = loX;
        else if (probeX > hiX) probeX = hiX;
        if (probeZ < loZ) probeZ = loZ;
        else if (probeZ > hiZ) probeZ = hiZ;
      }
      const stepProbeUp = Math.min(Math.max(0.08, body.maxStepUp), 0.16);
      const probeFromY = body.y + body.footOffsetY + stepProbeUp;
      const supportY = this.probeGround(probeX, probeZ, probeFromY, body.category);

      const flags =
        (body.kinematic ? 1 : 0) |
        (body.collideStatic ? 2 : 0) |
        (body.clampToPlinth ? 4 : 0) |
        (body.grounded ? 8 : 0);

      const at = PHYSICS_HEADER_DOUBLES + i * PHYSICS_BODY_DOUBLES;
      input[at] = body.x;
      input[at + 1] = body.y;
      input[at + 2] = body.z;
      input[at + 3] = body.prevX;
      input[at + 4] = body.prevY;
      input[at + 5] = body.prevZ;
      input[at + 6] = body.vx;
      input[at + 7] = body.vy;
      input[at + 8] = body.vz;
      input[at + 9] = body.halfX;
      input[at + 10] = body.halfY;
      input[at + 11] = body.halfZ;
      input[at + 12] = body.footOffsetY;
      input[at + 13] = body.inverseMass;
      input[at + 14] = body.restitution;
      input[at + 15] = body.maxHoverGap;
      input[at + 16] = body.maxStepUp;
      input[at + 17] = body.maxSnapDown;
      input[at + 18] = supportY !== null && Number.isFinite(supportY) ? supportY : Number.NaN;
      input[at + 19] = flags;
    }

    const obstacleBase = PHYSICS_HEADER_DOUBLES + bodyCount * PHYSICS_BODY_DOUBLES;
    for (let j = 0; j < obstacleCount; j++) {
      const obs = this.staticObstacles[j];
      const at = obstacleBase + j * PHYSICS_OBSTACLE_DOUBLES;
      input[at] = obs.minX;
      input[at + 1] = obs.minY;
      input[at + 2] = obs.minZ;
      input[at + 3] = obs.maxX;
      input[at + 4] = obs.maxY;
      input[at + 5] = obs.maxZ;
    }

    const written = session.step(bodyCount, obstacleCount);
    if (written < 1 + bodyCount * PHYSICS_OUTPUT_BODY_DOUBLES) return null;

    session.sync();
    const out = session.output;
    for (let i = 0; i < bodyCount; i++) {
      const body = this.bodyList[i];
      const at = 1 + i * PHYSICS_OUTPUT_BODY_DOUBLES;
      body.x = out[at];
      body.y = out[at + 1];
      body.z = out[at + 2];
      body.prevX = out[at + 3];
      body.prevY = out[at + 4];
      body.prevZ = out[at + 5];
      body.vx = out[at + 6];
      body.vy = out[at + 7];
      body.vz = out[at + 8];
      body.grounded = out[at + 9] !== 0;
    }
    return Math.round(out[0]);
  }

  dispose(): void {
    this.wasmSession?.dispose();
    this.wasmSession = null;
    this.mount(null);
  }

  getStats(): PhysicsStats {
    return {
      dynamicBodies: this.entries.length,
      staticObstacles: this.staticObstacles.length,
      groundSurfaces: this.groundCandidates.length,
      lastCorrections: this.lastCorrections,
    };
  }

  private getObjectPositionInGroup(
    object: THREE.Object3D,
    group: THREE.Group,
    out: THREE.Vector3
  ): THREE.Vector3 {
    if (object.parent === group) {
      return out.copy(object.position);
    }
    object.getWorldPosition(this.worldPosTmp);
    return out.copy(this.worldPosTmp).applyMatrix4(this.parentInvTmp);
  }

  private measureMeshBoundsInGroupSpace(object: THREE.Object3D, group: THREE.Group): THREE.Box3 {
    const agg = new THREE.Box3();
    const partBox = new THREE.Box3();
    object.updateWorldMatrix(true, true);
    object.traverse((child) => {
      if (!(child instanceof THREE.Mesh) || !child.visible) return;
      if (child.userData.noDissolve || child.userData.cannotReceiveAO) return;
      partBox.setFromObject(child);
      if (partBox.isEmpty()) return;
      this.localPosTmp.copy(partBox.min).applyMatrix4(this.parentInvTmp);
      agg.expandByPoint(this.localPosTmp);
      this.localPosTmp.copy(partBox.max).applyMatrix4(this.parentInvTmp);
      agg.expandByPoint(this.localPosTmp);
    });
    void group;
    return agg;
  }

  private hasAncestorFlag(
    object: THREE.Object3D,
    root: THREE.Group,
    flag: 'noGroundHit' | 'noPhysicsObstacle'
  ): boolean {
    let cur: THREE.Object3D | null = object.parent;
    while (cur && cur !== root) {
      if (cur.userData?.[flag] === true) return true;
      cur = cur.parent;
    }
    return false;
  }
}
