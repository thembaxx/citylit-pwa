# Graph Report - citylit-pwa  (2026-12-02)

## Corpus Check
- 257 files · ~488,854 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 26 file(s) not represented in the graph (top: .xml 5, (none) 4, .woff2 4)

## Summary
- 2545 nodes · 7303 edges · 115 communities (101 shown, 14 thin omitted)
- Extraction: 97% EXTRACTED · 3% INFERRED · 0% AMBIGUOUS · INFERRED: 251 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `46ea3f53`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- landmarksB.ts
- native/package.json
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
- osmSlice.ts
- plinthProfiles.ts
- terrainHeight.ts
- viewportFraming.ts
- LandmarkCard.tsx
- prepareCanvasTexture
- playwright
- plinthKit.ts
- layer.ts
- resolveTheme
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
- material.ts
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
- daylightBirds.ts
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
- InfoDrawer.tsx
- run
- wildlife.ts
- AppDelegate.swift
- siteAtmosphere.ts
- check-exposure.mjs
- native/src/App.tsx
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
- landmarkSearch.ts
- native/tsconfig.json
- createWebGPUCompat
- MainActivity.kt
- addCraftedRim
- app.json
- .constructor
- addWildlifeLayer
- webgpuCompat.ts
- tide.test.ts
- Sheet.tsx
- personalState.ts
- three
- scripts
- placesScene.ts
- DaylightBirdsController
- windowLights.ts
- MiniaturePass
- windParticles.ts
- webgpuPostFX.ts
- landmarkGeometry.ts
- solarPosition.ts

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
- `LandmarkFilterOptions` --references--> `LandmarkTag`  [EXTRACTED]
  src/lib/landmarkSearch.ts → src/types/citylit.ts
- `AtmosphereSite` --references--> `LandmarkBiome`  [EXTRACTED]
  src/three/siteAtmosphere.ts → src/types/citylit.ts
- `main()` --indirect_call--> `setupEval()`  [INFERRED]
  scripts/capture-visual-matrix.mjs → scripts/capture-contact-sheets.mjs
- `matchingLandmarks()` --calls--> `filterLandmarks()`  [EXTRACTED]
  apps/native/src/App.tsx → src/lib/landmarkSearch.ts
- `matchingLandmarks()` --calls--> `parseSearch()`  [EXTRACTED]
  apps/native/src/App.tsx → src/lib/landmarkSearch.ts

## Import Cycles
- None detected.

## Communities (115 total, 14 thin omitted)

### Community 0 - "landmarksB.ts"
Cohesion: 0.05
Nodes (241): headingYaw(), leftLaneOffset(), normalizePlanar(), PlanarVector, registerBeacons(), addAnchor(), addBaseScatter(), addBollards() (+233 more)

### Community 1 - "native/package.json"
Cohesion: 0.11
Nodes (24): dependencies, nitro-mmkv@0.2.1, nitro-ui-cli@0.2.1, nitro-ui-core@0.2.1, nitro-ui-glass@0.2.1, nitro-ui-navigation@0.2.1, nitro-ui-renderer@0.2.1, react@19.3.0 (+16 more)

### Community 2 - "verify_phase2.mjs"
Cohesion: 0.38
Nodes (10): captureSite(), main(), orbit(), setFullscreen(), setHourViaScrubber(), setWeatherControls(), sleep(), waitAnimationFrames() (+2 more)

### Community 3 - "lightingRig.ts"
Cohesion: 0.07
Nodes (40): clamp01(), LiveWeatherVisual, liveWeatherVisual(), SeasonWeights, AUTO_EXPOSURE_ADAPT_RATE, BIOME_BOUNCE_COLORS, bounceDayTmp, bounceMixTmp (+32 more)

### Community 4 - "server.js"
Cohesion: 0.20
Nodes (6): express@5.3.0, express, app, __dirname, distDir, __filename

### Community 5 - "App.tsx"
Cohesion: 0.08
Nodes (46): App(), INITIAL_GLOBE, INITIAL_ROUTE_ID, readInitialLandmarkIndex(), BootSplash(), BootSplashProps, slugifyLandmark(), BeforeInstallPromptEvent (+38 more)

### Community 6 - "placesSliceBuilders.ts"
Cohesion: 0.11
Nodes (33): getGrassMaterial(), BESPOKE_INTERIORS, createCutawayWaterTopMaterial(), createCutawayWaterWallMaterial(), createSliceMistMaterial(), CutawayWaterOptions, getOrlandoMuralTexture(), addInstancedFlowers() (+25 more)

