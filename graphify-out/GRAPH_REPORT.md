# Graph Report - citylit-pwa  (2026-12-03)

## Corpus Check
- 276 files · ~513,256 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 29 file(s) not represented in the graph (top: .xml 5, (none) 4, .woff2 4)

## Summary
- 2722 nodes · 7673 edges · 110 communities (98 shown, 12 thin omitted)
- Extraction: 97% EXTRACTED · 3% INFERRED · 0% AMBIGUOUS · INFERRED: 244 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `0137d23c`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- primitives.ts
- native/src/App.tsx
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
- plinthKit.ts
- quadruped.ts
- viewportFraming.ts
- surfaceBakePass.ts
- shaders.ts
- playwright
- fitMath.ts
- habitat.ts
- animal.py
- LandmarkCard.tsx
- CitylitEngine.ts
- .oxfmtrc.json
- .oxlintrc.json
- .constructor
- albedoAudit.ts
- scripts
- applyDioramaUpgrade
- with
- placesClouds.ts
- webgpuPostFX.ts
- PlacesOverlay.tsx
- overrides
- capture-contact-sheets.mjs
- ScaleRulerModal.tsx
- siteVisuals.ts
- skyEvents.ts
- SceneRenderer
- ref_node_test
- field.ts
- osmService.ts
- measure-idle-pacing.mjs
- plinthProfiles.ts
- placesInteriors.ts
- qualityBenchmark.ts
- daylightBirds.ts
- compare-metrics.mjs
- AmbientAudioController
- run-qa-capture.mjs
- season.ts
- DaylightBirdsController
- WebGPUSceneRenderer
- InfoDrawer.tsx
- capture-visual-matrix.mjs
- WebGLSceneRenderer
- vehicleLightKit.ts
- siteAtmosphere.ts
- nativeHost.ts
- wildlife.ts
- AppDelegate.swift
- standFootprint.ts
- check-exposure.mjs
- standAudit.ts
- TopBar.tsx
- contact-sheet.ts
- framePacing.ts
- vite.config.ts
- species.ts
- AnimalScaffold
- benchmark-performance.mjs
- .constructor
- createWebGPUCompat
- SearchSheet.tsx
- windowLights.ts
- weatherData.ts
- createRenderer.ts
- getSoftTexture
- webgpuCompat.ts
- postfx.ts
- package.json
- creaturesLab.ts
- cloudShape.ts
- MiniaturePass
- native/tsconfig.json
- .showLandmarkImmediate
- MainActivity.kt
- addCraftedRim
- app.json
- motion.ts
- globalIllumination.ts
- budget.ts
- windParticles.ts
- terrainHeight.ts
- three
- tide.test.ts
- globeScene.ts
- addSiteMotion
- groundAudit.ts
- PassportStatsChart.tsx

## God Nodes (most connected - your core abstractions)
1. `CitylitEngine` - 164 edges
2. `add()` - 117 edges
3. `M()` - 96 edges
4. `C()` - 90 edges
5. `CB()` - 84 edges
6. `App()` - 69 edges
7. `MStone()` - 66 edges
8. `mergeByMaterial()` - 60 edges
9. `R()` - 59 edges
10. `addStreetLampSet()` - 56 edges

## Surprising Connections (you probably didn't know these)
- `ScaleRulerModalProps` --references--> `ScaleReferenceKind`  [EXTRACTED]
  src/components/ScaleRulerModal.tsx → src/types/citylit.ts
- `AtmosphereSite` --references--> `LandmarkBiome`  [EXTRACTED]
  src/three/siteAtmosphere.ts → src/types/citylit.ts
- `main()` --indirect_call--> `setupEval()`  [INFERRED]
  scripts/capture-visual-matrix.mjs → scripts/capture-contact-sheets.mjs
- `matchingLandmarks()` --calls--> `filterLandmarks()`  [EXTRACTED]
  apps/native/src/App.tsx → src/lib/landmarkSearch.ts
- `matchingLandmarks()` --calls--> `parseSearch()`  [EXTRACTED]
  apps/native/src/App.tsx → src/lib/landmarkSearch.ts

