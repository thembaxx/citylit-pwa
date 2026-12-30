import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { groundHits, nearestGroundY } from './groundRaycast.ts';

test('ground probes preserve sorted faces across transformed indexed and unindexed surfaces', () => {
  const plane = new THREE.PlaneGeometry(10, 10, 41, 41).rotateX(-Math.PI / 2);
  const deck = new THREE.Mesh(plane);
  const river = new THREE.Mesh(plane.toNonIndexed());
  deck.position.y = 2;
  deck.rotation.y = 0.38;
  deck.scale.set(1.2, 1, 0.8);
  deck.updateMatrixWorld();
  const targets = [river, deck];
  const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
  const compare = () => {
    const expected = ray.intersectObjects(targets, false);
    assert.deepEqual(groundHits(ray, targets), expected);
    const height = nearestGroundY(ray, targets);
    if (expected.length)
      assert.ok(height !== null && Math.abs(height - expected[0].point.y) < 1e-10);
    else assert.equal(height, null);
    for (const obj of targets)
      assert.deepEqual(obj.geometry.drawRange, { start: 0, count: Infinity });
  };
  for (const x of [-5, -2.51, 0, 0.44, 4.9, 6]) {
    ray.ray.origin.set(x, 5, 0.31);
    compare();
  }
  plane.translate(0, 1, 0);
  ray.ray.origin.set(0.1, 5, 0.3);
  ray.far = 2.5;
  compare();
  assert.equal(groundHits(ray, targets).length, 1);
  plane.setDrawRange(0, 3);
  assert.deepEqual(groundHits(ray, targets), ray.intersectObjects(targets, false));
  assert.equal(plane.drawRange.count, 3);
});

test('dense ground skips distant triangles and leaves shared geometry intact', () => {
  const geo = new THREE.PlaneGeometry(20, 20, 100, 100);
  const mesh = new THREE.Mesh(geo);
  const ray = new THREE.Raycaster(new THREE.Vector3(0.01, 0.02, 4), new THREE.Vector3(0, 0, -1));
  const expected = ray.intersectObject(mesh);
  let reads = 0;
  const pos = geo.attributes.position;
  const readX = pos.getX.bind(pos);
  pos.getX = (i) => {
    reads++;
    return readX(i);
  };
  groundHits(ray, [mesh]);
  reads = 0;
  assert.deepEqual(groundHits(ray, [mesh]), expected);
  assert.ok(reads > 0 && reads < geo.index!.count / 4);
});