### Community 7 - "placesShaders.ts"
Cohesion: 0.15
Nodes (19): bindVolumetricFogUniforms(), patchPlacesVolumetricFog(), PlacesSliceEmitterSpec, WaterConfluenceSpec, WaterTideSpec, CLOUD_FRAGMENT, CLOUD_VERTEX, NOISE_GLSL (+11 more)

### Community 8 - "WeatherWidget.tsx"
Cohesion: 0.07
Nodes (47): HourlyForecast(), HourlyForecastProps, AnimatedNumber(), pad2(), PRESET_ICONS, PresetKey, SKY_EVENT_ICON, TIME_PRESETS (+39 more)

### Community 9 - "dioramaKit.ts"
Cohesion: 0.05
Nodes (51): accentFor(), addLampWaterReflections(), addSiteMotion(), addWeatherFx(), addWetRoadStreaks(), AnchorKind, CorniceBandSpec, DioramaFx (+43 more)

### Community 10 - "animalKit.ts"
Cohesion: 0.08
Nodes (32): advanceAnimalTime(), AnimalLodSpec, AnimalMember, AnimalPose, AnimalScaffold, AnimalScaffoldSpec, animalSeasonForMonth(), AnimalVec3 (+24 more)

### Community 11 - "landmarks.ts"
Cohesion: 0.14
Nodes (25): downloadJson(), kmForItinerary(), MyCitylitSheet(), MyCitylitSheetProps, MyCitylitTab, TABS, VisitDetailsEditor(), LANDMARKS (+17 more)

### Community 12 - "CitylitEngine"
Cohesion: 0.06
Nodes (6): CompassProps, UiInsets, SwayItem, WetMaterialEntry, CitylitEngine, fitDioramaShadowBounds()

### Community 13 - "compilerOptions"
Cohesion: 0.11
Nodes (18): compilerOptions, allowImportingTsExtensions, isolatedModules, jsx, lib, module, moduleDetection, moduleResolution (+10 more)

### Community 14 - "SettingsModal.tsx"
Cohesion: 0.06
Nodes (43): motion, ambientAudio, AnimalAudioEvent, BIOME_HAPTIC_PATTERNS, FilterBand, REGION_HAPTIC_ACCENTS, SpatialEmitter, UI_CUE_CATEGORY (+35 more)

### Community 15 - "osmSlice.ts"
Cohesion: 0.15
Nodes (19): LocalPoint, OsmArea, OsmBuilding, centroid(), clamp(), createOsmSlice(), createRibbon(), OsmSliceResult (+11 more)

### Community 16 - "plinthProfiles.ts"
Cohesion: 0.30
Nodes (13): clamp(), bouldersGroundHeight(), fbm2(), getPilotGroundHeightFn(), hash2(), krugerGroundHeight(), noise2(), orlandoGroundHeight() (+5 more)

### Community 17 - "terrainHeight.ts"
Cohesion: 0.31
Nodes (7): computeTerrainContactLift(), createTerrainHeightSampler(), createTriangulatedTerrainSampler(), TerrainGridSamplerOptions, TerrainSurfaceNormal, TriangulatedTerrainSampler, addInstancedRocks()

### Community 18 - "viewportFraming.ts"
Cohesion: 0.14
Nodes (23): clampShift(), EMPTY_INSETS, FramingPlan, freeFitFactor(), freeRect(), isCompactViewport(), LayoutMode, layoutModeFor() (+15 more)

### Community 19 - "LandmarkCard.tsx"
Cohesion: 0.10
Nodes (25): GalleryDialog(), GalleryModal(), GalleryModalProps, airQualityInsight(), CAMERA_PRESETS, cardContentVariants, CARDINALS, cardItemVariants (+17 more)

### Community 20 - "prepareCanvasTexture"
Cohesion: 0.08
Nodes (44): windowPaneMaterial(), applyDissolveToShader(), cascadeize(), flagWindy(), getBrushedNormalTexture(), getBrushedRoughnessTexture(), getCanvasBumpTexture(), getCanvasNormalTexture() (+36 more)

### Community 21 - "playwright"
Cohesion: 0.07
Nodes (14): devDependencies, playwright@^1.65.1, puppeteer@^25.18.1, playwright, errors, errors, names, errors (+6 more)