## Import Cycles
- 2-file cycle: `src/three/builders/primitives.ts -> src/three/builders/quadruped.ts -> src/three/builders/primitives.ts`

## Communities (110 total, 12 thin omitted)

### Community 0 - "primitives.ts"
Cohesion: 0.05
Nodes (245): bridgeStayAnchors(), catenaryArchHeight(), StayAnchor, headingYaw(), leftLaneOffset(), normalizePlanar(), PlanarVector, registerBeacons() (+237 more)

### Community 1 - "native/src/App.tsx"
Cohesion: 0.05
Nodes (52): dependencies, nitro-mmkv@0.2.1, nitro-ui-cli@0.2.1, nitro-ui-core@0.2.1, nitro-ui-glass@0.2.1, nitro-ui-navigation@0.2.1, nitro-ui-renderer@0.2.1, react@19.3.0 (+44 more)

### Community 2 - ".showLandmarkImmediate"
Cohesion: 0.11
Nodes (3): fitDioramaShadowBounds(), streetLampNightFactor(), sunAltitudeDeg()

### Community 3 - "lightingRig.ts"
Cohesion: 0.07
Nodes (42): WEATHER_CONDITIONS, SeasonWeights, MID_MONTH_DAY, solarDeclination(), southernSunDirection(), AUTO_EXPOSURE_ADAPT_RATE, BIOME_BOUNCE_COLORS, bounceDayTmp (+34 more)

### Community 4 - "server.js"
Cohesion: 0.20
Nodes (6): express@5.3.0, express, app, __dirname, distDir, __filename

### Community 5 - "App.tsx"
Cohesion: 0.07
Nodes (53): App(), INITIAL_GLOBE, INITIAL_ROUTE_ID, readInitialLandmarkIndex(), BootSplash(), BootSplashProps, MyCitylitSheetProps, EASTER_EGGS (+45 more)

### Community 6 - "placesSliceBuilders.ts"
Cohesion: 0.08
Nodes (42): catmullRom(), RoadControlPoint, RoadSample, sampleRoadRibbon(), getGrassMaterial(), BespokeInteriorContext, BespokeInteriorKind, createCutawayWaterTopMaterial() (+34 more)

### Community 7 - "placesShaders.ts"
Cohesion: 0.15
Nodes (19): bindVolumetricFogUniforms(), patchPlacesVolumetricFog(), PlacesSliceEmitterSpec, WaterConfluenceSpec, WaterTideSpec, CLOUD_FRAGMENT, CLOUD_VERTEX, NOISE_GLSL (+11 more)

### Community 8 - "WeatherWidget.tsx"
Cohesion: 0.07
Nodes (49): ForecastChart(), ForecastChartProps, ForecastHeaderRow(), ForecastHeaderRowProps, HourlyForecast(), HourlyForecastProps, WeatherIcon(), pad2() (+41 more)

### Community 9 - "dioramaKit.ts"
Cohesion: 0.05
Nodes (50): getAnimalSeasonMonth(), accentFor(), addLampWaterReflections(), addWetRoadStreaks(), addWildlifeLayer(), AnchorKind, appendLayerTargets(), CorniceBandSpec (+42 more)

### Community 10 - "animalKit.ts"
Cohesion: 0.09
Nodes (31): advanceAnimalTime(), AnimalLodSpec, AnimalMember, AnimalPose, AnimalScaffoldSpec, animalSeasonForMonth(), AnimalVec3, ArticulationAxis (+23 more)

### Community 11 - "PassportModal.tsx"
Cohesion: 0.13
Nodes (25): downloadJson(), JournalPhotoPreview(), JournalPhotoThumb(), kmForItinerary(), MyCitylitSheet(), MyCitylitTab, TABS, useJournalPhotoUrl() (+17 more)

### Community 12 - "CitylitEngine"
Cohesion: 0.08
Nodes (3): CompassProps, UiInsets, CitylitEngine

### Community 13 - "compilerOptions"
Cohesion: 0.11
Nodes (18): compilerOptions, allowImportingTsExtensions, isolatedModules, jsx, lib, module, moduleDetection, moduleResolution (+10 more)

