import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ResidentScene } from './residentScene.ts';

test('staging submits small batches, skips custom draws and restores render state on failure', () => {
  const world = new THREE.Scene(),
    group = new THREE.Group(),
    camera = new THREE.PerspectiveCamera();
  const light = new THREE.DirectionalLight();
  world.add(light);
  const staging = new ResidentScene();
  for (let i = 0; i < 10; i++) group.add(new THREE.Mesh());
  group.children[0].onBeforeRender = () => {
    throw Error('custom');
  };
  let previous: unknown = null;
  const batches: number[] = [];
  const renderer = {
    shadowMap: { autoUpdate: true, needsUpdate: true },
    renderLists: { get: () => ({ init() {}, finish() {} }) },
    getRenderTarget: () => previous,
    setRenderTarget: (value: unknown) => {
      previous = value;
    },
    render(scene: THREE.Scene) {
      assert.equal(scene.children[0], light);
      assert.equal(scene.children[1].parent, group);
      assert.equal(scene.children[1].frustumCulled, false);
      assert.equal(this.shadowMap.needsUpdate, false);
      batches.push(scene.children.length - 1);
      if (batches.length === 2) throw Error('interrupted');
    },
  };
  const steps = staging.stage(renderer as unknown as THREE.WebGLRenderer, world, camera, group);
  assert.equal(steps.next().done, false);
  assert.equal(previous, null);
  assert.throws(() => steps.next(), /interrupted/);
  assert.deepEqual(batches, [8, 1]);
  assert.equal(previous, null);
  assert.equal(light.parent, world);
  assert.ok(group.children.every((o) => o.parent === group && o.frustumCulled));
  assert.deepEqual(renderer.shadowMap, { autoUpdate: true, needsUpdate: true });
  staging.dispose();
});
