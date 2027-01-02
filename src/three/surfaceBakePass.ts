import { animated, type LandmarkGeometry } from './landmarkGeometry.ts';
import { canDispatchBake, dispatchBake, type BakeDispatch } from '../lib/occlusionWorker.ts';
import * as THREE from 'three';

import { bakeSurface, type SurfaceBakeOptions } from '../lib/surfaceBake.ts';
import { applyMicroDetail } from './detailPass.ts';

/**
 * Wall-clock budget for one idle bake slice driven by the engine prewarm. Kept
 * well under a frame so a sliced bake never shows up as a long task.
 */
export const BUILD_BAKE_SLICE_MS = 4;

/** Debug switch: `?bake=0` keeps the un-baked materials for A/B screenshots. */
function readFlag(name: string): boolean {
  try {
    return new URLSearchParams(window.location.search).get(name) !== '0';
  } catch {
    return true;
  }
}

/**
 * Bakes surface occlusion into a freshly built landmark.
 *
 * Two cues are combined into the geometry's vertex colours:
 *
 * 1. Local cavity (from lib/surfaceBake) - folds and creases on one surface.
 * 2. Proximity occlusion - a coarse voxel model of the whole landmark is
 *    built first, then every vertex fires a few short rays through it. This
 *    is what darkens the inside of a colonnade, the underside of a roof or
 *    a window reveal, none of which a single mesh can know about.
 *
 * Landmarks share geometries and materials liberally, so two rules keep that
 * safe: a geometry is baked at most once, and a baked mesh gets its own
 * material clone with vertexColors on, leaving other users untouched.
 */

export interface SurfaceBakeReport {
  meshes: number;
  vertices: number;
  ms: number;
  cavityMs: number;
  occlusionMs: number;
  workerVertices?: number;
}

const bakedClones = new WeakMap<THREE.Material, THREE.Material>();
const instancedClones = new WeakMap<THREE.Material, THREE.Material>();
const cavityFieldCache = new WeakMap<THREE.BufferGeometry, Float32Array>();

function bounded(value: number): number {
  return value < 0.25 ? 0.25 : value > 1.35 ? 1.35 : value;
}

function occludedMaterial(material: THREE.Material): THREE.Material {
  const cached = bakedClones.get(material);
  if (cached && !cached.userData.bakedCloneDisposed) return cached;
  const clone = material.clone();
  clone.userData = { ...material.userData, surfaceBakeClone: true, bakedCloneDisposed: false };
  clone.addEventListener('dispose', () => {
    clone.userData.bakedCloneDisposed = true;
    if (bakedClones.get(material) === clone) bakedClones.delete(material);
  });
  (clone as THREE.MeshStandardMaterial).vertexColors = true;
  applyMicroDetail(clone);
  bakedClones.set(material, clone);
  return clone;
}

/** Enable vertex-color occlusion shading on a mesh whose baked geometry was restored from cache. */
export function applyOccludedMaterial(mesh: THREE.Mesh): void {
  const mat = mesh.material;
  if (Array.isArray(mat) || !(mat as THREE.MeshStandardMaterial)?.isMeshStandardMaterial) return;
  mesh.material = occludedMaterial(mat);
}

function instancedDetailMaterial(material: THREE.Material): THREE.Material {
  const cached = instancedClones.get(material);
  if (cached && !cached.userData.bakedCloneDisposed) return cached;
  const clone = material.clone();
  clone.userData = { ...material.userData, surfaceBakeClone: true, bakedCloneDisposed: false };
  clone.addEventListener('dispose', () => {
    clone.userData.bakedCloneDisposed = true;
    if (instancedClones.get(material) === clone) instancedClones.delete(material);
  });
  applyMicroDetail(clone);
  instancedClones.set(material, clone);
  return clone;
}

function canBake(mesh: THREE.Mesh): boolean {
  const geometry = mesh.geometry;
  if (!geometry || geometry.userData.surfaceBaked) return false;
  if (!geometry.attributes.position || !geometry.attributes.normal) return false;
  if (geometry.attributes.position.count === 0) return false;
  const material = mesh.material;
  if (Array.isArray(material)) return false;
  const standard = material as THREE.MeshStandardMaterial;
  if (!standard.isMeshStandardMaterial) return false;
  if (standard.transparent || standard.opacity < 1) return false;
  if (material.userData.noSurfaceBake || mesh.userData.noSurfaceBake) return false;
  return true;
}

function canBakeInstanced(mesh: THREE.InstancedMesh): boolean {
  if (mesh.count <= 0) return false;
  if (mesh.userData.instanceAoBaked || mesh.userData.noSurfaceBake || mesh.userData.noInstancedAO) {
    return false;
  }
  if (mesh.userData.cannotReceiveAO) return false;
  const geometry = mesh.geometry;
  if (!geometry || !geometry.attributes.position || geometry.attributes.position.count === 0) {
    return false;
  }
  const material = mesh.material;
  if (Array.isArray(material)) return false;
  const standard = material as THREE.MeshStandardMaterial;
  if (!standard.isMeshStandardMaterial) return false;
  if (standard.transparent || standard.opacity < 1) return false;
  if (material.userData.noSurfaceBake || material.userData.seasonalSpecies) return false;
  return true;
}