### Community 14 - "citylit.ts"
Cohesion: 0.06
Nodes (44): AnimalAudioEvent, BIOME_HAPTIC_PATTERNS, FilterBand, REGION_HAPTIC_ACCENTS, SpatialEmitter, SpatialListener, UI_CUE_CATEGORY, UiCueCategory (+36 more)

### Community 15 - "osmSlice.ts"
Cohesion: 0.11
Nodes (30): LocalPoint, OsmArea, OsmBuilding, OsmPlaceData, StreetLampSpec, centroid(), clamp(), createOsmSlice() (+22 more)

### Community 16 - "plinthKit.ts"
Cohesion: 0.17
Nodes (21): formatDmsCoords(), getPlinthOutlinePoints, mapDomainToPlinth, PlinthSiteSpec, UndergroundStoryKind, getStandOutlinePoints(), buildNameplateMesh(), buildPilotPlinth() (+13 more)

### Community 17 - "quadruped.ts"
Cohesion: 0.10
Nodes (31): fract(), GaitKind, gaitLegOffsets(), GaitOptions, GaitPose, gaitPose(), LEG_OFFSETS, smoothstep() (+23 more)

### Community 18 - "viewportFraming.ts"
Cohesion: 0.09
Nodes (35): useSheetLifecycle(), clearSafeArea(), EMPTY, getSafeArea(), listeners, merged(), publish(), SafeAreaInsets (+27 more)

### Community 19 - "surfaceBakePass.ts"
Cohesion: 0.11
Nodes (26): Adjacency, bakeSurface(), buildAdjacency(), clamp(), DEFAULTS, SurfaceBakeInput, SurfaceBakeOptions, flat (+18 more)

### Community 20 - "shaders.ts"
Cohesion: 0.09
Nodes (41): createHeroStrataMaterial(), applyDissolveToShader(), cascadeize(), flagWindy(), getBrushedNormalTexture(), getBrushedRoughnessTexture(), getCanvasBumpTexture(), getCanvasNormalTexture() (+33 more)

### Community 21 - "playwright"
Cohesion: 0.07
Nodes (24): devDependencies, playwright@^1.65.1, puppeteer@^25.18.1, playwright, errors, errors, names, errors (+16 more)

### Community 22 - "fitMath.ts"
Cohesion: 0.18
Nodes (19): boundsFitPlinth(), boundsFitStand(), fitBoundsToPlinth(), fitBoundsToStand(), footprintInsidePolygon(), innerStandPolygon(), PlanarBounds, PLINTH_FRAME_WIDTH (+11 more)

### Community 23 - "habitat.ts"
Cohesion: 0.10
Nodes (30): DAY, CreatureTier, tierDensity(), CREATURE_ENV, CreatureEnvSnapshot, currentTimeBand(), publishCreatureEnvironment(), setCreatureEnvironment() (+22 more)

### Community 24 - "animal.py"
Cohesion: 0.15
Nodes (12): build_blobs(), build_curve(), decimate(), hex_to_rgb(), join(), main(), material_for(), paint() (+4 more)

### Community 25 - "LandmarkCard.tsx"
Cohesion: 0.08
Nodes (37): applyGalleryKey(), clampIndex(), GalleryCaptureBar(), GalleryCaptureBarProps, GalleryDeck(), GalleryDeckProps, GalleryDialog(), GalleryHeader() (+29 more)

### Community 26 - "CitylitEngine.ts"
Cohesion: 0.06
Nodes (36): BeaconAnchor, beaconGeo, collectBeacons(), createBeaconMesh(), LANDMARK_BUILDERS, glowMaterials, resetSceneDynamicLists(), settleVehicles() (+28 more)

### Community 27 - ".oxfmtrc.json"
Cohesion: 0.22
Nodes (8): ignorePatterns, printWidth, $schema, semi, singleQuote, tabWidth, trailingComma, useTabs

### Community 28 - ".oxlintrc.json"
Cohesion: 0.22
Nodes (8): categories, correctness, suspicious, ignorePatterns, plugins, rules, react/react-in-jsx-scope, $schema

### Community 29 - ".constructor"
Cohesion: 0.18
Nodes (3): createDitherPass(), PMREMGeneratorLike, configureTextureQuality()

