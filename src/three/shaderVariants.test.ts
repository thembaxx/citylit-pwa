import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ShaderVariants } from './shaderVariants.ts';

test('compile once per material and geometry variant without reparenting live meshes', () => {
  const root = new THREE.Group(),
    geo = new THREE.BoxGeometry(),
    mat = new THREE.MeshStandardMaterial();
  const a = new THREE.Mesh(geo, mat),
    b = new THREE.Mesh(geo, mat),
    inst = new THREE.InstancedMesh(geo, mat, 2);
  root.add(a, inst);
  a.add(b);
  const cache = new ShaderVariants();
  const collect = () => {
    const items: THREE.Object3D[] = [];
    cache.collect(root)?.traverse((o) => items.push(o));
    return items;
  };
  assert.deepEqual(collect(), [a, inst]);
  assert.equal(b.parent, a);
  assert.deepEqual(collect(), []);
  inst.setColorAt(0, new THREE.Color());
  assert.deepEqual(collect(), [inst]);
  mat.needsUpdate = true;
  assert.deepEqual(collect(), [a, inst]);
});
