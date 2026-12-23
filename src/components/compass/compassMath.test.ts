import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  COMPASS_SPRINGS,
  computeFlipOffset,
  formatBearing,
  isSpringSettled,
  shortestWrappedAngle,
  stepAnalyticalSpring,
} from './compassMath.ts';

test('shortestWrappedAngle takes shortest arc across 0/360 and preserves multi-turn winding', () => {
  assert.equal(shortestWrappedAngle(355, 5), 365);
  assert.equal(shortestWrappedAngle(5, 355), -5);
  assert.equal(shortestWrappedAngle(715, 10), 730);
  assert.equal(shortestWrappedAngle(-355, 10), -350);
  assert.equal(shortestWrappedAngle(90, 90), 90);
});

test('formatBearing normalizes negative and >360 headings cleanly', () => {
  assert.deepEqual(formatBearing(0), { padded: '000', cardinal: 'N' });
  assert.deepEqual(formatBearing(-45), { padded: '315', cardinal: 'NW' });
  assert.deepEqual(formatBearing(450), { padded: '090', cardinal: 'E' });
});

test('stepAnalyticalSpring is frame-rate independent across 60Hz, 80Hz, and 120Hz ProMotion', () => {
  const runAtHz = (hz: number) => {
    const state = { value: 0, velocity: 0 };
    const steps = Math.round(hz * 0.25);
    const dt = 1 / hz;
    for (let i = 0; i < steps; i++) {
      stepAnalyticalSpring(state, 90, COMPASS_SPRINGS.needle, dt);
    }
    return state;
  };

  const s60 = runAtHz(60);
  const s80 = runAtHz(80);
  const s120 = runAtHz(120);

  assert.ok(Math.abs(s60.value - s120.value) < 1e-6);
  assert.ok(Math.abs(s60.velocity - s120.velocity) < 1e-5);
  assert.ok(Math.abs(s80.value - s120.value) < 1e-6);
  assert.ok(s60.value > 0);
});

test('underdamped needle settles organically while critically damped reduced-motion never overshoots', () => {
  const organic = { value: 0, velocity: 0 };
  let maxOrganic = 0;
  for (let i = 0; i < 120; i++) {
    stepAnalyticalSpring(organic, 90, COMPASS_SPRINGS.needle, 1 / 120);
    if (organic.value > maxOrganic) maxOrganic = organic.value;
  }
  assert.ok(maxOrganic > 90, 'underdamped needle should overshoot subtly for organic feel');

  const reduced = { value: 0, velocity: 0 };
  let maxReduced = 0;
  for (let i = 0; i < 180; i++) {
    stepAnalyticalSpring(reduced, 90, { response: 0.22, dampingRatio: 1 }, 1 / 120);
    if (reduced.value > maxReduced) maxReduced = reduced.value;
  }
  assert.ok(maxReduced <= 90.001, 'critically damped spring must not overshoot');
  assert.ok(isSpringSettled(reduced, 90));
});

test('stepAnalyticalSpring clamps huge background-resume dt safely', () => {
  const state = { value: 0, velocity: 0 };
  stepAnalyticalSpring(state, 180, COMPASS_SPRINGS.needle, 5.0);
  const clamped = { value: 0, velocity: 0 };
  stepAnalyticalSpring(clamped, 180, COMPASS_SPRINGS.needle, 0.05);
  assert.equal(state.value, clamped.value);
  assert.equal(state.velocity, clamped.velocity);
});

test('computeFlipOffset ignores minor Safari address-bar jitter and captures orientation shifts', () => {
  const portrait = { left: 14, top: 380, width: 60, height: 60 };
  const barJitter = { left: 14, top: 386, width: 60, height: 60 };
  assert.equal(computeFlipOffset(portrait, barJitter), null);

  const landscape = { left: 73, top: 52, width: 46, height: 46 };
  const flip = computeFlipOffset(portrait, landscape);
  assert.ok(flip !== null);
  assert.ok(Math.abs(flip.dx - (44 - 96)) < 1e-4);
  assert.ok(Math.abs(flip.dy - (410 - 75)) < 1e-4);
  assert.ok(Math.abs(flip.scale - 60 / 46) < 1e-4);
});

test('compass dial uses GPU-composited layers and iOS touch-callout guards', () => {
  const svgSrc = readFileSync(new URL('./CompassDialSvg.tsx', import.meta.url), 'utf8');
  const ctrlSrc = readFileSync(new URL('./useCompassController.ts', import.meta.url), 'utf8');
  const cssSrc = readFileSync(new URL('../../index.css', import.meta.url), 'utf8');

  assert.ok(svgSrc.includes('compass__layer'));
  assert.ok(svgSrc.includes('compass__face'));
  assert.equal(ctrlSrc.includes("setAttribute('transform'"), false);
  assert.ok(ctrlSrc.includes('orientationchange'));
  assert.ok(ctrlSrc.includes('visualViewport'));
  assert.ok(cssSrc.includes('-webkit-touch-callout: none'));
  assert.ok(cssSrc.includes('-webkit-tap-highlight-color: transparent'));
});