### Community 30 - "albedoAudit.ts"
Cohesion: 0.18
Nodes (23): ALBEDO_CONTRACT, AlbedoAudit, AlbedoBand, auditAlbedo(), auditHeroLuminance(), clamp(), conditionSurfaceHex(), DEFAULT_SATURATION_REDUCTION (+15 more)

### Community 31 - "scripts"
Cohesion: 0.09
Nodes (22): scripts, assets:gemsbok, assets:spec, build, dev, format, format:check, lint (+14 more)

### Community 32 - "applyDioramaUpgrade"
Cohesion: 0.14
Nodes (22): addCreatureLife(), addEdgeWaterfall(), addRimEdgeContinuity(), addScaleReference(), addSoaringBirds(), addSquareWaterPlate(), applyDioramaUpgrade(), buildSpatialSources() (+14 more)

### Community 33 - "with"
Cohesion: 0.11
Nodes (17): jobs, verify, name, on, pull_request, push, branches, name (+9 more)

### Community 34 - "placesClouds.ts"
Cohesion: 0.26
Nodes (8): CloudDrift, cloudDrift(), CloudAssets, CloudPuffInstance, createCloudPuffMesh(), createSliceCloudLayer(), SliceCloudLayer, WU

### Community 35 - "webgpuPostFX.ts"
Cohesion: 0.13
Nodes (8): BloomModule, DOFModule, makeUniforms(), SSAOModule, TSL, Uniforms, WebGPUModule, WebGPUPostFX

### Community 36 - "PlacesOverlay.tsx"
Cohesion: 0.11
Nodes (26): @phosphor-icons/react, EditorialMarkers(), EditorialSources(), MOBILE_WEATHER_ICONS, placeCardCondition(), PlacesOverlay(), PlacesOverlayProps, QUICK_TIMES (+18 more)

### Community 37 - "overrides"
Cohesion: 0.33
Nodes (5): allowBuilds, puppeteer, overrides, three, workbox-build>glob

### Community 38 - "capture-contact-sheets.mjs"
Cohesion: 0.17
Nodes (16): acquirePageTarget(), BASELINE_PATH, captureHour(), CdpSession, checkPerfGuardrails(), HOUR_KEYS, main(), pad() (+8 more)

### Community 39 - "ScaleRulerModal.tsx"
Cohesion: 0.12
Nodes (22): barWidth(), REFERENCE_OPTIONS, RulerRow, RulerScale, RulerSort, SCALE_OPTIONS, ScaleRulerModal(), ScaleRulerModalProps (+14 more)

### Community 40 - "siteVisuals.ts"
Cohesion: 0.12
Nodes (20): BIOME_FALLBACK, normalizeRuleKey(), REGIONAL_PALETTES, RegionalPalette, RegionalPaletteKey, resolveRegionalPalette(), rule(), SITE_RULES (+12 more)

### Community 41 - "skyEvents.ts"
Cohesion: 0.21
Nodes (15): dayIndex(), daysInMonth(), entryIntensity(), EVENT_PRIORITY, formatWhen(), getSkyEvent(), getUpcomingSkyEvents(), MONTH_LABELS (+7 more)

### Community 44 - "ref_node_test"
Cohesion: 0.13
Nodes (10): AssetBox, AssetFit, fitAssetToHeight(), PILOT_PLINTH_SPECS, standPolygonFor(), TerrainNormal, terrainNormalFromTangents(), TerrainTangent (+2 more)

### Community 45 - "field.ts"
Cohesion: 0.10
Nodes (22): angleDelta(), CreatureField, CreatureFieldOptions, CreatureFieldStats, M_PERCH, CreatureAnimation, CreatureZone, SpeciesId (+14 more)

### Community 46 - "osmService.ts"
Cohesion: 0.13
Nodes (17): cacheKey(), fallbackPatch(), GEO_CACHE, loadElevation(), loadOsmPlace(), MEMORY_CACHE, MEMORY_CACHE_SIZES, OsmRoad (+9 more)

### Community 47 - "measure-idle-pacing.mjs"
Cohesion: 0.15
Nodes (5): cdp, CdpSession, ROOT, server, tab

