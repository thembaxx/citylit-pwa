import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { roundedTemplate } from './builders/roundedTemplate.ts';

test('rounded templates preserve welded topology, UV seams and normals across sizes', () => {
  for (const n of [1, 2, 3, 4, 8]) {
    for (const [w, h, d, r] of [
      [1, 2, 3, 0.04],
      [0.003, 0.15, 0.002, 0.0001],
      [7, 1.75, 0.1, 0.042],
    ]) {
      const ref = mergeVertices(
        new THREE.BufferGeometry().copy(new RoundedBoxGeometry(w, h, d, n, r)),
        1e-4
      );
      const result = roundedTemplate(w, h, d, n, r);
      roundedTemplate(2, 2, 2, n, 0.1);
      assert.deepEqual(result.index?.array, ref.index?.array);
      assert.deepEqual(result.groups, ref.groups);
      for (const key of ['position', 'normal', 'uv'])
        assert.deepEqual(result.attributes[key].array, ref.attributes[key].array);
    }
  }
});
