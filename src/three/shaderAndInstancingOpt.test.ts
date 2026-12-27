import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('GLSL hashes are trig-free across core, Places, sky, and coastal shaders', () => {
  const files = [
    './shaders.ts',
    './shaders/noise.glsl.ts',
    './shaders/water.glsl.ts',
    './placesShaders.ts',
    './coastalSurfEffects.ts',
  ];
  for (const file of files) {
    const src = read(file);
    assert.doesNotMatch(
      src,
      /fract\s*\(\s*sin\s*\(\s*dot\s*\(/,
      `${file} should not use sin(dot(...)) in procedural hash functions`
    );
  }
});

test('global dissolve shader gates gouache rim pow behind uGouacheHor and pre-normalizes scatter direction', () => {
  const src = read('./shaders.ts');
  assert.match(src, /if\(uGouacheHor>0\.005\)/);
  assert.doesNotMatch(src, /normalize\(vec3\(0\.45,\s*0\.34,\s*0\.62\)\)/);
});

test('cloud and fog shaders early-out before expensive multi-octave fbm / Mie lighting', () => {
  const placesCloud = read('./shaders/cloud.glsl.ts');
  const discardIdx = placesCloud.indexOf('if (alpha < 0.02) discard;');
  const jitterIdx = placesCloud.indexOf('vec3 jitter = vec3(');
  assert.ok(discardIdx > 0 && jitterIdx > discardIdx, 'places cloud must discard before 3x clFbm3');
  assert.match(placesCloud, /vSunDir = normalize\(uSunDir\);/);

  const weather = read('./weatherScene.ts');
  const heroDiscardIdx = weather.indexOf('if (alpha < 0.015) discard;');
  const heroLobeIdx = weather.indexOf('float n1 = fbm(');
  assert.ok(
    heroDiscardIdx > 0 && heroLobeIdx > heroDiscardIdx,
    'hero clouds must discard before 3x fbm'
  );
  assert.doesNotMatch(weather, /astroGlow\(d,\s*normalize\(vec3\(/);

  const volFog = read('./shaders/volumetricFog.glsl.ts');
  assert.match(volFog, /if \(fogAmount < 0\.002\) return sceneRgb;/);
  assert.doesNotMatch(volFog, /pow\(sunCos,/);

  const placesShaders = read('./placesShaders.ts');
  assert.match(placesShaders, /if \(radial < 0\.005 \|\| uOpacity < 0\.005\) discard;/);
  assert.match(placesShaders, /if \(fadeMask < 0\.005\) discard;/);
});

test('water shader gates conditional wtFbm evaluations and removes redundant normalize(R)', () => {
  const water = read('./shaders/water.glsl.ts');
  assert.match(water, /if \(confLine > 0\.001\)/);
  assert.match(water, /if \(deepT > 0\.01\)/);
  assert.match(water, /if \(shore < 0\.47\)/);
  assert.doesNotMatch(water, /normalize\(R\)/);
  assert.doesNotMatch(water, /normalize\(vec2\(-0\.52,\s*-0\.85\)\)/);
});

test('coastal surf and horizon shaders early-out before expensive noise or sqrt work', () => {
  const surf = read('./coastalSurfEffects.ts');
  assert.match(surf, /if \(envMask \* uOpacity < 0\.006\) discard;/);
  assert.match(surf, /float dSq = dot\(c,\s*c\);\s*if \(dSq > 0\.25\) discard;/);

  const horizon = read('./horizonScenery.ts');
  assert.match(horizon, /const radialSegs = 96;/);
  assert.match(horizon, /varying float vAngleWave;/);
  assert.doesNotMatch(horizon, /normalize\(vec2\(-0\.52,\s*-0\.85\)\)/);
  assert.match(horizon, /float rSq = dot\(q,\s*q\);\s*if \(rSq >= 1\.0\) discard;/);
});

test('daylight birds and weather sun shafts use InstancedMesh batches to reduce draw calls', () => {
  const birds = read('./daylightBirds.ts');
  assert.match(birds, /this\.bodyInst = makeBatch\(/);
  assert.match(
    birds,
    /this\.wingInst = makeBatch\(this\.wingGeo, initMats\.wing, BIRD_POOL_SIZE \* 2\);/
  );
  assert.match(birds, /this\.bodyInst\.dispose\(\);/);
  assert.doesNotMatch(birds, /new THREE\.Mesh\(/);

  const weather = read('./weatherScene.ts');
  assert.match(
    weather,
    /new THREE\.InstancedMesh\(sunShaftGeo,\s*sunShaftMat,\s*shaftSpecs\.length\)/
  );
  assert.match(weather, /sunShaftMat\.userData\.citylitCompat = 'sunShafts';/);
});

test('placesDioramaKit merges static multi-part assemblies by material while preserving animated ones', () => {
  const kit = read('./placesDioramaKit.ts');
  const calls = kit.match(/return mergeKitGroup\(kit, g\);/g) ?? [];
  assert.equal(calls.length, 5, 'expected 5 static kit builders to batch by material');
  assert.match(kit, /kit\.localGeometries\.push\(child\.geometry\);/);
  assert.match(kit, /g\.userData\.animate = \(t: number\) => \{/);
});
