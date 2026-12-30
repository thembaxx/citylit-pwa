import * as THREE from 'three';

const MATERIAL_TEXTURE_KEYS = [
  'map',
  'lightMap',
  'aoMap',
  'emissiveMap',
  'bumpMap',
  'normalMap',
  'displacementMap',
  'roughnessMap',
  'metalnessMap',
  'alphaMap',
  'envMap',
  'specularMap',
  'clearcoatMap',
  'clearcoatNormalMap',
  'clearcoatRoughnessMap',
  'iridescenceMap',
  'iridescenceThicknessMap',
  'sheenColorMap',
  'sheenRoughnessMap',
  'transmissionMap',
  'thicknessMap',
  'specularColorMap',
  'specularIntensityMap',
  'anisotropyMap',
  'gradientMap',
  'matcap',
] as const;

/** Collect unique, uploadable textures referenced by a scene-graph subtree. */
export function collectMaterialTextures(root: THREE.Object3D): THREE.Texture[] {
  const seen = new Set<THREE.Texture>();
  const out: THREE.Texture[] = [];
  const add = (value: unknown): void => {
    if (!value || !(value as THREE.Texture).isTexture) return;
    const texture = value as THREE.Texture;
    if (texture.isRenderTargetTexture || !texture.image || seen.has(texture)) return;
    seen.add(texture);
    out.push(texture);
  };
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!(mesh as { isMesh?: boolean }).isMesh || !mesh.material) return;
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const material of materials) {
      if (!material) continue;
      const record = material as unknown as Record<string, unknown>;
      for (const key of MATERIAL_TEXTURE_KEYS) add(record[key]);
      const uniforms = (material as THREE.ShaderMaterial).uniforms;
      if (uniforms && typeof uniforms === 'object') {
        for (const uniform of Object.values(uniforms)) add(uniform?.value);
      }
    }
  });
  return out;
}

const initializedByRenderer = new WeakMap<object, WeakSet<THREE.Texture>>();

function getInitializedSet(renderer: object): WeakSet<THREE.Texture> {
  let set = initializedByRenderer.get(renderer);
  if (!set) {
    set = new WeakSet<THREE.Texture>();
    initializedByRenderer.set(renderer, set);
  }
  return set;
}

/** Return unique textures on `root` that have not yet been uploaded to `renderer`. */
export function collectUninitializedTextures(
  root: THREE.Object3D,
  renderer: object
): THREE.Texture[] {
  const initialized = getInitializedSet(renderer);
  return collectMaterialTextures(root).filter((texture) => !initialized.has(texture));
}

export function markTextureInitialized(renderer: object, texture: THREE.Texture): void {
  getInitializedSet(renderer).add(texture);
}

export interface FrameTextureUploadOptions {
  readonly signal?: AbortSignal;
  readonly batchBudgetMs?: () => number;
  readonly isAborted?: () => boolean;
  readonly scheduleFrame?: (cb: () => void) => void;
  readonly onTextureUploaded?: (texture: THREE.Texture) => void;
}

/**
 * Upload uninitialized textures via `renderer.initTexture(texture)` spread across
 * consecutive frames. Default to one texture unless the caller supplies a budget.
 */
export async function uploadUninitializedTexturesPerFrame(
  textures: readonly THREE.Texture[],
  renderer: { initTexture(texture: THREE.Texture): void },
  options: FrameTextureUploadOptions = {}
): Promise<number> {
  const initialized = getInitializedSet(renderer);
  const queue = textures.filter((tex) => !initialized.has(tex));
  if (queue.length === 0) return 0;

  const scheduleFrame =
    options.scheduleFrame ??
    ((cb: () => void) => {
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(() => cb());
      } else {
        setTimeout(cb, 0);
      }
    });

  let batchStart = performance.now();
  let uploaded = 0;
  for (let i = 0; i < queue.length; i++) {
    if (options.signal?.aborted || options.isAborted?.()) break;
    const texture = queue[i];
    if (!initialized.has(texture)) {
      try {
        renderer.initTexture(texture);
        initialized.add(texture);
        uploaded++;
        options.onTextureUploaded?.(texture);
      } catch {
        // Leave unmarked so a later visible draw can retry uploading.
      }
    }
    if (
      i + 1 < queue.length &&
      performance.now() - batchStart >= (options.batchBudgetMs?.() ?? 0)
    ) {
      await new Promise<void>((resolve) => {
        if (options.signal?.aborted || options.isAborted?.()) {
          resolve();
          return;
        }
        scheduleFrame(resolve);
      });
      batchStart = performance.now();
    }
  }
  return uploaded;
}
