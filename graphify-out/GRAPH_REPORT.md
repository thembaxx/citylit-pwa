# Graph Report - citylit-pwa  (2026-12-01)

## Corpus Check
- 241 files · ~484,417 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 11 file(s) not represented in the graph (top: .woff2 4, (none) 3, .css 2)

## Summary
- 2450 nodes · 7163 edges · 92 communities (85 shown, 7 thin omitted)
- Extraction: 97% EXTRACTED · 3% INFERRED · 0% AMBIGUOUS · INFERRED: 250 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `ca95d4b5`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- landmarksB.ts
- MiniaturePass
- verify_phase2.mjs
- lightingRig.ts
- server.js
- App.tsx
- placesSliceBuilders.ts
- placesShaders.ts
- WeatherWidget.tsx
- dioramaKit.ts
- animalKit.ts
- PassportModal.tsx
- CitylitEngine
- compilerOptions
- citylit.ts
- osmSlice.ts
- plinthProfiles.ts
- terrainHeight.ts
- viewportFraming.ts
- ambientAudio.ts
- prepareCanvasTexture
- playwright
- plinthKit.ts
- habitat.ts
- InfoDrawer.tsx
- motion.ts
- CitylitEngine.ts
- .oxfmtrc.json
- .oxlintrc.json
- landmarkGeometryAudit.test.ts
- albedoAudit.ts
- scripts
- applyDioramaUpgrade
- with
- placesClouds.ts
- material.ts
- PlacesOverlay.tsx
- overrides
- capture-contact-sheets.mjs
- ScaleRulerModal.tsx
- siteVisuals.ts
- .frame
- ref_node_assert
- run
- osmService.ts
- measure-idle-pacing.mjs
- species.ts
- placesInteriors.ts
- qualityBenchmark.ts
- DaylightBirdsController
- compare-metrics.mjs
- AmbientAudioController
- nativeHost.ts
- season.ts
- fitMath.ts
- WebGPUSceneRenderer
- skyEvents.ts
- capture-visual-matrix.mjs
- WebGLSceneRenderer
- globeScene.ts
- InfoDrawer.tsx
- run
- wildlife.ts
- LandmarkBiome
- siteAtmosphere.ts
- check-exposure.mjs
- CreatureTier
- budget.ts
- contact-sheet.ts
- framePacing.ts
- vite.config.ts
- .constructor
- run-qa-capture.mjs
- benchmark-performance.mjs
- CreatureField
- Sheet.tsx
- probe-creature-sites.mjs
- createRenderer.ts
- webgpuPostFX.ts
- package.json
- creaturesLab.ts
- cloudShape.ts
- createWebGPUCompat
- addCraftedRim
- .constructor
- webgpuCompat.ts
- tide.test.ts
- placesScene.ts
- addSiteMotion
- AnimalScaffold

## God Nodes (most connected - your core abstractions)
1. `CitylitEngine` - 162 edges
2. `add()` - 116 edges
3. `M()` - 95 edges
4. `C()` - 92 edges
5. `CB()` - 82 edges
6. `App()` - 70 edges
7. `MStone()` - 66 edges
8. `mergeByMaterial()` - 60 edges
9. `R()` - 59 edges
10. `addStreetLampSet()` - 56 edges

## Surprising Connections (you probably didn't know these)
- `CompassProps` --references--> `CitylitEngine`  [EXTRACTED]
  src/components/Compass.tsx → src/three/CitylitEngine.ts
- `ScaleReferenceEntry` --references--> `ScaleReferenceKind`  [EXTRACTED]
  src/three/builders/dioramaKit.ts → src/types/citylit.ts
- `AtmosphereSite` --references--> `LandmarkBiome`  [EXTRACTED]
  src/three/siteAtmosphere.ts → src/types/citylit.ts
- `CreatureEnvSnapshot` --references--> `CreatureTier`  [EXTRACTED]
  src/three/creatures/env.ts → src/three/creatures/budget.ts
- `currentTimeBand()` --calls--> `timeBandForHour()`  [EXTRACTED]
  src/three/creatures/env.ts → src/three/creatures/habitat.ts

## Import Cycles
- None detected.

