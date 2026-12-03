# Graph Report - citylit-pwa  (2026-12-03)

## Corpus Check
- 278 files · ~691,671 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 35 file(s) not represented in the graph (top: .log 6, .xml 5, (none) 4)

## Summary
- 2932 nodes · 8113 edges · 128 communities (102 shown, 26 thin omitted)
- Extraction: 97% EXTRACTED · 3% INFERRED · 0% AMBIGUOUS · INFERRED: 252 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `f9573c58`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- landmarksB.ts
- native/package.json
- .showLandmarkImmediate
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
- CitylitEngine
- quadruped.ts
- viewportFraming.ts
- surfaceBakePass.ts
- shaders.ts
- playwright
- plinthKit.ts
- habitat.ts
- animal.py
- motion.ts
- CitylitEngine.ts
- .oxfmtrc.json
- .oxlintrc.json
- .constructor
- albedoAudit.ts
- scripts
- applyDioramaUpgrade
- with
- placesClouds.ts
- resolveTheme
- PlacesOverlay.tsx
- overrides
- capture-contact-sheets.mjs
- ScaleRulerModal.tsx
- siteVisuals.ts
- skyEvents.ts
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
- CitylitEngine
- season.ts
- fitMath.ts
- WebGPUSceneRenderer
- PassportModal.tsx
- capture-visual-matrix.mjs
- WebGLSceneRenderer
- vehicleLightKit.ts
- siteAtmosphere.ts
- run
- wildlife.ts
- AppDelegate.swift
- siteAtmosphere.ts
- check-exposure.mjs
- standFootprint.ts
- budget.ts
- contact-sheet.ts
- framePacing.ts
- vite.config.ts
- native/src/App.tsx
- _engine_good.ts
- benchmark-performance.mjs
- CreatureField
- _damaged.ts
- landmarkSearch.ts
- WebGPUPostFX
- three
- createRenderer.ts
- Sheet.tsx
- ambientAudio.ts
- webgpuPostFX.ts
- package.json
- creaturesLab.ts
- cloudShape.ts
- horizonScenery.ts
- native/tsconfig.json
- createWebGPUCompat
- MainActivity.kt
- addCraftedRim
- app.json
- material.ts
- personalState.ts
- InfoDrawer.tsx
- .constructor
- layer.ts
- webgpuCompat.ts
- markSharedGeo
- terrainHeight.ts
- scripts
- SceneRenderer.ts
- dependencies
- globeScene.ts
- globeData.ts
- addSiteMotion
- .frame
- .buildLandmarkGroup
- grounding.ts
- make-contact-sheet.mjs
- terrainNormal.ts
- AmbientSiteProfile
- addWildlifeLayer
- oxlint@1.94.0
- react@19.3.1
- recharts
- @ui-sdk/react

## God Nodes (most connected - your core abstractions)
1. `CitylitEngine` - 164 edges
2. `CitylitEngine` - 135 edges
3. `add()` - 117 edges
4. `M()` - 96 edges
5. `C()` - 90 edges
6. `CB()` - 84 edges
7. `App()` - 70 edges
8. `MStone()` - 66 edges
9. `mergeByMaterial()` - 60 edges
10. `R()` - 59 edges

## Surprising Connections (you probably didn't know these)
- `CompassProps` --references--> `CitylitEngine`  [EXTRACTED]
  src/components/Compass.tsx → src/three/CitylitEngine.ts
- `CreatureEnvSnapshot` --references--> `CreatureTier`  [EXTRACTED]
  src/three/creatures/env.ts → src/three/creatures/budget.ts
- `AtmosphereSite` --references--> `LandmarkBiome`  [EXTRACTED]
  src/three/siteAtmosphere.ts → src/types/citylit.ts
- `currentTimeBand()` --calls--> `timeBandForHour()`  [EXTRACTED]
  src/three/creatures/env.ts → src/three/creatures/habitat.ts
- `main()` --indirect_call--> `setupEval()`  [INFERRED]
  scripts/capture-visual-matrix.mjs → scripts/capture-contact-sheets.mjs

## Import Cycles
- 2-file cycle: `src/three/builders/primitives.ts -> src/three/builders/quadruped.ts -> src/three/builders/primitives.ts`

## Communities (128 total, 26 thin omitted)

