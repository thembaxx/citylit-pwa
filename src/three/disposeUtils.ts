import { collectMaterialTextures } from './textureUpload.ts';
import * as THREE from 'three';
import type { QualityIndex } from '../types/citylit';

export interface LandmarkCachePolicyInput {
  readonly qualityIndex: QualityIndex;
  readonly isSoftwareGl: boolean;
  readonly isCompactViewport: boolean;
  readonly deviceMemoryGb?: number;
  readonly hardwareConcurrency?: number;
}

/**
 * Determine how many inactive landmarks to retain in the LRU pool.
 * Lower-end and low-memory mobile devices aggressively evict inactive dioramas
 * while desktop high-tier keeps up to 4 for instant switching.
 */
export function computeMaxLandmarkCacheSize(input: LandmarkCachePolicyInput): number {
  if (input.isSoftwareGl) return 0;
  const mem = input.deviceMemoryGb;
  const cores = input.hardwareConcurrency;
  if (mem !== undefined && mem > 0 && mem <= 2) return 0;
  if (input.qualityIndex >= 2) return 1;
  if (mem !== undefined && mem > 0 && mem <= 4) return 1;
  if (input.isCompactViewport && cores !== undefined && cores > 0 && cores <= 4) return 1;
  if (input.qualityIndex === 1) return 2;
  return 4;
}

// With one slot, alternating between both neighbors would evict and rebuild
// them indefinitely on idle frames. Prefer the forward neighbor.
export function choosePrewarmTarget(
  capacity: number,
  next: number,
  prev: number,
  cache: ReadonlyMap<number, unknown>
): number {
  if (capacity < 1) return -1;
  if (!cache.has(next)) return next;
  return capacity > 1 && !cache.has(prev) ? prev : -1;
}

export interface DisposeStats {
  geometries: number;
  materials: number;
  textures: number;
  instancedMeshes: number;
  customHandles: number;
}

const TEXTURE_SLOTS = [
  'map',
  'normalMap',
  'bumpMap',
  'roughnessMap',
  'metalnessMap',
  'emissiveMap',
  'aoMap',
  'alphaMap',
  'displacementMap',
  'lightMap',
  'envMap',
] as const;

export interface ProtectedResourceSet {
  readonly geometries: Set<THREE.BufferGeometry>;
  readonly materials: Set<THREE.Material>;
  readonly textures: Set<THREE.Texture>;
}

export interface DisposeObjectOptions {
  /** Resources still referenced by active or pinned scenes (never disposed). */
  readonly protectedResources?: ProtectedResourceSet;
}

/** Collect every geometry, material, and texture currently referenced by active/pinned roots. */
export function collectProtectedResources(
  roots: readonly (THREE.Object3D | null | undefined)[]
): ProtectedResourceSet {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();

  for (let r = 0; r < roots.length; r++) {
    const root = roots[r];
    if (!root) continue;
    const trimGeo = root.userData.plinthTrimGeo as THREE.BufferGeometry | undefined;
    if (trimGeo) geometries.add(trimGeo);
    root.traverse((obj) => {
      const renderable = obj as THREE.Mesh;
      if (
        !(obj instanceof THREE.InstancedMesh) &&
        !(obj instanceof THREE.Mesh) &&
        !(obj instanceof THREE.Points) &&
        !(obj instanceof THREE.Line) &&
        !(obj instanceof THREE.Sprite)
      ) {
        return;
      }
      if (renderable.geometry) geometries.add(renderable.geometry);
      const mats = Array.isArray(renderable.material) ? renderable.material : [renderable.material];
      for (let i = 0; i < mats.length; i++) {
        const mat = mats[i];
        if (!mat) continue;
        materials.add(mat);
        const record = mat as unknown as Record<string, unknown>;
        for (let t = 0; t < TEXTURE_SLOTS.length; t++) {
          const tex = record[TEXTURE_SLOTS[t]];
          if (tex && typeof tex === 'object' && tex instanceof THREE.Texture) {
            textures.add(tex);
          }
        }
      }
    });
  }

  return { geometries, materials, textures };
}

function tryDisposeOwnedTexture(
  tex: unknown,
  seenTextures: Set<THREE.Texture>,
  stats: DisposeStats,
  protectedTextures?: ReadonlySet<THREE.Texture>
): void {
  if (!tex || typeof tex !== 'object' || !(tex instanceof THREE.Texture)) return;
  if (seenTextures.has(tex)) return;
  if (tex.userData?.sharedResource) return;
  if (protectedTextures?.has(tex)) return;
  // Only dispose textures explicitly owned by this landmark group so module-level
  // procedural caches (bump/normal/roughness/particle textures) stay intact.
  if (!tex.userData?.ownedByGroup && !tex.userData?.disposable) return;
  seenTextures.add(tex);
  tex.dispose();
  stats.textures += 1;
}