## Communities (92 total, 7 thin omitted)

### Community 0 - "landmarksB.ts"
Cohesion: 0.05
Nodes (241): headingYaw(), leftLaneOffset(), normalizePlanar(), PlanarVector, registerBeacons(), addAnchor(), addBaseScatter(), addBollards() (+233 more)

### Community 2 - "verify_phase2.mjs"
Cohesion: 0.38
Nodes (10): captureSite(), main(), orbit(), setFullscreen(), setHourViaScrubber(), setWeatherControls(), sleep(), waitAnimationFrames() (+2 more)

### Community 3 - "lightingRig.ts"
Cohesion: 0.08
Nodes (38): clamp01(), LiveWeatherVisual, liveWeatherVisual(), SeasonWeights, MID_MONTH_DAY, solarDeclination(), southernSunDirection(), AUTO_EXPOSURE_ADAPT_RATE (+30 more)

### Community 4 - "server.js"
Cohesion: 0.20
Nodes (6): express@5.3.0, express, app, __dirname, distDir, __filename

### Community 5 - "App.tsx"
Cohesion: 0.08
Nodes (54): App(), INITIAL_GLOBE, INITIAL_ROUTE_ID, PassportModal, readInitialLandmarkIndex(), AudioVisualizerBar(), BootSplash(), BootSplashProps (+46 more)

### Community 6 - "placesSliceBuilders.ts"
Cohesion: 0.08
Nodes (41): catmullRom(), RoadControlPoint, RoadSample, sampleRoadRibbon(), treeMaterial(), BespokeInteriorContext, BespokeInteriorKind, createCutawayWaterTopMaterial() (+33 more)

### Community 7 - "placesShaders.ts"
Cohesion: 0.15
Nodes (19): bindVolumetricFogUniforms(), patchPlacesVolumetricFog(), PlacesSliceEmitterSpec, WaterConfluenceSpec, WaterTideSpec, CLOUD_FRAGMENT, CLOUD_VERTEX, NOISE_GLSL (+11 more)

### Community 8 - "WeatherWidget.tsx"
Cohesion: 0.07
Nodes (43): HourlyForecast(), HourlyForecastProps, ANIMATED_BY_CONDITION, WeatherIconCondition, WeatherIconProps, pad2(), PRESET_ICONS, PresetKey (+35 more)

### Community 9 - "dioramaKit.ts"
Cohesion: 0.05
Nodes (51): getAnimalSeasonMonth(), accentFor(), addLampWaterReflections(), addWetRoadStreaks(), addWildlifeLayer(), AnchorKind, appendLayerTargets(), CorniceBandSpec (+43 more)

### Community 10 - "animalKit.ts"
Cohesion: 0.09
Nodes (31): advanceAnimalTime(), AnimalLodSpec, AnimalMember, AnimalPose, AnimalScaffoldSpec, animalSeasonForMonth(), AnimalVec3, ArticulationAxis (+23 more)

### Community 11 - "PassportModal.tsx"
Cohesion: 0.10
Nodes (25): LandmarkCardProps, CATEGORY_COLORS, PASSPORT_TABS, PassportModal(), PassportModalProps, PassportTab, ProvinceRing(), ProvinceRingProps (+17 more)

### Community 12 - "CitylitEngine"
Cohesion: 0.05
Nodes (6): resetSceneDynamicLists(), setContactShadowFade(), SwayItem, WetMaterialEntry, CitylitEngine, streetLampNightFactor()

### Community 13 - "compilerOptions"
Cohesion: 0.11
Nodes (18): compilerOptions, allowImportingTsExtensions, isolatedModules, jsx, lib, module, moduleDetection, moduleResolution (+10 more)

### Community 14 - "citylit.ts"
Cohesion: 0.07
Nodes (39): BUILTIN_MIXER_PRESETS, DEFAULT_MIXER, FPS_OPTIONS, MIXER_CHANNELS, MOTION_OPTIONS, QUALITY_OPTIONS, readCustomPresets(), RENDERER_OPTIONS (+31 more)