### Community 0 - "landmarksB.ts"
Cohesion: 0.05
Nodes (237): headingYaw(), leftLaneOffset(), normalizePlanar(), PlanarVector, registerBeacons(), addAnchor(), addBaseScatter(), addBollards() (+229 more)

### Community 1 - "native/package.json"
Cohesion: 0.12
Nodes (22): dependencies, nitro-mmkv@0.2.1, nitro-ui-cli@0.2.1, nitro-ui-core@0.2.1, nitro-ui-glass@0.2.1, nitro-ui-navigation@0.2.1, react@19.3.0, devDependencies (+14 more)

### Community 2 - ".showLandmarkImmediate"
Cohesion: 0.09
Nodes (14): resetSceneDynamicLists(), setContactShadowFade(), EngineCallbacks, setBounceLightBiome(), PlacesSelectionInfo, collectStreetLampAnchors(), createStreetLampPool(), LAMP_TINT (+6 more)

### Community 3 - "lightingRig.ts"
Cohesion: 0.08
Nodes (35): LiveWeatherVisual, WEATHER_CONDITIONS, SeasonWeights, MID_MONTH_DAY, solarDeclination(), southernSunDirection(), AUTO_EXPOSURE_ADAPT_RATE, BIOME_BOUNCE_COLORS (+27 more)

### Community 4 - "server.js"
Cohesion: 0.20
Nodes (6): express@5.3.0, express, app, __dirname, distDir, __filename

### Community 5 - "App.tsx"
Cohesion: 0.08
Nodes (50): App(), INITIAL_GLOBE, INITIAL_ROUTE_ID, readInitialLandmarkIndex(), BootSplash(), BootSplashProps, EASTER_EGGS, EasterEgg (+42 more)

### Community 6 - "placesSliceBuilders.ts"
Cohesion: 0.10
Nodes (36): catmullRom(), RoadControlPoint, RoadSample, sampleRoadRibbon(), BespokeInteriorKind, createCutawayWaterTopMaterial(), createCutawayWaterWallMaterial(), createSliceMistMaterial() (+28 more)

### Community 7 - "placesShaders.ts"
Cohesion: 0.09
Nodes (33): createContactShadowMaterial(), createPlacesScene(), ExplorerInfo, HERO_CAM, HERO_TARGET, bindVolumetricFogUniforms(), createPlacesShaderEnv(), createPlacesVolumetricFogLayer() (+25 more)

### Community 8 - "WeatherWidget.tsx"
Cohesion: 0.05
Nodes (53): HourlyForecast(), HourlyForecastProps, ANIMATED_BY_CONDITION, WeatherIcon(), WeatherIconCondition, WeatherIconProps, pad2(), PRESET_ICONS (+45 more)

### Community 9 - "dioramaKit.ts"
Cohesion: 0.05
Nodes (36): STAND_BLOCK_HALF, accentFor(), AnchorKind, CorniceBandSpec, DioramaFx, DoorSurroundSpec, FacadeWindowSpec, FALLBACK_PROFILE (+28 more)

### Community 10 - "animalKit.ts"
Cohesion: 0.08
Nodes (32): advanceAnimalTime(), AnimalLodSpec, AnimalMember, AnimalPose, AnimalScaffold, AnimalScaffoldSpec, animalSeasonForMonth(), AnimalVec3 (+24 more)

### Community 11 - "PassportModal.tsx"
Cohesion: 0.14
Nodes (25): downloadJson(), kmForItinerary(), MyCitylitSheet(), MyCitylitSheetProps, MyCitylitTab, TABS, VisitDetailsEditor(), PillNavigation() (+17 more)

### Community 12 - "CitylitEngine"
Cohesion: 0.07
Nodes (5): SwayItem, WetMaterialEntry, CitylitEngine, fitDioramaShadowBounds(), NoteCategory

### Community 13 - "compilerOptions"
Cohesion: 0.11
Nodes (18): compilerOptions, allowImportingTsExtensions, isolatedModules, jsx, lib, module, moduleDetection, moduleResolution (+10 more)

### Community 14 - "citylit.ts"
Cohesion: 0.07
Nodes (36): ambientAudio, BUILTIN_MIXER_PRESETS, DEFAULT_MIXER, FPS_OPTIONS, MIXER_CHANNELS, MOTION_OPTIONS, QUALITY_OPTIONS, readCustomPresets() (+28 more)