/* Cosine-weighted hemisphere directions packed into flat Float32Arrays for inner loops. */
const RAY_COUNT = 10;
const TRIG_LUT_SIZE = 256;
const COS_LUT = new Float32Array(TRIG_LUT_SIZE);
const SIN_LUT = new Float32Array(TRIG_LUT_SIZE);

/**
 * Hemisphere direction tables per ray count. The proximity bake is the single
 * most expensive part of a landmark build (258k vertices x rays on the High
 * tier), so lower tiers sample fewer directions instead of paying full cost on
 * phones and integrated GPUs. Fewer rays = slightly softer occlusion, same look.
 */
const HEMI_TABLES = new Map<number, { x: Float32Array; y: Float32Array; z: Float32Array }>();

function hemiTable(count: number): { x: Float32Array; y: Float32Array; z: Float32Array } {
  const cached = HEMI_TABLES.get(count);
  if (cached) return cached;
  const x = new Float32Array(count);
  const y = new Float32Array(count);
  const zArr = new Float32Array(count);
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i++) {
    const z = (i + 0.5) / count;
    const radius = Math.sqrt(1 - z * z);
    const angle = golden * i;
    x[i] = Math.cos(angle) * radius;
    y[i] = Math.sin(angle) * radius;
    zArr[i] = z;
  }
  const table = { x, y, z: zArr };
  HEMI_TABLES.set(count, table);
  return table;
}

/** Ray count per quality tier: High 10, Balanced 8, Low 6. */
const RAY_COUNT_BY_TIER: readonly number[] = [RAY_COUNT, 8, 6];
let bakeRayCount = RAY_COUNT;
let activeHemi = hemiTable(RAY_COUNT);

/** Set the proximity-occlusion ray budget for the active quality tier. */
export function setSurfaceBakeQuality(qualityIndex: number): void {
  const next = RAY_COUNT_BY_TIER[Math.max(0, Math.min(2, qualityIndex | 0))] ?? RAY_COUNT;
  if (next !== bakeRayCount) {
    bakeRayCount = next;
    activeHemi = hemiTable(next);
  }
}

/** Current ray count (test seam). */
export function surfaceBakeRayCount(): number {
  return bakeRayCount;
}

(() => {
  activeHemi = hemiTable(RAY_COUNT);
  const twoPi = Math.PI * 2;
  for (let i = 0; i < TRIG_LUT_SIZE; i++) {
    const angle = (i / TRIG_LUT_SIZE) * twoPi;
    COS_LUT[i] = Math.cos(angle);
    SIN_LUT[i] = Math.sin(angle);
  }
})();

/** Deterministic integer-mix hash in [0, 1) without Math.sin overhead. */
function hash01Int(n: number): number {
  let h = (n | 0) ^ 0x9e3779b9;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967296;
}

interface OcclusionGrid {
  cell: number;
  invCell: number;
  minX: number;
  minY: number;
  minZ: number;
  dimX: number;
  dimY: number;
  dimZ: number;
  dimXY: number;
  solid: Uint32Array;
  reach: number;
}

const tmpGridBox = new THREE.Box3();
const tmpMeshBox = new THREE.Box3();
const tmpGridSize = new THREE.Vector3();
const tmpNormalMat = new THREE.Matrix3();
const tmpInstLocalMat = new THREE.Matrix4();
const tmpInstWorldMat = new THREE.Matrix4();
const tmpInstCenter = new THREE.Vector3();
const tmpInstHalf = new THREE.Vector3();
const tmpInstSample = new THREE.Vector3();
const tmpInstDir = new THREE.Vector3();