### Community 15 - "osmSlice.ts"
Cohesion: 0.18
Nodes (17): LocalPoint, OsmArea, OsmBuilding, StreetLampSpec, centroid(), clamp(), createOsmSlice(), createRibbon() (+9 more)

### Community 16 - "plinthProfiles.ts"
Cohesion: 0.30
Nodes (13): clamp(), bouldersGroundHeight(), fbm2(), getPilotGroundHeightFn(), hash2(), krugerGroundHeight(), noise2(), orlandoGroundHeight() (+5 more)

### Community 17 - "terrainHeight.ts"
Cohesion: 0.31
Nodes (7): computeTerrainContactLift(), createTerrainHeightSampler(), createTriangulatedTerrainSampler(), TerrainGridSamplerOptions, TerrainSurfaceNormal, TriangulatedTerrainSampler, addInstancedRocks()

### Community 18 - "viewportFraming.ts"
Cohesion: 0.10
Nodes (25): clampShift(), EMPTY_INSETS, FramingPlan, freeFitFactor(), freeRect(), isCompactViewport(), LayoutMode, layoutModeFor() (+17 more)

### Community 19 - "ambientAudio.ts"
Cohesion: 0.15
Nodes (15): AnimalAudioEvent, BIOME_HAPTIC_PATTERNS, clamp01(), equalPower(), FilterBand, REGION_HAPTIC_ACCENTS, smoothBell(), smoothstep() (+7 more)

### Community 20 - "prepareCanvasTexture"
Cohesion: 0.06
Nodes (56): windowPaneMaterial(), applyDissolveToShader(), cascadeize(), flagWindy(), getBrushedNormalTexture(), getBrushedRoughnessTexture(), getCanvasBumpTexture(), getCanvasNormalTexture() (+48 more)

### Community 21 - "playwright"
Cohesion: 0.09
Nodes (11): devDependencies, playwright@^1.65.1, puppeteer@^25.18.1, playwright, errors, errors, names, errors (+3 more)

### Community 22 - "plinthKit.ts"
Cohesion: 0.14
Nodes (22): formatDmsCoords(), getPlinthOutlinePoints, mapDomainToPlinth, PlinthSiteSpec, UndergroundStoryKind, TerrainNormal, terrainNormalFromTangents(), TerrainTangent (+14 more)

### Community 23 - "habitat.ts"
Cohesion: 0.17
Nodes (20): DAY, tierDensity(), clampHour(), HabitatConditions, habitatForSpecies(), HABITATS, habitatSeasonForMonth(), matchesList() (+12 more)

### Community 24 - "InfoDrawer.tsx"
Cohesion: 0.14
Nodes (24): downloadJson(), kmForItinerary(), MyCitylitSheet(), MyCitylitSheetProps, MyCitylitTab, TABS, VisitDetailsEditor(), haversineKm() (+16 more)

### Community 25 - "motion.ts"
Cohesion: 0.05
Nodes (58): motion, @phosphor-icons/react, react, ambientAudio, AudioVisualizerBarProps, DARK_PALETTE, LIGHT_PALETTE, CARDINAL_TARGETS (+50 more)

### Community 26 - "CitylitEngine.ts"
Cohesion: 0.04
Nodes (57): BeaconAnchor, beaconGeo, collectBeacons(), createBeaconMesh(), LANDMARK_BUILDERS, glowMaterials, wetMaterials, audioForward (+49 more)

### Community 27 - ".oxfmtrc.json"
Cohesion: 0.22
Nodes (8): ignorePatterns, printWidth, $schema, semi, singleQuote, tabWidth, trailingComma, useTabs

### Community 28 - ".oxlintrc.json"
Cohesion: 0.22
Nodes (8): categories, correctness, suspicious, ignorePatterns, plugins, rules, react/react-in-jsx-scope, $schema

### Community 29 - "landmarkGeometryAudit.test.ts"
Cohesion: 0.22
Nodes (8): standPolygonOverflow(), material, canvas, auditStandContainment(), isStandGeometry(), labelFor(), StandAuditOptions, StandOverflow

### Community 30 - "albedoAudit.ts"
Cohesion: 0.18
Nodes (23): ALBEDO_CONTRACT, AlbedoAudit, AlbedoBand, auditAlbedo(), auditHeroLuminance(), clamp(), conditionSurfaceHex(), DEFAULT_SATURATION_REDUCTION (+15 more)

