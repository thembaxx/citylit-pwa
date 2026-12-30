import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { stagedBuilder } from './buildSteps.ts';

test('sliced and immediate builders preserve order and isolate interleaved groups', () => {
  const build = stagedBuilder(function* () {
    const group = new THREE.Group();
    for (let i = 0; i < 5; i++) {
      const obj = new THREE.Object3D();
      obj.position.x = i;
      group.add(obj);
      yield;
    }
    return group;
  });
  const steps = build.steps!();
  assert.equal(steps.next().done, false);
  const sync = build();
  let step;
  do {
    step = steps.next();
  } while (!step.done);
  const group = step.value;
  assert.notEqual(group, sync);
  assert.deepEqual(
    group.children.map((c) => c.position.x),
    sync.children.map((c) => c.position.x)
  );
  assert.equal(group.children.length, 5);
});
