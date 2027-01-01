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
  // Rain and snow consume the vec2 uniform directly, without a nested value.
  assert.equal(weather.match(/uWindDir: WU\.windDir,/g)?.length, 2);
  assert.match(
    weather,
    /new THREE\.InstancedMesh\(sunShaftGeo,\s*sunShaftMat,\s*shaftSpecs\.length\)/
  );
  assert.match(weather, /sunShaftMat\.userData\.citylitCompat = 'sunShafts';/);
});

test('placesDioramaKit merges static multi-part assemblies by material while preserving animated ones', () => {
  const kit = read('./placesDioramaKit.ts');
  const calls = kit.match(/return mergeKitGroup\(kit, g\);/g) ?? [];
  assert.equal(calls.length, 10, 'expected 10 static kit builders to batch by material');
  assert.match(kit, /kit\.localGeometries\.push\(child\.geometry\);/);
  assert.match(kit, /g\.userData\.animate = \(t: number\) => \{/);
});

test('waterize declares river flow uniforms and avoids illegal GLSL const uniform initializers', () => {
  const src = read('./shaders.ts');
  assert.match(
    src,
    /uniform float uWT,uSI,uHorW,uRN,uWdW,uMoonRad,uTideNorm,uRiverSpeed,uRiverActive;/
  );
  assert.match(src, /uniform vec2 uWdDir,uRiverDir;/);
  assert.doesNotMatch(src, /const (float|vec2|vec3|vec4|int|mat) [A-Za-z0-9_]+\s*=\s*u[A-Z]/);
  assert.doesNotMatch(src, /normalize\(vec2\(-0\.52,\s*-0\.85\)\)/);
  assert.match(src, /vec2\(-0\.5219,\s*-0\.8530\)/);
});

test('bloom warmup matches the position and UV layout of the fullscreen draw', () => {
  const engine = read('./CitylitEngine.ts');
  const bloom = engine.slice(
    engine.indexOf('private ensureBloomLoaded'),
    engine.indexOf('private ensureSmaaLoaded')
  );
  assert.match(
    bloom,
    /new THREE\.PlaneGeometry\(2, 2\);[\s\S]*?geometry\.deleteAttribute\('normal'\);[\s\S]*?new THREE\.Mesh\(geometry, material\)/
  );
  assert.ok(bloom.includes('...pass.separableBlurMaterials'));
});

test('CitylitEngine prewarms all multi-material entries and never blanks or dissolves into unloaded lazy builders', () => {
  const engine = read('./CitylitEngine.ts');
  assert.match(engine, /private warmObjectShaders\(root: THREE\.Object3D\): Promise<void>/);
  assert.match(
    engine,
    /for \(const program of programs\) if \(!before\.has\(program\)\) targets\.add\(program\);/
  );
  assert.match(engine, /await Promise\.all\(\[groupWarm, sceneWarm, fadeWarm, shadowWarm\]\);/);
  assert.match(engine, /private collectCompileProxies\(/);
  assert.match(engine, /this\.prewarmHiddenSceneShaders\(\);/);
  assert.match(engine, /private async prewarmEnvironmentShaders\(/);
  assert.match(engine, /private compileObjectForComposer\(/);
  assert.match(engine, /this\.cutaway\.clipGroup\(group\);/);
  assert.match(
    engine,
    /if \(!this\.landmarkCache\.has\(nextIdx\) && !isLandmarkBuilderLoaded\(nextKey\)\)/
  );
  assert.match(engine, /if \(!cached && !isLandmarkBuilderLoaded\(LANDMARKS\[index\]\.k\)\)/);
  assert.doesNotMatch(
    engine,
    /Promise\.all\(\[loadLandmarkBuilder\(requestedName\),\s*preloadGroupGeometries\(requestedName\)\]\)/
  );
  const bake = read('./surfaceBakePass.ts');
  assert.match(bake, /posArr instanceof Float32Array/);
  assert.match(bake, /nrmArr instanceof Float32Array/);
  assert.doesNotMatch(
    bake,
    /const fastPos =\s*!\(position[\s\S]{0,200}normalAttribute\.itemSize === 3;/
  );
});

test('high draw-call landmarks merge static architecture and instance repeated props', () => {
  const a = read('./builders/landmarksA.ts');
  const b = read('./builders/landmarksB.ts');
  assert.match(a, /g\.add\(mergeByMaterial\(unionArch\)\);/);
  assert.match(a, /g\.add\(mergeByMaterial\(bridgeArch\)\);/);
  assert.match(a, /g\.add\(mergeByMaterial\(vtArch\)\);/);
  assert.match(a, /g\.add\(mergeByMaterial\(roofCap\)\);/);
  assert.match(a, /g\.add\(mergeByMaterial\(capeArch\)\);/);
  assert.match(a, /g\.add\(yield\* mergeByMaterialSteps\(bokaapArch\)\);/);
  assert.match(a, /g\.add\(mergeByMaterial\(castleArch\)\);/);
  assert.match(a, /g\.add\(yield\* mergeByMaterialSteps\(ponteArch\)\);/);
  assert.match(
    a,
    /instancedMeshes\(g, CB\(0\.7, 0\.45, 0\.55, 0\.02\), MPlaster\('#ffffff', 0\.78\), houseBodyT, houseCols\);/
  );
  assert.match(b, /g\.add\(mergeByMaterial\(robbenArch\)\);/);
  assert.match(b, /g\.add\(mergeByMaterial\(bloukransArch\)\);/);
  assert.match(b, /g\.add\(mergeByMaterial\(bench\)\);/);
  assert.match(b, /g\.add\(mergeByMaterial\(isimangalisoArch\)\);/);
  assert.match(b, /g\.add\(mergeByMaterial\(knysnaArch\)\);/);
  assert.match(b, /add\(b, extrudeSail\(jib\), sailMat\);\s*mergeByMaterial\(b\);/);
  assert.match(b, /g\.add\(mergeByMaterial\(donkinArch\)\);/);
  assert.match(b, /instancedMeshes\(g, CB\(0\.34, 0\.05, 0\.62, 0\.01\), jetty, jettyPlankT\);/);
  assert.match(b, /g\.add\(mergeByMaterial\(estateArch\)\);/);
  assert.match(b, /const ge = new THREE\.LatheGeometry\(pr, 80\);/);
  assert.match(b, /const sharedTowerGeo = new THREE\.LatheGeometry\(profile, 48\);/);
});

test('postfx uses trig-free IGN hashes, vehicles merge bodyPivot, and geometryMerge avoids loop clones', () => {
  const postfx = read('./postfx.ts');
  assert.doesNotMatch(postfx, /fract\s*\(\s*sin\s*\(\s*dot\s*\(/);
  const roadKit = read('./builders/roadKit.ts');
  assert.match(roadKit, /mergeByMaterial\(bodyPivot\);/);
  const geomMerge = read('./builders/geometryMerge.ts');
  assert.doesNotMatch(geomMerge, /inverseRoot\.clone\(\)/);
  assert.match(geomMerge, /relMatrix\.copy\(inverseRoot\)\.multiply\(mesh\.matrixWorld\);/);
});

test('asset loading, lazy splitting, and model-switch transitions avoid blocking startup or swap frames', () => {
  const shaders = read('./shaders.ts');
  assert.match(shaders, /const heightPixelCache = new Map</);
  assert.match(shaders, /generateMipmaps: false/);
  assert.match(shaders, /colorSpace: THREE\.NoColorSpace/);
  assert.doesNotMatch(shaders, /function hash2d\([^)]*\): number \{\s*const s = Math\.sin\(/);

  const texCache = read('./textureCache.ts');
  assert.match(texCache, /const missing = keys\.filter\(\(k\) => !canvasCache\.has\(k\)\);/);

  const windowLights = read('./windowLights.ts');
  assert.doesNotMatch(windowLights, /createLinearGradient\(/);

  const geoCache = read('./geometryCache.ts');
  assert.match(geoCache, /export function persistGroupGeometriesSliced\(/);
  assert.match(geoCache, /if \(memoryMaxBytes <= 0\) return 0;/);

  const engine = read('./CitylitEngine.ts');
  assert.match(engine, /Promise\.race\(\[/);
  assert.match(engine, /this\.batchLandmark\(group\)/);
  assert.match(engine, /preloadLandmark\(landmarkKey\(/);
  assert.match(
    engine,
    /if \(preserveTransition && !this\.isSoftwareGl\) \{\s*this\.scheduleBakeSlice\(\);/
  );
  assert.match(
    engine,
    /const mountedBounds = this\.computeDioramaBounds\(this\.currentGroup, false, false\);/
  );
  assert.doesNotMatch(engine, /void this\.globe\.preload\(\);/);
  assert.doesNotMatch(engine, /void this\.places\.preload\(\);/);

  const overlays = read('../components/lazyOverlays.tsx');
  assert.match(overlays, /export const GalleryModal = lazy\(/);
  assert.match(overlays, /export const SearchSheet = lazy\(/);
  assert.match(overlays, /export const SettingsModal = lazy\(/);
  assert.match(overlays, /export const GlobeOverlay = lazy\(/);
  assert.match(overlays, /export const PlacesOverlay = lazy\(/);

  const app = read('../App.tsx');
  assert.match(app, /from '\.\/components\/lazyOverlays'/);
  assert.match(app, /<LazyMount open=\{globeOpen\}>/);
  assert.match(app, /retryImport\(\(\) => import\('\.\/lib\/confetti'\)\)/);
});

test('WebGPU renderer, postFX, and engine skip zero-sized resize and render calls', () => {
  const sceneRenderer = read('./renderer/SceneRenderer.ts');
  assert.match(sceneRenderer, /function isPositiveRenderSize\(/);
  assert.match(
    sceneRenderer,
    /if \(!isPositiveRenderSize\(width, height, this\.raw\.getPixelRatio\(\)\)\) return;/
  );
  assert.match(
    sceneRenderer,
    /if \(this\.domElement\.width < 1 \|\| this\.domElement\.height < 1\) return;/
  );

  const webgpuPostFX = read('./renderer/webgpuPostFX.ts');
  assert.match(
    webgpuPostFX,
    /if \(canvas && \(canvas\.width < 1 \|\| canvas\.height < 1\)\) return;/
  );

  const engine = read('./CitylitEngine.ts');
  assert.match(engine, /const initW = Math\.max\(1, window\.innerWidth\);/);
  assert.match(engine, /const initH = Math\.max\(1, window\.innerHeight\);/);
  assert.match(engine, /if \(w < 1 \|\| h < 1\) return;/);
  assert.match(
    engine,
    /if \(this\.renderer\.domElement\.width < 1 \|\| this\.renderer\.domElement\.height < 1\) return;/
  );
});

test('enriched scenery layers stay instanced, trig-free, and WebGPU-safe', () => {
  const horizon = read('./horizonScenery.ts');
  assert.match(horizon, /createMidLandformGeometry\(/);
  assert.match(horizon, /createMidCanopyGeometry\(/);
  assert.match(horizon, /createValleyMistTexture\(/);
  assert.match(horizon, /new THREE\.InstancedMesh\(\s*midLandformGeo,/);
  assert.match(horizon, /new THREE\.InstancedMesh\(midCanopyGeo,/);
  assert.match(horizon, /uSunAz/);
  assert.doesNotMatch(horizon, /fract\s*\(\s*sin\s*\(/);

  const atmo = read('./siteAtmosphere.ts');
  assert.match(atmo, /const wildlifeCount = 48;/);
  assert.doesNotMatch(atmo, /fract\s*\(\s*sin\s*\(\s*dot\s*\(/);

  const wind = read('./windParticles.ts');
  assert.match(wind, /const MAX_PARTICLES = 180;/);
  assert.doesNotMatch(wind, /Math\.sin\(i \* 127\.1/);

  const birds = read('./daylightBirds.ts');
  assert.match(birds, /const BIRD_POOL_SIZE = 8;/);

  const weather = read('./weatherScene.ts');
  assert.match(weather, /Belt of Venus/);
  assert.match(weather, /silverLining/);
});

test('lazy builder prefetching respects data-saver links and flagship landmarks merge & instance detail', () => {
  const lazy = read('./builders/lazyLandmarkBuilders.ts');
  assert.match(lazy, /export function shouldPrefetchBuilders\(/);
  assert.match(lazy, /export function prefetchAdjacentLandmarks\(/);
  assert.match(lazy, /conn\.saveData/);
  assert.match(lazy, /isLandmarkChunkLoaded/);

  const engine = read('./CitylitEngine.ts');
  assert.match(engine, /prefetchAdjacentLandmarks\(\[nextKey, prevKey\]\)/);
  assert.match(engine, /if \(!this\.prewarmInFlight\.has\(nextIdx\)\)/);
  assert.match(engine, /if \(!shouldPrefetchBuilders\(\)\) return;/);

  const a = read('./builders/landmarksA.ts');
  assert.match(a, /function getStadiumSeatTexture\(\)/);
  assert.match(a, /seatTex\.userData\.sharedResource = true;/);
  assert.match(a, /g\.add\(mergeByMaterial\(stadiumArch\)\);/);
  assert.match(a, /bowl\.add\(mergeByMaterial\(bowlDetails\)\);/);
  assert.match(a, /g\.add\(mergeByMaterial\(palaceArch\)\);/);
  assert.match(a, /instancedMeshes\(g, tuskGeo, ivory, tuskT\);/);
  assert.match(a, /g\.add\(mergeByMaterial\(agulhasArch\)\);/);

  const b = read('./builders/landmarksB.ts');
  assert.match(b, /g\.add\(mergeByMaterial\(saltArch\)\);/);
  assert.match(b, /instancedMeshes\(en, CB\(0\.05, 0\.22, 0\.09, 0\.008\), alu, louverT\);/);
  assert.match(b, /g\.add\(mergeByMaterial\(chArch\)\);/);
  assert.match(b, /g\.add\(mergeByMaterial\(hpArch\)\);/);
  assert.match(b, /g\.add\(mergeByMaterial\(prArch\)\);/);
});

test('time-of-day sky, cloud, foliage, and fog shaders avoid redundant normalize/pow and gate inactive layers', () => {
  const weather = read('./weatherScene.ts');
  assert.doesNotMatch(weather, /vec3 d = normalize\(v\), sd = normalize\(sunDir\);/);
  assert.doesNotMatch(weather, /exp\(-pow\(\(v\.y - 0\.11\) \* 7\.5, 2\.0\)\)/);
  assert.match(weather, /if \(bandWeight > 0\.004\)/);
  assert.match(weather, /if \(hor > 0\.004 && uSkyStorm < 0\.99 && v\.y > -0\.1 && v\.y < 0\.36\)/);
  assert.match(weather, /if \(uCirrus > 0\.01\)/);
  assert.match(weather, /if \(uCumulus > 0\.01\)/);
  assert.doesNotMatch(weather, /vec3 L = normalize\(vSunDir\);/);

  const cloud = read('./shaders/cloud.glsl.ts');
  assert.doesNotMatch(cloud, /vec3 L = normalize\(vSunDir\);/);

  const volFog = read('./shaders/volumetricFog.glsl.ts');
  assert.match(volFog, /if \(effDist < 0\.001 && farRamp < 0\.001\) return sceneRgb;/);
  assert.doesNotMatch(volFog, /dot\(viewDir, normalize\(uVolSunDir\)\)/);

  const shaders = read('./shaders.ts');
  assert.match(shaders, /float sssWeight=uSunF\+1\.65\*uHorF;\s*if\(sssWeight>0\.005\)/);

  const water = read('./shaders/water.glsl.ts');
  assert.doesNotMatch(water, /normalize\(normalize\(uVolSunDir\)/);
  assert.doesNotMatch(water, /pow\(max\(dot\(wallN, wallH\), 0\.0\), 96\.0\)/);
});

test('precipitation particles use smooth tip/halo blending, intensity scaling, and viewport-aware sizing', () => {
  const weather = read('./weatherScene.ts');
  assert.match(weather, /export function computeParticleViewportScale\(/);
  assert.match(weather, /export function computeViewportDensityFactor\(/);
  assert.match(weather, /varying float vTip;/);
  assert.match(weather, /uRainIntensity/);
  assert.match(weather, /float core = exp\(-r2 \* 4\.2\);/);
  assert.match(weather, /uPointScale: \{ value: 1 \}/);

  const places = read('./placesShaders.ts');
  assert.match(
    places,
    /float seedFade = smoothstep\(intensity \* 1\.18, intensity \* 0\.68, aSeed\);/
  );
  assert.match(places, /float halo = exp\(-r \* r \* 3\.0\) \* 0\.42;/);
  assert.match(
    places,
    /float rainLenScale = 0\.78 \+ clamp\(uRainIntensity, 0\.0, 1\.0\) \* 0\.36;/
  );

  const compat = read('./renderer/webgpuCompat.ts');
  assert.match(compat, /const seedFade = tsl\.smoothstep\(/);
  assert.match(compat, /const pointScale = uniformNumber\(src, u\.uPointScale, 1\);/);

  const wind = read('./windParticles.ts');
  assert.match(wind, /float softRadial = radial \* radial;/);
  assert.match(
    wind,
    /const dprScale = Math\.min\(1\.6, Math\.max\(1, window\.devicePixelRatio \|\| 1\)\);/
  );
});

test('shader compilation and geometry batching minimize variants and mobile stalls', () => {
  const creatureMat = read('./creatures/material.ts');
  assert.match(
    creatureMat,
    /material\.customProgramCacheKey = \(\) =>\s*`creature_v2_\$\{animation\}_\$\{eyes \? 'eyes' : 'body'\}`;/
  );

  const batcher = read('./staticBatcher.ts');
  assert.match(
    batcher,
    /const megaMaterialCache = new Map<string, THREE\.MeshStandardMaterial>\(\);/
  );
  assert.match(batcher, /const getMegaMaterial = \(bucket: MegaBucket\)/);
  assert.doesNotMatch(batcher, /for \(const name of \[\.\.\.commonAttrs\]\)/);

  const geomMerge = read('./builders/geometryMerge.ts');
  assert.match(geomMerge, /function prepareGeometriesForMerge\(/);
  assert.doesNotMatch(geomMerge, /for \(const child of \[\.\.\.g\.children\]\)/);

  const engine = read('./CitylitEngine.ts');
  assert.match(engine, /const pendingCompile = this\.compileObjectForComposer\(root, true\);/);
  assert.match(engine, /!this\.composer &&/);
  assert.match(engine, /const maxWarmPerSlice = this\.mobileProfile\.isMobileGpu \? 1 : 2;/);
});
