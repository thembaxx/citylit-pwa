import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeDissolveSweepBounds,
  easeInCubic,
  easeInOutCubic,
  easeOutCubic,
  easeOutQuint,
  sampleDissolveIn,
  sampleDissolveOut,
} from './switchTransition.ts';

test('easing curves remain strictly bounded and monotonic across [0..1]', () => {
  for (const fn of [easeOutCubic, easeInCubic, easeInOutCubic, easeOutQuint]) {
    assert.equal(fn(-0.5), 0);
    assert.equal(fn(0), 0);
    assert.equal(fn(1), 1);
    assert.equal(fn(1.5), 1);
    let prev = -1;
    for (let i = 0; i <= 20; i++) {
      const v = fn(i / 20);
      assert.ok(v >= prev - 1e-12, `easing curve decreased at step ${i}`);
      assert.ok(v >= 0 && v <= 1);
      prev = v;
    }
  }
});

test('computeDissolveSweepBounds hugs short and tall dioramas tightly with adaptive timing', () => {
  const shortModel = computeDissolveSweepBounds(-0.1, 2.2);
  const tallModel = computeDissolveSweepBounds(-0.2, 8.8);

  assert.ok(shortModel.bottomY < -0.1);
  assert.ok(shortModel.topY > 2.2);
  assert.ok(shortModel.span < 4.0, 'short model should not sweep empty sky up to y=9');
  assert.ok(tallModel.span > shortModel.span);
  assert.ok(tallModel.outDuration > shortModel.outDuration);
  assert.ok(tallModel.inDuration > shortModel.inDuration);

  // Handles invalid bounds cleanly without producing NaN.
  const fallback = computeDissolveSweepBounds(Number.NaN, Number.POSITIVE_INFINITY);
  assert.ok(Number.isFinite(fallback.bottomY));
  assert.ok(Number.isFinite(fallback.topY));
  assert.ok(fallback.topY > fallback.bottomY);
});

test('sampleDissolveOut and sampleDissolveIn choreograph continuous sweep, yaw, scale, and shadow fade', () => {
  const outStart = sampleDissolveOut(0, 6, -0.4, 1);
  const outMid = sampleDissolveOut(0.5, 6, -0.4, 1);
  const outEnd = sampleDissolveOut(1, 6, -0.4, 1);

  assert.equal(outStart.cutY, 6);
  assert.equal(outStart.dustOpacity, 0);
  assert.equal(outStart.shadowFade, 1);
  assert.equal(outStart.scale, 1);
  assert.ok(outMid.dustOpacity > 0.8);
  assert.ok(outMid.ringPulse > 0.5);
  assert.ok(outEnd.cutY < outStart.cutY);
  assert.equal(outEnd.cutY, -0.4);
  assert.equal(outEnd.shadowFade, 0);
  assert.ok(outEnd.scale < 1);
  assert.ok(outEnd.yawOffset < 0);

  const inStart = sampleDissolveIn(0, -0.4, 7.2, 1);
  const inMid = sampleDissolveIn(0.5, -0.4, 7.2, 1);
  const inEnd = sampleDissolveIn(1, -0.4, 7.2, 1);

  assert.equal(inStart.cutY, -0.4);
  assert.equal(inStart.shadowFade, 0);
  assert.ok(inStart.yawOffset > 0);
  assert.ok(inStart.scale < 1);
  // OutQuint rises faster early so the base appears immediately and decelerates at the crown.
  assert.ok(inMid.eased > 0.9);
  assert.ok(inMid.dustOpacity > 0.4);
  assert.equal(inEnd.cutY, 7.2);
  assert.equal(inEnd.shadowFade, 1);
  assert.equal(inEnd.scale, 1);
  assert.equal(inEnd.yawOffset, 0);
  assert.ok(Math.abs(inEnd.ringPulse) < 1e-12);

  // Opposite switch direction mirrors the anticipation yaw cleanly.
  const outRev = sampleDissolveOut(1, 6, -0.4, -1);
  assert.ok(outRev.yawOffset > 0);
});

test('computeOverlapHandoffProgress and computeAtmosphereTransitionBlend stay bounded and smooth', async () => {
  const { computeOverlapHandoffProgress, computeAtmosphereTransitionBlend } =
    await import('./switchTransition.ts');

  assert.equal(computeOverlapHandoffProgress(0), 0);
  assert.equal(computeOverlapHandoffProgress(0.5), 0);
  assert.equal(computeOverlapHandoffProgress(0.76), 0);
  assert.ok(computeOverlapHandoffProgress(0.88) > 0.5);
  assert.equal(computeOverlapHandoffProgress(1), 1);

  const idle = computeAtmosphereTransitionBlend(0, 0.5);
  assert.equal(idle.atmosphereMix, 0);
  assert.equal(idle.ringGlow, 0);
  assert.equal(idle.fogLift, 0);
  assert.equal(idle.dustSurge, 0);

  const outMid = computeAtmosphereTransitionBlend(1, 0.5);
  const outEnd = computeAtmosphereTransitionBlend(1, 1);
  const inStart = computeAtmosphereTransitionBlend(2, 0);
  const inEnd = computeAtmosphereTransitionBlend(2, 1);

  assert.ok(outMid.ringGlow > 0.5 && outMid.dustSurge > 0.5);
  assert.ok(Math.abs(outEnd.atmosphereMix - inStart.atmosphereMix) < 1e-6);
  assert.ok(Math.abs(outEnd.fogLift - inStart.fogLift) < 1e-6);
  assert.equal(inEnd.atmosphereMix, 1);
  assert.equal(inEnd.fogLift, 0);
  assert.ok(Math.abs(inEnd.ringGlow) < 1e-12);
});