### Community 15 - "osmSlice.ts"
Cohesion: 0.18
Nodes (16): OsmPlaceData, centroid(), clamp(), createOsmSlice(), createRibbon(), OsmSliceResult, pointOnRoad(), polygonShape() (+8 more)

### Community 17 - "quadruped.ts"
Cohesion: 0.10
Nodes (31): fract(), GaitKind, gaitLegOffsets(), GaitOptions, GaitPose, gaitPose(), LEG_OFFSETS, smoothstep() (+23 more)

### Community 18 - "viewportFraming.ts"
Cohesion: 0.10
Nodes (24): clampShift(), EMPTY_INSETS, FramingPlan, freeFitFactor(), freeRect(), isCompactViewport(), LayoutMode, layoutModeFor() (+16 more)

### Community 19 - "surfaceBakePass.ts"
Cohesion: 0.11
Nodes (26): Adjacency, bakeSurface(), buildAdjacency(), clamp(), DEFAULTS, SurfaceBakeInput, SurfaceBakeOptions, flat (+18 more)

### Community 20 - "shaders.ts"
Cohesion: 0.06
Nodes (60): getGrassMaterial(), getRoofDirtMap(), windowPaneMaterial(), applyDissolveToShader(), cascadeize(), flagWindy(), getBrushedNormalTexture(), getBrushedRoughnessTexture() (+52 more)

### Community 21 - "playwright"
Cohesion: 0.08
Nodes (21): playwright, errors, errors, names, errors, failed, report, sites (+13 more)

### Community 22 - "plinthKit.ts"
Cohesion: 0.14
Nodes (33): clamp(), bouldersGroundHeight(), fbm2(), formatDmsCoords(), getPilotGroundHeightFn(), getPlinthOutlinePoints, hash2(), krugerGroundHeight() (+25 more)

### Community 23 - "habitat.ts"
Cohesion: 0.24
Nodes (14): DAY, clampHour(), HabitatConditions, habitatForSpecies(), HABITATS, habitatSeasonForMonth(), matchesList(), resolveHabitat() (+6 more)

### Community 24 - "animal.py"
Cohesion: 0.15
Nodes (12): build_blobs(), build_curve(), decimate(), hex_to_rgb(), join(), main(), material_for(), paint() (+4 more)

### Community 25 - "motion.ts"
Cohesion: 0.05
Nodes (60): @phosphor-icons/react@2.1.10, motion, @phosphor-icons/react, GalleryDialog(), GalleryModal(), GalleryModalProps, GlobeOverlay(), GlobeOverlayProps (+52 more)

### Community 26 - "CitylitEngine.ts"
Cohesion: 0.04
Nodes (56): auditGrounding(), GroundAnchor, GroundingOptions, GroundingReport, GroundOffender, GroundProbe, GroundSample, settleOffset() (+48 more)

### Community 27 - ".oxfmtrc.json"
Cohesion: 0.22
Nodes (8): ignorePatterns, printWidth, $schema, semi, singleQuote, tabWidth, trailingComma, useTabs

### Community 28 - ".oxlintrc.json"
Cohesion: 0.22
Nodes (8): categories, correctness, suspicious, ignorePatterns, plugins, rules, react/react-in-jsx-scope, $schema

### Community 29 - ".constructor"
Cohesion: 0.11
Nodes (13): attachEquirect(), buildProbeData(), Equirect, HORIZ_DIRS, installGI(), probeGrid, probeOrigin, probeSize (+5 more)

### Community 30 - "albedoAudit.ts"
Cohesion: 0.18
Nodes (23): ALBEDO_CONTRACT, AlbedoAudit, AlbedoBand, auditAlbedo(), auditHeroLuminance(), clamp(), conditionSurfaceHex(), DEFAULT_SATURATION_REDUCTION (+15 more)

### Community 31 - "scripts"
Cohesion: 0.09
Nodes (22): scripts, assets:gemsbok, assets:spec, build, dev, format, format:check, lint (+14 more)

