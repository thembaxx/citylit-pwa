import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
  applyShadowMapTuning,
  baseNormalBiasForMapSize,
  computeShadowCascadeSplits,
  daylightFillTarget,
  fitDioramaShadowBounds,
  hemisphereLightTarget,
  kelvinToRgb,
  middayHighlightGuard,
  shadowKeyMoveThresholdSq,
  shadowRadiusScaleForMapSize,
  sunKelvinForHour,
  updateShadowMood,
  writeTimeOfDaySunColour,
} from './lightingRig.ts';

test('daylight fill keeps directional contrast without changing night or Studio levels', () => {
  assert.equal(daylightFillTarget(1, 1, 0, 0), 1.12);
  assert.equal(daylightFillTarget(0, 1, 0, 0), 0.85);
  assert.equal(daylightFillTarget(1, 1, 0, 1), 1.3);
  assert.ok(daylightFillTarget(1, 1, 0.5, 0) > daylightFillTarget(1, 1, 0, 0));
});

test('hemisphere fill preserves night and Studio targets while lowering daylight ambient', () => {
  assert.equal(hemisphereLightTarget(1, 1, 0), 0.94);
  assert.equal(hemisphereLightTarget(0, 1, 0), 0.7);
  assert.equal(hemisphereLightTarget(1, 1, 1), 0.95);
});

test('kelvinToRgb clamps every channel into 0..1', () => {
  for (const k of [1000, 2800, 3500, 5800, 9000, 12000, 40000]) {
    const c = kelvinToRgb(k);
    for (const v of [c.r, c.g, c.b]) {
      assert.ok(Number.isFinite(v) && v >= 0 && v <= 1, `${k}K produced ${v}`);
    }
  }
});

test('kelvinToRgb warms low Kelvin and cools high Kelvin', () => {
  const warm = kelvinToRgb(2800);
  const neutral = kelvinToRgb(5800);
  const cool = kelvinToRgb(9000);
  assert.ok(warm.r > warm.b * 1.8, '2800K should be amber');
  assert.ok(Math.abs(neutral.r - neutral.b) < 0.12, '5800K should be near neutral');
  assert.ok(cool.b > cool.r, '9000K should be blue-dominant');
});

test('time-of-day curve hits the brief keyframes', () => {
  assert.equal(sunKelvinForHour(6.3), 3500);
  assert.equal(sunKelvinForHour(13), 5800);
  assert.equal(sunKelvinForHour(17.8), 2800);
  assert.equal(sunKelvinForHour(22), 9000);
});

test('time-of-day curve is continuous across midnight', () => {
  assert.equal(sunKelvinForHour(0), sunKelvinForHour(24));
  const a = sunKelvinForHour(5.99);
  const b = sunKelvinForHour(6.01);
  assert.ok(Math.abs(a - b) < 100, 'curve should not snap around dawn');
});

test('writeTimeOfDaySunColour writes into the supplied colour without allocating', () => {
  const out = new THREE.Color('#000000');
  sunKelvinForHour(13);
  const k = writeTimeOfDaySunColour(13, out);
  assert.equal(k, 5800);
  assert.ok(out.r > 0 && out.g > 0 && out.b > 0);
});

test('middayHighlightGuard only applies near solar noon', () => {
  assert.equal(middayHighlightGuard(0), 0);
  assert.equal(middayHighlightGuard(0.55), 0);
  assert.equal(middayHighlightGuard(1), 1);
  assert.ok(middayHighlightGuard(0.75) > 0 && middayHighlightGuard(0.75) < 1);
});

test('updateShadowMood scales softness and grazing normalBias cleanly across mobile and desktop map sizes', () => {
  for (const mapSize of [512, 1024, 2048, 4096]) {
    const light = new THREE.DirectionalLight('#ffffff', 1.2);
    light.shadow.mapSize.set(mapSize, mapSize);
    applyShadowMapTuning(light, mapSize);
    const baseBias = baseNormalBiasForMapSize(mapSize);
    const scale = shadowRadiusScaleForMapSize(mapSize);

    updateShadowMood(light, 0, 0, 0, 0.016, 0);
    const noonRadius = light.shadow.radius;
    const noonBias = light.shadow.normalBias;
    assert.ok(Math.abs(noonRadius - 3.5 * scale) < 1e-4);
    assert.equal(noonBias, baseBias);

    updateShadowMood(light, 0, 1, 0, 0.016, 0);
    assert.ok(light.shadow.radius > noonRadius, 'dusk should soften shadows');
    assert.ok(light.shadow.normalBias > noonBias, 'dusk should boost grazing normalBias');

    updateShadowMood(light, 1, 0, 0, 0.016, 0);
    assert.ok(light.shadow.radius > noonRadius, 'night should soften shadows');
    assert.ok(Math.abs(light.shadow.normalBias - baseBias) < 1e-5);

    updateShadowMood(light, 0, 1, 1, 0.016, 0);
    assert.ok(Math.abs(light.shadow.radius - 4.6 * scale) < 1e-4);
    assert.ok(Math.abs(light.shadow.normalBias - baseBias) < 1e-5);
  }
});