function* rasterize(meshes: THREE.Mesh[]): Generator<void, OcclusionGrid | null> {
  tmpGridBox.makeEmpty();
  for (let i = 0; i < meshes.length; i++) {
    const mesh = meshes[i];
    const geo = mesh.geometry;
    if (!geo.boundingBox) geo.computeBoundingBox();
    if (geo.boundingBox) {
      tmpMeshBox.copy(geo.boundingBox).applyMatrix4(mesh.matrixWorld);
      tmpGridBox.union(tmpMeshBox);
    }
  }
  if (tmpGridBox.isEmpty()) return null;

  tmpGridBox.getSize(tmpGridSize);
  const diagonal = tmpGridSize.length();
  if (diagonal < 1e-4) return null;
  const cell = THREE.MathUtils.clamp(diagonal / 190, 0.04, 0.24);
  const invCell = 1 / cell;
  const dimX = Math.ceil(tmpGridSize.x * invCell) + 3;
  const dimY = Math.ceil(tmpGridSize.y * invCell) + 3;
  const dimZ = Math.ceil(tmpGridSize.z * invCell) + 3;
  const totalCells = dimX * dimY * dimZ;
  if (totalCells <= 0 || totalCells > 4_000_000) return null;

  const invDiag = 1 / diagonal;
  const minX = tmpGridBox.min.x - tmpGridSize.x * invDiag * cell;
  const minY = tmpGridBox.min.y - tmpGridSize.y * invDiag * cell;
  const minZ = tmpGridBox.min.z - tmpGridSize.z * invDiag * cell;
  const solid = new Uint32Array((totalCells + 31) >>> 5);
  const dimXY = dimX * dimY;
  const grid = {
    cell,
    invCell,
    minX,
    minY,
    minZ,
    dimX,
    dimY,
    dimZ,
    dimXY,
    solid,
    reach: THREE.MathUtils.clamp(diagonal * 0.05, 0.22, 1.35),
  };
  // Keep the numeric kernel outside the generator so the JIT can optimize
  // the inner loop. The per-mesh triangle offset also seeds the sample pattern.
  let remaining = 4096 * 3;
  for (const mesh of meshes) {
    const vertices = mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count;
    const count = vertices - (vertices % 3);
    for (let first = 0; first < count;) {
      const last = Math.min(first + remaining, count);
      rasterizeRange(mesh, grid, first, last);
      remaining -= last - first;
      first = last;
      if (remaining === 0) {
        remaining = 4096 * 3;
        yield;
      }
    }
  }
  return grid;
}

function rasterizeRange(mesh: THREE.Mesh, grid: OcclusionGrid, first: number, count: number) {
  const { invCell, minX, minY, minZ, dimX, dimY, dimZ, dimXY, solid } = grid;
  const invCellSq = invCell * invCell;
  // Cross-product length squared threshold below which ceil(area * invCellSq) === 1,
  // allowing sub-cell triangles to skip Math.sqrt completely.
  const oneSampleCrossSq = 4 / (invCellSq * invCellSq);
  const position = mesh.geometry.attributes.position;
  const positionIndex = mesh.geometry.index;
  const e = mesh.matrixWorld.elements;
  const m0 = e[0],
    m1 = e[1],
    m2 = e[2],
    m4 = e[4],
    m5 = e[5],
    m6 = e[6],
    m8 = e[8],
    m9 = e[9],
    m10 = e[10],
    m12 = e[12],
    m13 = e[13],
    m14 = e[14];
  const posArr = position.array as Float32Array;
  const indexArr = positionIndex ? (positionIndex.array as ArrayLike<number>) : null;
  const fastPos = !(position as { isInterleavedBufferAttribute?: boolean })
    .isInterleavedBufferAttribute;

  for (let t = first; t + 2 < count; t += 3) {
    let ia: number, ib: number, ic: number;
    if (indexArr) {
      ia = indexArr[t];
      ib = indexArr[t + 1];
      ic = indexArr[t + 2];
    } else {
      ia = t;
      ib = t + 1;
      ic = t + 2;
    }

    let axl: number, ayl: number, azl: number;
    let bxl: number, byl: number, bzl: number;
    let cxl: number, cyl: number, czl: number;
    if (fastPos) {
      const a3 = ia * 3;
      axl = posArr[a3];
      ayl = posArr[a3 + 1];
      azl = posArr[a3 + 2];
      const b3 = ib * 3;
      bxl = posArr[b3];
      byl = posArr[b3 + 1];
      bzl = posArr[b3 + 2];
      const c3 = ic * 3;
      cxl = posArr[c3];
      cyl = posArr[c3 + 1];
      czl = posArr[c3 + 2];
    } else {
      axl = position.getX(ia);
      ayl = position.getY(ia);
      azl = position.getZ(ia);
      bxl = position.getX(ib);
      byl = position.getY(ib);
      bzl = position.getZ(ib);
      cxl = position.getX(ic);
      cyl = position.getY(ic);
      czl = position.getZ(ic);
    }

    const ax = m0 * axl + m4 * ayl + m8 * azl + m12;
    const ay = m1 * axl + m5 * ayl + m9 * azl + m13;
    const az = m2 * axl + m6 * ayl + m10 * azl + m14;
    const bx = m0 * bxl + m4 * byl + m8 * bzl + m12;
    const by = m1 * bxl + m5 * byl + m9 * bzl + m13;
    const bz = m2 * bxl + m6 * byl + m10 * bzl + m14;
    const cx = m0 * cxl + m4 * cyl + m8 * czl + m12;
    const cy = m1 * cxl + m5 * cyl + m9 * czl + m13;
    const cz = m2 * cxl + m6 * cyl + m10 * czl + m14;

    const abx = bx - ax,
      aby = by - ay,
      abz = bz - az;
    const acx = cx - ax,
      acy = cy - ay,
      acz = cz - az;
    const crx = aby * acz - abz * acy;
    const cry = abz * acx - abx * acz;
    const crz = abx * acy - aby * acx;
    const crossSq = crx * crx + cry * cry + crz * crz;
    const samples =
      crossSq <= oneSampleCrossSq
        ? 1
        : Math.min(32, Math.max(1, Math.ceil(Math.sqrt(crossSq) * 0.5 * invCellSq)));

    const tSeedU = Math.imul(t, 73856093);
    const tSeedV = Math.imul(t, 83492791);
    for (let s = 0; s < samples; s++) {
      const u = hash01Int(tSeedU + Math.imul(s, 19349663));
      const v = hash01Int(tSeedV + Math.imul(s, 297121507));
      const r1 = Math.sqrt(u);
      const wa = 1 - r1;
      const wb = r1 * (1 - v);
      const wc = r1 * v;
      const sx = ax * wa + bx * wb + cx * wc;
      const sy = ay * wa + by * wb + cy * wc;
      const sz = az * wa + bz * wb + cz * wc;
      const fx = (sx - minX) * invCell + 0.5;
      const fy = (sy - minY) * invCell + 0.5;
      const fz = (sz - minZ) * invCell + 0.5;
      if (fx < 0 || fy < 0 || fz < 0) continue;
      const gx = fx | 0;
      const gy = fy | 0;
      const gz = fz | 0;
      if (gx >= dimX || gy >= dimY || gz >= dimZ) continue;
      const cellIdx = gz * dimXY + gy * dimX + gx;
      solid[cellIdx >>> 5] |= 1 << (cellIdx & 31);
    }
  }
}

