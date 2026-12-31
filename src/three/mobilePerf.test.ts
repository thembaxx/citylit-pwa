import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import * as THREE from 'three';
import { resolveMobileProfile } from '../lib/mobileProfile.ts';
import { computeDeterministicExposure } from './engine/exposure.ts';
import { createMobileBloomPass } from './engine/mobileBloom.ts';
import { resolveQualityPassPolicy } from './engine/qualityPolicy.ts';
import {
  applyShadowMapTuning,
  shadowRadiusScaleForMapSize,
  updateShadowMood,
} from './lightingRig.ts';
import { createMiniaturePass } from './postfx.ts';

test('computeDeterministicExposure stays within safe bounds across themes and weather', () => {
  const noonDay = computeDeterministicExposure({
    theme: 'daylight',
    timeOfDay: 12.5,
    cloudCover: 0,
    rain: 0,
    cinematic: false,
  });
  const nightDay = computeDeterministicExposure({
    theme: 'daylight',
    timeOfDay: 0,
    cloudCover: 0,
    rain: 0,
    cinematic: false,
  });
  const stormDay = computeDeterministicExposure({
    theme: 'daylight',
    timeOfDay: 12.5,
    cloudCover: 1,
    rain: 1,
    cinematic: false,
  });
  assert.ok(noonDay > nightDay, 'daylight noon should be brighter than midnight');
  assert.ok(stormDay > noonDay, 'overcast/rain should gently lift exposure');
  assert.ok(noonDay >= 0.7 && noonDay <= 1.9);

  const darkNight = computeDeterministicExposure({
    theme: 'dark',
    timeOfDay: 2,
    cloudCover: 0.5,
    rain: 0.2,
    cinematic: false,
  });
  const darkCine = computeDeterministicExposure({
    theme: 'dark',
    timeOfDay: 2,
    cloudCover: 1,
    rain: 1,
    cinematic: true,
  });
  assert.ok(darkNight >= 0.8 && darkNight <= 1.28);
  assert.ok(darkCine >= 0.8 && darkCine <= 1.28, 'dark theme stays clamped at 1.28');

  const studioNoon = computeDeterministicExposure({
    theme: 'studio',
    timeOfDay: 12,
    cloudCover: 0,
    rain: 0,
    cinematic: false,
  });
  const studioNight = computeDeterministicExposure({
    theme: 'studio',
    timeOfDay: 0,
    cloudCover: 0,
    rain: 0,
    cinematic: false,
  });
  assert.equal(studioNoon, studioNight, 'studio exposure is clock-invariant');
});

test('resolveMobileProfile picks TBDR mobile flags for phones/tablets and preserves desktop', () => {
  const phone = resolveMobileProfile({
    innerWidth: 390,
    innerHeight: 844,
    devicePixelRatio: 3,
    coarsePointer: true,
    hardwareConcurrency: 6,
    deviceMemory: 4,
  });
  assert.equal(phone.isMobileGpu, true);
  assert.equal(phone.maxPixelRatio, 1.0);
  assert.equal(phone.shadowMapSize, 512);
  assert.equal(phone.preferInlineFxaa, true);
  assert.equal(phone.preferMobileBloom, true);
  assert.equal(phone.disableRealtimeAo, true);
  assert.equal(phone.mobileFastGrade, true);

  const midPhone = resolveMobileProfile({
    innerWidth: 412,
    innerHeight: 915,
    devicePixelRatio: 2.75,
    coarsePointer: true,
    hardwareConcurrency: 8,
    deviceMemory: 8,
  });
  assert.equal(midPhone.isMobileGpu, true);
  assert.equal(midPhone.maxPixelRatio, 1.25);
  assert.equal(midPhone.shadowMapSize, 1024);

  const desktop = resolveMobileProfile({
    innerWidth: 1440,
    innerHeight: 900,
    devicePixelRatio: 2,
    coarsePointer: false,
    hardwareConcurrency: 12,
    deviceMemory: 16,
  });
  assert.equal(desktop.isMobileGpu, false);
  assert.equal(desktop.maxPixelRatio, 1.5);
  assert.equal(desktop.shadowMapSize, 2048);
  assert.equal(desktop.preferInlineFxaa, false);
  assert.equal(desktop.preferMobileBloom, false);
  assert.equal(desktop.disableRealtimeAo, false);
  assert.equal(desktop.mobileFastGrade, false);
});