### Community 48 - "plinthProfiles.ts"
Cohesion: 0.30
Nodes (13): clamp(), bouldersGroundHeight(), fbm2(), getPilotGroundHeightFn(), hash2(), krugerGroundHeight(), noise2(), orlandoGroundHeight() (+5 more)

### Community 49 - "placesInteriors.ts"
Cohesion: 0.09
Nodes (51): BESPOKE_INTERIORS, buildThemedInterior(), bx(), co(), colonnade(), compactShell(), cy(), emptyMats() (+43 more)

### Community 50 - "qualityBenchmark.ts"
Cohesion: 0.09
Nodes (13): BenchmarkConfig, BenchmarkTier, CachedBenchmark, computeFrameStats(), DEFAULT_BENCHMARK_CONFIG, FrameStats, FrameTimeBenchmark, percentile() (+5 more)

### Community 51 - "daylightBirds.ts"
Cohesion: 0.20
Nodes (10): computeBirdSpawnIntervalSec(), computeFoliageSwayAngle(), computeFoliageWindStrength(), isDaylightForBirds(), BIOME_PALETTES, BirdAgent, BirdPalette, BirdState (+2 more)

### Community 52 - "compare-metrics.mjs"
Cohesion: 0.12
Nodes (12): fakeCtx, rows, after, afterByKey, before, breaches, key(), mean() (+4 more)

### Community 53 - "AmbientAudioController"
Cohesion: 0.10
Nodes (8): AmbientAudioController, clamp01(), equalPower(), extractRegionName(), smoothBell(), smoothstep(), SiteProfile, AmbientSiteProfile

### Community 54 - "run-qa-capture.mjs"
Cohesion: 0.17
Nodes (10): puppeteer, startQaServer(), args, explicitBaseUrl, explicitCdp, port, requestedCdp, requestedUrl (+2 more)

### Community 55 - "season.ts"
Cohesion: 0.30
Nodes (10): getSeasonMonth(), isSpeciesBlooming(), monthToSeasonWeights(), normalizeMonth(), PLANT_SPECIES, PlantSpecies, PlantSpeciesInfo, setSeasonMonth() (+2 more)

### Community 56 - "DaylightBirdsController"
Cohesion: 0.32
Nodes (3): DaylightBirdsController, paletteKeyForBiome(), tagBirdPart()

### Community 57 - "WebGPUSceneRenderer"
Cohesion: 0.08
Nodes (4): createSceneRenderer(), WebGPUSceneRenderer, RendererSelection, WebGPUCompat

### Community 58 - "InfoDrawer.tsx"
Cohesion: 0.09
Nodes (33): formatCoords(), HistoryPane(), HistorySummary(), INFO_TABS, InfoDrawer(), InfoDrawerBody(), InfoDrawerHeader(), InfoDrawerProps (+25 more)

### Community 59 - "capture-visual-matrix.mjs"
Cohesion: 0.32
Nodes (7): captureState(), Cdp, main(), parseCli(), sampleEval(), sleep(), stateEval()

### Community 61 - "vehicleLightKit.ts"
Cohesion: 0.16
Nodes (16): getCarHeadlightMat(), getCarPoolMat(), getCarTaillightMat(), createVehicleLightBatch(), ensureLightGeometries(), LightGeometries, markLightMesh(), placeInstance() (+8 more)

### Community 62 - "siteAtmosphere.ts"
Cohesion: 0.17
Nodes (14): AtmosphereEffect, AtmosphereLayer, AtmosphereProfile, AtmosphereSceneController, AtmosphereSite, AtmosphereUpdateOptions, BIOME_EFFECTS, createAtmosphereScene() (+6 more)

### Community 63 - "nativeHost.ts"
Cohesion: 0.31
Nodes (6): detectNativeHost(), hasCinematicHost(), isHost(), NativeCinematicHost, nativeHostUrl(), Window

### Community 64 - "wildlife.ts"
Cohesion: 0.29
Nodes (8): IDLES, KINDS, SEASONS, WILDLIFE, WildlifeSpot, AnimalIdle, AnimalKind, AnimalSeason

