import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
  computeGlobeFlightDuration,
  easeInOutCubic,
  easeOutCubic,
  evaluateGlobeFlight,
  GLOBE_RADIUS,
  latLonToVec3,
  mulberry32,
  pointInPoly,
  provinceVisitRatio,
  shapedSmootherstep,
  slerpDirection,
  slerpDirectionInto,
  smootherstep,
} from './globeMath.ts';

test('latLonToVec3 maps poles and equator points correctly', () => {
  const north = latLonToVec3(90, 0);
  assert.ok(Math.abs(north.y - GLOBE_RADIUS) < 1e-9);
  assert.ok(Math.abs(north.x) < 1e-9 && Math.abs(north.z) < 1e-9);

  const equator = latLonToVec3(0, 0, 2);
  assert.ok(Math.abs(equator.x - 2) < 1e-9);
  assert.ok(Math.abs(equator.y) < 1e-9 && Math.abs(equator.z) < 1e-9);
  assert.ok(Math.abs(equator.length() - 2) < 1e-9);
});

test('pointInPoly handles a simple ring and holes are unnecessary here', () => {
  const square = [0, 0, 10, 0, 10, 10, 0, 10, 0, 0];
  assert.equal(pointInPoly(5, 5, square), true);
  assert.equal(pointInPoly(11, 5, square), false);
  assert.equal(pointInPoly(5, 11, square), false);
});

test('easing helpers are clamped to 0..1 and monotonic', () => {
  for (const ease of [
    easeOutCubic,
    easeInOutCubic,
    smootherstep,
    (t: number) => shapedSmootherstep(t, 0.26),
    (t: number) => shapedSmootherstep(t, -0.18),
  ]) {
    assert.equal(ease(0), 0);
    assert.equal(ease(1), 1);
    let prev = -1;
    for (let t = 0; t <= 1.0001; t += 0.05) {
      const v = ease(Math.min(t, 1));
      assert.ok(v >= prev, `${v} >= ${prev}`);
      prev = v;
    }
  }
});

test('shapedSmootherstep preserves C2 soft start/finish and differentiates pan vs zoom phase', () => {
  const eps = 0.01;
  for (const skew of [0.26, -0.18]) {
    const startDelta = shapedSmootherstep(eps, skew);
    const endDelta = 1 - shapedSmootherstep(1 - eps, skew);
    // Quintic C² start/finish should have tiny initial/final velocity (< 1e-4 at eps=0.01)
    assert.ok(startDelta < 1e-4, `expected soft takeoff, got ${startDelta}`);
    assert.ok(endDelta < 1e-4, `expected feather landing, got ${endDelta}`);
  }
  assert.ok(
    shapedSmootherstep(0.5, 0.26) > shapedSmootherstep(0.5, -0.18),
    'positive skew (pan) should lead negative skew (zoom) at midpoint'
  );
});

test('computeGlobeFlightDuration scales smoothly with angle and zoom span', () => {
  const shortHop = computeGlobeFlightDuration(0.05, 7.2, 7.2);
  const regionalHop = computeGlobeFlightDuration(0.24, 7.2, 7.2);
  const zoomedHop = computeGlobeFlightDuration(0.24, 11, 7.2);
  const antipodal = computeGlobeFlightDuration(Math.PI, 7.2, 14);
  assert.ok(shortHop >= 0.75 && shortHop < regionalHop);
  assert.ok(regionalHop < zoomedHop);
  assert.ok(antipodal <= 2.3);
});

test('evaluateGlobeFlight lifts into an orbital arc between landmarks and stays monotonic in place', () => {
  const minZoom = 6.2;
  const maxZoom = 16;

  // Cross-country flight at equal endpoints (e.g., Cape Town to Kruger) should climb smoothly mid-flight.
  const start = evaluateGlobeFlight(7.2, 7.2, 0.25, minZoom, maxZoom, 0);
  const mid = evaluateGlobeFlight(7.2, 7.2, 0.25, minZoom, maxZoom, 0.42);
  const end = evaluateGlobeFlight(7.2, 7.2, 0.25, minZoom, maxZoom, 1);
  assert.equal(start.radius, 7.2);
  assert.equal(start.fovOffsetDeg, 0);
  assert.ok(mid.radius > 7.5, `expected orbital climb mid-flight, got ${mid.radius}`);
  assert.ok(mid.radius <= maxZoom);
  assert.ok(mid.fovOffsetDeg > 0.2 && mid.fovOffsetDeg <= 2.6);
  assert.ok(mid.panProgress > mid.zoomProgress);
  assert.equal(end.radius, 7.2);
  assert.equal(end.fovOffsetDeg, 0);
  assert.equal(end.panProgress, 1);
  assert.equal(end.zoomProgress, 1);

  // Zero-angle zoom should move monotonically without an upward overshoot.
  let prevR = 11;
  for (let i = 0; i <= 20; i++) {
    const sample = evaluateGlobeFlight(11, 7.2, 0, minZoom, maxZoom, i / 20);
    assert.ok(
      sample.radius <= prevR + 1e-9,
      `expected monotonic dive, ${sample.radius} <= ${prevR}`
    );
    assert.equal(sample.fovOffsetDeg, 0);
    prevR = sample.radius;
  }
});

test('slerpDirection stays on the unit sphere and interpolates endpoints', () => {
  const a = new THREE.Vector3(1, 0, 0);
  const b = new THREE.Vector3(0, 0, 1);
  const out = new THREE.Vector3();
  const mid = slerpDirection(a, b, 0.5);
  assert.ok(Math.abs(mid.length() - 1) < 1e-9);
  assert.ok(Math.abs(mid.x - Math.SQRT1_2) < 1e-9);
  assert.ok(Math.abs(mid.z - Math.SQRT1_2) < 1e-9);
  assert.ok(slerpDirectionInto(a, b, 0.5, out).distanceTo(mid) < 1e-9);
  assert.ok(slerpDirection(a, b, 0).distanceTo(a) < 1e-9);
  assert.ok(slerpDirection(a, b, 1).distanceTo(b) < 1e-9);
});

test('mulberry32 is deterministic for a seed and varies across seeds', () => {
  const a = mulberry32(42);
  const b = mulberry32(42);
  const c = mulberry32(43);
  const seqA = Array.from({ length: 5 }, () => a());
  const seqB = Array.from({ length: 5 }, () => b());
  const seqC = Array.from({ length: 5 }, () => c());
  assert.deepEqual(seqA, seqB);
  assert.notDeepEqual(seqA, seqC);
  assert.ok(seqA.every((v) => v >= 0 && v < 1));
});

test('provinceVisitRatio counts only landmarks in that province', () => {
  const landmarks = [
    { c: 'Cape Town · Western Cape' },
    { c: 'Cape Point · Western Cape' },
    { c: 'Pretoria · Gauteng' },
  ];
  assert.equal(provinceVisitRatio('Western Cape', landmarks, new Set([0, 1])), 1);
  assert.equal(provinceVisitRatio('Western Cape', landmarks, new Set([0])), 0.5);
  assert.equal(provinceVisitRatio('Gauteng', landmarks, new Set([2])), 1);
  assert.equal(provinceVisitRatio('Limpopo', landmarks, new Set([0, 1, 2])), 0);
});
