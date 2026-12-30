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