### Community 31 - "scripts"
Cohesion: 0.12
Nodes (16): scripts, build, dev, format, format:check, lint, preview, qa:capture (+8 more)

### Community 32 - "applyDioramaUpgrade"
Cohesion: 0.16
Nodes (20): addCreatureLife(), addEdgeWaterfall(), addRimEdgeContinuity(), addScaleReference(), addSoaringBirds(), addSquareWaterPlate(), applyDioramaUpgrade(), buildSpatialSources() (+12 more)

### Community 33 - "with"
Cohesion: 0.11
Nodes (17): jobs, verify, name, on, pull_request, push, branches, name (+9 more)

### Community 34 - "placesClouds.ts"
Cohesion: 0.29
Nodes (7): CloudDrift, cloudDrift(), CloudAssets, CloudPuffInstance, createCloudPuffMesh(), createSliceCloudLayer(), SliceCloudLayer

### Community 35 - "material.ts"
Cohesion: 0.20
Nodes (11): CreatureAnimation, createCreatureMaterial(), CREATURE_ANIM_STATES, CREATURE_STATE_VALUE, CREATURE_UNIFORMS, CreatureMaterialOptions, CreatureUniforms, deformation() (+3 more)

### Community 36 - "PlacesOverlay.tsx"
Cohesion: 0.06
Nodes (53): GlobeOverlayProps, EditorialMarkers(), EditorialSources(), MOBILE_WEATHER_ICONS, placeCardCondition(), PlacesOverlay(), PlacesOverlayProps, QUICK_TIMES (+45 more)

### Community 37 - "overrides"
Cohesion: 0.33
Nodes (5): allowBuilds, puppeteer, overrides, three, workbox-build>glob

### Community 38 - "capture-contact-sheets.mjs"
Cohesion: 0.17
Nodes (16): acquirePageTarget(), BASELINE_PATH, captureHour(), CdpSession, checkPerfGuardrails(), HOUR_KEYS, main(), pad() (+8 more)

### Community 39 - "ScaleRulerModal.tsx"
Cohesion: 0.11
Nodes (26): barWidth(), REFERENCE_OPTIONS, RulerRow, RulerScale, RulerSort, SCALE_OPTIONS, ScaleRulerModal(), ScaleRulerModalProps (+18 more)

### Community 40 - "siteVisuals.ts"
Cohesion: 0.12
Nodes (20): BIOME_FALLBACK, normalizeRuleKey(), REGIONAL_PALETTES, RegionalPalette, RegionalPaletteKey, resolveRegionalPalette(), rule(), SITE_RULES (+12 more)

### Community 42 - ".frame"
Cohesion: 0.08
Nodes (10): updateWetSurfaces(), setSpatialListener(), publishCreatureEnvironment(), auditLandmarkGeometry(), LandmarkGeometryAudit, LandmarkGeometryAuditOptions, objectLabel(), updateBounceLightMood() (+2 more)

### Community 44 - "ref_node_assert"
Cohesion: 0.11
Nodes (13): vite, condenseHistoryText(), splitSentences(), bridgeStayAnchors(), catenaryArchHeight(), StayAnchor, adjacentRouteStop(), GOLDEN_HOUR_END (+5 more)

### Community 45 - "run"
Cohesion: 0.38
Nodes (5): CDP, i0(), listTargets(), run(), sleep()

### Community 46 - "osmService.ts"
Cohesion: 0.15
Nodes (17): cacheKey(), fallbackPatch(), GEO_CACHE, loadElevation(), loadOsmPlace(), MEMORY_CACHE, MEMORY_CACHE_SIZES, OsmRoad (+9 more)

### Community 47 - "measure-idle-pacing.mjs"
Cohesion: 0.15
Nodes (5): cdp, CdpSession, ROOT, server, tab

### Community 48 - "species.ts"
Cohesion: 0.19
Nodes (29): AssembledGeometry, assembleParts(), AXIS_DEFAULT, axisId(), ball(), box(), buildBat(), buildButterfly() (+21 more)

