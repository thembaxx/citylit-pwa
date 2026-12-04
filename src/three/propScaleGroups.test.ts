import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
  applyPropScaleFactors,
  classifyPropScaleGroup,
  collectPropScaleTargets,
} from './propScaleGroups.ts';

function person(name = 'person'): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.25, 0.1));
  mesh.name = name;
  return mesh;
}

function car(scale = 0.8): THREE.Group {
  const root = new THREE.Group();
  root.name = 'vehicle:sedan';
  root.userData.isVehicle = true;
  root.scale.setScalar(scale);
  root.add(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.2, 1)));
  return root;
}

function tree(): THREE.LOD {
  const lod = new THREE.LOD();
  lod.addLevel(new THREE.Mesh(new THREE.BoxGeometry(0.3, 1, 0.3)), 0);
  return lod;
}

test('prop families are classified by the conventions the builders use', () => {
  assert.equal(classifyPropScaleGroup(person()), 'human');
  assert.equal(classifyPropScaleGroup(car()), 'vehicle');
  assert.equal(classifyPropScaleGroup(tree()), 'flora');
  const tagged = new THREE.Mesh();
  tagged.userData.propScaleGroup = 'flora';
  assert.equal(classifyPropScaleGroup(tagged), 'flora');
  assert.equal(classifyPropScaleGroup(new THREE.Mesh()), null);
});

test('calibration scales props in place and leaves scenery untouched', () => {
  const root = new THREE.Group();
  const figure = person();
  figure.position.set(1.5, 0.1, -0.5);
  const vehicle = car(0.8);
  vehicle.position.set(0.4, 0, 1.2);
  const scenery = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
  scenery.scale.setScalar(1.3);
  const foliage = tree();
  root.add(figure, vehicle, scenery, foliage);

  const targets = collectPropScaleTargets(root);
  assert.equal(targets.length, 3);
  assert.deepEqual(targets.map((target) => target.group).sort(), ['flora', 'human', 'vehicle']);

  // A nested vehicle body is not a second target: only the outer root scales.
  assert.ok(targets.every((target) => target.object.parent === root));

  applyPropScaleFactors(targets, { human: 1.5, vehicle: 0.5, flora: 1.2 });
  assert.equal(figure.scale.x, 1.5);
  assert.equal(vehicle.scale.x, 0.8 * 0.5);
  assert.equal(foliage.scale.x, 1.2);
  assert.equal(scenery.scale.x, 1.3);
  // Scaling in place keeps every prop where it was placed.
  assert.deepEqual(figure.position.toArray(), [1.5, 0.1, -0.5]);
  assert.deepEqual(vehicle.position.toArray(), [0.4, 0, 1.2]);

  applyPropScaleFactors(targets, { human: 1, vehicle: 1, flora: 1 });
  assert.equal(figure.scale.x, 1);
  assert.equal(vehicle.scale.x, 0.8);
  assert.equal(foliage.scale.x, 1);
});

test('a partially collected group can be re-collected without compounding', () => {
  const root = new THREE.Group();
  const figure = person();
  root.add(figure);
  collectPropScaleTargets(root);
  applyPropScaleFactors(collectPropScaleTargets(root), { human: 2, vehicle: 1, flora: 1 });
  assert.equal(figure.scale.x, 2);
  applyPropScaleFactors(collectPropScaleTargets(root), { human: 1, vehicle: 1, flora: 1 });
  assert.equal(figure.scale.x, 1);
});
