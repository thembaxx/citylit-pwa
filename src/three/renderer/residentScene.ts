import * as THREE from 'three';

// Linking a program does not initialize its VAOs, vertex buffers, textures or
// material uniforms. Issue real draws to a private linear target while a cached
// landmark is still off screen. Never change the live scene's parent graph.
export class ResidentScene {
  private readonly view = new THREE.Scene();
  private readonly target = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    depthBuffer: false,
  });

  constructor() {
    this.view.matrixWorldAutoUpdate = false;
    this.view.background = null;
  }

  *stage(
    renderer: THREE.WebGLRenderer,
    world: THREE.Scene,
    camera: THREE.Camera,
    group: THREE.Group,
    vehiclesOnly = false
  ): Generator<void, number> {
    const meshes: THREE.Mesh[] = [];
    group.updateMatrixWorld(true);
    group.traverseVisible((obj) => {
      if (
        !(obj instanceof THREE.Mesh) ||
        obj.children.length ||
        obj instanceof THREE.SkinnedMesh ||
        obj instanceof THREE.BatchedMesh ||
        Array.isArray(obj.material) ||
        !obj.material.visible ||
        (obj.material as THREE.MeshPhysicalMaterial).transmission > 0 ||
        obj.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender ||
        obj.onAfterRender !== THREE.Object3D.prototype.onAfterRender
      )
        return;
      if (vehiclesOnly) {
        let owner: THREE.Object3D | null = obj;
        while (owner && owner !== group && !owner.userData.isVehicle) owner = owner.parent;
        if (!owner || owner === group) return;
      }
      meshes.push(obj);
    });
    let cursor = 0;
    while (cursor < meshes.length) {
      const view = this.view;
      view.fog = world.fog;
      view.environment = world.environment;
      view.environmentIntensity = world.environmentIntensity;
      view.environmentRotation.copy(world.environmentRotation);
      world.traverseVisible((obj) => {
        if (obj instanceof THREE.Light && !obj.children.length) view.children.push(obj);
      });
      const first = cursor;
      while (cursor < meshes.length && cursor - first < 8) view.children.push(meshes[cursor++]);
      const previous = renderer.getRenderTarget(),
        shadows = renderer.shadowMap;
      const auto = shadows.autoUpdate,
        dirty = shadows.needsUpdate;
      const cull = meshes.slice(first, cursor).map((obj) => obj.frustumCulled);
      try {
        for (let i = first; i < cursor; i++) meshes[i].frustumCulled = false;
        shadows.autoUpdate = false;
        shadows.needsUpdate = false;
        renderer.setRenderTarget(this.target);
        renderer.render(view, camera);
      } finally {
        for (let i = first; i < cursor; i++) meshes[i].frustumCulled = cull[i - first];
        view.children.length = 0;
        shadows.autoUpdate = auto;
        shadows.needsUpdate = dirty;
        renderer.setRenderTarget(previous);
        const list = renderer.renderLists.get(view, 0);
        list.init();
        list.finish();
      }
      if (cursor < meshes.length) yield;
    }
    return cursor;
  }
  dispose() {
    this.target.dispose();
  }
}

// One batch contains at most eight meshes. Limit both the number of GPU
// submissions and elapsed CPU time, even on a very fast command queue.
export function advanceUploads(draws: Generator<void, number>, now = () => performance.now()) {
  const deadline = now() + 4;
  for (let i = 0; i < 6; i++) {
    const step = draws.next();
    if (step.done) return step.value;
    if (now() >= deadline) break;
  }
  return null;
}