function occlusionAtScalar(
  grid: OcclusionGrid,
  px: number,
  py: number,
  pz: number,
  nx: number,
  ny: number,
  nz: number,
  seed: number
): number {
  const { cell, invCell, minX, minY, minZ, dimX, dimY, dimZ, dimXY, solid, reach } = grid;
  // Tangent vector perpendicular to normal: cross(up-or-x, normal)
  let ux: number, uy: number, uz: number;
  if (Math.abs(ny) > 0.9) {
    // cross((1,0,0), n) = (0, -nz, ny)
    ux = 0;
    uy = -nz;
    uz = ny;
  } else {
    // cross((0,1,0), n) = (nz, 0, -nx)
    ux = nz;
    uy = 0;
    uz = -nx;
  }
  const uLen = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1;
  ux /= uLen;
  uy /= uLen;
  uz /= uLen;
  // w = cross(normal, u) — already unit-length since u ⊥ n and both are unit vectors.
  const wx = ny * uz - nz * uy;
  const wy = nz * ux - nx * uz;
  const wz = nx * uy - ny * ux;

  const step = cell * 0.62;
  const tStart = cell * 1.6;
  let blocked = 0;
  const rays = bakeRayCount;
  const hx = activeHemi.x;
  const hy = activeHemi.y;
  const hz = activeHemi.z;

  // Cell-space march: convert the origin once and advance by per-ray deltas
  // instead of re-deriving (p + d*t - min) * invCell for every step.
  const stepX = step * invCell;
  const originX = (px - minX) * invCell + 0.5;
  const originY = (py - minY) * invCell + 0.5;
  const originZ = (pz - minZ) * invCell + 0.5;
  const startT = tStart * invCell;
  const seedBase = Math.imul(seed, 2654435761);
  const invReach045 = 0.45 / reach;

  for (let r = 0; r < rays; r++) {
    const rx = hx[r];
    const ry = hy[r];
    const rz = hz[r];
    // Top 8 bits of the 32-bit integer-mix hash are bit-identical to
    // ((hash01Int(...) * 256) | 0) & 255 without float divide/multiply.
    let h = ((seedBase + Math.imul(r, 2246822519)) | 0) ^ 0x9e3779b9;
    h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    const lutIdx = (h ^ (h >>> 16)) >>> 24;
    const cs = COS_LUT[lutIdx];
    const sn = SIN_LUT[lutIdx];
    const a = rx * cs - ry * sn;
    const b = rx * sn + ry * cs;
    // (u, w, n) is orthonormal and (a, b, rz) is unit-length, so d is already unit-length.
    const dx = ux * a + wx * b + nx * rz;
    const dy = uy * a + wy * b + ny * rz;
    const dz = uz * a + wz * b + nz * rz;

    let fx = originX + dx * startT;
    let fy = originY + dy * startT;
    let fz = originZ + dz * startT;
    if (fx < 0 || fy < 0 || fz < 0 || fx >= dimX || fy >= dimY || fz >= dimZ) continue;
    const mx = dx * stepX;
    const my = dy * stepX;
    const mz = dz * stepX;

    for (let t = tStart; t <= reach; t += step) {
      if (fx < 0 || fy < 0 || fz < 0) break;
      const gx = fx | 0;
      const gy = fy | 0;
      const gz = fz | 0;
      if (gx >= dimX || gy >= dimY || gz >= dimZ) break;
      const cellIdx = gz * dimXY + gy * dimX + gx;
      if ((solid[cellIdx >>> 5] & (1 << (cellIdx & 31))) !== 0) {
        blocked += 1 - t * invReach045;
        break;
      }
      fx += mx;
      fy += my;
      fz += mz;
    }
  }

  return 1 - 0.72 * (blocked / rays);
}

