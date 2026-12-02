# Graph Report - citylit-pwa  (2026-12-02)

## Corpus Check
- 258 files · ~489,192 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 26 file(s) not represented in the graph (top: .xml 5, (none) 4, .woff2 4)

## Summary
- 2552 nodes · 7315 edges · 108 communities (92 shown, 16 thin omitted)
- Extraction: 97% EXTRACTED · 3% INFERRED · 0% AMBIGUOUS · INFERRED: 251 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `e5abfd3e`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- landmarksB.ts
- native/src/App.tsx
- verify_phase2.mjs
- lightingRig.ts
- server.js
- App.tsx
- placesSliceBuilders.ts
- placesShaders.ts
- WeatherWidget.tsx
- dioramaKit.ts
- animalKit.ts
- landmarks.ts
- CitylitEngine
- compilerOptions
- SettingsModal.tsx
- placesScene.ts
- plinthProfiles.ts
- CreatureTier
- viewportFraming.ts
- LandmarkCard.tsx
- prepareCanvasTexture
- playwright
- plinthKit.ts
- layer.ts
- .fitHeroCamera
- motion.ts
- CitylitEngine.ts
- .oxfmtrc.json
- .oxlintrc.json
- standAudit.ts
- albedoAudit.ts
- scripts
- applyDioramaUpgrade
- with
- placesClouds.ts
- layout-audit.mjs
- PlacesOverlay.tsx
- overrides
- capture-contact-sheets.mjs
- ScaleRulerModal.tsx
- siteVisuals.ts
- globeScene.ts
- SceneRenderer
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
- vehicleLightKit.ts
- SkyEvent
- run
- wildlife.ts
- AppDelegate.swift
- siteAtmosphere.ts
- check-exposure.mjs
- AnimalScaffold
- budget.ts
- contact-sheet.ts
- framePacing.ts
- vite.config.ts
- .constructor
- run-qa-capture.mjs
- benchmark-performance.mjs
- CreatureField
- .frame
- PassportModal.tsx
- WebGPUPostFX
- three
- createRenderer.ts
- roadRibbon.ts
- timePresets.ts
- webgpuPostFX.ts
- package.json
- creaturesLab.ts
- cloudShape.ts
- landmarks.ts
- native/tsconfig.json
- createWebGPUCompat
- MainActivity.kt
- addCraftedRim
- app.json
- .constructor
- addWildlifeLayer
- webgpuCompat.ts
- Sheet.tsx
- globalIllumination.ts
- windowLights.ts
- MiniaturePass
- windParticles.ts
- landmarkGeometry.ts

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
- `AtmosphereSite` --references--> `LandmarkBiome`  [EXTRACTED]
  src/three/siteAtmosphere.ts → src/types/citylit.ts
- `currentTimeBand()` --calls--> `timeBandForHour()`  [EXTRACTED]
  src/three/creatures/env.ts → src/three/creatures/habitat.ts
- `main()` --indirect_call--> `setupEval()`  [INFERRED]
  scripts/capture-visual-matrix.mjs → scripts/capture-contact-sheets.mjs
- `matchingLandmarks()` --calls--> `filterLandmarks()`  [EXTRACTED]
  apps/native/src/App.tsx → src/lib/landmarkSearch.ts

## Import Cycles
- None detected.

## Communities (108 total, 16 thin omitted)

### Community 0 - "landmarksB.ts"
Cohesion: 0.05
Nodes (244): headingYaw(), leftLaneOffset(), normalizePlanar(), PlanarVector, registerBeacons(), addAnchor(), addBaseScatter(), addBollards() (+236 more)

### Community 1 - "native/src/App.tsx"
Cohesion: 0.05
Nodes (52): dependencies, nitro-mmkv@0.2.1, nitro-ui-cli@0.2.1, nitro-ui-core@0.2.1, nitro-ui-glass@0.2.1, nitro-ui-navigation@0.2.1, nitro-ui-renderer@0.2.1, react@19.3.0 (+44 more)