### Community 22 - "plinthKit.ts"
Cohesion: 0.15
Nodes (23): formatDmsCoords(), getPlinthOutlinePoints, mapDomainToPlinth, PlinthSiteSpec, UndergroundStoryKind, getStandOutlinePoints(), TerrainNormal, terrainNormalFromTangents() (+15 more)

### Community 23 - "layer.ts"
Cohesion: 0.11
Nodes (26): DAY, SiteProfile, CreatureTier, CREATURE_ENV, CreatureEnvSnapshot, currentTimeBand(), publishCreatureEnvironment(), setCreatureEnvironment() (+18 more)

### Community 24 - "resolveTheme"
Cohesion: 0.12
Nodes (23): AudioVisualizerBar(), AudioVisualizerBarProps, DARK_PALETTE, LIGHT_PALETTE, IconButton(), IconButtonProps, TopBar(), TopBarProps (+15 more)

### Community 25 - "motion.ts"
Cohesion: 0.08
Nodes (31): GlobeOverlay(), GlobeOverlayProps, SearchSheetProps, DropdownTokens, Menu(), MenuItem, MenuProps, readDropdownTokens() (+23 more)

### Community 26 - "CitylitEngine.ts"
Cohesion: 0.06
Nodes (41): SpatialListener, STAND_BLOCK_HALF, BeaconAnchor, beaconGeo, collectBeacons(), createBeaconMesh(), LANDMARK_BUILDERS, glowMaterials (+33 more)

### Community 27 - ".oxfmtrc.json"
Cohesion: 0.22
Nodes (8): ignorePatterns, printWidth, $schema, semi, singleQuote, tabWidth, trailingComma, useTabs

### Community 28 - ".oxlintrc.json"
Cohesion: 0.22
Nodes (8): categories, correctness, suspicious, ignorePatterns, plugins, rules, react/react-in-jsx-scope, $schema

### Community 29 - "standAudit.ts"
Cohesion: 0.33
Nodes (6): standPolygonOverflow(), auditStandContainment(), isStandGeometry(), labelFor(), StandAuditOptions, StandOverflow

### Community 30 - "albedoAudit.ts"
Cohesion: 0.18
Nodes (23): ALBEDO_CONTRACT, AlbedoAudit, AlbedoBand, auditAlbedo(), auditHeroLuminance(), clamp(), conditionSurfaceHex(), DEFAULT_SATURATION_REDUCTION (+15 more)

### Community 31 - "scripts"
Cohesion: 0.10
Nodes (20): scripts, build, dev, format, format:check, lint, native:android, native:ios (+12 more)

### Community 32 - "applyDioramaUpgrade"
Cohesion: 0.14
Nodes (22): addCreatureLife(), addEdgeWaterfall(), addRimEdgeContinuity(), addScaleReference(), addSoaringBirds(), addSquareWaterPlate(), applyDioramaUpgrade(), buildSpatialSources() (+14 more)

### Community 33 - "with"
Cohesion: 0.11
Nodes (17): jobs, verify, name, on, pull_request, push, branches, name (+9 more)

### Community 34 - "placesClouds.ts"
Cohesion: 0.24
Nodes (9): CloudDrift, cloudDrift(), createContactShadowMaterial(), CloudAssets, CloudPuffInstance, createCloudPuffMesh(), createSliceCloudLayer(), SliceCloudLayer (+1 more)

### Community 35 - "material.ts"
Cohesion: 0.18
Nodes (12): CreatureAnimation, createCreatureMaterial(), CREATURE_ANIM_STATES, CREATURE_STATE_VALUE, CREATURE_UNIFORMS, CreatureMaterialOptions, CreatureUniforms, deformation() (+4 more)

### Community 36 - "PlacesOverlay.tsx"
Cohesion: 0.10
Nodes (31): @phosphor-icons/react, EditorialMarkers(), EditorialSources(), MOBILE_WEATHER_ICONS, placeCardCondition(), PlacesOverlay(), PlacesOverlayProps, QUICK_TIMES (+23 more)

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

### Community 41 - "globeScene.ts"
Cohesion: 0.16
Nodes (24): AFRICA_POLYS, ENCLAVE_POLYS, GLOBE_NEIGHBOR_LABELS, GLOBE_PROVINCES, NEIGHBOR_POLYS, PROVINCE_STYLE, ProvinceGlobeEntry, GEO_AFRICA (+16 more)

