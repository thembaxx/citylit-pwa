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

function tryDisposeOwnedTexture(
  tex: unknown,
  seenTextures: Set<THREE.Texture>,
  stats: DisposeStats
): void {
  if (!tex || typeof tex !== 'object' || !(tex instanceof THREE.Texture)) return;
  if (seenTextures.has(tex)) return;
  if (tex.userData?.sharedResource) return;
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
 * Objects flagged with `userData.sharedResource = true` are preserved, and
 * duplicate references within the subtree are disposed at most once.
 */
export function disposeObjectResources(root: THREE.Object3D): DisposeStats {
  const stats: DisposeStats = {
    geometries: 0,
    materials: 0,
    textures: 0,
    instancedMeshes: 0,
    customHandles: 0,
  };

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
  if (trimGeo && !trimGeo.userData?.sharedResource && !seenGeos.has(trimGeo)) {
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
    if (geo && !geo.userData?.sharedResource && !seenGeos.has(geo)) {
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
      if (!mat || mat.userData?.sharedResource || seenMats.has(mat)) continue;
      seenMats.add(mat);
      const record = mat as unknown as Record<string, unknown>;
      for (let t = 0; t < TEXTURE_SLOTS.length; t++) {
        tryDisposeOwnedTexture(record[TEXTURE_SLOTS[t]], seenTextures, stats);
      }
      mat.dispose();
      stats.materials += 1;
    }
  });

  return stats;
}