### Community 2 - "verify_phase2.mjs"
Cohesion: 0.38
Nodes (10): captureSite(), main(), orbit(), setFullscreen(), setHourViaScrubber(), setWeatherControls(), sleep(), waitAnimationFrames() (+2 more)

### Community 3 - "lightingRig.ts"
Cohesion: 0.06
Nodes (43): clamp01(), LiveWeatherVisual, liveWeatherVisual(), SeasonWeights, MID_MONTH_DAY, solarDeclination(), southernSunDirection(), AUTO_EXPOSURE_ADAPT_RATE (+35 more)

### Community 4 - "server.js"
Cohesion: 0.20
Nodes (6): express@5.3.0, express, app, __dirname, distDir, __filename

### Community 5 - "App.tsx"
Cohesion: 0.07
Nodes (48): App(), INITIAL_GLOBE, INITIAL_ROUTE_ID, readInitialLandmarkIndex(), BootSplash(), BootSplashProps, MyCitylitSheetProps, slugifyLandmark() (+40 more)

### Community 6 - "placesSliceBuilders.ts"
Cohesion: 0.09
Nodes (41): getSeasonMonth(), computeTerrainContactLift(), createTerrainHeightSampler(), createTriangulatedTerrainSampler(), TerrainGridSamplerOptions, TerrainSurfaceNormal, TriangulatedTerrainSampler, createCloudPuffMesh() (+33 more)

### Community 7 - "placesShaders.ts"
Cohesion: 0.11
Nodes (24): BespokeInteriorContext, bindVolumetricFogUniforms(), createStrataTerrainMaterial(), PlacesShaderEnvironment, PlacesSliceEmitterSpec, WaterConfluenceSpec, WaterTideSpec, SliceSharedAssets (+16 more)

### Community 8 - "WeatherWidget.tsx"
Cohesion: 0.07
Nodes (46): HourlyForecast(), HourlyForecastProps, placeCardCondition(), AnimatedNumber(), ANIMATED_BY_CONDITION, WeatherIcon(), WeatherIconCondition, WeatherIconProps (+38 more)

### Community 9 - "dioramaKit.ts"
Cohesion: 0.05
Nodes (49): accentFor(), addLampWaterReflections(), addSiteMotion(), addWeatherFx(), addWetRoadStreaks(), AnchorKind, CorniceBandSpec, DioramaFx (+41 more)

### Community 10 - "animalKit.ts"
Cohesion: 0.09
Nodes (31): advanceAnimalTime(), AnimalLodSpec, AnimalMember, AnimalPose, AnimalScaffoldSpec, animalSeasonForMonth(), AnimalVec3, ArticulationAxis (+23 more)

### Community 11 - "landmarks.ts"
Cohesion: 0.17
Nodes (21): downloadJson(), kmForItinerary(), MyCitylitSheet(), MyCitylitTab, TABS, VisitDetailsEditor(), PillNavigation(), LANDMARKS (+13 more)

### Community 12 - "CitylitEngine"
Cohesion: 0.08
Nodes (4): SwayItem, WetMaterialEntry, CitylitEngine, NoteCategory

### Community 13 - "compilerOptions"
Cohesion: 0.11
Nodes (18): compilerOptions, allowImportingTsExtensions, isolatedModules, jsx, lib, module, moduleDetection, moduleResolution (+10 more)

### Community 14 - "SettingsModal.tsx"
Cohesion: 0.06
Nodes (43): ambientAudio, AudioVisualizerBar(), AudioVisualizerBarProps, DARK_PALETTE, LIGHT_PALETTE, BUILTIN_MIXER_PRESETS, DEFAULT_MIXER, FPS_OPTIONS (+35 more)