### Community 32 - "applyDioramaUpgrade"
Cohesion: 0.16
Nodes (20): addEdgeWaterfall(), addRimEdgeContinuity(), addScaleReference(), addSoaringBirds(), addSquareWaterPlate(), applyDioramaUpgrade(), buildSpatialSources(), finalizeLandmarkGroup() (+12 more)

### Community 33 - "with"
Cohesion: 0.11
Nodes (17): jobs, verify, name, on, pull_request, push, branches, name (+9 more)

### Community 34 - "placesClouds.ts"
Cohesion: 0.29
Nodes (7): CloudDrift, cloudDrift(), CloudAssets, CloudPuffInstance, createCloudPuffMesh(), createSliceCloudLayer(), SliceCloudLayer

### Community 35 - "resolveTheme"
Cohesion: 0.14
Nodes (21): AudioVisualizerBar(), AudioVisualizerBarProps, DARK_PALETTE, LIGHT_PALETTE, IconButton(), IconButtonProps, TopBar(), TopBarProps (+13 more)

### Community 36 - "PlacesOverlay.tsx"
Cohesion: 0.12
Nodes (25): EditorialMarkers(), EditorialSources(), MOBILE_WEATHER_ICONS, placeCardCondition(), PlacesOverlay(), PlacesOverlayProps, QUICK_TIMES, WEATHER_MODES (+17 more)

### Community 37 - "overrides"
Cohesion: 0.33
Nodes (5): allowBuilds, puppeteer, overrides, three, workbox-build>glob

### Community 38 - "capture-contact-sheets.mjs"
Cohesion: 0.17
Nodes (16): acquirePageTarget(), BASELINE_PATH, captureHour(), CdpSession, checkPerfGuardrails(), HOUR_KEYS, main(), pad() (+8 more)

### Community 39 - "ScaleRulerModal.tsx"
Cohesion: 0.12
Nodes (24): barWidth(), REFERENCE_OPTIONS, RulerRow, RulerScale, RulerSort, SCALE_OPTIONS, ScaleRulerModal(), ScaleRulerModalProps (+16 more)

### Community 40 - "siteVisuals.ts"
Cohesion: 0.12
Nodes (20): BIOME_FALLBACK, normalizeRuleKey(), REGIONAL_PALETTES, RegionalPalette, RegionalPaletteKey, resolveRegionalPalette(), rule(), SITE_RULES (+12 more)

### Community 41 - "skyEvents.ts"
Cohesion: 0.21
Nodes (15): dayIndex(), daysInMonth(), entryIntensity(), EVENT_PRIORITY, formatWhen(), getSkyEvent(), getUpcomingSkyEvents(), MONTH_LABELS (+7 more)

### Community 42 - "SceneRenderer"
Cohesion: 0.07
Nodes (7): updateWetSurfaces(), setSpatialListener(), updateBounceLightMood(), updateRimLight(), updateShadowMood(), MiniaturePass, SceneRenderer

### Community 44 - "ref_node_assert"
Cohesion: 0.12
Nodes (12): vite, condenseHistoryText(), splitSentences(), bridgeStayAnchors(), catenaryArchHeight(), StayAnchor, adjacentRouteStop(), computeCoastalTideOffset() (+4 more)

### Community 45 - "run"
Cohesion: 0.38
Nodes (5): CDP, i0(), listTargets(), run(), sleep()

### Community 46 - "osmService.ts"
Cohesion: 0.12
Nodes (20): cacheKey(), fallbackPatch(), GEO_CACHE, loadElevation(), loadOsmPlace(), LocalPoint, MEMORY_CACHE, MEMORY_CACHE_SIZES (+12 more)

### Community 47 - "measure-idle-pacing.mjs"
Cohesion: 0.09
Nodes (12): cdp, CdpSession, ROOT, server, tab, args, explicitBaseUrl, explicitCdp (+4 more)

### Community 48 - "species.ts"
Cohesion: 0.17
Nodes (31): AssembledGeometry, assembleParts(), AXIS_DEFAULT, axisId(), ball(), box(), buildBat(), buildButterfly() (+23 more)

### Community 49 - "placesInteriors.ts"
Cohesion: 0.08
Nodes (54): BESPOKE_INTERIORS, BespokeInteriorContext, buildThemedInterior(), bx(), co(), colonnade(), compactShell(), cy() (+46 more)

