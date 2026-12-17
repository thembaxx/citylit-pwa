import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeLocalSiderealDeg,
  equatorialToSkyVec3,
  getVisibleConstellations,
  SOUTHERN_CONSTELLATIONS,
} from './constellations.ts';

test('SOUTHERN_CONSTELLATIONS includes Crux and valid star edge indices', () => {
  const crux = SOUTHERN_CONSTELLATIONS.find((c) => c.id === 'crux');
  assert.ok(crux);
  for (const c of SOUTHERN_CONSTELLATIONS) {
    assert.ok(c.stars.length >= 4);
    for (const [a, b] of c.edges) {
      assert.ok(a >= 0 && a < c.stars.length);
      assert.ok(b >= 0 && b < c.stars.length);
    }
  }
});

test('equatorialToSkyVec3 projects onto sphere radius and Crux remains visible from South Africa', () => {
  const lst = computeLocalSiderealDeg(22, 20.8, 6);
  const [x, y, z] = equatorialToSkyVec3(12.443, -63.099, lst, -32.38, 120);
  const dist = Math.hypot(x, y, z);
  assert.ok(Math.abs(dist - 120) < 1e-6);

  const visibleJune = getVisibleConstellations(22, -32.38, 20.8, 6);
  assert.ok(visibleJune.length >= 2);
  assert.ok(visibleJune.some((c) => c.id === 'crux'));
});