### Community 49 - "placesInteriors.ts"
Cohesion: 0.09
Nodes (51): BESPOKE_INTERIORS, buildThemedInterior(), bx(), co(), colonnade(), compactShell(), cy(), emptyMats() (+43 more)

### Community 50 - "qualityBenchmark.ts"
Cohesion: 0.09
Nodes (13): BenchmarkConfig, BenchmarkTier, CachedBenchmark, computeFrameStats(), DEFAULT_BENCHMARK_CONFIG, FrameStats, FrameTimeBenchmark, percentile() (+5 more)

### Community 51 - "DaylightBirdsController"
Cohesion: 0.13
Nodes (13): computeBirdSpawnIntervalSec(), computeFoliageSwayAngle(), computeFoliageWindStrength(), isDaylightForBirds(), BIOME_PALETTES, BirdAgent, BirdPalette, BirdState (+5 more)

### Community 52 - "compare-metrics.mjs"
Cohesion: 0.12
Nodes (12): fakeCtx, rows, after, afterByKey, before, breaches, key(), mean() (+4 more)

### Community 53 - "AmbientAudioController"
Cohesion: 0.13
Nodes (3): AmbientAudioController, extractRegionName(), AmbientSiteProfile

### Community 54 - "nativeHost.ts"
Cohesion: 0.31
Nodes (6): detectNativeHost(), hasCinematicHost(), isHost(), NativeCinematicHost, nativeHostUrl(), Window

### Community 55 - "season.ts"
Cohesion: 0.30
Nodes (10): getSeasonMonth(), isSpeciesBlooming(), monthToSeasonWeights(), normalizeMonth(), PLANT_SPECIES, PlantSpecies, PlantSpeciesInfo, setSeasonMonth() (+2 more)

### Community 56 - "fitMath.ts"
Cohesion: 0.13
Nodes (32): boundsFitPlinth(), boundsFitStand(), fitBoundsToPlinth(), fitBoundsToStand(), footprintInsidePolygon(), innerStandPolygon(), PlanarBounds, PLINTH_FRAME_WIDTH (+24 more)

### Community 58 - "skyEvents.ts"
Cohesion: 0.21
Nodes (15): dayIndex(), daysInMonth(), entryIntensity(), EVENT_PRIORITY, formatWhen(), getSkyEvent(), getUpcomingSkyEvents(), MONTH_LABELS (+7 more)

### Community 59 - "capture-visual-matrix.mjs"
Cohesion: 0.32
Nodes (7): captureState(), Cdp, main(), parseCli(), sampleEval(), sleep(), stateEval()

### Community 61 - "globeScene.ts"
Cohesion: 0.07
Nodes (45): three, AFRICA_POLYS, ENCLAVE_POLYS, GLOBE_NEIGHBOR_LABELS, GLOBE_PROVINCES, NEIGHBOR_POLYS, PROVINCE_STYLE, ProvinceGlobeEntry (+37 more)

### Community 62 - "InfoDrawer.tsx"
Cohesion: 0.12
Nodes (24): formatCoords(), INFO_TABS, InfoDrawer(), InfoDrawerProps, InfoDrawerTab, LANDMARK_DETAILS, LandmarkDetail, COMPACT_BREAKPOINT_PX (+16 more)

### Community 63 - "run"
Cohesion: 0.36
Nodes (5): CDP, clickAria(), listTargets(), run(), sleep()

### Community 64 - "wildlife.ts"
Cohesion: 0.25
Nodes (9): IDLES, KINDS, SEASONS, WILDLIFE, WildlifeSpot, AnimalIdle, AnimalKind, AnimalSeason (+1 more)

### Community 66 - "siteAtmosphere.ts"
Cohesion: 0.17
Nodes (14): AtmosphereEffect, AtmosphereLayer, AtmosphereProfile, AtmosphereSceneController, AtmosphereSite, AtmosphereUpdateOptions, BIOME_EFFECTS, createAtmosphereScene() (+6 more)

### Community 67 - "check-exposure.mjs"
Cohesion: 0.22
Nodes (8): dir, evaluate(), files, pending, send(), target, { values, positionals }, ws