### Community 50 - "qualityBenchmark.ts"
Cohesion: 0.09
Nodes (13): BenchmarkConfig, BenchmarkTier, CachedBenchmark, computeFrameStats(), DEFAULT_BENCHMARK_CONFIG, FrameStats, FrameTimeBenchmark, percentile() (+5 more)

### Community 51 - "DaylightBirdsController"
Cohesion: 0.13
Nodes (13): computeBirdSpawnIntervalSec(), computeFoliageSwayAngle(), computeFoliageWindStrength(), isDaylightForBirds(), BIOME_PALETTES, BirdAgent, BirdPalette, BirdState (+5 more)

### Community 52 - "compare-metrics.mjs"
Cohesion: 0.12
Nodes (12): fakeCtx, rows, after, afterByKey, before, breaches, key(), mean() (+4 more)

### Community 55 - "season.ts"
Cohesion: 0.30
Nodes (10): getSeasonMonth(), isSpeciesBlooming(), monthToSeasonWeights(), normalizeMonth(), PLANT_SPECIES, PlantSpecies, PlantSpeciesInfo, setSeasonMonth() (+2 more)

### Community 56 - "fitMath.ts"
Cohesion: 0.14
Nodes (30): boundsFitPlinth(), boundsFitStand(), fitBoundsToPlinth(), fitBoundsToStand(), footprintInsidePolygon(), innerStandPolygon(), PlanarBounds, PLINTH_FRAME_WIDTH (+22 more)

### Community 58 - "PassportModal.tsx"
Cohesion: 0.12
Nodes (22): PassportModal, CATEGORY_COLORS, PASSPORT_TABS, PassportModal(), PassportModalProps, PassportTab, ProvinceRing(), ProvinceRingProps (+14 more)

### Community 59 - "capture-visual-matrix.mjs"
Cohesion: 0.32
Nodes (7): captureState(), Cdp, main(), parseCli(), sampleEval(), sleep(), stateEval()

### Community 61 - "vehicleLightKit.ts"
Cohesion: 0.16
Nodes (16): getCarHeadlightMat(), getCarPoolMat(), getCarTaillightMat(), createVehicleLightBatch(), ensureLightGeometries(), LightGeometries, markLightMesh(), placeInstance() (+8 more)

### Community 62 - "siteAtmosphere.ts"
Cohesion: 0.17
Nodes (14): AtmosphereEffect, AtmosphereLayer, AtmosphereProfile, AtmosphereSceneController, AtmosphereSite, AtmosphereUpdateOptions, BIOME_EFFECTS, createAtmosphereScene() (+6 more)

### Community 63 - "run"
Cohesion: 0.32
Nodes (5): CDP, clickAria(), listTargets(), run(), sleep()

### Community 64 - "wildlife.ts"
Cohesion: 0.20
Nodes (11): extractRegionName(), IDLES, KINDS, SEASONS, WILDLIFE, WildlifeSpot, AnimalIdle, AnimalKind (+3 more)

### Community 65 - "AppDelegate.swift"
Cohesion: 0.14
Nodes (6): AppDelegate, SceneDelegate, NitroUIApp, NitroUIDev, NitroUIRuntime, UIKit

### Community 66 - "siteAtmosphere.ts"
Cohesion: 0.20
Nodes (12): AssetBox, AssetFit, fitAssetToHeight(), cache, HERO_ASSETS, HeroAsset, heroAssetKeys(), HeroAssetSpec (+4 more)

### Community 67 - "check-exposure.mjs"
Cohesion: 0.22
Nodes (8): dir, evaluate(), files, pending, send(), target, { values, positionals }, ws

### Community 68 - "standFootprint.ts"
Cohesion: 0.13
Nodes (13): PILOT_PLINTH_SPECS, auditLandmarkGeometry(), LandmarkGeometryAudit, LandmarkGeometryAuditOptions, objectLabel(), material, canvas, auditStandContainment() (+5 more)

### Community 69 - "budget.ts"
Cohesion: 0.14
Nodes (10): CREATURE_TIER_CAPS, CREATURE_TIER_LABELS, CreatureBudget, CreatureBudgetStats, CreaturePriority, CreatureReservation, PRIORITY_WEIGHT, TierCaps (+2 more)