### Community 15 - "placesScene.ts"
Cohesion: 0.09
Nodes (32): HIGHLIGHT_COLORS, LocalPoint, OsmArea, OsmBuilding, OsmPlaceData, StreetLampSpec, centroid(), clamp() (+24 more)

### Community 16 - "plinthProfiles.ts"
Cohesion: 0.30
Nodes (13): clamp(), bouldersGroundHeight(), fbm2(), formatDmsCoords(), getPilotGroundHeightFn(), hash2(), krugerGroundHeight(), noise2() (+5 more)

### Community 17 - "CreatureTier"
Cohesion: 0.13
Nodes (9): CreatureTier, CreatureEffectsStats, DEFAULT_DUST_COLOR, DEFAULT_RIPPLE_COLOR, DEFAULT_SPLASH_COLOR, POOL_CAPS, CreatureEnvSnapshot, CreatureLayer (+1 more)

### Community 18 - "viewportFraming.ts"
Cohesion: 0.14
Nodes (23): clampShift(), EMPTY_INSETS, FramingPlan, freeFitFactor(), freeRect(), isCompactViewport(), LayoutMode, layoutModeFor() (+15 more)

### Community 19 - "LandmarkCard.tsx"
Cohesion: 0.08
Nodes (33): GalleryDialog(), GalleryModal(), GalleryModalProps, airQualityInsight(), CAMERA_PRESETS, cardContentVariants, CARDINALS, cardItemVariants (+25 more)

### Community 20 - "prepareCanvasTexture"
Cohesion: 0.09
Nodes (42): treeMaterial(), applyDissolveToShader(), cascadeize(), flagWindy(), getBrushedNormalTexture(), getBrushedRoughnessTexture(), getCanvasBumpTexture(), getCanvasNormalTexture() (+34 more)

### Community 21 - "playwright"
Cohesion: 0.07
Nodes (14): devDependencies, playwright@^1.65.1, puppeteer@^25.18.1, playwright, errors, errors, names, errors (+6 more)

### Community 22 - "plinthKit.ts"
Cohesion: 0.16
Nodes (23): getPlinthOutlinePoints, mapDomainToPlinth, PlinthSiteSpec, UndergroundStoryKind, getStandOutlinePoints(), mapStandDomain(), TerrainNormal, terrainNormalFromTangents() (+15 more)

### Community 23 - "layer.ts"
Cohesion: 0.17
Nodes (22): DAY, tierDensity(), clampHour(), HabitatConditions, HabitatEntry, habitatForSpecies(), HABITATS, habitatSeasonForMonth() (+14 more)

### Community 25 - "motion.ts"
Cohesion: 0.06
Nodes (47): motion, CARDINAL_TARGETS, CARDINALS_8, Compass(), CompassProps, formatBearing(), TICKS, formatCoords() (+39 more)

### Community 26 - "CitylitEngine.ts"
Cohesion: 0.05
Nodes (44): STAND_BLOCK_HALF, BeaconAnchor, beaconGeo, collectBeacons(), createBeaconMesh(), LANDMARK_BUILDERS, glowMaterials, resetSceneDynamicLists() (+36 more)

### Community 27 - ".oxfmtrc.json"
Cohesion: 0.22
Nodes (8): ignorePatterns, printWidth, $schema, semi, singleQuote, tabWidth, trailingComma, useTabs

### Community 28 - ".oxlintrc.json"
Cohesion: 0.22
Nodes (8): categories, correctness, suspicious, ignorePatterns, plugins, rules, react/react-in-jsx-scope, $schema

### Community 29 - "standAudit.ts"
Cohesion: 0.19
Nodes (9): PILOT_PLINTH_SPECS, standPolygonFor(), material, canvas, auditStandContainment(), isStandGeometry(), labelFor(), StandAuditOptions (+1 more)

