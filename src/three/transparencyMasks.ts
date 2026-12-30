import * as THREE from 'three';
import type { N8AOPass } from 'n8ao';

export const renderingMask = { value: false };

// N8AO samples only alpha from both transparency targets and depth from
// the second. Keep both clears and depth copies even for an empty layer.
interface MaskPass extends N8AOPass {
  renderTransparency(renderer: THREE.WebGLRenderer): void;
  transparencyRenderTargetDWFalse: THREE.WebGLRenderTarget;
  transparencyRenderTargetDWTrue: THREE.WebGLRenderTarget;
  depthCopyPass: {
    material: { uniforms: Record<string, THREE.IUniform> };
    render(renderer: THREE.WebGLRenderer): void;
  };
}
export function installTransparencyMasks(ao: N8AOPass) {
  const pass = ao as MaskPass;
  const original = pass.renderTransparency;
  if (!original) return;
  const clear = new THREE.Color();
  const objects: THREE.Object3D[] = [];
  const layers: number[] = [];
  const masks: THREE.IUniform[] = [];
  pass.renderTransparency = function (renderer) {
    const uniforms = pass.depthCopyPass?.material?.uniforms;
    if (
      !uniforms?.depthTexture ||
      !uniforms.reverseDepthBuffer ||
      !pass.transparencyRenderTargetDWFalse ||
      !pass.transparencyRenderTargetDWTrue
    )
      return original.call(pass, renderer);
    const { scene, camera } = pass;
    const background = scene.background,
      alpha = renderer.getClearAlpha(),
      depth = renderer.autoClearDepth;
    renderer.getClearColor(clear);
    let occupied = 0;
    try {
      // Snapshot only visible nodes. No visibility changes until the walk ends,
      // so a transparent child of an opaque mesh keeps the usual parent gating.
      scene.traverseVisible((obj) => {
        const mat = (obj as THREE.Mesh).material as THREE.Material;
        if (!mat) return;
        const transparent = mat.transparent && !obj.userData.treatAsOpaque;
        const layer =
          ((transparent && !mat.depthWrite) || obj.userData.cannotReceiveAO ? 1 : 0) |
          (transparent && mat.depthWrite ? 2 : 0);
        objects.push(obj);
        layers.push(layer);
        occupied |= layer;
        const mask = (mat as THREE.ShaderMaterial).uniforms?.uCitylitAlphaOnly;
        if (layer && mask) {
          masks.push(mask);
          mask.value = true;
        }
      });
      renderingMask.value = true;
      scene.background = null;
      renderer.autoClearDepth = false;
      renderer.setClearColor(0, 0);
      uniforms.depthTexture.value = pass.beautyRenderTarget.depthTexture;
      uniforms.reverseDepthBuffer.value = pass.configuration.depthBufferType === 3;
      for (const layer of [1, 2]) {
        renderer.setRenderTarget(
          layer === 1 ? pass.transparencyRenderTargetDWFalse : pass.transparencyRenderTargetDWTrue
        );
        renderer.clear(true, true, true);
        pass.depthCopyPass.render(renderer);
        if (!(occupied & layer)) continue;
        for (let i = 0; i < objects.length; i++) objects[i].visible = !!(layers[i] & layer);
        renderer.render(scene, camera);
      }
    } finally {
      renderingMask.value = false;
      for (const obj of objects) obj.visible = true;
      for (const mask of masks) mask.value = false;
      objects.length = layers.length = masks.length = 0;
      renderer.setClearColor(clear, alpha);
      scene.background = background;
      renderer.autoClearDepth = depth;
    }
  };
}