### Community 70 - "contact-sheet.ts"
Cohesion: 0.25
Nodes (8): build(), engine, grid, hour, params, stage, status, syncButtons()

### Community 71 - "framePacing.ts"
Cohesion: 0.31
Nodes (8): DEFAULT_QUIET_SECONDS, FramePacingInput, frameThrottleMs(), IDLE_QUIET_MS, IDLE_REDUCED_MS, IDLE_SOFTWARE_MS, stageQuiet(), StageQuietInput

### Community 72 - "vite.config.ts"
Cohesion: 0.25
Nodes (6): @tailwindcss/vite@4.3.5, vite-plugin-pwa@2.0.0, @vitejs/plugin-react@6.3.0, @tailwindcss/vite, vite-plugin-pwa, @vitejs/plugin-react

### Community 73 - "native/src/App.tsx"
Cohesion: 0.16
Nodes (16): DARK, ExploreScreen(), LandmarkRow(), LandmarkScreen(), LIGHT, NativeNavigation, PersonalContext, PersonalContextValue (+8 more)

### Community 74 - "_engine_good.ts"
Cohesion: 0.06
Nodes (13): audioForward, audioRight, compassDir, compassOffset, EngineCallbacks, InteractiveKind, InteractiveTarget, SKY_COLOR (+5 more)

### Community 75 - "benchmark-performance.mjs"
Cohesion: 0.13
Nodes (12): devDependencies, playwright@^1.65.1, puppeteer@^25.18.1, puppeteer, idleSeconds, switchCount, { values }, outDir (+4 more)

### Community 76 - "CreatureField"
Cohesion: 0.13
Nodes (11): angleDelta(), CreatureField, CreatureFieldOptions, CreatureFieldStats, M_PERCH, CreatureZone, SpeciesId, CreatureAnimState (+3 more)

### Community 77 - "_damaged.ts"
Cohesion: 0.06
Nodes (13): audioForward, audioRight, compassDir, compassOffset, EngineCallbacks, InteractiveKind, InteractiveTarget, SKY_COLOR (+5 more)

### Community 78 - "landmarkSearch.ts"
Cohesion: 0.27
Nodes (10): matchingLandmarks(), LANDMARK_TAGS, countLandmarksByTag(), filterLandmarks(), IndexedLandmark, matchesBaseCriteria(), ParsedSearch, parseSearch() (+2 more)

### Community 80 - "three"
Cohesion: 0.22
Nodes (5): three, n8ao, N8AOPass, N8AOPassConfiguration, N8AOQualityMode

### Community 81 - "createRenderer.ts"
Cohesion: 0.19
Nodes (9): createWebGLRendererSelection(), decideRendererBackend(), GPUCapableNavigator, readRendererPreference(), RendererProbe, selectRenderer(), StubWindow, wantsMsaa() (+1 more)

### Community 82 - "Sheet.tsx"
Cohesion: 0.11
Nodes (21): react-dom@19.3.1, react-dom, Sheet(), SheetProps, SheetSide, useFocusTrap(), shouldDismiss(), Z (+13 more)

### Community 83 - "ambientAudio.ts"
Cohesion: 0.15
Nodes (15): AnimalAudioEvent, BIOME_HAPTIC_PATTERNS, clamp01(), equalPower(), FilterBand, REGION_HAPTIC_ACCENTS, smoothBell(), smoothstep() (+7 more)

### Community 84 - "webgpuPostFX.ts"
Cohesion: 0.15
Nodes (8): MiniatureGradeOptions, BloomModule, DOFModule, makeUniforms(), SSAOModule, TSL, Uniforms, WebGPUModule

### Community 85 - "package.json"
Cohesion: 0.12
Nodes (15): @types/node@^24.0.0, @types/react@19.3.0, @types/three@0.187.0, typescript@7.0.2, @ui-sdk/core@0.1.0-beta.13, description, @types/react, typescript (+7 more)

### Community 86 - "creaturesLab.ts"
Cohesion: 0.08
Nodes (23): KEY_DAY, KEY_NIGHT, KEY_WARM, labelled(), mountCreaturesLab(), SKY_DAWN, SKY_DAY, SKY_DUSK (+15 more)

