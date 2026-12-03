import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { footprint, gridFootprint, markGrounded, stance } from './grounding.ts';

describe('footprint helpers', () => {
  it('returns four corners at the requested extent', () => {
    const points = footprint(0.9, 2.1);
    assert.equal(points.length, 4);
    assert.deepEqual(new Set(points.map((p) => p.x)), new Set([-0.9, 0.9]));
    assert.deepEqual(new Set(points.map((p) => p.z)), new Set([-2.1, 2.1]));
    assert.ok(points.every((p) => p.y === 0));
  });

  it('sets contact height independently of position', () => {
    assert.ok(stance(0.18, 0.1, 0.25).every((p) => p.y === 0.25));
  });

  it('grids a square footprint rather than sampling one point', () => {
    const points = gridFootprint(2, 3);
    assert.equal(points.length, 9);
    // A single sample would let a prop on a slope sink one side into the hill.
    assert.equal(Math.min(...points.map((p) => p.x)), -2);
    assert.equal(Math.max(...points.map((p) => p.z)), 2);
  });
});

describe('markGrounded', () => {
  it('records the anchor and stops the prop being a surface for others', () => {
    const children: { isMesh: boolean; userData: Record<string, unknown> }[] = [
      { isMesh: true, userData: {} },
      { isMesh: false, userData: {} },
    ];
    const prop = {
      userData: {} as Record<string, unknown>,
      traverse: (fn: (o: unknown) => void) => children.forEach(fn),
    };
    markGrounded(prop, 'person', stance(0.18));
    const anchor = prop.userData.groundAnchor as { label: string; points: unknown[] };
    assert.equal(anchor.label, 'person');
    assert.equal(anchor.points.length, 4);
    assert.equal(children[0].userData.noGroundHit, true);
    assert.equal(children[1].userData.noGroundHit, undefined);
  });
});
