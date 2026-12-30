import * as THREE from 'three';

// The WebGL program for a plain mesh depends on its material and a handful
// of geometry flags. Keep a per-build record across the pre/post-batch walks.
export class ShaderVariants {
  private seen = new WeakMap<THREE.Material, { version: number; variants: Set<number> }>();
  collect(root: THREE.Object3D) {
    const list = new THREE.Group();
    // A flat view for WebGLRenderer.compile only. Do not reparent actual meshes,
    // or recurse into a representative's children a second time.
    const items: THREE.Object3D[] = [];
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if ((obj as THREE.Light).isLight) {
        items.push(obj);
        return;
      }
      if (!mesh.material) return;
      const mat = mesh.material;
      if (
        !mesh.isMesh ||
        Array.isArray(mat) ||
        (mesh as THREE.SkinnedMesh).isSkinnedMesh ||
        (mesh as THREE.BatchedMesh).isBatchedMesh ||
        mesh.morphTargetInfluences
      ) {
        items.push(mesh);
        return;
      }
      const inst = mesh as THREE.InstancedMesh;
      const attr = mesh.geometry.attributes;
      const variant =
        (inst.isInstancedMesh ? 1 : 0) |
        (inst.instanceColor ? 2 : 0) |
        (inst.morphTexture ? 4 : 0) |
        (attr.tangent ? 8 : 0) |
        (attr.color?.itemSize === 4 ? 16 : 0) |
        (attr.normal ? 32 : 0) |
        (attr.uv ? 64 : 0);
      let record = this.seen.get(mat);
      if (!record || record.version !== mat.version) {
        record = { version: mat.version, variants: new Set<number>() };
        this.seen.set(mat, record);
      }
      if (record.variants.has(variant)) return;
      record.variants.add(variant);
      items.push(mesh);
    });
    if (!items.length) return null;
    list.traverse = (visit) => {
      for (const item of items) visit(item);
    };
    list.traverseVisible = (visit) => root.traverseVisible(visit);
    return list;
  }
}