const INSTANCED_PROBE_DIRS: ReadonlyArray<readonly [number, number, number]> = [
  [0, 1, 0],
  [1, 0, 0],
  [-1, 0, 0],
  [0, 0, 1],
  [0, 0, -1],
];

function bakeInstancedAO(instancedTargets: THREE.InstancedMesh[], grid: OcclusionGrid): number {
  let seed = 10_000;
  let bakedCount = 0;
  for (let m = 0; m < instancedTargets.length; m++) {
    const instanced = instancedTargets[m];
    const geometry = instanced.geometry;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    const box = geometry.boundingBox;
    if (!box) continue;

    box.getCenter(tmpInstCenter);
    box.getSize(tmpInstHalf).multiplyScalar(0.5);

    const count = instanced.count;
    let attr = instanced.instanceColor;
    if (!attr) {
      const arr = new Float32Array(count * 3);
      arr.fill(1);
      attr = new THREE.InstancedBufferAttribute(arr, 3);
      instanced.instanceColor = attr;
    }
    const colors = attr.array as Float32Array;
    const instanceArr = instanced.instanceMatrix.array as ArrayLike<number>;

    for (let i = 0; i < count; i++) {
      tmpInstLocalMat.fromArray(instanceArr, i * 16);
      tmpInstWorldMat.multiplyMatrices(instanced.matrixWorld, tmpInstLocalMat);

      let occSum = 0;
      for (let p = 0; p < INSTANCED_PROBE_DIRS.length; p++) {
        const [dx, dy, dz] = INSTANCED_PROBE_DIRS[p];
        tmpInstSample.set(
          tmpInstCenter.x + dx * tmpInstHalf.x,
          tmpInstCenter.y + dy * tmpInstHalf.y,
          tmpInstCenter.z + dz * tmpInstHalf.z
        );
        tmpInstSample.applyMatrix4(tmpInstWorldMat);
        tmpInstDir.set(dx, dy, dz).transformDirection(tmpInstWorldMat).normalize();
        occSum += occlusionAtScalar(
          grid,
          tmpInstSample.x,
          tmpInstSample.y,
          tmpInstSample.z,
          tmpInstDir.x,
          tmpInstDir.y,
          tmpInstDir.z,
          ++seed
        );
      }

      const shade = bounded(0.45 + 0.55 * (occSum / INSTANCED_PROBE_DIRS.length));
      const i3 = i * 3;
      colors[i3] = bounded(colors[i3] * shade);
      colors[i3 + 1] = bounded(colors[i3 + 1] * shade);
      colors[i3 + 2] = bounded(colors[i3 + 2] * shade);
    }

    attr.needsUpdate = true;
    instanced.userData.instanceAoBaked = true;
    instanced.material = instancedDetailMaterial(instanced.material as THREE.Material);
    bakedCount++;
  }
  return bakedCount;
}

function applyShade(data: Float32Array, i: number, shade: number, wny: number) {
  // Subtle vertical sky/ground bounce lift plus cool sky-fill tint in deep
  // crevices keep baked shadows sculptural on mobile GPUs without N8AO.
  const skyLift = 1 + wny * 0.05;
  const cool = shade < 0.88 ? Math.min(0.08, (0.88 - shade) * 0.16) : 0;
  const i3 = i * 3;
  data[i3] = bounded(data[i3] * shade * skyLift * (1 - cool * 0.6));
  data[i3 + 1] = bounded(data[i3 + 1] * shade * skyLift * (1 - cool * 0.18));
  data[i3 + 2] = bounded(data[i3 + 2] * shade * skyLift * (1 + cool * 0.55));
}

