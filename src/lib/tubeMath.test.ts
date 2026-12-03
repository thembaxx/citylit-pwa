import assert from 'node:assert/strict';
import test from 'node:test';
import { sampleCurve, taperedTube } from './tubeMath.ts';

const STRAIGHT = [
  { x: 0, y: 0, z: 0 },
  { x: 0, y: 0.5, z: 0 },
  { x: 0, y: 1, z: 0 },
];

test('sampleCurve honours endpoints and requested segment count', () => {
  const spine = sampleCurve(STRAIGHT, 8);
  assert.equal(spine.length, 9);
  assert.deepEqual(spine[0], { x: 0, y: 0, z: 0 });
  assert.equal(spine[8].y, 1);
});

test('taperedTube radius falls from start to end', () => {
  const tube = taperedTube(STRAIGHT, {
    radiusStart: 0.2,
    radiusEnd: 0.02,
    tubularSegments: 6,
    radialSegments: 6,
  });
  assert.ok(tube);
  const firstRingRadius = Math.hypot(tube.positions[0], tube.positions[2]);
  const last = (tube.vertices - 1) * 3;
  const lastRingRadius = Math.hypot(tube.positions[last], tube.positions[last + 2]);
  assert.ok(firstRingRadius > 0.19 && firstRingRadius < 0.21, `start radius ${firstRingRadius}`);
  assert.ok(lastRingRadius > 0.01 && lastRingRadius < 0.03, `end radius ${lastRingRadius}`);
});

test('taperedTube triangles wind outward', () => {
  const tube = taperedTube(STRAIGHT, {
    radiusStart: 0.2,
    radiusEnd: 0.2,
    tubularSegments: 4,
    radialSegments: 8,
  });
  assert.ok(tube);
  const p = tube.positions;
  const idx = tube.indices;
  let checked = 0;
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3;
    const b = idx[t + 1] * 3;
    const c = idx[t + 2] * 3;
    const ax = p[a],
      ay = p[a + 1],
      az = p[a + 2];
    const bx = p[b] - ax,
      by = p[b + 1] - ay,
      bz = p[b + 2] - az;
    const cx = p[c] - ax,
      cy = p[c + 1] - ay,
      cz = p[c + 2] - az;
    const gx = by * cz - bz * cy;
    const gz = bx * cy - by * cx;
    // Outward means the face normal agrees with the radial direction of its
    // first vertex (the spine runs along +Y, so radial is the XZ part).
    const rx = ax,
      rz = az;
    const dot = gx * rx + gz * rz;
    assert.ok(dot > 0, `triangle ${t / 3} wound inward (dot ${dot})`);
    checked++;
  }
  assert.ok(checked > 0);
});

test('taperedTube stays finite through an S-bend', () => {
  const bend = [
    { x: 0, y: 0, z: 0 },
    { x: 0.3, y: 0.4, z: 0 },
    { x: 0.1, y: 0.8, z: 0.2 },
    { x: -0.2, y: 1.1, z: 0.1 },
  ];
  const tube = taperedTube(bend, {
    radiusStart: 0.12,
    radiusEnd: 0.03,
    tubularSegments: 12,
    radialSegments: 7,
  });
  assert.ok(tube);
  for (let i = 0; i < tube.positions.length; i++) {
    assert.ok(Number.isFinite(tube.positions[i]));
    assert.ok(Number.isFinite(tube.normals[i]));
  }
  assert.equal(tube.triangles, 12 * 7 * 2);
});

test('taperedTube rejects a degenerate spine', () => {
  assert.equal(taperedTube([], { radiusStart: 1, radiusEnd: 0 }), null);
  assert.equal(taperedTube([{ x: 0, y: 0, z: 0 }], { radiusStart: 1, radiusEnd: 0 }), null);
});
