import assert from 'node:assert/strict';
import test from 'node:test';
import { Matrix4 } from 'three';
import {
  computeTerrainContactLift,
  createTerrainHeightSampler,
  createTriangulatedTerrainSampler,
} from './terrainHeight.ts';

test('terrain sampler preserves valid heights and clamps to the shared floor', () => {
  const heightAt = createTerrainHeightSampler((x, z) => x - z, -0.2, 0.08);
  assert.equal(heightAt(1, 0), 1);
  assert.ok(Math.abs(heightAt(-1, 0) + 0.12) < 1e-12);
  assert.equal(heightAt(0, 0), 0);
});

test('terrain sampler replaces invalid heights and coordinates with the floor', () => {
  const floor = createTerrainHeightSampler(() => Number.NaN, 0.3, 0.08);
  assert.equal(floor(0, 0), 0.38);
  assert.equal(floor(Number.NaN, 0), 0.38);
  assert.equal(floor(0, Number.POSITIVE_INFINITY), 0.38);

  const invalidSettings = createTerrainHeightSampler(() => Number.NEGATIVE_INFINITY, 0, Number.NaN);
  assert.equal(invalidSettings(0, 0), 0);

  const invalidBaseline = createTerrainHeightSampler(() => Number.NaN, Number.NaN);
  assert.equal(invalidBaseline(0, 0), 0.08);
});

test('triangulated terrain sampler matches the mesh triangles between grid vertices', () => {
  const heightAt = (x: number, z: number) => {
    if (x < 0 && z < 0) return 0;
    if (x >= 0 && z < 0) return 2;
    if (x < 0 && z >= 0) return 4;
    return 10;
  };
  const sample = createTriangulatedTerrainSampler(heightAt, {
    halfExtent: 1,
    segments: 1,
    baseY: -10,
    clearance: 0,
  });

  assert.equal(sample(-0.5, -0.5), 1.5);
  assert.equal(sample(0.5, 0.5), 6.5);
  assert.equal(sample(0, 0), 3);

  const firstTriangleNormal = sample.normalAt(-0.5, -0.5);
  assert.ok(Math.abs(firstTriangleNormal.x + 1 / Math.sqrt(6)) < 1e-12);
  assert.ok(Math.abs(firstTriangleNormal.y - 1 / Math.sqrt(6)) < 1e-12);
  assert.ok(Math.abs(firstTriangleNormal.z + 2 / Math.sqrt(6)) < 1e-12);

  const secondTriangleNormal = sample.normalAt(0.5, 0.5);
  assert.ok(Math.abs(secondTriangleNormal.x + 3 / Math.sqrt(26)) < 1e-12);
  assert.ok(Math.abs(secondTriangleNormal.z + 4 / Math.sqrt(26)) < 1e-12);
});

test('triangulated sampling preserves affine planes and normalized normals over generated points', () => {
  const slopeX = 0.31;
  const slopeZ = -0.47;
  const heightAt = (x: number, z: number) => 1.5 + slopeX * x + slopeZ * z;
  const sample = createTriangulatedTerrainSampler(heightAt, {
    halfExtent: 2,
    segments: 13,
    baseY: -1,
    clearance: 0,
  });
  const normalLength = Math.hypot(slopeX, 1, slopeZ);

  for (let i = 0; i < 500; i++) {
    const x = (((i * 73) % 997) / 997) * 4 - 2;
    const z = (((i * 193 + 41) % 991) / 991) * 4 - 2;
    assert.ok(Math.abs(sample(x, z) - heightAt(x, z)) < 2e-6, `height at (${x}, ${z})`);

    const normal = sample.normalAt(x, z);
    assert.ok(Math.abs(Math.hypot(normal.x, normal.y, normal.z) - 1) < 1e-12);
    assert.ok(Math.abs(normal.x + slopeX / normalLength) < 1e-6);
    assert.ok(Math.abs(normal.y - 1 / normalLength) < 1e-6);
    assert.ok(Math.abs(normal.z + slopeZ / normalLength) < 1e-6);
  }
});

test('triangulated sampler clamps to terrain edges and keeps the safe floor', () => {
  const sample = createTriangulatedTerrainSampler((x) => x, {
    halfExtent: 1,
    segments: 2,
    baseY: -0.5,
    clearance: 0.1,
  });
  assert.ok(Math.abs(sample(-2, 0) + 0.4) < 1e-6);
  assert.equal(sample(2, 0), 1);

  const invalid = createTriangulatedTerrainSampler(() => Number.NaN, {
    halfExtent: 1,
    segments: 2,
    baseY: 0.2,
  });
  assert.ok(Math.abs(invalid(0.25, 0.25) - 0.28) < 1e-6);
});

test('contact lift clears generated transformed vertices against affine terrain without lowering them', () => {
  const positions = new Float32Array([
    -0.8, -0.3, -0.4, 0.6, -0.5, -0.2, -0.2, 0.4, 0.7, 0.9, -0.1, 0.5,
  ]);
  const ground = (x: number, z: number) => -0.1 + 0.23 * x - 0.17 * z;

  for (let i = 0; i < 100; i++) {
    const matrix = new Matrix4()
      .makeRotationY(i * 0.071)
      .multiply(new Matrix4().makeRotationZ(((i % 17) - 8) * 0.025))
      .multiply(
        new Matrix4().makeScale(0.6 + (i % 9) * 0.11, 0.7 + (i % 7) * 0.09, 0.8 + (i % 5) * 0.13)
      )
      .setPosition(
        ((i * 37) % 101) / 100 - 0.5,
        ((i * 19) % 53) / 100 - 0.2,
        ((i * 61) % 97) / 100 - 0.5
      );
    const elements = matrix.elements;
    const lift = computeTerrainContactLift(positions, elements, ground, 0.004);
    assert.ok(lift >= 0, `lift ${lift} must never lower geometry`);

    for (let vertex = 0; vertex + 2 < positions.length; vertex += 3) {
      const x =
        elements[0] * positions[vertex] +
        elements[4] * positions[vertex + 1] +
        elements[8] * positions[vertex + 2] +
        elements[12];
      const y =
        elements[1] * positions[vertex] +
        elements[5] * positions[vertex + 1] +
        elements[9] * positions[vertex + 2] +
        elements[13] +
        lift;
      const z =
        elements[2] * positions[vertex] +
        elements[6] * positions[vertex + 1] +
        elements[10] * positions[vertex + 2] +
        elements[14];
      assert.ok(y >= ground(x, z) + 0.004 - 1e-9, `vertex ${vertex / 3} intersects terrain`);
    }
  }
});

test('contact lift clears geometry against a sloped surface without lowering it', () => {
  const vertices = new Float32Array([-0.5, -1, 0, 0.5, -1, 0]);
  const matrix = new Matrix4().makeRotationZ(Math.PI / 4).setPosition(0, 0, 0);
  const slope = (x: number) => x * 0.5;

  assert.ok(
    Math.abs(computeTerrainContactLift(vertices, matrix.elements, slope) - 1.24143687) < 1e-6
  );
  assert.ok(computeTerrainContactLift(vertices, matrix.elements, () => -1) > 0);
  assert.equal(
    computeTerrainContactLift(new Float32Array([0, 0]), matrix.elements, () => 0),
    0
  );
  assert.equal(
    computeTerrainContactLift(vertices, matrix.elements, () => Number.NaN),
    0
  );
});
