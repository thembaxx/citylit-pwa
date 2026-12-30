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
  const queues = [new THREE.Scene(), new THREE.Scene()];
  for (const queue of queues) queue.matrixWorldAutoUpdate = false;
  const drawn = new Set<THREE.Object3D>();
  const branches = new Map<THREE.Object3D, THREE.Object3D[]>();
  const leaf: THREE.Object3D[] = [];
  const ordered = [new Map<number, THREE.Group>(), new Map<number, THREE.Group>()];
  function enqueue(index: number, obj: THREE.Object3D, order: number) {
    const queue = queues[index];
    if (order === 0) {
      queue.children.push(obj);
      return;
    }
    let group = ordered[index].get(order);
    if (!group) {
      group = new THREE.Group();
      group.renderOrder = order;
      ordered[index].set(order, group);
    }
    if (!group.children.length) queue.children.push(group);
    group.children.push(obj);
  }
  // Build two compact views from the objects that survived the beauty pass.
  // No cloning or reparenting. The beauty pass already populated matrixWorld.
  function collect(obj: THREE.Object3D, allowed: number, order: number): void {
    if (!obj.visible || !allowed) return;
    if ((obj as THREE.Group).isGroup) order = obj.renderOrder;
    const mat = (obj as THREE.Mesh).material as THREE.Material | undefined;
    if (mat) {
      const transparent = mat.transparent && !obj.userData.treatAsOpaque;
      allowed &=
        ((transparent && !mat.depthWrite) || obj.userData.cannotReceiveAO ? 1 : 0) |
        (transparent && mat.depthWrite ? 2 : 0);
    }
    if (allowed && ((mat && drawn.has(obj)) || (obj as THREE.Light).isLight)) {
      // Children have their own queue entries. Prevent recursive submission
      // of these branches during replay, retaining parent and matrix identity.
      if (obj.children.length) branches.set(obj, obj.children);
      if (allowed & 1) enqueue(0, obj, order);
      if (allowed & 2) enqueue(1, obj, order);
      if (mat) {
        occupied |= allowed;
        const mask = (mat as THREE.ShaderMaterial).uniforms?.uCitylitAlphaOnly;
        if (mask) masks.push(mask);
      }
    }
    if (allowed) for (const child of obj.children) collect(child, allowed, order);
  }
  let occupied = 0;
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
    const list = renderer.renderLists?.get(scene, 0);
    if (
      !list ||
      !pass.configuration.autoRenderBeauty ||
      scene.matrixWorldAutoUpdate ||
      scene.overrideMaterial ||
      renderer.xr?.isPresenting
    )
      return original.call(pass, renderer);
    const alpha = renderer.getClearAlpha(),
      autoClear = renderer.autoClear;
    renderer.getClearColor(clear);
    occupied = 0;
    let replay = false;
    try {
      for (const batch of [list.opaque, list.transmissive, list.transparent]) {
        if (batch) for (const item of batch) drawn.add(item.object);
      }
      collect(scene, 3, 0);
      replay = true;
      for (const obj of branches.keys()) obj.children = leaf;
      for (const mask of masks) mask.value = true;
      renderingMask.value = true;

      // Each layer is explicitly cleared once. The depth copy writes transparent black.
      renderer.autoClear = false;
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
        const queue = queues[layer - 1];
        queue.fog = scene.fog;
        queue.environment = scene.environment;
        queue.environmentIntensity = scene.environmentIntensity;
        queue.environmentRotation.copy(scene.environmentRotation);
        renderer.render(queue, camera);
      }
    } finally {
      renderingMask.value = false;
      if (replay) for (const [obj, children] of branches) obj.children = children;
      branches.clear();
      for (const groups of ordered) for (const group of groups.values()) group.children.length = 0;
      drawn.clear();
      for (const queue of queues) queue.children.length = 0;
      for (const mask of masks) mask.value = false;
      masks.length = 0;
      if (replay) {
        renderer.setClearColor(clear, alpha);
        renderer.autoClear = autoClear;
      }
    }
  };
}