function invokeDisposableHandle(value: unknown, stats: DisposeStats): boolean {
  if (
    value &&
    typeof value === 'object' &&
    'dispose' in value &&
    typeof (value as { dispose?: unknown }).dispose === 'function'
  ) {
    (value as { dispose: () => void }).dispose();
    stats.customHandles += 1;
    return true;
  }
  return false;
}

/**
 * Aggressively and safely release GPU geometries, InstancedMesh buffers,
 * materials, explicitly owned textures, custom plinth trim geometries, and
 * handle callbacks attached to a transient landmark subtree.
 *
 * Objects flagged with `userData.sharedResource = true` or present in
 * `options.protectedResources` are preserved, and duplicate references within
 * the subtree are disposed at most once.
 */
export function disposeObjectResources(
  root: THREE.Object3D,
  options?: DisposeObjectOptions
): DisposeStats {
  const stats: DisposeStats = {
    geometries: 0,
    materials: 0,
    textures: 0,
    instancedMeshes: 0,
    customHandles: 0,
  };
  const protectedRes = options?.protectedResources;

  if (invokeDisposableHandle(root.userData.coastalTideIndicator, stats)) {
    delete root.userData.coastalTideIndicator;
  }
  if (invokeDisposableHandle(root.userData.coastalSurfSpray, stats)) {
    delete root.userData.coastalSurfSpray;
  }
  if (typeof root.userData.dispose === 'function') {
    (root.userData.dispose as () => void)();
    delete root.userData.dispose;
    stats.customHandles += 1;
  }

  const seenGeos = new Set<THREE.BufferGeometry>();
  const seenMats = new Set<THREE.Material>();
  const seenTextures = new Set<THREE.Texture>();

  const trimGeo = root.userData.plinthTrimGeo as THREE.BufferGeometry | undefined;
  if (
    trimGeo &&
    !trimGeo.userData?.sharedResource &&
    !protectedRes?.geometries.has(trimGeo) &&
    !seenGeos.has(trimGeo)
  ) {
    seenGeos.add(trimGeo);
    trimGeo.dispose();
    stats.geometries += 1;
  }
  if (trimGeo) {
    delete root.userData.plinthTrimGeo;
  }

  root.traverse((obj) => {
    const isInstanced = obj instanceof THREE.InstancedMesh;
    const isRenderable =
      isInstanced ||
      obj instanceof THREE.Mesh ||
      obj instanceof THREE.Points ||
      obj instanceof THREE.Line ||
      obj instanceof THREE.Sprite;
    if (!isRenderable) return;

    const geo = obj.geometry;
    if (
      geo &&
      !geo.userData?.sharedResource &&
      !protectedRes?.geometries.has(geo) &&
      !seenGeos.has(geo)
    ) {
      seenGeos.add(geo);
      geo.dispose();
      stats.geometries += 1;
    }

    if (isInstanced) {
      // Frees instanceMatrix and instanceColor GPU buffers (separate from geometry).
      obj.dispose();
      stats.instancedMeshes += 1;
    }

    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (let i = 0; i < mats.length; i++) {
      const mat = mats[i];
      if (
        !mat ||
        mat.userData?.sharedResource ||
        protectedRes?.materials.has(mat) ||
        seenMats.has(mat)
      ) {
        continue;
      }
      seenMats.add(mat);
      const record = mat as unknown as Record<string, unknown>;
      for (let t = 0; t < TEXTURE_SLOTS.length; t++) {
        tryDisposeOwnedTexture(
          record[TEXTURE_SLOTS[t]],
          seenTextures,
          stats,
          protectedRes?.textures
        );
      }
      mat.dispose();
      stats.materials += 1;
    }
  });

  return stats;
}

// Estimate inactive WebGL allocations. Shared library assets outlive eviction.
export function estimateResidentBytes(root: THREE.Object3D): number {
  const seen = new Set<ArrayBufferLike>();
  let bytes = 0;
  function count(array: ArrayBufferView) {
    if (seen.has(array.buffer)) return;
    seen.add(array.buffer);
    bytes += array.buffer.byteLength;
  }
  root.traverse((node) => {
    if (node instanceof THREE.InstancedMesh) {
      count(node.instanceMatrix.array);
      if (node.instanceColor) count(node.instanceColor.array);
    }
    if (!(node instanceof THREE.Mesh || node instanceof THREE.Line || node instanceof THREE.Points))
      return;
    const geometry: THREE.BufferGeometry = node.geometry;
    if (geometry.userData.sharedResource) return;
    if (geometry.index) count(geometry.index.array);
    for (const attr of Object.values(geometry.attributes)) count(attr.array);
  });
  for (const texture of collectMaterialTextures(root)) {
    if (texture.userData.sharedResource) continue;
    const image = texture.image as { width?: number; height?: number } | null;
    if (image?.width && image.height)
      bytes += image.width * image.height * 4 * (texture.generateMipmaps ? 4 / 3 : 1);
  }
  return Math.ceil(bytes);
}
