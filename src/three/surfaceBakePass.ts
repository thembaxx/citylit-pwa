import * as THREE from 'three';

import { bakeSurface, type SurfaceBakeOptions } from '../lib/surfaceBake.ts';
import { applyMicroDetail } from './detailPass.ts';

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
const HEMI_X = new Float32Array(RAY_COUNT);
const HEMI_Y = new Float32Array(RAY_COUNT);
const HEMI_Z = new Float32Array(RAY_COUNT);
const TRIG_LUT_SIZE = 256;
const TRIG_LUT_MASK = TRIG_LUT_SIZE - 1;
const COS_LUT = new Float32Array(TRIG_LUT_SIZE);
const SIN_LUT = new Float32Array(TRIG_LUT_SIZE);
(() => {
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < RAY_COUNT; i++) {
    const z = (i + 0.5) / RAY_COUNT;
    const radius = Math.sqrt(1 - z * z);
    const angle = golden * i;
    HEMI_X[i] = Math.cos(angle) * radius;
    HEMI_Y[i] = Math.sin(angle) * radius;
    HEMI_Z[i] = z;
  }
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
  solid: Uint8Array;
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

function rasterize(meshes: THREE.Mesh[]): OcclusionGrid | null {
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
  const solid = new Uint8Array(totalCells);
  const invCellSq = invCell * invCell;

  for (let m = 0; m < meshes.length; m++) {
    const mesh = meshes[m];
    const geometry = mesh.geometry;
    const position = geometry.attributes.position;
    const positionIndex = geometry.index;
    const count = positionIndex ? positionIndex.count : position.count;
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

    for (let t = 0; t + 2 < count; t += 3) {
      const ia = positionIndex ? positionIndex.getX(t) : t;
      const ib = positionIndex ? positionIndex.getX(t + 1) : t + 1;
      const ic = positionIndex ? positionIndex.getX(t + 2) : t + 2;

      const axl = position.getX(ia),
        ayl = position.getY(ia),
        azl = position.getZ(ia);
      const ax = m0 * axl + m4 * ayl + m8 * azl + m12;
      const ay = m1 * axl + m5 * ayl + m9 * azl + m13;
      const az = m2 * axl + m6 * ayl + m10 * azl + m14;

      const bxl = position.getX(ib),
        byl = position.getY(ib),
        bzl = position.getZ(ib);
      const bx = m0 * bxl + m4 * byl + m8 * bzl + m12;
      const by = m1 * bxl + m5 * byl + m9 * bzl + m13;
      const bz = m2 * bxl + m6 * byl + m10 * bzl + m14;

      const cxl = position.getX(ic),
        cyl = position.getY(ic),
        czl = position.getZ(ic);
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
      const area = Math.sqrt(crx * crx + cry * cry + crz * crz) * 0.5;
      const samples = THREE.MathUtils.clamp(Math.ceil(area * invCellSq), 1, 32);

      for (let s = 0; s < samples; s++) {
        const u = hash01Int(Math.imul(t, 73856093) + Math.imul(s, 19349663));
        const v = hash01Int(Math.imul(t, 83492791) + Math.imul(s, 297121507));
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
        solid[(gz * dimY + gy) * dimX + gx] = 1;
      }
    }
  }

  return {
    cell,
    invCell,
    minX,
    minY,
    minZ,
    dimX,
    dimY,
    dimZ,
    solid,
    reach: THREE.MathUtils.clamp(diagonal * 0.05, 0.22, 1.35),
  };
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
  const { cell, invCell, minX, minY, minZ, dimX, dimY, dimZ, solid, reach } = grid;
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
  const uLen = Math.hypot(ux, uy, uz) || 1;
  ux /= uLen;
  uy /= uLen;
  uz /= uLen;
  // w = cross(normal, u)
  let wx = ny * uz - nz * uy;
  let wy = nz * ux - nx * uz;
  let wz = nx * uy - ny * ux;
  const wLen = Math.hypot(wx, wy, wz) || 1;
  wx /= wLen;
  wy /= wLen;
  wz /= wLen;

  const step = cell * 0.62;
  const tStart = cell * 1.6;
  let blocked = 0;

  for (let r = 0; r < RAY_COUNT; r++) {
    const rx = HEMI_X[r];
    const ry = HEMI_Y[r];
    const rz = HEMI_Z[r];
    const lutIdx =
      ((hash01Int(Math.imul(seed, 2654435761) + Math.imul(r, 2246822519)) * TRIG_LUT_SIZE) | 0) &
      TRIG_LUT_MASK;
    const cs = COS_LUT[lutIdx];
    const sn = SIN_LUT[lutIdx];
    const a = rx * cs - ry * sn;
    const b = rx * sn + ry * cs;
    let dx = ux * a + wx * b + nx * rz;
    let dy = uy * a + wy * b + ny * rz;
    let dz = uz * a + wz * b + nz * rz;
    const dLen = Math.hypot(dx, dy, dz) || 1;
    dx /= dLen;
    dy /= dLen;
    dz /= dLen;

    for (let t = tStart; t <= reach; t += step) {
      const fx = (px + dx * t - minX) * invCell + 0.5;
      const fy = (py + dy * t - minY) * invCell + 0.5;
      const fz = (pz + dz * t - minZ) * invCell + 0.5;
      if (fx < 0 || fy < 0 || fz < 0) break;
      const gx = fx | 0;
      const gy = fy | 0;
      const gz = fz | 0;
      if (gx >= dimX || gy >= dimY || gz >= dimZ) break;
      if (solid[(gz * dimY + gy) * dimX + gx]) {
        // Weight closer contacts more heavily so tight seams and eaves stay crisp
        // while distant overhangs produce softer broad occlusion.
        blocked += 1 - 0.45 * (t / reach);
        break;
      }
    }
  }

  return 1 - 0.72 * (blocked / RAY_COUNT);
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

export function bakeGroupSurfaces(
  root: THREE.Object3D,
  options: SurfaceBakeOptions = {}
): SurfaceBakeReport {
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

  for (let m = 0; m < targets.length; m++) {
    const mesh = targets[m];
    const sourceGeometry = mesh.geometry;
    let geometry = sourceGeometry;
    // Never mutate shared static asset geometries across landmarks in-place;
    // unique per-diorama or single-use geometries bake directly once.
    if (geometry.userData.sharedResource) {
      geometry = geometry.clone();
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
  }

  report.cavityMs = nowFn() - cavityStart;

  const occlusionStart = nowFn();
  const grid = targets.length > 0 ? rasterize(targets) : null;
  if (grid) {
    let seed = 1;
    for (let m = 0; m < targets.length; m++) {
      const mesh = targets[m];
      const geometry = mesh.geometry;
      // Proximity occlusion is world-space: apply only to single-user geometries
      // so one pillar's shadow does not darken 40 identical pillars elsewhere.
      if (geometry.userData.surfaceBaked || (geoCounts.get(geometry) ?? 0) > 1) continue;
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
      for (let i = 0; i < vCount; i++) {
        const px = position.getX(i),
          py = position.getY(i),
          pz = position.getZ(i);
        const wx = m0 * px + m4 * py + m8 * pz + m12;
        const wy = m1 * px + m5 * py + m9 * pz + m13;
        const wz = m2 * px + m6 * py + m10 * pz + m14;

        const lnx = normalAttribute.getX(i),
          lny = normalAttribute.getY(i),
          lnz = normalAttribute.getZ(i);
        let wnx = n0 * lnx + n3 * lny + n6 * lnz;
        let wny = n1 * lnx + n4 * lny + n7 * lnz;
        let wnz = n2 * lnx + n5 * lny + n8 * lnz;
        const nLen = Math.hypot(wnx, wny, wnz) || 1;
        wnx /= nLen;
        wny /= nLen;
        wnz /= nLen;

        const shade = occlusionAtScalar(grid, wx, wy, wz, wnx, wny, wnz, ++seed);
        // Subtle vertical sky/ground bounce lift plus cool sky-fill tint in deep
        // crevices keep baked shadows sculptural on mobile GPUs without N8AO.
        const skyLift = 1 + wny * 0.05;
        const cool = shade < 0.88 ? Math.min(0.08, (0.88 - shade) * 0.16) : 0;
        const i3 = i * 3;
        data[i3] = bounded(data[i3] * shade * skyLift * (1 - cool * 0.6));
        data[i3 + 1] = bounded(data[i3 + 1] * shade * skyLift * (1 - cool * 0.18));
        data[i3 + 2] = bounded(data[i3 + 2] * shade * skyLift * (1 + cool * 0.55));
      }
      colour.needsUpdate = true;
    }

    if (instancedTargets.length > 0) {
      report.meshes += bakeInstancedAO(instancedTargets, grid);
    }
  }
  report.occlusionMs = nowFn() - occlusionStart;

  for (let m = 0; m < targets.length; m++) targets[m].geometry.userData.surfaceBaked = true;
  report.ms = nowFn() - started;
  return report;
}