test('MiniaturePass exposes inline FXAA, single-pass bloom, and fast tone-mapping toggles', () => {
  const miniature = createMiniaturePass();
  const frag = miniature.material.fragmentShader;
  assert.ok(frag.includes('uFxaaActive'));
  assert.ok(frag.includes('uMobileFast'));
  assert.ok(frag.includes('uBloomStrength'));
  assert.ok(frag.includes('uBloomThreshold'));
  assert.ok(frag.includes('gradeFast'));
  assert.ok(frag.includes('linearToSrgbFast'));

  const mobileStart = frag.indexOf('if (uMobileFast >= 0.5)');
  const mobileEnd = frag.indexOf('return;', mobileStart);
  assert.ok(mobileStart >= 0 && mobileEnd > mobileStart);
  const mobileBranch = frag.slice(mobileStart, mobileEnd);
  assert.equal(mobileBranch.includes('fwidth('), false, 'mobile path skips fwidth derivatives');
  assert.equal(mobileBranch.includes('sin('), false, 'mobile dither must be trig-free');
  assert.equal(mobileBranch.includes('pow('), false, 'mobile sRGB must avoid pow()');
  assert.ok(mobileBranch.includes('uWhiteKnee'), 'mobile path applies soft white-shoulder rolloff');
  assert.ok(
    frag.includes('col.rgb - 0.25 * (n + s + e + w)'),
    'inline FXAA reuses neighbor taps for free focal micro-clarity'
  );

  assert.equal(miniature.uniforms.uFxaaActive.value, 0);
  assert.equal(miniature.uniforms.uMobileFast.value, 0);
  assert.equal(miniature.uniforms.uBloomStrength.value, 0);
  miniature.setFxaaEnabled(true);
  miniature.setMobileFast(true);
  miniature.setInlineBloom(0.24, 0.85);
  assert.equal(miniature.uniforms.uFxaaActive.value, 1);
  assert.equal(miniature.uniforms.uMobileFast.value, 1);
  assert.equal(miniature.uniforms.uBloomStrength.value, 0.24);
  assert.equal(miniature.uniforms.uBloomThreshold.value, 0.85);
  miniature.setInlineBloom(-1);
  assert.equal(miniature.uniforms.uBloomStrength.value, 0);
  miniature.setFxaaEnabled(false);
  miniature.setMobileFast(false);
  assert.equal(miniature.uniforms.uFxaaActive.value, 0);
  assert.equal(miniature.uniforms.uMobileFast.value, 0);
  miniature.dispose();
});

test('createMobileBloomPass is single-pass with zero extra render targets and handles zero-strength skip', () => {
  const bloomSrc = readFileSync(new URL('./engine/mobileBloom.ts', import.meta.url), 'utf8');
  assert.equal(bloomSrc.includes('new THREE.WebGLRenderTarget'), false);

  const bloom = createMobileBloomPass(390, 844, 0.2, 0.9);
  assert.equal(bloom.strength, 0.2);
  assert.equal(bloom.threshold, 0.9);
  bloom.setSize(780, 1688);
  bloom.strength = 0;
  bloom.needsSwap = true;
  bloom.render({} as never, {} as never, {} as never, 0.016, false);
  assert.equal(bloom.needsSwap, false, 'zero-strength early return must not swap buffers');
  bloom.dispose();
});

test('detailPass and CitylitEngine wire mobile fast paths without GPU pixel readbacks', () => {
  const detailSrc = readFileSync(new URL('./detailPass.ts', import.meta.url), 'utf8');
  assert.ok(detailSrc.includes('dFastSingle'));
  assert.ok(detailSrc.includes('uDetailQuality < 0.75'));
  assert.ok(detailSrc.includes('0.62 * s.a + 0.38 * s.b'));

  const bakeSrc = readFileSync(new URL('./surfaceBakePass.ts', import.meta.url), 'utf8');
  assert.ok(bakeSrc.includes('const invReach045 = 0.45 / reach'));
  assert.ok(bakeSrc.includes('1 - t * invReach045'));
  assert.ok(bakeSrc.includes('cool * 0.55'));
  assert.ok(bakeSrc.includes('1 + wny * 0.05'));

  const engineSrc = readFileSync(new URL('./CitylitEngine.ts', import.meta.url), 'utf8');
  assert.equal(engineSrc.includes('readRenderTargetPixelsAsync'), false);
  assert.equal(engineSrc.includes('exposureSampleRT'), false);
  assert.equal(engineSrc.includes('mobileBloomPass'), false);
  assert.ok(engineSrc.includes('computeDeterministicExposure'));
  assert.ok(engineSrc.includes('setInlineBloom'));
  assert.ok(engineSrc.includes('detectMobileProfile'));
  assert.ok(engineSrc.includes('setFxaaEnabled'));
  assert.ok(engineSrc.includes('setMobileFast'));
  assert.ok(engineSrc.includes('resolveQualityPassPolicy'));
  assert.ok(engineSrc.includes("import type { N8AOPass } from 'n8ao'"));
  assert.ok(engineSrc.includes("import('n8ao')"));
  assert.equal(engineSrc.includes("import { N8AOPass } from 'n8ao'"), false);
  assert.ok(
    engineSrc.includes(
      "import type { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'"
    )
  );
  assert.ok(engineSrc.includes("import('three/examples/jsm/postprocessing/UnrealBloomPass.js')"));
  assert.equal(
    engineSrc.includes(
      "import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'"
    ),
    false
  );
  assert.ok(
    engineSrc.includes(
      "import type { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js'"
    )
  );
  assert.ok(engineSrc.includes("import('three/examples/jsm/postprocessing/SMAAPass.js')"));
  assert.equal(
    engineSrc.includes("import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js'"),
    false
  );
  assert.ok(engineSrc.includes('stencilBuffer: false'));
  assert.ok(engineSrc.includes('getGoldenEnvTex()'));
  assert.ok(engineSrc.includes('getNightEnvTex()'));
  assert.ok(engineSrc.includes('getRoomEnvTex()'));
  assert.ok(engineSrc.includes('applyShadowMapTuning(this.keyLight, size)'));
  assert.ok(engineSrc.includes('policy.maxAnisotropyCap'));
  assert.ok(engineSrc.includes('this.mobileProfile.maxPixelRatio'));
  assert.ok(engineSrc.includes('this.isSoftwareGl || this.mobileProfile.isMobileGpu'));
});