### Community 65 - "AppDelegate.swift"
Cohesion: 0.14
Nodes (6): AppDelegate, SceneDelegate, NitroUIApp, NitroUIDev, NitroUIRuntime, UIKit

### Community 66 - "standFootprint.ts"
Cohesion: 0.30
Nodes (10): clamp(), clampToStand(), mapStandDomain(), smoothstep(), STAND_BLOCK_HALF, STAND_EDGE_ALLOWANCE, STAND_HALF, standContains() (+2 more)

### Community 67 - "check-exposure.mjs"
Cohesion: 0.22
Nodes (8): dir, evaluate(), files, pending, send(), target, { values, positionals }, ws

### Community 68 - "standAudit.ts"
Cohesion: 0.25
Nodes (7): standPolygonOverflow(), auditStandContainment(), isStandGeometry(), labelFor(), StandAudit, StandAuditOptions, StandOverflow

### Community 69 - "TopBar.tsx"
Cohesion: 0.14
Nodes (21): AudioVisualizerBar(), AudioVisualizerBarProps, DARK_PALETTE, LIGHT_PALETTE, IconButton(), IconButtonProps, TopBar(), TopBarProps (+13 more)

### Community 70 - "contact-sheet.ts"
Cohesion: 0.25
Nodes (8): build(), engine, grid, hour, params, stage, status, syncButtons()

### Community 71 - "framePacing.ts"
Cohesion: 0.31
Nodes (8): DEFAULT_QUIET_SECONDS, FramePacingInput, frameThrottleMs(), IDLE_QUIET_MS, IDLE_REDUCED_MS, IDLE_SOFTWARE_MS, stageQuiet(), StageQuietInput

### Community 72 - "vite.config.ts"
Cohesion: 0.17
Nodes (9): @tailwindcss/vite@4.3.5, vite@8.3.8, vite-plugin-pwa@2.0.0, @vitejs/plugin-react@6.3.0, @tailwindcss/vite, vite, vite-plugin-pwa, @vitejs/plugin-react (+1 more)

### Community 73 - "species.ts"
Cohesion: 0.17
Nodes (31): AssembledGeometry, assembleParts(), AXIS_DEFAULT, axisId(), ball(), box(), buildBat(), buildButterfly() (+23 more)

### Community 75 - "benchmark-performance.mjs"
Cohesion: 0.16
Nodes (10): idleSeconds, switchCount, { values }, outDir, results, viewports, delta(), loadStats() (+2 more)

### Community 76 - ".constructor"
Cohesion: 0.20
Nodes (10): angularDistance(), createRng(), easeOutBack(), hashString(), mulberry32(), poissonInterval(), ScatterOptions, scatterRing() (+2 more)

### Community 77 - "createWebGPUCompat"
Cohesion: 0.41
Nodes (12): createWebGPUCompat(), convert(), findAlphaUniform(), findColorUniform(), findIntensityUniform(), tryGroundSheen(), tryHorizonRing(), trySkyMaterial() (+4 more)

### Community 78 - "SearchSheet.tsx"
Cohesion: 0.17
Nodes (21): matchingLandmarks(), SearchResults(), SearchResultsProps, SearchSheet(), SearchSheetProps, LANDMARK_TAGS, usePWAInstall(), countLandmarksByTag() (+13 more)

### Community 79 - "windowLights.ts"
Cohesion: 0.23
Nodes (11): bake(), FacadeRecord, facades, hash01(), OCCUPANCY_KEYFRAMES, tmpLit, updateWindowLights(), WindowFacade (+3 more)

### Community 80 - "weatherData.ts"
Cohesion: 0.09
Nodes (24): buildLiveForecast(), clamp01(), conditionFromCode(), ExtremeWeatherWarning, ExtremeWeatherWarningKind, fetchLiveWeather(), getBestMonths(), getClimateRegime() (+16 more)

### Community 81 - "createRenderer.ts"
Cohesion: 0.14
Nodes (12): createWebGLRendererSelection(), decideRendererBackend(), GPUCapableNavigator, readRendererPreference(), RendererProbe, selectRenderer(), StubWindow, wantsMsaa() (+4 more)