### Community 68 - "CreatureTier"
Cohesion: 0.13
Nodes (9): CreatureTier, CreatureEffectsStats, DEFAULT_DUST_COLOR, DEFAULT_RIPPLE_COLOR, DEFAULT_SPLASH_COLOR, POOL_CAPS, CreatureLayer, CreatureLayerOptions (+1 more)

### Community 69 - "budget.ts"
Cohesion: 0.14
Nodes (9): CREATURE_TIER_CAPS, CREATURE_TIER_LABELS, CreatureBudget, CreatureBudgetStats, CreaturePriority, CreatureReservation, PRIORITY_WEIGHT, TierCaps (+1 more)

### Community 70 - "contact-sheet.ts"
Cohesion: 0.25
Nodes (8): build(), engine, grid, hour, params, stage, status, syncButtons()

### Community 71 - "framePacing.ts"
Cohesion: 0.31
Nodes (8): DEFAULT_QUIET_SECONDS, FramePacingInput, frameThrottleMs(), IDLE_QUIET_MS, IDLE_REDUCED_MS, IDLE_SOFTWARE_MS, stageQuiet(), StageQuietInput

### Community 72 - "vite.config.ts"
Cohesion: 0.25
Nodes (6): @tailwindcss/vite@4.3.5, vite-plugin-pwa@2.0.0, @vitejs/plugin-react@6.3.0, @tailwindcss/vite, vite-plugin-pwa, @vitejs/plugin-react

### Community 73 - ".constructor"
Cohesion: 0.20
Nodes (10): angularDistance(), createRng(), easeOutBack(), hashString(), mulberry32(), poissonInterval(), ScatterOptions, scatterRing() (+2 more)

### Community 74 - "run-qa-capture.mjs"
Cohesion: 0.17
Nodes (10): puppeteer, startQaServer(), args, explicitBaseUrl, explicitCdp, port, requestedCdp, requestedUrl (+2 more)

### Community 75 - "benchmark-performance.mjs"
Cohesion: 0.16
Nodes (10): idleSeconds, switchCount, { values }, outDir, results, viewports, delta(), loadStats() (+2 more)

### Community 76 - "CreatureField"
Cohesion: 0.15
Nodes (11): angleDelta(), CreatureField, CreatureFieldOptions, CreatureFieldStats, M_PERCH, CreatureZone, SpeciesId, CreatureAnimState (+3 more)

### Community 77 - "Sheet.tsx"
Cohesion: 0.13
Nodes (17): react-dom, Sheet(), SheetProps, SheetSide, useFocusTrap(), shouldDismiss(), clearSafeArea(), EMPTY (+9 more)

### Community 78 - "probe-creature-sites.mjs"
Cohesion: 0.50
Nodes (3): failed, report, sites

### Community 81 - "createRenderer.ts"
Cohesion: 0.14
Nodes (12): createWebGLRendererSelection(), decideRendererBackend(), GPUCapableNavigator, readRendererPreference(), RendererProbe, selectRenderer(), StubWindow, wantsMsaa() (+4 more)

### Community 84 - "webgpuPostFX.ts"
Cohesion: 0.11
Nodes (9): MiniatureGradeOptions, BloomModule, DOFModule, makeUniforms(), SSAOModule, TSL, Uniforms, WebGPUModule (+1 more)

### Community 85 - "package.json"
Cohesion: 0.07
Nodes (40): dependencies, goeist@0.1.0, motion@14.14.0, n8ao@2.1.0, oxfmt@0.79.0, oxlint@1.94.0, @phosphor-icons/react@2.1.10, react@19.3.1 (+32 more)

### Community 86 - "creaturesLab.ts"
Cohesion: 0.09
Nodes (22): KEY_DAY, KEY_NIGHT, KEY_WARM, labelled(), mountCreaturesLab(), SKY_DAWN, SKY_DAY, SKY_DUSK (+14 more)

### Community 87 - "cloudShape.ts"
Cohesion: 0.36
Nodes (7): cloudOpacity(), LOBES, sampleCloudDensity(), smoothstep(), addDioramaClouds(), getDioramaCloudMat(), getDioramaCloudTexture()