### Community 30 - "albedoAudit.ts"
Cohesion: 0.18
Nodes (23): ALBEDO_CONTRACT, AlbedoAudit, AlbedoBand, auditAlbedo(), auditHeroLuminance(), clamp(), conditionSurfaceHex(), DEFAULT_SATURATION_REDUCTION (+15 more)

### Community 31 - "scripts"
Cohesion: 0.10
Nodes (20): scripts, build, dev, format, format:check, lint, native:android, native:ios (+12 more)

### Community 32 - "applyDioramaUpgrade"
Cohesion: 0.15
Nodes (21): addCreatureLife(), addEdgeWaterfall(), addRimEdgeContinuity(), addScaleReference(), addSoaringBirds(), addSquareWaterPlate(), applyDioramaUpgrade(), buildSpatialSources() (+13 more)

### Community 33 - "with"
Cohesion: 0.11
Nodes (17): jobs, verify, name, on, pull_request, push, branches, name (+9 more)

### Community 34 - "placesClouds.ts"
Cohesion: 0.16
Nodes (13): CloudDrift, cloudDrift(), createContactShadowMaterial(), BiomeWeights, createHorizonRing(), createHorizonScenery(), HorizonSceneryController, HorizonUpdateOptions (+5 more)

### Community 35 - "layout-audit.mjs"
Cohesion: 0.48
Nodes (6): launchOptions, recordViewport(), reports, setup(), snapshot(), waitForApp()

### Community 36 - "PlacesOverlay.tsx"
Cohesion: 0.13
Nodes (24): EditorialMarkers(), EditorialSources(), MOBILE_WEATHER_ICONS, PlacesOverlay(), PlacesOverlayProps, QUICK_TIMES, WEATHER_MODES, CATEGORY_LABEL (+16 more)

### Community 37 - "overrides"
Cohesion: 0.33
Nodes (5): allowBuilds, puppeteer, overrides, three, workbox-build>glob

### Community 38 - "capture-contact-sheets.mjs"
Cohesion: 0.17
Nodes (16): acquirePageTarget(), BASELINE_PATH, captureHour(), CdpSession, checkPerfGuardrails(), HOUR_KEYS, main(), pad() (+8 more)

### Community 39 - "ScaleRulerModal.tsx"
Cohesion: 0.11
Nodes (25): barWidth(), REFERENCE_OPTIONS, RulerRow, RulerScale, RulerSort, SCALE_OPTIONS, ScaleRulerModal(), ScaleRulerModalProps (+17 more)

### Community 40 - "siteVisuals.ts"
Cohesion: 0.12
Nodes (20): BIOME_FALLBACK, normalizeRuleKey(), REGIONAL_PALETTES, RegionalPalette, RegionalPaletteKey, resolveRegionalPalette(), rule(), SITE_RULES (+12 more)

### Community 41 - "globeScene.ts"
Cohesion: 0.15
Nodes (25): three, AFRICA_POLYS, ENCLAVE_POLYS, GLOBE_NEIGHBOR_LABELS, GLOBE_PROVINCES, NEIGHBOR_POLYS, PROVINCE_STYLE, ProvinceGlobeEntry (+17 more)

### Community 44 - "ref_node_assert"
Cohesion: 0.15
Nodes (9): vite, condenseHistoryText(), splitSentences(), adjacentRouteStop(), computeCoastalTideOffset(), TIDE_CENTER_OFFSET, TIDE_HALF_AMPLITUDE, TIDE_WAVE_AMPLITUDE (+1 more)

### Community 45 - "run"
Cohesion: 0.38
Nodes (5): CDP, i0(), listTargets(), run(), sleep()

### Community 46 - "osmService.ts"
Cohesion: 0.15
Nodes (17): cacheKey(), fallbackPatch(), GEO_CACHE, loadElevation(), loadOsmPlace(), MEMORY_CACHE, MEMORY_CACHE_SIZES, OsmRoad (+9 more)