### Community 82 - "getSoftTexture"
Cohesion: 0.31
Nodes (8): createContactShadowMaterial(), BiomeWeights, createHorizonRing(), createHorizonScenery(), HorizonSceneryController, HorizonUpdateOptions, weightsForBiome(), getSoftTexture()

### Community 83 - "webgpuCompat.ts"
Cohesion: 0.25
Nodes (7): ALPHA_UNIFORMS, COLOR_UNIFORMS, INTENSITY_UNIFORMS, TSLModule, UniformLink, UV_MAP_KEYS, WebGPUModule

### Community 84 - "postfx.ts"
Cohesion: 0.18
Nodes (7): createMiniaturePass(), DitherShader, fallbackDepth, MiniatureBlurShader, MiniatureGradeOptions, MiniatureShader, MiniatureTuning

### Community 85 - "package.json"
Cohesion: 0.07
Nodes (38): dependencies, goeist@0.1.0, motion@14.14.0, n8ao@2.1.0, oxfmt@0.79.0, oxlint@1.94.0, @phosphor-icons/react@2.1.10, react@19.3.1 (+30 more)

### Community 86 - "creaturesLab.ts"
Cohesion: 0.08
Nodes (23): KEY_DAY, KEY_NIGHT, KEY_WARM, labelled(), mountCreaturesLab(), SKY_DAWN, SKY_DAY, SKY_DUSK (+15 more)

### Community 87 - "cloudShape.ts"
Cohesion: 0.36
Nodes (7): cloudOpacity(), LOBES, sampleCloudDensity(), smoothstep(), addDioramaClouds(), getDioramaCloudMat(), getDioramaCloudTexture()

### Community 90 - "native/tsconfig.json"
Cohesion: 0.50
Nodes (3): extends, include, nitro-ui-cli/tsconfig.json

### Community 91 - ".showLandmarkImmediate"
Cohesion: 0.17
Nodes (3): setContactShadowFade(), SwayItem, WetMaterialEntry

### Community 93 - "addCraftedRim"
Cohesion: 0.47
Nodes (6): addCraftedRim(), addSquareRim(), addSquareStandUnderside(), getRimMaterial(), getStandUndersideGeometry(), paintStandColors()

### Community 100 - "motion.ts"
Cohesion: 0.04
Nodes (75): motion, react-dom, PassportModal, ambientAudio, CARDINAL_TARGETS, CARDINALS_8, Compass(), formatBearing() (+67 more)

### Community 101 - "globalIllumination.ts"
Cohesion: 0.24
Nodes (9): attachEquirect(), buildProbeData(), Equirect, HORIZ_DIRS, installGI(), probeGrid, probeOrigin, probeSize (+1 more)

### Community 103 - "budget.ts"
Cohesion: 0.14
Nodes (9): CREATURE_TIER_CAPS, CREATURE_TIER_LABELS, CreatureBudget, CreatureBudgetStats, CreaturePriority, CreatureReservation, PRIORITY_WEIGHT, TierCaps (+1 more)

### Community 104 - "windParticles.ts"
Cohesion: 0.31
Nodes (8): GlobeController, BIOME_PALETTES, createLeafWispTexture(), createWindParticles(), seeded(), WindParticlesController, WindParticlesUpdateOptions, QualityIndex

### Community 106 - "terrainHeight.ts"
Cohesion: 0.31
Nodes (7): computeTerrainContactLift(), createTerrainHeightSampler(), createTriangulatedTerrainSampler(), TerrainGridSamplerOptions, TerrainSurfaceNormal, TriangulatedTerrainSampler, addInstancedRocks()

### Community 107 - "three"
Cohesion: 0.12
Nodes (11): three, MicroDetailOptions, setMicroDetailEnabled(), auditLandmarkGeometry(), LandmarkGeometryAudit, LandmarkGeometryAuditOptions, objectLabel(), n8ao (+3 more)

### Community 108 - "tide.test.ts"
Cohesion: 0.60
Nodes (4): computeCoastalTideOffset(), TIDE_CENTER_OFFSET, TIDE_HALF_AMPLITUDE, TIDE_WAVE_AMPLITUDE

