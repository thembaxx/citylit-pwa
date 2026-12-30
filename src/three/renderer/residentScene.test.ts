import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ResidentScene, advanceUploads } from './residentScene.ts';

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
  const vehicle = new THREE.Group();
  vehicle.userData.isVehicle = true;
  const body = new THREE.Mesh();
  vehicle.add(body);
  group.add(vehicle);
  const traffic = staging.stage(
    {
      ...renderer,
      render(scene: THREE.Scene) {
        assert.deepEqual(scene.children, [light, body]);
        assert.equal(body.parent, vehicle);
      },
    } as unknown as THREE.WebGLRenderer,
    world,
    camera,
    group,
    true
  );
  assert.deepEqual(traffic.next(), { done: true, value: 1 });
  staging.dispose();
});

test('uploads yield at either budget and resume from the next mesh batch', () => {
  let count = 0;
  function* batches() {
    while (count < 8) {
      count++;
      yield;
    }
    return 64;
  }
  const draws = batches();
  let clock = 0;
  assert.equal(
    advanceUploads(draws, () => (clock += 4)),
    null
  );
  assert.equal(count, 1);
  assert.equal(
    advanceUploads(draws, () => 0),
    null
  );
  assert.equal(count, 7);
  assert.equal(
    advanceUploads(draws, () => 0),
    64
  );
});