### Community 47 - "measure-idle-pacing.mjs"
Cohesion: 0.17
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
Cohesion: 0.07
Nodes (20): AmbientAudioController, AnimalAudioEvent, BIOME_HAPTIC_PATTERNS, clamp01(), equalPower(), extractRegionName(), FilterBand, REGION_HAPTIC_ACCENTS (+12 more)

### Community 54 - "nativeHost.ts"
Cohesion: 0.31
Nodes (6): detectNativeHost(), hasCinematicHost(), isHost(), NativeCinematicHost, nativeHostUrl(), Window

### Community 55 - "season.ts"
Cohesion: 0.31
Nodes (9): isSpeciesBlooming(), monthToSeasonWeights(), normalizeMonth(), PLANT_SPECIES, PlantSpecies, PlantSpeciesInfo, setSeasonMonth(), addTreeRing() (+1 more)

### Community 56 - "fitMath.ts"
Cohesion: 0.15
Nodes (29): boundsFitPlinth(), boundsFitStand(), fitBoundsToPlinth(), fitBoundsToStand(), footprintInsidePolygon(), innerStandPolygon(), PlanarBounds, PLINTH_FRAME_WIDTH (+21 more)

### Community 58 - "skyEvents.ts"
Cohesion: 0.21
Nodes (15): dayIndex(), daysInMonth(), entryIntensity(), EVENT_PRIORITY, formatWhen(), getSkyEvent(), getUpcomingSkyEvents(), MONTH_LABELS (+7 more)

### Community 59 - "capture-visual-matrix.mjs"
Cohesion: 0.32
Nodes (7): captureState(), Cdp, main(), parseCli(), sampleEval(), sleep(), stateEval()

### Community 61 - "vehicleLightKit.ts"
Cohesion: 0.16
Nodes (16): getCarHeadlightMat(), getCarPoolMat(), getCarTaillightMat(), createVehicleLightBatch(), ensureLightGeometries(), LightGeometries, markLightMesh(), placeInstance() (+8 more)

### Community 62 - "SkyEvent"
Cohesion: 0.40
Nodes (4): WeatherWidgetProps, WeatherSceneController, SkyEvent, WeatherMoment

### Community 63 - "run"
Cohesion: 0.36
Nodes (5): CDP, clickAria(), listTargets(), run(), sleep()

### Community 64 - "wildlife.ts"
Cohesion: 0.29
Nodes (8): IDLES, KINDS, SEASONS, WILDLIFE, WildlifeSpot, AnimalIdle, AnimalKind, AnimalSeason

### Community 65 - "AppDelegate.swift"
Cohesion: 0.14
Nodes (6): AppDelegate, SceneDelegate, NitroUIApp, NitroUIDev, NitroUIRuntime, UIKit

### Community 66 - "siteAtmosphere.ts"
Cohesion: 0.17
Nodes (14): AtmosphereEffect, AtmosphereLayer, AtmosphereProfile, AtmosphereSceneController, AtmosphereSite, AtmosphereUpdateOptions, BIOME_EFFECTS, createAtmosphereScene() (+6 more)

### Community 67 - "check-exposure.mjs"
Cohesion: 0.22
Nodes (8): dir, evaluate(), files, pending, send(), target, { values, positionals }, ws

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
Cohesion: 0.16
Nodes (10): puppeteer, startQaServer(), args, explicitBaseUrl, explicitCdp, port, requestedCdp, requestedUrl (+2 more)

### Community 75 - "benchmark-performance.mjs"
Cohesion: 0.16
Nodes (10): idleSeconds, switchCount, { values }, outDir, results, viewports, delta(), loadStats() (+2 more)

### Community 76 - "CreatureField"
Cohesion: 0.10
Nodes (22): angleDelta(), CreatureField, CreatureFieldOptions, CreatureFieldStats, M_PERCH, CreatureAnimation, CreatureZone, SpeciesId (+14 more)