### Community 111 - "globeScene.ts"
Cohesion: 0.15
Nodes (24): AFRICA_POLYS, ENCLAVE_POLYS, GLOBE_NEIGHBOR_LABELS, GLOBE_PROVINCES, NEIGHBOR_POLYS, PROVINCE_STYLE, ProvinceGlobeEntry, GEO_AFRICA (+16 more)

### Community 115 - "addSiteMotion"
Cohesion: 0.50
Nodes (4): addSiteMotion(), addWeatherFx(), stream(), normalMapsActive()

### Community 118 - "groundAudit.ts"
Cohesion: 0.13
Nodes (15): auditGrounding(), GroundAnchor, GroundingOptions, GroundingReport, GroundOffender, GroundProbe, GroundSample, settleOffset() (+7 more)

### Community 126 - "PassportStatsChart.tsx"
Cohesion: 0.24
Nodes (14): recharts@3.11.0, recharts, Bar, BarChart, CartesianGrid, PassportStatsChart(), PassportStatsChartProps, ProvinceStatRow (+6 more)

## Knowledge Gaps
- **4 isolated node(s):** `NitroUIApp`, `NitroUIDev`, `UIKit`, `nitro-ui-cli/tsconfig.json`
  These have ≤1 connection - possible missing edges. (Counts symbols only; 812 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **12 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `three` connect `three` to `primitives.ts`, `lightingRig.ts`, `placesSliceBuilders.ts`, `placesShaders.ts`, `dioramaKit.ts`, `animalKit.ts`, `osmSlice.ts`, `plinthKit.ts`, `quadruped.ts`, `surfaceBakePass.ts`, `shaders.ts`, `habitat.ts`, `CitylitEngine.ts`, `placesClouds.ts`, `webgpuPostFX.ts`, `ref_node_test`, `field.ts`, `placesInteriors.ts`, `daylightBirds.ts`, `compare-metrics.mjs`, `WebGPUSceneRenderer`, `vehicleLightKit.ts`, `siteAtmosphere.ts`, `standAudit.ts`, `species.ts`, `windowLights.ts`, `createRenderer.ts`, `getSoftTexture`, `webgpuCompat.ts`, `postfx.ts`, `package.json`, `creaturesLab.ts`, `globalIllumination.ts`, `windParticles.ts`, `terrainHeight.ts`, `globeScene.ts`?**
  _High betweenness centrality (0.221) - this node is a cross-community bridge._
- **What connects `NitroUIApp`, `NitroUIDev`, `UIKit` to the rest of the system?**
  _4 weakly-connected nodes found - possible missing edges._
- **Should `primitives.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.05103964007782101 - nodes in this community are weakly interconnected._
- **Why does `CitylitEngine` connect `CitylitEngine` to `primitives.ts`, `.showLandmarkImmediate`, `App.tsx`, `WeatherWidget.tsx`, `animalKit.ts`, `citylit.ts`, `osmSlice.ts`, `fitMath.ts`, `LandmarkCard.tsx`, `CitylitEngine.ts`, `.constructor`, `siteVisuals.ts`, `SceneRenderer`, `qualityBenchmark.ts`, `DaylightBirdsController`, `siteAtmosphere.ts`, `standAudit.ts`, `contact-sheet.ts`, `framePacing.ts`, `weatherData.ts`, `createRenderer.ts`, `getSoftTexture`, `postfx.ts`, `MiniaturePass`, `.showLandmarkImmediate`, `motion.ts`, `windParticles.ts`, `.dispose`, `groundAudit.ts`?**
  _High betweenness centrality (0.093) - this node is a cross-community bridge._
- **Should `native/src/App.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.0514216575922565 - nodes in this community are weakly interconnected._
- **Why does `puppeteer` connect `run-qa-capture.mjs` to `playwright`, `benchmark-performance.mjs`, `package.json`?**
  _High betweenness centrality (0.057) - this node is a cross-community bridge._
- **Should `.showLandmarkImmediate` be split into smaller, more focused modules?**
  _Cohesion score 0.10810810810810811 - nodes in this community are weakly interconnected._