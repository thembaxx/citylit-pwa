import * as THREE from 'three';
import { getCarHeadlightMat, getCarPoolMat, getCarTaillightMat } from './primitives';

export interface VehicleLightPose {
  /** Ground position of the vehicle centre. */
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Yaw in the car() convention: local forward is +X (fallback when quat omitted). */
  readonly yaw: number;
  /** Optional full orientation quaternion in world/parent space. */
  readonly qx?: number;
  readonly qy?: number;
  readonly qz?: number;
  readonly qw?: number;
  /** Optional uniform scale; defaults to 1. */
  readonly scale?: number;
}

export interface VehicleLightBatch {
  readonly root: THREE.Group;
  /** Rewrite all instance transforms. Safe to call every frame; no allocations. */
  update: (poses: readonly VehicleLightPose[]) => void;
}

export interface VehicleLightRig {
  readonly root: THREE.Group;
  /** Copy current car transforms into the batch. Safe to call every frame. */
  sync: () => void;
}

/**
 * Attach a batched light rig to a parent and drive it from existing car groups.
 * Cars must be created with `car(..., false)` so their old per-car light meshes
 * are not duplicated. Poses are allocated once; `sync()` only rewrites numbers.
 */
export function attachVehicleLights(
  parent: THREE.Object3D,
  cars: readonly THREE.Object3D[]
): VehicleLightRig {
  const batch = createVehicleLightBatch(cars.length);
  const poses: Array<{
    x: number;
    y: number;
    z: number;
    yaw: number;
    qx: number;
    qy: number;
    qz: number;
    qw: number;
    scale: number;
  }> = cars.map(() => ({
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    qx: 0,
    qy: 0,
    qz: 0,
    qw: 1,
    scale: 1,
  }));
  parent.add(batch.root);
  const sync = (): void => {
    for (let i = 0; i < cars.length; i++) {
      const car = cars[i];
      const pose = poses[i];
      pose.x = car.position.x;
      pose.y = car.position.y;
      pose.z = car.position.z;
      pose.yaw = car.rotation.y;
      pose.qx = car.quaternion.x;
      pose.qy = car.quaternion.y;
      pose.qz = car.quaternion.z;
      pose.qw = car.quaternion.w;
      pose.scale = car.scale.x;
    }
    batch.update(poses);
  };
  sync();
  return { root: batch.root, sync };
}

interface LightGeometries {
  readonly beam: THREE.ConeGeometry;
  readonly tail: THREE.PlaneGeometry;
  readonly pool: THREE.PlaneGeometry;
}

let lightGeometries: LightGeometries | null = null;

const tmpPos = new THREE.Vector3();
const tmpLocalOffset = new THREE.Vector3();
const tmpCarQuat = new THREE.Quaternion();
const tmpLocalQuat = new THREE.Quaternion();
const tmpFinalQuat = new THREE.Quaternion();
const tmpEuler = new THREE.Euler();
const tmpScale = new THREE.Vector3();
const tmpMatrix = new THREE.Matrix4();

function ensureLightGeometries(): LightGeometries {
  if (lightGeometries) return lightGeometries;
  const beam = new THREE.ConeGeometry(0.24, 1.35, 10, 1, true)
    .rotateZ(Math.PI / 2)
    .translate(0.675, 0, 0);
  const tail = new THREE.PlaneGeometry(0.26, 0.26).rotateY(Math.PI / 2);
  const pool = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  beam.userData.sharedResource = true;
  tail.userData.sharedResource = true;
  pool.userData.sharedResource = true;
  lightGeometries = { beam, tail, pool };
  return lightGeometries;
}

function markLightMesh(mesh: THREE.InstancedMesh, renderOrder: number): void {
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.renderOrder = renderOrder;
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.userData.noShadow = true;
  mesh.userData.cannotReceiveAO = true;
  mesh.userData.noDissolve = true;
  mesh.userData.noGroundHit = true;
}

function placeInstance(
  mesh: THREE.InstancedMesh,
  index: number,
  pose: VehicleLightPose,
  localX: number,
  localY: number,
  localZ: number,
  localRz: number,
  scaleX: number,
  scaleY: number,
  scaleZ: number
): void {
  const scale = pose.scale ?? 1;
  if (pose.qw !== undefined) {
    tmpCarQuat.set(pose.qx ?? 0, pose.qy ?? 0, pose.qz ?? 0, pose.qw);
  } else {
    tmpEuler.set(0, pose.yaw, 0);
    tmpCarQuat.setFromEuler(tmpEuler);
  }
  tmpLocalOffset.set(localX * scale, localY * scale, localZ * scale).applyQuaternion(tmpCarQuat);
  tmpPos.set(pose.x + tmpLocalOffset.x, pose.y + tmpLocalOffset.y, pose.z + tmpLocalOffset.z);
  if (Math.abs(localRz) > 1e-5) {
    tmpEuler.set(0, 0, localRz);
    tmpLocalQuat.setFromEuler(tmpEuler);
    tmpFinalQuat.multiplyQuaternions(tmpCarQuat, tmpLocalQuat);
  } else {
    tmpFinalQuat.copy(tmpCarQuat);
  }
  tmpScale.set(scaleX, scaleY, scaleZ);
  tmpMatrix.compose(tmpPos, tmpFinalQuat, tmpScale);
  mesh.setMatrixAt(index, tmpMatrix);
}

/**
 * Batched night-only car lights using the same WU-gated additive materials as
 * car(), but with one InstancedMesh per light type instead of per-car meshes.
 * No PointLights are created.
 */
export function createVehicleLightBatch(maxVehicles: number): VehicleLightBatch {
  const geos = ensureLightGeometries();
  const root = new THREE.Group();
  root.name = 'vehicle-light-batch';

  const beams = new THREE.InstancedMesh(geos.beam, getCarHeadlightMat(), maxVehicles * 2);
  const tails = new THREE.InstancedMesh(geos.tail, getCarTaillightMat(), maxVehicles * 2);
  const pools = new THREE.InstancedMesh(geos.pool, getCarPoolMat(), maxVehicles);
  markLightMesh(beams, 4);
  markLightMesh(tails, 4);
  markLightMesh(pools, 3);
  beams.count = 0;
  tails.count = 0;
  pools.count = 0;
  root.add(beams, tails, pools);

  const update = (poses: readonly VehicleLightPose[]): void => {
    const count = Math.min(poses.length, maxVehicles);
    for (let i = 0; i < count; i++) {
      const pose = poses[i];
      const s = pose.scale ?? 1;
      for (let side = 0; side < 2; side++) {
        const z = side === 0 ? -0.145 : 0.145;
        placeInstance(beams, i * 2 + side, pose, 0.53, 0.16, z, -0.09, s, s, s);
        placeInstance(tails, i * 2 + side, pose, -0.54, 0.18, z, 0, s, s, s);
      }
      placeInstance(pools, i, pose, 1.02, 0.006, 0, 0, 1.5 * s, 1, 0.8 * s);
    }
    beams.count = count * 2;
    tails.count = count * 2;
    pools.count = count;
    if (count > 0) {
      beams.instanceMatrix.needsUpdate = true;
      tails.instanceMatrix.needsUpdate = true;
      pools.instanceMatrix.needsUpdate = true;
    }
  };

  return { root, update };
}