### Community 78 - "PassportModal.tsx"
Cohesion: 0.10
Nodes (24): PassportModal, CATEGORY_COLORS, PASSPORT_TABS, PassportModal(), PassportModalProps, PassportTab, ProvinceRing(), ProvinceRingProps (+16 more)

### Community 80 - "three"
Cohesion: 0.25
Nodes (4): n8ao, N8AOPass, N8AOPassConfiguration, N8AOQualityMode

### Community 81 - "createRenderer.ts"
Cohesion: 0.12
Nodes (13): createWebGLRendererSelection(), decideRendererBackend(), GPUCapableNavigator, readRendererPreference(), RendererProbe, selectRenderer(), StubWindow, wantsMsaa() (+5 more)

### Community 82 - "roadRibbon.ts"
Cohesion: 0.47
Nodes (4): catmullRom(), RoadControlPoint, RoadSample, sampleRoadRibbon()

### Community 83 - "timePresets.ts"
Cohesion: 0.43
Nodes (5): GOLDEN_HOUR_END, GOLDEN_HOUR_START, TIME_PRESETS, TimePreset, TimePresetKey

### Community 84 - "webgpuPostFX.ts"
Cohesion: 0.11
Nodes (14): createMiniaturePass(), DitherShader, fallbackDepth, MiniatureBlurShader, MiniatureGradeOptions, MiniatureShader, MiniatureTuning, createSceneRenderer() (+6 more)

### Community 85 - "package.json"
Cohesion: 0.07
Nodes (41): dependencies, goeist@0.1.0, motion@14.14.0, n8ao@2.1.0, oxfmt@0.79.0, oxlint@1.94.0, react@19.3.1, react-dom@19.3.1 (+33 more)

### Community 86 - "creaturesLab.ts"
Cohesion: 0.09
Nodes (22): KEY_DAY, KEY_NIGHT, KEY_WARM, labelled(), mountCreaturesLab(), SKY_DAWN, SKY_DAY, SKY_DUSK (+14 more)

### Community 87 - "cloudShape.ts"
Cohesion: 0.36
Nodes (7): cloudOpacity(), LOBES, sampleCloudDensity(), smoothstep(), addDioramaClouds(), getDioramaCloudMat(), getDioramaCloudTexture()

### Community 88 - "landmarks.ts"
Cohesion: 0.11
Nodes (30): matchingLandmarks(), @phosphor-icons/react@2.1.10, @phosphor-icons/react, GlobeOverlay(), GlobeOverlayProps, SearchSheet(), SearchSheetProps, DropdownTokens (+22 more)

### Community 90 - "native/tsconfig.json"
Cohesion: 0.50
Nodes (3): extends, include, nitro-ui-cli/tsconfig.json

### Community 91 - "createWebGPUCompat"
Cohesion: 0.41
Nodes (12): createWebGPUCompat(), convert(), findAlphaUniform(), findColorUniform(), findIntensityUniform(), tryGroundSheen(), tryHorizonRing(), trySkyMaterial() (+4 more)

### Community 93 - "addCraftedRim"
Cohesion: 0.47
Nodes (6): addCraftedRim(), addSquareRim(), addSquareStandUnderside(), getRimMaterial(), getStandUndersideGeometry(), paintStandColors()

### Community 95 - ".constructor"
Cohesion: 0.13
Nodes (3): createDitherPass(), PMREMGeneratorLike, configureTextureQuality()

### Community 96 - "addWildlifeLayer"
Cohesion: 0.67
Nodes (3): getAnimalSeasonMonth(), addWildlifeLayer(), appendLayerTargets()

### Community 97 - "webgpuCompat.ts"
Cohesion: 0.25
Nodes (7): ALPHA_UNIFORMS, COLOR_UNIFORMS, INTENSITY_UNIFORMS, TSLModule, UniformLink, UV_MAP_KEYS, WebGPUModule

