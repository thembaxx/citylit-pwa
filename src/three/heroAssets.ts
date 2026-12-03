import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

import { fitAssetToHeight, type AssetFit } from '../lib/assetFit.ts';

/**
 * Hero assets.
 *
 * Most landmarks stay fully procedural: they are cheap, deterministic and
 * always fit the stand. A handful of subjects sit close enough to camera that
 * hand-sculpted geometry is worth the download. Those come from the Blender
 * compiler in tools/blender and are dropped into public/assets/models as GLB.
 *
 * The procedural build is always the fallback, so a missing or slow asset can
 * never leave a landmark empty.
 */

export interface HeroAssetSpec {
  /** Site-relative URL of the GLB. */
  readonly url: string;
  /** World-space height the asset is fitted to, in metres. */
  readonly height: number;
  /** Yaw applied after fitting, in radians. */
  readonly yaw?: number;
  /** Optional forward offset, in metres, to recentre the asset. */
  readonly offsetX?: number;
  readonly offsetZ?: number;
}

/**
 * Registered hero assets. Empty by default: an asset only ships once it beats
 * the procedural build, so the pipeline is ready without guessing at quality.
 * To try one, add an entry and register the builder key in the engine.
 */
export const HERO_ASSETS: Readonly<Record<string, HeroAssetSpec>> = {};

export function heroAssetSpec(key: string): HeroAssetSpec | null {
  return Object.prototype.hasOwnProperty.call(HERO_ASSETS, key) ? HERO_ASSETS[key] : null;
}

export function heroAssetKeys(): readonly string[] {
  return Object.keys(HERO_ASSETS);
}

export interface HeroAsset {
  readonly key: string;
  readonly object: THREE.Group;
  readonly fit: AssetFit;
}

const cache = new Map<string, Promise<HeroAsset | null>>();

function prepare(object: THREE.Object3D): void {
  object.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const geometry = mesh.geometry;
    if (geometry && !geometry.attributes.normal) geometry.computeVertexNormals();
    // GLB materials arrive as MeshStandardMaterial; marking them keeps the
    // saturation lift off the authored vertex colours.
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const material of materials) {
      if (!material) continue;
      material.userData.naturalSurface = true;
      material.needsUpdate = true;
    }
  });
}

/** Load one hero asset, cached per key. Resolves null when the GLB is absent. */
export async function loadHeroAsset(key: string): Promise<HeroAsset | null> {
  const cached = cache.get(key);
  if (cached) return cached;
  const spec = heroAssetSpec(key);
  if (!spec) return null;

  const task = (async (): Promise<HeroAsset | null> => {
    try {
      const gltf = await new GLTFLoader().loadAsync(spec.url);
      const object = gltf.scene;
      prepare(object);
      const box = new THREE.Box3().setFromObject(object);
      const fit = fitAssetToHeight(box, spec.height);
      object.scale.setScalar(fit.scale);
      object.rotation.y = spec.yaw ?? 0;
      if (spec.offsetX || spec.offsetZ) {
        object.position.set(spec.offsetX ?? 0, 0, spec.offsetZ ?? 0);
      }
      return { key, object, fit };
    } catch (error) {
      console.warn(`[citylit] hero asset ${key} failed to load; keeping procedural build`, error);
      return null;
    }
  })();
  cache.set(key, task);
  return task;
}

/** Drop a loaded hero asset into a landmark group, replacing any placeholder. */
export function attachHeroAsset(group: THREE.Group, asset: HeroAsset): void {
  group.add(asset.object);
  group.userData.heroAsset = asset.key;
}

/** Warm the loader without caring about the result (called during idle). */
export function prewarmHeroAssets(): void {
  for (const key of heroAssetKeys()) void loadHeroAsset(key);
}