test('resolveQualityPassPolicy enforces mobile TBDR savings and desktop fidelity', () => {
  const phoneProfile = resolveMobileProfile({
    innerWidth: 390,
    innerHeight: 844,
    devicePixelRatio: 3,
    coarsePointer: true,
    hardwareConcurrency: 6,
    deviceMemory: 4,
  });
  const phoneHigh = resolveQualityPassPolicy({
    qualityIndex: 0,
    qualitySetting: 'high',
    isSoftwareGl: false,
    cinematic: true,
    studioWeight: 0,
    mobileProfile: phoneProfile,
    devicePixelRatio: 3,
    motionActive: false,
    hasAoPass: false,
  });
  assert.equal(phoneHigh.wantsRealtimeAo, false);
  assert.equal(phoneHigh.aoEnabled, false);
  assert.equal(phoneHigh.renderPassEnabled, true);
  assert.equal(phoneHigh.useInlineBloom, true);
  assert.equal(phoneHigh.legacyBloomEnabled, false);
  assert.equal(phoneHigh.useInlineFxaa, true);
  assert.equal(phoneHigh.smaaEnabled, false);
  assert.equal(phoneHigh.mobileFast, true);
  assert.equal(phoneHigh.shadowMapSize, 512);
  assert.equal(phoneHigh.shadowStride, 8);
  assert.equal(phoneHigh.maxAnisotropyCap, 4);
  assert.equal(phoneHigh.basePixelRatio, 1);

  const desktopProfile = resolveMobileProfile({
    innerWidth: 1440,
    innerHeight: 900,
    devicePixelRatio: 2,
    coarsePointer: false,
    hardwareConcurrency: 12,
    deviceMemory: 16,
  });
  const desktopPendingAo = resolveQualityPassPolicy({
    qualityIndex: 0,
    qualitySetting: 'high',
    isSoftwareGl: false,
    cinematic: false,
    studioWeight: 0,
    mobileProfile: desktopProfile,
    devicePixelRatio: 2,
    motionActive: false,
    hasAoPass: false,
  });
  assert.equal(desktopPendingAo.wantsRealtimeAo, true);
  assert.equal(desktopPendingAo.aoEnabled, false);
  assert.equal(desktopPendingAo.renderPassEnabled, true);

  const desktopCine = resolveQualityPassPolicy({
    qualityIndex: 0,
    qualitySetting: 'high',
    isSoftwareGl: false,
    cinematic: true,
    studioWeight: 0,
    mobileProfile: desktopProfile,
    devicePixelRatio: 2,
    motionActive: false,
    hasAoPass: true,
  });
  assert.equal(desktopCine.cinematicDesktop, true);
  assert.equal(desktopCine.aoEnabled, true);
  assert.equal(desktopCine.renderPassEnabled, false);
  assert.equal(desktopCine.legacyBloomEnabled, true);
  assert.equal(desktopCine.smaaEnabled, true);
  assert.equal(desktopCine.mobileFast, false);
  assert.equal(desktopCine.shadowMapSize, 4096);
  assert.equal(desktopCine.shadowStride, 4);
  assert.equal(desktopCine.maxAnisotropyCap, 16);

  const desktopBalanced = resolveQualityPassPolicy({
    qualityIndex: 1,
    qualitySetting: 'balanced',
    isSoftwareGl: false,
    cinematic: false,
    studioWeight: 0,
    mobileProfile: desktopProfile,
    devicePixelRatio: 2,
    motionActive: false,
    hasAoPass: false,
  });
  assert.equal(desktopBalanced.shadowMapSize, 2048);

  const midPhoneProfile = resolveMobileProfile({
    innerWidth: 412,
    innerHeight: 915,
    devicePixelRatio: 2.75,
    coarsePointer: true,
    hardwareConcurrency: 8,
    deviceMemory: 8,
  });
  const midPhoneBalanced = resolveQualityPassPolicy({
    qualityIndex: 1,
    qualitySetting: 'balanced',
    isSoftwareGl: false,
    cinematic: false,
    studioWeight: 0,
    mobileProfile: midPhoneProfile,
    devicePixelRatio: 2.75,
    motionActive: false,
    hasAoPass: false,
  });
  assert.equal(midPhoneBalanced.shadowMapSize, 1024);
});