### Community 91 - "createWebGPUCompat"
Cohesion: 0.41
Nodes (12): createWebGPUCompat(), convert(), findAlphaUniform(), findColorUniform(), findIntensityUniform(), tryGroundSheen(), tryHorizonRing(), trySkyMaterial() (+4 more)

### Community 93 - "addCraftedRim"
Cohesion: 0.47
Nodes (6): addCraftedRim(), addSquareRim(), addSquareStandUnderside(), getRimMaterial(), getStandUndersideGeometry(), paintStandColors()

### Community 95 - ".constructor"
Cohesion: 0.10
Nodes (13): attachEquirect(), buildProbeData(), Equirect, HORIZ_DIRS, installGI(), probeGrid, probeOrigin, probeSize (+5 more)

### Community 97 - "webgpuCompat.ts"
Cohesion: 0.15
Nodes (9): createSceneRenderer(), RendererSelection, ALPHA_UNIFORMS, COLOR_UNIFORMS, INTENSITY_UNIFORMS, TSLModule, UniformLink, UV_MAP_KEYS (+1 more)

### Community 100 - "tide.test.ts"
Cohesion: 0.60
Nodes (4): computeCoastalTideOffset(), TIDE_CENTER_OFFSET, TIDE_HALF_AMPLITUDE, TIDE_WAVE_AMPLITUDE

### Community 101 - "placesScene.ts"
Cohesion: 0.17
Nodes (15): OsmPlaceData, createContactShadowMaterial(), createPlacesScene(), ExplorerInfo, HERO_CAM, HERO_TARGET, PlacesController, createPlacesShaderEnv() (+7 more)

### Community 103 - "addSiteMotion"
Cohesion: 0.50
Nodes (4): addSiteMotion(), addWeatherFx(), stream(), normalMapsActive()

## Knowledge Gaps
- **7 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `three` connect `globeScene.ts` to `landmarksB.ts`, `lightingRig.ts`, `placesSliceBuilders.ts`, `placesShaders.ts`, `dioramaKit.ts`, `animalKit.ts`, `osmSlice.ts`, `terrainHeight.ts`, `prepareCanvasTexture`, `plinthKit.ts`, `habitat.ts`, `CitylitEngine.ts`, `landmarkGeometryAudit.test.ts`, `placesClouds.ts`, `material.ts`, `.frame`, `species.ts`, `placesInteriors.ts`, `DaylightBirdsController`, `compare-metrics.mjs`, `siteAtmosphere.ts`, `CreatureTier`, `CreatureField`, `createRenderer.ts`, `webgpuPostFX.ts`, `package.json`, `creaturesLab.ts`, `.constructor`, `webgpuCompat.ts`, `placesScene.ts`?**
  _High betweenness centrality (0.238) - this node is a cross-community bridge._
- **Should `landmarksB.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.05332270916334662 - nodes in this community are weakly interconnected._
- **Why does `CitylitEngine` connect `CitylitEngine` to `landmarksB.ts`, `MiniaturePass`, `App.tsx`, `WeatherWidget.tsx`, `animalKit.ts`, `PassportModal.tsx`, `citylit.ts`, `viewportFraming.ts`, `prepareCanvasTexture`, `motion.ts`, `CitylitEngine.ts`, `ScaleRulerModal.tsx`, `siteVisuals.ts`, `.frame`, `qualityBenchmark.ts`, `DaylightBirdsController`, `fitMath.ts`, `siteAtmosphere.ts`, `contact-sheet.ts`, `framePacing.ts`, `createRenderer.ts`, `.constructor`, `placesScene.ts`?**
  _High betweenness centrality (0.088) - this node is a cross-community bridge._
- **Should `lightingRig.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.0753045404208195 - nodes in this community are weakly interconnected._
- **Why does `puppeteer` connect `run-qa-capture.mjs` to `playwright`, `benchmark-performance.mjs`, `package.json`?**
  _High betweenness centrality (0.067) - this node is a cross-community bridge._
- **Should `App.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.07785547785547786 - nodes in this community are weakly interconnected._
- **Should `placesSliceBuilders.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.08350951374207188 - nodes in this community are weakly interconnected._