### Community 87 - "cloudShape.ts"
Cohesion: 0.36
Nodes (7): cloudOpacity(), LOBES, sampleCloudDensity(), smoothstep(), addDioramaClouds(), getDioramaCloudMat(), getDioramaCloudTexture()

### Community 88 - "horizonScenery.ts"
Cohesion: 0.38
Nodes (6): BiomeWeights, createHorizonRing(), createHorizonScenery(), HorizonSceneryController, HorizonUpdateOptions, weightsForBiome()

### Community 90 - "native/tsconfig.json"
Cohesion: 0.50
Nodes (3): extends, include, nitro-ui-cli/tsconfig.json

### Community 91 - "createWebGPUCompat"
Cohesion: 0.41
Nodes (12): createWebGPUCompat(), convert(), findAlphaUniform(), findColorUniform(), findIntensityUniform(), tryGroundSheen(), tryHorizonRing(), trySkyMaterial() (+4 more)

### Community 93 - "addCraftedRim"
Cohesion: 0.47
Nodes (6): addCraftedRim(), addSquareRim(), addSquareStandUnderside(), getRimMaterial(), getStandUndersideGeometry(), paintStandColors()

### Community 95 - "material.ts"
Cohesion: 0.18
Nodes (12): CreatureAnimation, createCreatureMaterial(), CREATURE_ANIM_STATES, CREATURE_STATE_VALUE, CREATURE_UNIFORMS, CreatureMaterialOptions, CreatureUniforms, deformation() (+4 more)

### Community 96 - "personalState.ts"
Cohesion: 0.25
Nodes (8): nitro-ui-renderer@0.2.1, App(), NativePersonalState, parseNativePersonalState(), SerializedNativePersonalState, serializeNativePersonalState(), stringSet(), nitro-ui-renderer

### Community 100 - "InfoDrawer.tsx"
Cohesion: 0.08
Nodes (32): CARDINAL_TARGETS, CARDINALS_8, Compass(), CompassProps, formatBearing(), TICKS, formatCoords(), INFO_TABS (+24 more)

### Community 101 - ".constructor"
Cohesion: 0.19
Nodes (11): angularDistance(), createRng(), easeOutBack(), hashString(), mulberry32(), poissonInterval(), ScatterOptions, scatterRing() (+3 more)

### Community 103 - "layer.ts"
Cohesion: 0.13
Nodes (13): addCreatureLife(), CreatureTier, CreatureEffectsStats, DEFAULT_DUST_COLOR, DEFAULT_RIPPLE_COLOR, DEFAULT_SPLASH_COLOR, POOL_CAPS, CREATURE_PILOT_SITES (+5 more)

### Community 104 - "webgpuCompat.ts"
Cohesion: 0.25
Nodes (7): ALPHA_UNIFORMS, COLOR_UNIFORMS, INTENSITY_UNIFORMS, TSLModule, UniformLink, UV_MAP_KEYS, WebGPUModule

### Community 105 - "markSharedGeo"
Cohesion: 0.18
Nodes (11): addLampWaterReflections(), addWetRoadStreaks(), getLampBulbGeo(), getLampConeGeo(), getLampHaloGeo(), getLampHardwareGeo(), getLampPoolGeo(), getLampReflectionGeo() (+3 more)

### Community 106 - "terrainHeight.ts"
Cohesion: 0.31
Nodes (7): computeTerrainContactLift(), createTerrainHeightSampler(), createTriangulatedTerrainSampler(), TerrainGridSamplerOptions, TerrainSurfaceNormal, TriangulatedTerrainSampler, addInstancedRocks()

### Community 108 - "scripts"
Cohesion: 0.33
Nodes (6): scripts, android, ios, postinstall, start, typecheck

### Community 110 - "dependencies"
Cohesion: 0.12
Nodes (16): dependencies, goeist@0.1.0, motion@14.14.0, n8ao@2.1.0, oxfmt@0.79.0, tailwindcss@4.3.5, three@0.187.0, @types/react-dom@19.3.0 (+8 more)

### Community 111 - "globeScene.ts"
Cohesion: 0.32
Nodes (13): easeInOutCubic(), easeOutCubic(), GLOBE_RADIUS, latLonToVec3(), mulberry32(), pointInPoly(), provinceVisitRatio(), slerpDirection() (+5 more)

