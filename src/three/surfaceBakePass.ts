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

function bounded(value: number): number {
  return value < 0.25 ? 0.25 : value > 1.35 ? 1.35 : value;
}

function occludedMaterial(material: THREE.Material): THREE.Material {
  const cached = bakedClones.get(material);
  if (cached) return cached;
  const clone = material.clone();
  clone.userData = { ...material.userData, surfaceBakeClone: true };
  (clone as THREE.MeshStandardMaterial).vertexColors = true;
  applyMicroDetail(clone);
  bakedClones.set(material, clone);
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

/* Cosine-weighted hemisphere directions in a +Z frame. */
const HEMISPHERE: THREE.Vector3[] = (() => {
  const rays: THREE.Vector3[] = [];
  const count = 10;
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i++) {
    const z = (i + 0.5) / count;
    const radius = Math.sqrt(1 - z * z);
    const angle = golden * i;
    rays.push(new THREE.Vector3(Math.cos(angle) * radius, Math.sin(angle) * radius, z));
  }
  return rays;
})();

/** Deterministic per-vertex jitter so marching rays never band. */
function hash01(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

interface OcclusionGrid {
  cell: number;
  min: THREE.Vector3;
  dims: THREE.Vector3;
  solid: Uint8Array;
  reach: number;
}

function rasterize(meshes: THREE.Mesh[]): OcclusionGrid | null {
  const box = new THREE.Box3();
  for (const mesh of meshes) box.expandByObject(mesh);
  if (box.isEmpty()) return null;

  const size = box.getSize(new THREE.Vector3());
  const diagonal = size.length();
  const cell = THREE.MathUtils.clamp(diagonal / 190, 0.04, 0.24);
  const dims = new THREE.Vector3(
    Math.ceil(size.x / cell) + 3,
    Math.ceil(size.y / cell) + 3,
    Math.ceil(size.z / cell) + 3
  );
  const min = box.min.clone().addScaledVector(size.clone().normalize(), -cell);
  const solid = new Uint8Array(dims.x * dims.y * dims.z);
  const index = (x: number, y: number, z: number) => (z * dims.y + y) * dims.x + x;

  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const sample = new THREE.Vector3();

  for (const mesh of meshes) {
    const geometry = mesh.geometry;
    const position = geometry.attributes.position;
    const positionIndex = geometry.index;
    const count = positionIndex ? positionIndex.count : position.count;
    mesh.updateMatrixWorld();
    for (let t = 0; t + 2 < count; t += 3) {
      const ia = positionIndex ? positionIndex.getX(t) : t;
      const ib = positionIndex ? positionIndex.getX(t + 1) : t + 1;
      const ic = positionIndex ? positionIndex.getX(t + 2) : t + 2;
      a.fromBufferAttribute(position, ia).applyMatrix4(mesh.matrixWorld);
      b.fromBufferAttribute(position, ib).applyMatrix4(mesh.matrixWorld);
      c.fromBufferAttribute(position, ic).applyMatrix4(mesh.matrixWorld);
      const area = b.clone().sub(a).cross(c.clone().sub(a)).length() * 0.5;
      const samples = THREE.MathUtils.clamp(Math.ceil(area / (cell * cell)), 1, 48);
      for (let s = 0; s < samples; s++) {
        const u = hash01(t * 13.17 + s * 3.71);
        const v = hash01(t * 7.31 + s * 11.9);
        const r1 = Math.sqrt(u);
        const wa = 1 - r1;
        const wb = r1 * (1 - v);
        const wc = r1 * v;
        sample.set(
          a.x * wa + b.x * wb + c.x * wc,
          a.y * wa + b.y * wb + c.y * wc,
          a.z * wa + b.z * wb + c.z * wc
        );
        const gx = Math.round((sample.x - min.x) / cell);
        const gy = Math.round((sample.y - min.y) / cell);
        const gz = Math.round((sample.z - min.z) / cell);
        if (gx < 0 || gy < 0 || gz < 0 || gx >= dims.x || gy >= dims.y || gz >= dims.z) continue;
        solid[index(gx, gy, gz)] = 1;
      }
    }
  }

  return {
    cell,
    min,
    dims,
    solid,
    reach: THREE.MathUtils.clamp(diagonal * 0.05, 0.22, 1.35),
  };
}

function occlusionAt(
  grid: OcclusionGrid,
  point: THREE.Vector3,
  normal: THREE.Vector3,
  seed: number
): number {
  const { cell, min, dims, solid, reach } = grid;
  const tangent =
    Math.abs(normal.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  const u = new THREE.Vector3().crossVectors(tangent, normal).normalize();
  const w = new THREE.Vector3().crossVectors(normal, u).normalize();
  const direction = new THREE.Vector3();
  const probe = new THREE.Vector3();
  const step = cell * 0.62;
  let blocked = 0;

  for (let r = 0; r < HEMISPHERE.length; r++) {
    const ray = HEMISPHERE[r];
    const spin = hash01(seed + r) * Math.PI * 2;
    const cs = Math.cos(spin);
    const sn = Math.sin(spin);
    direction
      .copy(u)
      .multiplyScalar(ray.x * cs - ray.y * sn)
      .addScaledVector(w, ray.x * sn + ray.y * cs)
      .addScaledVector(normal, ray.z)
      .normalize();
    for (let t = cell * 1.6; t <= reach; t += step) {
      probe.copy(point).addScaledVector(direction, t);
      const gx = Math.round((probe.x - min.x) / cell);
      const gy = Math.round((probe.y - min.y) / cell);
      const gz = Math.round((probe.z - min.z) / cell);
      if (gx < 0 || gy < 0 || gz < 0 || gx >= dims.x || gy >= dims.y || gz >= dims.z) break;
      if (solid[(gz * dims.y + gy) * dims.x + gx]) {
        blocked++;
        break;
      }
    }
  }

  return 1 - 0.66 * (blocked / HEMISPHERE.length);
}

export function bakeGroupSurfaces(
  root: THREE.Object3D,
  options: SurfaceBakeOptions = {}
): SurfaceBakeReport {
  if (!readFlag('bake')) return { meshes: 0, vertices: 0, ms: 0, cavityMs: 0, occlusionMs: 0 };
  const started = typeof performance !== 'undefined' ? performance.now() : 0;
  const report: SurfaceBakeReport = {
    meshes: 0,
    vertices: 0,
    ms: 0,
    cavityMs: 0,
    occlusionMs: 0,
  };

  root.updateMatrixWorld(true);

  const targets: THREE.Mesh[] = [];
  root.traverse((child) => {
    if (!(child as THREE.Mesh).isMesh) return;
    if ((child as THREE.InstancedMesh).isInstancedMesh) return;
    const mesh = child as THREE.Mesh;
    if (canBake(mesh)) targets.push(mesh);
  });
  if (targets.length === 0) {
    report.ms = (typeof performance !== 'undefined' ? performance.now() : 0) - started;
    return report;
  }

  const cavityStart = typeof performance !== 'undefined' ? performance.now() : 0;

  for (const mesh of targets) {
    const geometry = mesh.geometry;
    const positions = geometry.attributes.position.array as ArrayLike<number>;
    const normals = geometry.attributes.normal.array as ArrayLike<number>;
    const index = geometry.index ? (geometry.index.array as ArrayLike<number>) : null;
    const field = bakeSurface({ positions, normals, indices: index }, options);
    const count = field.length;
    if (count === 0) continue;

    let colour = geometry.getAttribute('color') as THREE.BufferAttribute | undefined;
    if (!colour || colour.array.length < count * 3) {
      const white = new Float32Array(count * 3).fill(1);
      if (colour) white.set(Array.from(colour.array as ArrayLike<number>).slice(0, white.length));
      colour = new THREE.BufferAttribute(white, 3);
      geometry.setAttribute('color', colour);
    }

    const data = colour.array as Float32Array;
    for (let i = 0; i < count; i++) {
      const shade = field[i];
      data[i * 3] = bounded(data[i * 3] * shade);
      data[i * 3 + 1] = bounded(data[i * 3 + 1] * shade);
      data[i * 3 + 2] = bounded(data[i * 3 + 2] * shade);
    }
    colour.needsUpdate = true;
    mesh.material = occludedMaterial(mesh.material as THREE.Material);
    report.meshes++;
    report.vertices += count;
  }

  report.cavityMs = (typeof performance !== 'undefined' ? performance.now() : 0) - cavityStart;

  const occlusionStart = typeof performance !== 'undefined' ? performance.now() : 0;
  const grid = rasterize(targets);
  if (grid) {
    const world = new THREE.Vector3();
    const normal = new THREE.Vector3();
    const normalMatrix = new THREE.Matrix3();
    let seed = 1;
    for (const mesh of targets) {
      const geometry = mesh.geometry;
      if (!geometry.userData.surfaceBaked) continue;
      const colour = geometry.getAttribute('color') as THREE.BufferAttribute | undefined;
      if (!colour) continue;
      const position = geometry.attributes.position;
      const normalAttribute = geometry.attributes.normal;
      normalMatrix.getNormalMatrix(mesh.matrixWorld);
      const data = colour.array as Float32Array;
      for (let i = 0; i < position.count; i++) {
        world.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
        normal.fromBufferAttribute(normalAttribute, i).applyMatrix3(normalMatrix).normalize();
        const shade = occlusionAt(grid, world, normal, ++seed);
        data[i * 3] = bounded(data[i * 3] * shade);
        data[i * 3 + 1] = bounded(data[i * 3 + 1] * shade);
        data[i * 3 + 2] = bounded(data[i * 3 + 2] * shade);
      }
      colour.needsUpdate = true;
    }
  }
  report.occlusionMs =
    (typeof performance !== 'undefined' ? performance.now() : 0) - occlusionStart;

  for (const mesh of targets) mesh.geometry.userData.surfaceBaked = true;
  report.ms = (typeof performance !== 'undefined' ? performance.now() : 0) - started;
  return report;
}