test('every quality tier resolves to a finite basePixelRatio', () => {
  const desktopProfile = resolveMobileProfile({
    innerWidth: 1440,
    innerHeight: 900,
    devicePixelRatio: 2,
    coarsePointer: false,
    hardwareConcurrency: 12,
    deviceMemory: 16,
  });
  const phoneProfile = resolveMobileProfile({
    innerWidth: 390,
    innerHeight: 844,
    devicePixelRatio: 3,
    coarsePointer: true,
    hardwareConcurrency: 6,
    deviceMemory: 4,
  });
  for (const mobileProfile of [desktopProfile, phoneProfile]) {
    for (const qualityIndex of [0, 1, 2, 3] as const) {
      const policy = resolveQualityPassPolicy({
        qualityIndex,
        qualitySetting: qualityIndex === 3 ? 'performance' : 'auto',
        isSoftwareGl: false,
        cinematic: false,
        studioWeight: 0,
        mobileProfile,
        devicePixelRatio: 2,
        motionActive: false,
        hasAoPass: false,
      });
      assert.ok(
        Number.isFinite(policy.basePixelRatio) && policy.basePixelRatio > 0,
        `tier ${qualityIndex} must return a positive pixel ratio, got ${policy.basePixelRatio}`
      );
    }
  }
});

test('MiniaturePass clears uBlurActive on mobile fast mode and skips half-res blur', () => {
  const postfxSrc = readFileSync(new URL('./postfx.ts', import.meta.url), 'utf8');
  assert.ok(
    postfxSrc.includes('const mobileFast = (pass.uniforms.uMobileFast.value as number) >= 0.5')
  );
  assert.ok(postfxSrc.includes('!mobileFast &&'));

  const miniature = createMiniaturePass({ blur: 1.2, aperture: 1.0 });
  miniature.uniforms.uBlurActive.value = 1;
  miniature.setMobileFast(true);
  assert.equal(miniature.uniforms.uBlurActive.value, 0);
  miniature.dispose();
});

test('vite.config.ts keeps n8ao out of eager three chunk and excludes optional WebGPU/N8AO chunks from eager precache', () => {
  const viteSrc = readFileSync(new URL('../../vite.config.ts', import.meta.url), 'utf8');
  assert.equal(viteSrc.includes("path.includes('/n8ao/')"), false);
  assert.ok(viteSrc.includes('**/assets/three-webgpu-*.js'));
  assert.ok(viteSrc.includes('**/assets/N8AO-*.js'));
  assert.ok(viteSrc.includes('citylit-optional-chunks'));
});

test('shadow map tuning and mood radius scale down cleanly for mobile 512/1024 maps', () => {
  const light = new THREE.DirectionalLight('#ffffff', 1.2);
  light.shadow.mapSize.set(512, 512);
  applyShadowMapTuning(light, 512);
  const mobileRadius = light.shadow.radius;
  const mobileNormalBias = light.shadow.normalBias;
  assert.ok(mobileRadius < 1.5);
  assert.ok(mobileNormalBias >= 0.035);

  updateShadowMood(light, 0, 0, 1, 0.016, 0);
  assert.ok(
    Math.abs(light.shadow.radius - 4.6 * shadowRadiusScaleForMapSize(512)) < 1e-4,
    'studio mood radius must stay scaled for 512 shadow maps'
  );

  light.shadow.mapSize.set(1024, 1024);
  applyShadowMapTuning(light, 1024);
  assert.ok(light.shadow.radius > mobileRadius && light.shadow.radius < 2.2);

  light.shadow.mapSize.set(4096, 4096);
  applyShadowMapTuning(light, 4096);
  assert.equal(light.shadow.radius, 3.6);
  assert.equal(light.shadow.normalBias, 0.015);
  updateShadowMood(light, 0, 0, 1, 0.016, 0);
  assert.equal(light.shadow.radius, 4.6);
});