interface BakeState {
  dispatch: BakeDispatch;
  pending: boolean;
}
function* bakeGroupSurfacesSteps(
  root: THREE.Object3D,
  options: SurfaceBakeOptions = {},
  state?: BakeState,
  cache?: LandmarkGeometry
): Generator<void, SurfaceBakeReport, void> {
  if (!readFlag('bake')) return { meshes: 0, vertices: 0, ms: 0, cavityMs: 0, occlusionMs: 0 };
  const nowFn = typeof performance !== 'undefined' ? () => performance.now() : () => 0;
  const started = nowFn();
  const report: SurfaceBakeReport = {
    meshes: 0,
    vertices: 0,
    ms: 0,
    cavityMs: 0,
    occlusionMs: 0,
  };

  root.updateMatrixWorld(true);

  const targets: THREE.Mesh[] = [];
  const instancedTargets: THREE.InstancedMesh[] = [];
  const geoCounts = new Map<THREE.BufferGeometry, number>();
  root.traverse((child) => {
    if ((child as THREE.InstancedMesh).isInstancedMesh) {
      const instanced = child as THREE.InstancedMesh;
      if (canBakeInstanced(instanced)) instancedTargets.push(instanced);
      return;
    }
    if (!(child as THREE.Mesh).isMesh) return;
    const mesh = child as THREE.Mesh;
    if (canBake(mesh)) {
      targets.push(mesh);
      geoCounts.set(mesh.geometry, (geoCounts.get(mesh.geometry) ?? 0) + 1);
    }
  });
  if (targets.length === 0 && instancedTargets.length === 0) {
    report.ms = nowFn() - started;
    return report;
  }

  const cavityStart = nowFn();
  const cavityBakedGeos = new Set<THREE.BufferGeometry>();
  const canCacheCavity = Object.keys(options).length === 0;

  const isAnimatedDescendant = (mesh: THREE.Object3D) => animated(mesh, root);
  const saved = canCacheCavity
    ? cache?.begin(root, targets, instancedTargets, bakeRayCount)
    : undefined;
  if (saved) {
    for (let i = 0; i < targets.length; i++) {
      const mesh = targets[i];
      const colors = saved.colors[i];
      if (!colors) {
        mesh.material = instancedDetailMaterial(mesh.material as THREE.Material);
        continue;
      }
      if (mesh.geometry.userData.sharedResource) {
        const src = mesh.geometry;
        mesh.geometry = new THREE.BufferGeometry().copy(src);
        mesh.geometry.userData = { ...src.userData, sharedResource: false };
      }
      mesh.geometry.setAttribute('color', new THREE.BufferAttribute(colors.slice(), 3));
      mesh.geometry.userData.surfaceBaked = true;
      applyOccludedMaterial(mesh);
    }
    for (let i = 0; i < instancedTargets.length; i++) {
      const mesh = instancedTargets[i];
      mesh.instanceColor = new THREE.InstancedBufferAttribute(saved.instances[i]!.slice(), 3);
      mesh.userData.instanceAoBaked = true;
      mesh.material = instancedDetailMaterial(mesh.material as THREE.Material);
    }
    return { ...report, meshes: saved.meshes, vertices: saved.vertices, ms: nowFn() - started };
  }

  const bakedAnimatedSkip = new Set<THREE.BufferGeometry>();
  for (let m = 0; m < targets.length; m++) {
    const mesh = targets[m];
    const sourceGeometry = mesh.geometry;
    let geometry = sourceGeometry;
    const isAnim = isAnimatedDescendant(mesh);
    // Moving vehicles, boats, and animated creatures move continuously:
    // skip cloning shared geometries and skip static spawn-point AO so the
    // post-build batcher can auto-instance whole fleets and herds cleanly,
    // without mutating sharedResource buffers across landmarks.
    if (geometry.userData.sharedResource && isAnim) {
      bakedAnimatedSkip.add(geometry);
      mesh.material = instancedDetailMaterial(mesh.material as THREE.Material);
      report.meshes++;
      yield;
      continue;
    }
    // Never mutate shared static asset geometries across landmarks in-place;
    // unique per-diorama or single-use geometries bake directly once.
    if (geometry.userData.sharedResource && !isAnim) {
      geometry = new THREE.BufferGeometry().copy(geometry);
      geometry.userData = { ...sourceGeometry.userData, sharedResource: false };
      mesh.geometry = geometry;
      geoCounts.set(geometry, 1);
    }

    if (!cavityBakedGeos.has(geometry)) {
      cavityBakedGeos.add(geometry);
      let field = canCacheCavity ? cavityFieldCache.get(sourceGeometry) : undefined;
      if (!field) {
        const positions = geometry.attributes.position.array as ArrayLike<number>;
        const normals = geometry.attributes.normal.array as ArrayLike<number>;
        const index = geometry.index ? (geometry.index.array as ArrayLike<number>) : null;
        field = bakeSurface({ positions, normals, indices: index }, options);
        if (canCacheCavity && field.length > 0) {
          cavityFieldCache.set(sourceGeometry, field);
        }
      }
      const count = field.length;
      if (count === 0) continue;

      let colour = geometry.getAttribute('color') as THREE.BufferAttribute | undefined;
      if (!colour || colour.array.length < count * 3) {
        const white = new Float32Array(count * 3).fill(1);
        if (colour) {
          const prev = colour.array as ArrayLike<number>;
          const copyLen = Math.min(prev.length, white.length);
          for (let k = 0; k < copyLen; k++) white[k] = prev[k];
        }
        colour = new THREE.BufferAttribute(white, 3);
        geometry.setAttribute('color', colour);
      }

      const data = colour.array as Float32Array;
      for (let i = 0; i < count; i++) {
        const shade = field[i];
        const i3 = i * 3;
        data[i3] = bounded(data[i3] * shade);
        data[i3 + 1] = bounded(data[i3 + 1] * shade);
        data[i3 + 2] = bounded(data[i3 + 2] * shade);
      }
      colour.needsUpdate = true;
      report.vertices += count;
    }

    mesh.material = occludedMaterial(mesh.material as THREE.Material);
    report.meshes++;
    yield;
  }

  report.cavityMs = nowFn() - cavityStart;

  const occlusionStart = nowFn();
  const grid = targets.length > 0 ? yield* rasterize(targets) : null;
  if (grid) {
    // Stage transformed samples once, in the same mesh/vertex order as the
    // scalar path. Small jobs avoid worker messaging and scratch storage.
    const vertices =
      state && report.vertices >= 4096 && report.vertices <= 1_000_000
        ? new Float64Array(report.vertices * 6)
        : null;
    const spans: { colour: THREE.BufferAttribute; start: number; count: number }[] = [];
    let cursor = 0;
    let seed = 1;
    for (let m = 0; m < targets.length; m++) {
      const mesh = targets[m];
      const geometry = mesh.geometry;
      // Proximity occlusion is world-space: apply only to single-user static geometries
      // so one pillar's shadow does not darken 40 identical pillars elsewhere and
      // moving props never carry their spawn-point shadow across the diorama.
      if (
        geometry.userData.surfaceBaked ||
        (geoCounts.get(geometry) ?? 0) > 1 ||
        isAnimatedDescendant(mesh)
      ) {
        continue;
      }
      const colour = geometry.getAttribute('color') as THREE.BufferAttribute | undefined;
      if (!colour) continue;

      const position = geometry.attributes.position;
      const normalAttribute = geometry.attributes.normal;
      const me = mesh.matrixWorld.elements;
      const m0 = me[0],
        m1 = me[1],
        m2 = me[2],
        m4 = me[4],
        m5 = me[5],
        m6 = me[6],
        m8 = me[8],
        m9 = me[9],
        m10 = me[10],
        m12 = me[12],
        m13 = me[13],
        m14 = me[14];
      tmpNormalMat.getNormalMatrix(mesh.matrixWorld);
      const ne = tmpNormalMat.elements;
      const n0 = ne[0],
        n1 = ne[1],
        n2 = ne[2],
        n3 = ne[3],
        n4 = ne[4],
        n5 = ne[5],
        n6 = ne[6],
        n7 = ne[7],
        n8 = ne[8];
      const data = colour.array as Float32Array;
      const vCount = position.count;
      if (vertices) spans.push({ colour, start: cursor, count: vCount });
      // Direct typed-array reads instead of BufferAttribute.getX/getY/getZ per
      // vertex: this loop runs once per vertex across ~258k vertices per landmark.
      // The fast path needs plain, non-interleaved, 3-component float attributes;
      // interleaved or exotic attributes keep the accessor path.
      const posArr = position.array as Float32Array;
      const nrmArr = normalAttribute.array as Float32Array;
      const fastPos =
        !(position as { isInterleavedBufferAttribute?: boolean }).isInterleavedBufferAttribute &&
        position.itemSize === 3 &&
        posArr instanceof Float32Array &&
        !(normalAttribute as { isInterleavedBufferAttribute?: boolean })
          .isInterleavedBufferAttribute &&
        normalAttribute.itemSize === 3 &&
        nrmArr instanceof Float32Array;
      for (let i = 0; i < vCount; i++) {
        // Yield mid-mesh on big geometries so a sliced bake never blocks a frame.
        if ((i & 4095) === 4095) yield;
        const pi = i * 3;
        const px = fastPos ? posArr[pi] : position.getX(i);
        const py = fastPos ? posArr[pi + 1] : position.getY(i);
        const pz = fastPos ? posArr[pi + 2] : position.getZ(i);
        const wx = m0 * px + m4 * py + m8 * pz + m12;
        const wy = m1 * px + m5 * py + m9 * pz + m13;
        const wz = m2 * px + m6 * py + m10 * pz + m14;

        const lnx = fastPos ? nrmArr[pi] : normalAttribute.getX(i);
        const lny = fastPos ? nrmArr[pi + 1] : normalAttribute.getY(i);
        const lnz = fastPos ? nrmArr[pi + 2] : normalAttribute.getZ(i);
        let wnx = n0 * lnx + n3 * lny + n6 * lnz;
        let wny = n1 * lnx + n4 * lny + n7 * lnz;
        let wnz = n2 * lnx + n5 * lny + n8 * lnz;
        const nLen = Math.sqrt(wnx * wnx + wny * wny + wnz * wnz) || 1;
        wnx /= nLen;
        wny /= nLen;
        wnz /= nLen;

        if (vertices) {
          const k = cursor++ * 6;
          vertices[k] = wx;
          vertices[k + 1] = wy;
          vertices[k + 2] = wz;
          vertices[k + 3] = wnx;
          vertices[k + 4] = wny;
          vertices[k + 5] = wnz;
          continue;
        }
        const shade = occlusionAtScalar(grid, wx, wy, wz, wnx, wny, wnz, ++seed);
        applyShade(data, i, shade, wny);
      }
      colour.needsUpdate = true;
      yield;
    }

    if (state && vertices && cursor) {
      const params = new Float64Array(551);
      params.set([
        grid.cell,
        grid.reach,
        grid.minX,
        grid.minY,
        grid.minZ,
        grid.dimX,
        grid.dimY,
        grid.dimZ,
        bakeRayCount,
      ]);
      params.set(COS_LUT, 9);
      params.set(SIN_LUT, 265);
      const hemi = hemiTable(bakeRayCount);
      params.set(hemi.x, 521);
      params.set(hemi.y, 531);
      params.set(hemi.z, 541);
      const job: { shades: Float64Array | null } = { shades: null };
      state.pending = true;
      void state
        .dispatch({ params, solid: grid.solid, vertices: vertices.subarray(0, cursor * 6) })
        .then(
          (result) => {
            if (result?.length === cursor) job.shades = result;
          },
          () => {}
        )
        .finally(() => {
          state.pending = false;
        });
      yield;
      // finish() can resume immediately with the scalar path. Late worker
      // replies never write to geometry that has been evicted or mounted.
      const shades = job.shades;
      report.workerVertices = shades ? cursor : 0;
      for (const { colour, start, count } of spans) {
        const data = colour.array as Float32Array;
        for (let i = 0; i < count; i++) {
          if ((i & 4095) === 4095) yield;
          const j = start + i,
            k = j * 6;
          const shade = shades
            ? shades[j]
            : occlusionAtScalar(
                grid,
                vertices[k],
                vertices[k + 1],
                vertices[k + 2],
                vertices[k + 3],
                vertices[k + 4],
                vertices[k + 5],
                j + 2
              );
          applyShade(data, i, shade, vertices[k + 4]);
        }
        colour.needsUpdate = true;
        yield;
      }
    }
    if (instancedTargets.length > 0) {
      report.meshes += bakeInstancedAO(instancedTargets, grid);
    }
  }
  report.occlusionMs = nowFn() - occlusionStart;

  for (let m = 0; m < targets.length; m++) {
    const geo = targets[m].geometry;
    if (!bakedAnimatedSkip.has(geo)) geo.userData.surfaceBaked = true;
  }
  cache?.capture(targets, instancedTargets, report, bakeRayCount);
  report.ms = nowFn() - started;
  return report;
}