### Community 44 - "ref_node_assert"
Cohesion: 0.13
Nodes (9): vite, condenseHistoryText(), splitSentences(), PILOT_PLINTH_SPECS, adjacentRouteStop(), standPolygonFor(), VISUAL_FIELDS, material (+1 more)

### Community 45 - "run"
Cohesion: 0.38
Nodes (5): CDP, i0(), listTargets(), run(), sleep()

### Community 46 - "osmService.ts"
Cohesion: 0.13
Nodes (18): cacheKey(), fallbackPatch(), GEO_CACHE, geocodePlace(), loadElevation(), loadOsmPlace(), MEMORY_CACHE, MEMORY_CACHE_SIZES (+10 more)

### Community 47 - "measure-idle-pacing.mjs"
Cohesion: 0.15
Nodes (5): cdp, CdpSession, ROOT, server, tab

### Community 48 - "species.ts"
Cohesion: 0.19
Nodes (29): AssembledGeometry, assembleParts(), AXIS_DEFAULT, axisId(), ball(), box(), buildBat(), buildButterfly() (+21 more)

### Community 49 - "placesInteriors.ts"
Cohesion: 0.09
Nodes (50): buildThemedInterior(), bx(), co(), colonnade(), compactShell(), cy(), emptyMats(), fBench() (+42 more)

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
Nodes (6): AmbientAudioController, clamp01(), equalPower(), extractRegionName(), smoothBell(), smoothstep()

### Community 54 - "nativeHost.ts"
Cohesion: 0.31
Nodes (6): detectNativeHost(), hasCinematicHost(), isHost(), NativeCinematicHost, nativeHostUrl(), Window

### Community 55 - "season.ts"
Cohesion: 0.38
Nodes (8): getSeasonMonth(), isSpeciesBlooming(), monthToSeasonWeights(), normalizeMonth(), PLANT_SPECIES, PlantSpecies, PlantSpeciesInfo, setSeasonMonth()

### Community 56 - "fitMath.ts"
Cohesion: 0.16
Nodes (28): boundsFitPlinth(), boundsFitStand(), fitBoundsToPlinth(), fitBoundsToStand(), footprintInsidePolygon(), innerStandPolygon(), PlanarBounds, PLINTH_FRAME_WIDTH (+20 more)

### Community 58 - "skyEvents.ts"
Cohesion: 0.21
Nodes (15): dayIndex(), daysInMonth(), entryIntensity(), EVENT_PRIORITY, formatWhen(), getSkyEvent(), getUpcomingSkyEvents(), MONTH_LABELS (+7 more)

### Community 59 - "capture-visual-matrix.mjs"
Cohesion: 0.32
Nodes (7): captureState(), Cdp, main(), parseCli(), sampleEval(), sleep(), stateEval()

### Community 61 - "vehicleLightKit.ts"
Cohesion: 0.16
Nodes (16): getCarHeadlightMat(), getCarPoolMat(), getCarTaillightMat(), createVehicleLightBatch(), ensureLightGeometries(), LightGeometries, markLightMesh(), placeInstance() (+8 more)

### Community 62 - "InfoDrawer.tsx"
Cohesion: 0.11
Nodes (25): formatCoords(), INFO_TABS, InfoDrawer(), InfoDrawerProps, InfoDrawerTab, EASTER_EGGS, EasterEgg, EasterEggKind (+17 more)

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

### Community 68 - "native/src/App.tsx"
Cohesion: 0.16
Nodes (16): DARK, ExploreScreen(), LandmarkRow(), LandmarkScreen(), LIGHT, NativeNavigation, PersonalContext, PersonalContextValue (+8 more)

### Community 69 - "budget.ts"
Cohesion: 0.13
Nodes (12): CREATURE_TIER_CAPS, CREATURE_TIER_LABELS, CreatureBudget, CreatureBudgetStats, CreaturePriority, CreatureReservation, PRIORITY_WEIGHT, TierCaps (+4 more)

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
Cohesion: 0.19
Nodes (11): angularDistance(), createRng(), easeOutBack(), hashString(), mulberry32(), poissonInterval(), ScatterOptions, scatterRing() (+3 more)

### Community 74 - "run-qa-capture.mjs"
Cohesion: 0.17
Nodes (10): puppeteer, startQaServer(), args, explicitBaseUrl, explicitCdp, port, requestedCdp, requestedUrl (+2 more)

### Community 75 - "benchmark-performance.mjs"
Cohesion: 0.16
Nodes (10): idleSeconds, switchCount, { values }, outDir, results, viewports, delta(), loadStats() (+2 more)

