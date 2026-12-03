import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { bakeSurface } from './surfaceBake.ts';

const SIZE = 6;
const STRIDE = SIZE + 1;

/** A grid on XZ whose height varies with x only, normals left pointing up. */
function profileGrid(height: (x: number) => number) {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  for (let z = 0; z <= SIZE; z++) {
    for (let x = 0; x <= SIZE; x++) {
      positions.push(x, height(x), z);
      normals.push(0, 1, 0);
    }
  }
  for (let z = 0; z < SIZE; z++) {
    for (let x = 0; x < SIZE; x++) {
      const a = z * STRIDE + x;
      const b = a + 1;
      const c = a + STRIDE;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  return { positions, normals, indices };
}

const flat = profileGrid(() => 0);
const tent = profileGrid((x) => 0.4 * (2 - Math.abs(x - 3)));
const valley = profileGrid((x) => -0.4 * (2 - Math.abs(x - 3)));

// Unsmooth the field so each probe reads its own cavity term.
const RAW = { smoothPasses: 0, skyMix: 0 } as const;

const centre = 3 * STRIDE + 3;

describe('bakeSurface', () => {
  it('leaves a flat plane evenly lit and bright', () => {
    const bake = bakeSurface(flat);
    const first = bake[0];
    for (const value of bake) assert.ok(Math.abs(value - first) < 1e-5);
    assert.ok(first > 0.9, 'flat ground should stay bright, got ' + first);
  });

  it('darkens a concave valley', () => {
    const bake = bakeSurface(valley, RAW);
    const dark = bake[centre];
    const open = bake[0];
    assert.ok(dark < open - 0.05, 'valley ' + dark + ' should be darker than flat ' + open);
  });

  it('lifts a convex crest', () => {
    const bake = bakeSurface(tent, RAW);
    const crest = bake[centre];
    const open = bake[0];
    assert.ok(crest > open + 0.01, 'crest ' + crest + ' should be brighter than flat ' + open);
  });

  it('respects the configured floor and ceiling', () => {
    const bake = bakeSurface(valley, { floor: 0.7, ceiling: 1.05 });
    for (const value of bake) {
      assert.ok(value >= 0.7 && value <= 1.05, 'out of range: ' + value);
    }
  });

  it('is deterministic and handles non-indexed triangle soup', () => {
    const soup = {
      positions: [0, 0, 0, 1, 0, 0, 0, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 1],
      normals: [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0],
    };
    const a = bakeSurface(soup);
    const b = bakeSurface(soup);
    assert.deepEqual(Array.from(a), Array.from(b));
    assert.equal(a.length, 6);
  });

  it('returns an empty field for empty geometry', () => {
    assert.equal(bakeSurface({ positions: [], normals: [] }).length, 0);
  });
});