test('updateShadowMood clamps out-of-range inputs and skips writes when settled', () => {
  const light = new THREE.DirectionalLight('#ffffff', 1.2);
  light.shadow.mapSize.set(2048, 2048);
  applyShadowMapTuning(light, 2048);
  updateShadowMood(light, 4, -2, 0, 0.016, 0);
  const settledRadius = light.shadow.radius;
  const settledBias = light.shadow.normalBias;
  assert.ok(settledRadius > 0 && Number.isFinite(settledRadius));
  assert.equal(settledBias, baseNormalBiasForMapSize(2048));

  // Calling again at the same mood should keep values unchanged.
  updateShadowMood(light, 1, 0, 0, 0.016, 1);
  assert.equal(light.shadow.radius, settledRadius);
  assert.equal(light.shadow.normalBias, settledBias);
});

test('shadowKeyMoveThresholdSq widens deadband on mobile and while orbiting', () => {
  const desktopIdle = shadowKeyMoveThresholdSq(false, false);
  const desktopOrbit = shadowKeyMoveThresholdSq(false, true);
  const mobileIdle = shadowKeyMoveThresholdSq(true, false);
  const mobileOrbit = shadowKeyMoveThresholdSq(true, true);
  assert.ok(desktopOrbit > desktopIdle);
  assert.ok(mobileIdle > desktopIdle);
  assert.ok(mobileOrbit > mobileIdle);
});

test('computeShadowCascadeSplits biases near split tighter at dawn and dusk', () => {
  const noon = computeShadowCascadeSplits(0.2, 24, 2, 0.65, 0);
  const dusk = computeShadowCascadeSplits(0.2, 24, 2, 0.65, 1);
  assert.equal(noon.length, 2);
  assert.equal(dusk.length, 2);
  assert.ok(noon[0] > 0.2 && noon[0] < noon[1]);
  assert.ok(Math.abs(noon[1] - 24) < 1e-6);
  assert.ok(Math.abs(dusk[1] - 24) < 1e-6);
  assert.ok(dusk[0] < noon[0], 'dawn/dusk should allocate denser near-field coverage');

  const three = computeShadowCascadeSplits(0.2, 40, 3, 0.65, 0.8);
  assert.equal(three.length, 3);
  assert.ok(three[0] < three[1] && three[1] < three[2]);
});

test('fitDioramaShadowBounds fits tightly in light space, snaps to texels, and tightens depth range at dawn/dusk', () => {
  const light = new THREE.DirectionalLight('#fff2d6', 2.4);
  light.shadow.mapSize.set(2048, 2048);
  light.position.set(18, 3, 6); // low grazing dawn/dusk sun
  const box = new THREE.Box3(new THREE.Vector3(-3, 0, -2.5), new THREE.Vector3(3, 4.2, 2.5));

  fitDioramaShadowBounds(light, box, { horizon: 1, cameraDistance: 16 });
  const cam = light.shadow.camera;
  const depthSpan = cam.far - cam.near;
  assert.ok(depthSpan < 26, `expected tight depth span < 26, got ${depthSpan}`);
  assert.ok(cam.near > 5, `expected tight near plane > 5, got ${cam.near}`);
  assert.ok(Math.abs(light.target.position.y - 2.1) < 1e-4, 'target should center on box');

  // Verify ortho center is texel-snapped.
  const width = cam.right - cam.left;
  const texelW = width / 2048;
  const midX = (cam.left + cam.right) * 0.5;
  const snappedDeltaX = Math.abs(midX / texelW - Math.round(midX / texelW));
  assert.ok(snappedDeltaX < 1e-6, `ortho midX should snap to texel grid (err=${snappedDeltaX})`);

  // Zooming close tightens frustum smoothly using the practical cascade split.
  fitDioramaShadowBounds(light, box, { horizon: 1, cameraDistance: 4.5 });
  const closeWidth = cam.right - cam.left;
  assert.ok(closeWidth < width, 'close inspection should tighten hero shadow width');

  // Light positioned directly at target falls back cleanly without NaN.
  light.position.copy(light.target.position);
  fitDioramaShadowBounds(light, box, { horizon: 0.5 });
  assert.ok(Number.isFinite(cam.left) && Number.isFinite(cam.far) && cam.far > cam.near);
});