### Community 76 - "CreatureField"
Cohesion: 0.11
Nodes (11): angleDelta(), CreatureField, CreatureFieldOptions, CreatureFieldStats, M_PERCH, CreatureZone, SpeciesId, CreatureAnimState (+3 more)

### Community 78 - "PassportModal.tsx"
Cohesion: 0.11
Nodes (21): PassportModal, CATEGORY_COLORS, PASSPORT_TABS, PassportModal(), PassportModalProps, PassportTab, ProvinceRing(), ProvinceRingProps (+13 more)

### Community 80 - "three"
Cohesion: 0.25
Nodes (4): n8ao, N8AOPass, N8AOPassConfiguration, N8AOQualityMode

### Community 81 - "createRenderer.ts"
Cohesion: 0.14
Nodes (12): createWebGLRendererSelection(), decideRendererBackend(), GPUCapableNavigator, readRendererPreference(), RendererProbe, selectRenderer(), StubWindow, wantsMsaa() (+4 more)

### Community 82 - "roadRibbon.ts"
Cohesion: 0.38
Nodes (5): catmullRom(), RoadControlPoint, RoadSample, sampleRoadRibbon(), addRoadRibbon()

### Community 83 - "timePresets.ts"
Cohesion: 0.43
Nodes (5): GOLDEN_HOUR_END, GOLDEN_HOUR_START, TIME_PRESETS, TimePreset, TimePresetKey

### Community 84 - "webgpuPostFX.ts"
Cohesion: 0.18
Nodes (7): createMiniaturePass(), DitherShader, fallbackDepth, MiniatureBlurShader, MiniatureGradeOptions, MiniatureShader, MiniatureTuning

### Community 85 - "package.json"
Cohesion: 0.07
Nodes (41): dependencies, goeist@0.1.0, motion@14.14.0, n8ao@2.1.0, oxfmt@0.79.0, oxlint@1.94.0, @phosphor-icons/react@2.1.10, react@19.3.1 (+33 more)

### Community 86 - "creaturesLab.ts"
Cohesion: 0.09
Nodes (23): KEY_DAY, KEY_NIGHT, KEY_WARM, labelled(), mountCreaturesLab(), SKY_DAWN, SKY_DAY, SKY_DUSK (+15 more)

### Community 87 - "cloudShape.ts"
Cohesion: 0.36
Nodes (7): cloudOpacity(), LOBES, sampleCloudDensity(), smoothstep(), addDioramaClouds(), getDioramaCloudMat(), getDioramaCloudTexture()

### Community 88 - "landmarkSearch.ts"
Cohesion: 0.24
Nodes (12): matchingLandmarks(), SearchSheet(), countLandmarksByTag(), filterLandmarks(), IndexedLandmark, LandmarkFilterOptions, matchesBaseCriteria(), ParsedSearch (+4 more)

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
Cohesion: 0.11
Nodes (3): createDitherPass(), PMREMGeneratorLike, configureTextureQuality()

### Community 96 - "addWildlifeLayer"
Cohesion: 0.67
Nodes (3): getAnimalSeasonMonth(), addWildlifeLayer(), appendLayerTargets()

### Community 97 - "webgpuCompat.ts"
Cohesion: 0.15
Nodes (9): createSceneRenderer(), RendererSelection, ALPHA_UNIFORMS, COLOR_UNIFORMS, INTENSITY_UNIFORMS, TSLModule, UniformLink, UV_MAP_KEYS (+1 more)

### Community 100 - "tide.test.ts"
Cohesion: 0.60
Nodes (4): computeCoastalTideOffset(), TIDE_CENTER_OFFSET, TIDE_HALF_AMPLITUDE, TIDE_WAVE_AMPLITUDE

### Community 101 - "Sheet.tsx"
Cohesion: 0.12
Nodes (19): react-dom, Sheet(), SheetProps, SheetSide, useFocusTrap(), shouldDismiss(), clearSafeArea(), EMPTY (+11 more)

### Community 103 - "personalState.ts"
Cohesion: 0.33
Nodes (6): App(), NativePersonalState, parseNativePersonalState(), SerializedNativePersonalState, serializeNativePersonalState(), stringSet()

### Community 104 - "three"
Cohesion: 0.11
Nodes (20): three, attachEquirect(), buildProbeData(), Equirect, HORIZ_DIRS, installGI(), probeGrid, probeOrigin (+12 more)