/**
 * Full synchronous bake. Drains the resumable steps in one go so the sync path
 * and the chunked idle path share exactly the same code.
 */
export function bakeGroupSurfaces(
  root: THREE.Object3D,
  options: SurfaceBakeOptions = {},
  cache?: LandmarkGeometry
): SurfaceBakeReport {
  const steps = bakeGroupSurfacesSteps(root, options, undefined, cache);
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}

export interface SurfaceBakeJob {
  readonly waiting: boolean;
  /** Run steps until the time budget is spent. Returns true when finished. */
  step(budgetMs: number): boolean;
  /** Drain to completion and return the report. */
  finish(): SurfaceBakeReport;
}

/**
 * Resumable surface bake for the idle prewarm: the same per-mesh pass as
 * `bakeGroupSurfaces`, but it yields between meshes so a caller can spread the
 * work across idle callbacks instead of blocking one frame for ~700 ms.
 */
export function createSurfaceBakeJob(
  root: THREE.Object3D,
  options: SurfaceBakeOptions = {},
  dispatch: BakeDispatch | undefined = canDispatchBake() ? dispatchBake : undefined,
  cache?: LandmarkGeometry
): SurfaceBakeJob {
  const state = dispatch ? { dispatch, pending: false } : undefined;
  const steps = bakeGroupSurfacesSteps(root, options, state, cache);
  let report: SurfaceBakeReport | null = null;
  /** Advance one generator step; returns true when the bake has finished. */
  const advance = (): boolean => {
    const step = steps.next();
    if (step.done) report = step.value;
    return report !== null;
  };
  return {
    get waiting() {
      return state?.pending ?? false;
    },
    step(budgetMs: number): boolean {
      if (report) return true;
      if (state?.pending) return false;
      const t0 = performance.now();
      do {
        if (advance()) return true;
        if (state?.pending) return false;
      } while (performance.now() - t0 < budgetMs);
      return false;
    },
    finish(): SurfaceBakeReport {
      if (report) return report;
      while (!advance()) {
        // Drain the remaining steps to completion.
      }
      return report!;
    },
  };
}