### Community 114 - "globeData.ts"
Cohesion: 0.21
Nodes (11): AFRICA_POLYS, ENCLAVE_POLYS, GLOBE_NEIGHBOR_LABELS, GLOBE_PROVINCES, NEIGHBOR_POLYS, PROVINCE_STYLE, ProvinceGlobeEntry, GEO_AFRICA (+3 more)

### Community 115 - "addSiteMotion"
Cohesion: 0.50
Nodes (4): addSiteMotion(), addWeatherFx(), stream(), normalMapsActive()

### Community 118 - "grounding.ts"
Cohesion: 0.53
Nodes (4): footprint(), gridFootprint(), GroundPoint, stance()

### Community 119 - "make-contact-sheet.mjs"
Cohesion: 0.70
Nodes (4): delta(), loadStats(), main(), parseCli()

### Community 120 - "terrainNormal.ts"
Cohesion: 0.50
Nodes (3): TerrainNormal, terrainNormalFromTangents(), TerrainTangent

### Community 123 - "addWildlifeLayer"
Cohesion: 0.67
Nodes (3): getAnimalSeasonMonth(), addWildlifeLayer(), appendLayerTargets()

## Knowledge Gaps
- **4 isolated node(s):** `NitroUIApp`, `NitroUIDev`, `UIKit`, `nitro-ui-cli/tsconfig.json`
  These have ≤1 connection - possible missing edges. (Counts symbols only; 866 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **26 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `three` connect `three` to `landmarksB.ts`, `.showLandmarkImmediate`, `lightingRig.ts`, `placesSliceBuilders.ts`, `placesShaders.ts`, `dioramaKit.ts`, `animalKit.ts`, `osmSlice.ts`, `quadruped.ts`, `surfaceBakePass.ts`, `shaders.ts`, `plinthKit.ts`, `CitylitEngine.ts`, `.constructor`, `placesClouds.ts`, `species.ts`, `placesInteriors.ts`, `DaylightBirdsController`, `compare-metrics.mjs`, `vehicleLightKit.ts`, `siteAtmosphere.ts`, `siteAtmosphere.ts`, `standFootprint.ts`, `_engine_good.ts`, `CreatureField`, `_damaged.ts`, `createRenderer.ts`, `webgpuPostFX.ts`, `package.json`, `creaturesLab.ts`, `horizonScenery.ts`, `material.ts`, `layer.ts`, `webgpuCompat.ts`, `terrainHeight.ts`, `SceneRenderer.ts`, `dependencies`, `globeScene.ts`?**
  _High betweenness centrality (0.301) - this node is a cross-community bridge._
- **What connects `NitroUIApp`, `NitroUIDev`, `UIKit` to the rest of the system?**
  _4 weakly-connected nodes found - possible missing edges._
- **Should `landmarksB.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.054112767848326256 - nodes in this community are weakly interconnected._
- **Why does `CitylitEngine` connect `CitylitEngine` to `landmarksB.ts`, `.showLandmarkImmediate`, `App.tsx`, `WeatherWidget.tsx`, `animalKit.ts`, `citylit.ts`, `osmSlice.ts`, `viewportFraming.ts`, `CitylitEngine.ts`, `.constructor`, `ScaleRulerModal.tsx`, `siteVisuals.ts`, `SceneRenderer`, `qualityBenchmark.ts`, `DaylightBirdsController`, `fitMath.ts`, `siteAtmosphere.ts`, `standFootprint.ts`, `contact-sheet.ts`, `framePacing.ts`, `horizonScenery.ts`, `InfoDrawer.tsx`?**
  _High betweenness centrality (0.062) - this node is a cross-community bridge._
- **Should `native/package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.11857707509881422 - nodes in this community are weakly interconnected._
- **Why does `CitylitEngine` connect `CitylitEngine` to `.showLandmarkImmediate`, `_engine_good.ts`, `.computeDioramaBounds`, `.setQualityIndex`, `.bindEvents`, `.frame`, `.buildLandmarkGroup`, `.openPlaces`?**
  _High betweenness centrality (0.061) - this node is a cross-community bridge._
- **Should `.showLandmarkImmediate` be split into smaller, more focused modules?**
  _Cohesion score 0.08668076109936575 - nodes in this community are weakly interconnected._