### Community 105 - "scripts"
Cohesion: 0.33
Nodes (6): scripts, android, ios, postinstall, start, typecheck

### Community 106 - "placesScene.ts"
Cohesion: 0.16
Nodes (15): OsmPlaceData, BespokeInteriorKind, createPlacesScene(), ExplorerInfo, HERO_CAM, HERO_TARGET, PlacesController, createPlacesShaderEnv() (+7 more)

### Community 107 - "DaylightBirdsController"
Cohesion: 0.29
Nodes (3): DaylightBirdsController, paletteKeyForBiome(), tagBirdPart()

### Community 108 - "windowLights.ts"
Cohesion: 0.22
Nodes (12): bake(), createWindowFacade(), FacadeRecord, facades, hash01(), OCCUPANCY_KEYFRAMES, tmpLit, updateWindowLights() (+4 more)

### Community 110 - "windParticles.ts"
Cohesion: 0.31
Nodes (8): GlobeController, BIOME_PALETTES, createLeafWispTexture(), createWindParticles(), seeded(), WindParticlesController, WindParticlesUpdateOptions, QualityIndex

### Community 111 - "webgpuPostFX.ts"
Cohesion: 0.22
Nodes (7): BloomModule, DOFModule, makeUniforms(), SSAOModule, TSL, Uniforms, WebGPUModule

### Community 113 - "landmarkGeometry.ts"
Cohesion: 0.60
Nodes (3): bridgeStayAnchors(), catenaryArchHeight(), StayAnchor

### Community 114 - "solarPosition.ts"
Cohesion: 0.70
Nodes (3): MID_MONTH_DAY, solarDeclination(), southernSunDirection()

## Knowledge Gaps
- **4 isolated node(s):** `NitroUIApp`, `NitroUIDev`, `UIKit`, `nitro-ui-cli/tsconfig.json`
  These have ≤1 connection - possible missing edges. (Counts symbols only; 761 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **14 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `three` connect `three` to `landmarksB.ts`, `lightingRig.ts`, `placesSliceBuilders.ts`, `placesShaders.ts`, `dioramaKit.ts`, `animalKit.ts`, `osmSlice.ts`, `terrainHeight.ts`, `prepareCanvasTexture`, `plinthKit.ts`, `layer.ts`, `CitylitEngine.ts`, `standAudit.ts`, `placesClouds.ts`, `material.ts`, `globeScene.ts`, `ref_node_assert`, `species.ts`, `placesInteriors.ts`, `daylightBirds.ts`, `compare-metrics.mjs`, `vehicleLightKit.ts`, `siteAtmosphere.ts`, `CreatureField`, `three`, `createRenderer.ts`, `webgpuPostFX.ts`, `package.json`, `creaturesLab.ts`, `webgpuCompat.ts`, `placesScene.ts`, `windowLights.ts`, `windParticles.ts`, `webgpuPostFX.ts`?**
  _High betweenness centrality (0.246) - this node is a cross-community bridge._
- **What connects `NitroUIApp`, `NitroUIDev`, `UIKit` to the rest of the system?**
  _4 weakly-connected nodes found - possible missing edges._
- **Should `landmarksB.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.053590361445783136 - nodes in this community are weakly interconnected._
- **Why does `CitylitEngine` connect `CitylitEngine` to `landmarksB.ts`, `App.tsx`, `WeatherWidget.tsx`, `animalKit.ts`, `SettingsModal.tsx`, `LandmarkCard.tsx`, `CitylitEngine.ts`, `ScaleRulerModal.tsx`, `siteVisuals.ts`, `SceneRenderer`, `qualityBenchmark.ts`, `fitMath.ts`, `siteAtmosphere.ts`, `contact-sheet.ts`, `framePacing.ts`, `.frame`, `createRenderer.ts`, `webgpuPostFX.ts`, `.constructor`, `three`, `placesScene.ts`, `DaylightBirdsController`, `MiniaturePass`, `windParticles.ts`, `.dispose`?**
  _High betweenness centrality (0.100) - this node is a cross-community bridge._
- **Should `native/package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.11 - nodes in this community are weakly interconnected._
- **Why does `puppeteer` connect `run-qa-capture.mjs` to `playwright`, `benchmark-performance.mjs`, `package.json`?**
  _High betweenness centrality (0.070) - this node is a cross-community bridge._
- **Should `lightingRig.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.06976744186046512 - nodes in this community are weakly interconnected._