### Community 101 - "Sheet.tsx"
Cohesion: 0.15
Nodes (18): Sheet(), SheetProps, SheetSide, useFocusTrap(), shouldDismiss(), Z, clearSafeArea(), EMPTY (+10 more)

### Community 104 - "globalIllumination.ts"
Cohesion: 0.24
Nodes (9): attachEquirect(), buildProbeData(), Equirect, HORIZ_DIRS, installGI(), probeGrid, probeOrigin, probeSize (+1 more)

### Community 108 - "windowLights.ts"
Cohesion: 0.23
Nodes (11): bake(), FacadeRecord, facades, hash01(), OCCUPANCY_KEYFRAMES, tmpLit, updateWindowLights(), WindowFacade (+3 more)

### Community 110 - "windParticles.ts"
Cohesion: 0.31
Nodes (8): GlobeController, BIOME_PALETTES, createLeafWispTexture(), createWindParticles(), seeded(), WindParticlesController, WindParticlesUpdateOptions, QualityIndex

### Community 113 - "landmarkGeometry.ts"
Cohesion: 0.60
Nodes (3): bridgeStayAnchors(), catenaryArchHeight(), StayAnchor

## Knowledge Gaps
- **4 isolated node(s):** `NitroUIApp`, `NitroUIDev`, `UIKit`, `nitro-ui-cli/tsconfig.json`
  These have ≤1 connection - possible missing edges. (Counts symbols only; 763 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **16 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `three` connect `globeScene.ts` to `landmarksB.ts`, `lightingRig.ts`, `placesSliceBuilders.ts`, `placesShaders.ts`, `dioramaKit.ts`, `animalKit.ts`, `placesScene.ts`, `CreatureTier`, `prepareCanvasTexture`, `plinthKit.ts`, `layer.ts`, `CitylitEngine.ts`, `standAudit.ts`, `placesClouds.ts`, `species.ts`, `placesInteriors.ts`, `DaylightBirdsController`, `compare-metrics.mjs`, `vehicleLightKit.ts`, `siteAtmosphere.ts`, `CreatureField`, `three`, `createRenderer.ts`, `webgpuPostFX.ts`, `package.json`, `creaturesLab.ts`, `webgpuCompat.ts`, `globalIllumination.ts`, `windowLights.ts`, `windParticles.ts`?**
  _High betweenness centrality (0.230) - this node is a cross-community bridge._
- **What connects `NitroUIApp`, `NitroUIDev`, `UIKit` to the rest of the system?**
  _4 weakly-connected nodes found - possible missing edges._
- **Should `landmarksB.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.052348199558059194 - nodes in this community are weakly interconnected._
- **Why does `puppeteer` connect `run-qa-capture.mjs` to `layout-audit.mjs`, `playwright`, `benchmark-performance.mjs`, `package.json`?**
  _High betweenness centrality (0.061) - this node is a cross-community bridge._
- **Should `native/src/App.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.0514216575922565 - nodes in this community are weakly interconnected._
- **Why does `CitylitEngine` connect `CitylitEngine` to `landmarksB.ts`, `App.tsx`, `WeatherWidget.tsx`, `animalKit.ts`, `SettingsModal.tsx`, `placesScene.ts`, `.fitHeroCamera`, `motion.ts`, `CitylitEngine.ts`, `placesClouds.ts`, `ScaleRulerModal.tsx`, `siteVisuals.ts`, `SceneRenderer`, `qualityBenchmark.ts`, `DaylightBirdsController`, `fitMath.ts`, `SkyEvent`, `siteAtmosphere.ts`, `contact-sheet.ts`, `framePacing.ts`, `.frame`, `createRenderer.ts`, `webgpuPostFX.ts`, `.constructor`, `MiniaturePass`, `windParticles.ts`, `.dispose`?**
  _High betweenness centrality (0.060) - this node is a cross-community bridge._
- **Should `lightingRig.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.06471631205673758 - nodes in this community are weakly interconnected._