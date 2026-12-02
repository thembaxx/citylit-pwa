# Graph Report - citylit-pwa  (2026-12-02)

## Corpus Check
- 255 files · ~487,939 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 26 file(s) not represented in the graph (top: .xml 5, (none) 4, .woff2 4)

## Summary
- 2531 nodes · 7274 edges · 103 communities (92 shown, 11 thin omitted)
- Extraction: 97% EXTRACTED · 3% INFERRED · 0% AMBIGUOUS · INFERRED: 251 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `a707fbfb`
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
- weatherData.ts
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
- LandmarkCard.tsx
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
- InfoDrawer.tsx
- run
- wildlife.ts
- AppDelegate.swift
- siteAtmosphere.ts
- check-exposure.mjs
- globeData.ts
- budget.ts
- contact-sheet.ts
- framePacing.ts
- vite.config.ts
- .constructor
- run-qa-capture.mjs
- benchmark-performance.mjs
- CreatureField
- Sheet.tsx
- windowLights.ts
- WebGPUPostFX
- three
- createRenderer.ts
- roadRibbon.ts
- timePresets.ts
- webgpuPostFX.ts
- package.json
- creaturesLab.ts
- cloudShape.ts
- make-contact-sheet.mjs
- native/tsconfig.json
- createWebGPUCompat
- MainActivity.kt
- addCraftedRim
- app.json
- .constructor
- addWildlifeLayer
- webgpuCompat.ts
- tide.test.ts
- placesScene.ts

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
- `matchingLandmarks()` --calls--> `filterLandmarks()`  [EXTRACTED]
  apps/native/src/App.tsx → src/lib/landmarkSearch.ts
- `matchingLandmarks()` --calls--> `parseSearch()`  [EXTRACTED]
  apps/native/src/App.tsx → src/lib/landmarkSearch.ts
- `main()` --indirect_call--> `setupEval()`  [INFERRED]
  scripts/capture-visual-matrix.mjs → scripts/capture-contact-sheets.mjs
- `ScaleReferenceEntry` --references--> `ScaleReferenceKind`  [EXTRACTED]
  src/three/builders/dioramaKit.ts → src/types/citylit.ts
- `AtmosphereSite` --references--> `LandmarkBiome`  [EXTRACTED]
  src/three/siteAtmosphere.ts → src/types/citylit.ts

## Import Cycles
- None detected.

## Communities (103 total, 11 thin omitted)

### Community 0 - "landmarksB.ts"
Cohesion: 0.05
Nodes (242): headingYaw(), leftLaneOffset(), normalizePlanar(), PlanarVector, registerBeacons(), addAnchor(), addBaseScatter(), addBollards() (+234 more)

### Community 1 - "native/src/App.tsx"
Cohesion: 0.05
Nodes (48): dependencies, nitro-ui-cli@0.2.1, nitro-ui-core@0.2.1, nitro-ui-glass@0.2.1, nitro-ui-navigation@0.2.1, nitro-ui-renderer@0.2.1, react@19.3.0, devDependencies (+40 more)

### Community 2 - "verify_phase2.mjs"
Cohesion: 0.38
Nodes (10): captureSite(), main(), orbit(), setFullscreen(), setHourViaScrubber(), setWeatherControls(), sleep(), waitAnimationFrames() (+2 more)

### Community 3 - "lightingRig.ts"
Cohesion: 0.07
Nodes (41): clamp01(), LiveWeatherVisual, liveWeatherVisual(), SeasonWeights, MID_MONTH_DAY, solarDeclination(), southernSunDirection(), AUTO_EXPOSURE_ADAPT_RATE (+33 more)

### Community 4 - "server.js"
Cohesion: 0.20
Nodes (6): express@5.3.0, express, app, __dirname, distDir, __filename

### Community 5 - "App.tsx"
Cohesion: 0.09
Nodes (42): App(), INITIAL_GLOBE, INITIAL_ROUTE_ID, readInitialLandmarkIndex(), BootSplash(), BootSplashProps, slugifyLandmark(), BeforeInstallPromptEvent (+34 more)

### Community 6 - "placesSliceBuilders.ts"
Cohesion: 0.11
Nodes (34): getGrassMaterial(), BespokeInteriorKind, createCutawayWaterTopMaterial(), createCutawayWaterWallMaterial(), createSliceMistMaterial(), CutawayWaterOptions, getOrlandoMuralTexture(), addInstancedFlowers() (+26 more)

### Community 7 - "placesShaders.ts"
Cohesion: 0.15
Nodes (19): bindVolumetricFogUniforms(), patchPlacesVolumetricFog(), PlacesSliceEmitterSpec, WaterConfluenceSpec, WaterTideSpec, CLOUD_FRAGMENT, CLOUD_VERTEX, NOISE_GLSL (+11 more)

### Community 8 - "weatherData.ts"
Cohesion: 0.09
Nodes (27): WeatherWidgetProps, buildLiveForecast(), conditionFromCode(), ExtremeWeatherWarning, ExtremeWeatherWarningKind, fetchLiveWeather(), getBestMonths(), getClimateRegime() (+19 more)

### Community 9 - "dioramaKit.ts"
Cohesion: 0.05
Nodes (51): accentFor(), addLampWaterReflections(), addSiteMotion(), addWeatherFx(), addWetRoadStreaks(), AnchorKind, CorniceBandSpec, DioramaFx (+43 more)

### Community 10 - "animalKit.ts"
Cohesion: 0.08
Nodes (32): advanceAnimalTime(), AnimalLodSpec, AnimalMember, AnimalPose, AnimalScaffold, AnimalScaffoldSpec, animalSeasonForMonth(), AnimalVec3 (+24 more)

### Community 11 - "PassportModal.tsx"
Cohesion: 0.13
Nodes (18): PassportModal, kmForItinerary(), CATEGORY_COLORS, PASSPORT_TABS, PassportModal(), PassportTab, ProvinceRing(), ProvinceRingProps (+10 more)

### Community 12 - "CitylitEngine"
Cohesion: 0.05
Nodes (9): CompassProps, UiInsets, setContactShadowFade(), SwayItem, WetMaterialEntry, CitylitEngine, fitDioramaShadowBounds(), streetLampNightFactor() (+1 more)

### Community 13 - "compilerOptions"
Cohesion: 0.11
Nodes (18): compilerOptions, allowImportingTsExtensions, isolatedModules, jsx, lib, module, moduleDetection, moduleResolution (+10 more)

### Community 14 - "citylit.ts"
Cohesion: 0.07
Nodes (41): AudioVisualizerBar(), AudioVisualizerBarProps, DARK_PALETTE, LIGHT_PALETTE, BUILTIN_MIXER_PRESETS, DEFAULT_MIXER, FPS_OPTIONS, MIXER_CHANNELS (+33 more)

### Community 15 - "osmSlice.ts"
Cohesion: 0.16
Nodes (18): StreetLampSpec, centroid(), clamp(), createOsmSlice(), createRibbon(), OsmSliceResult, pointOnRoad(), polygonShape() (+10 more)

### Community 16 - "plinthProfiles.ts"
Cohesion: 0.23
Nodes (16): clamp(), bouldersGroundHeight(), fbm2(), getPilotGroundHeightFn(), hash2(), krugerGroundHeight(), noise2(), orlandoGroundHeight() (+8 more)

### Community 17 - "terrainHeight.ts"
Cohesion: 0.31
Nodes (7): computeTerrainContactLift(), createTerrainHeightSampler(), createTriangulatedTerrainSampler(), TerrainGridSamplerOptions, TerrainSurfaceNormal, TriangulatedTerrainSampler, addInstancedRocks()

### Community 18 - "viewportFraming.ts"
Cohesion: 0.12
Nodes (23): clampShift(), EMPTY_INSETS, FramingPlan, freeFitFactor(), freeRect(), isCompactViewport(), LayoutMode, layoutModeFor() (+15 more)

### Community 19 - "LandmarkCard.tsx"
Cohesion: 0.09
Nodes (29): GalleryDialog(), GalleryModal(), GalleryModalProps, airQualityInsight(), CAMERA_PRESETS, cardContentVariants, CARDINALS, cardItemVariants (+21 more)

### Community 20 - "prepareCanvasTexture"
Cohesion: 0.09
Nodes (43): createHeroStrataMaterial(), applyDissolveToShader(), cascadeize(), flagWindy(), getBrushedNormalTexture(), getBrushedRoughnessTexture(), getCanvasBumpTexture(), getCanvasNormalTexture() (+35 more)

### Community 21 - "playwright"
Cohesion: 0.08
Nodes (11): playwright, errors, errors, names, errors, failed, report, sites (+3 more)

### Community 22 - "plinthKit.ts"
Cohesion: 0.18
Nodes (21): formatDmsCoords(), getPlinthOutlinePoints, mapDomainToPlinth, getStandOutlinePoints(), mapStandDomain(), TerrainNormal, terrainNormalFromTangents(), TerrainTangent (+13 more)

### Community 23 - "habitat.ts"
Cohesion: 0.12
Nodes (25): DAY, CreatureTier, CREATURE_ENV, CreatureEnvSnapshot, currentTimeBand(), publishCreatureEnvironment(), setCreatureEnvironment(), clampHour() (+17 more)

### Community 24 - "InfoDrawer.tsx"
Cohesion: 0.17
Nodes (20): downloadJson(), MyCitylitSheet(), MyCitylitSheetProps, MyCitylitTab, TABS, VisitDetailsEditor(), createCollectionId(), decodeSharedCollection() (+12 more)

### Community 25 - "motion.ts"
Cohesion: 0.06
Nodes (52): motion, ambientAudio, CARDINAL_TARGETS, CARDINALS_8, Compass(), formatBearing(), TICKS, HourlyForecast() (+44 more)

### Community 26 - "CitylitEngine.ts"
Cohesion: 0.05
Nodes (50): STAND_BLOCK_HALF, BeaconAnchor, beaconGeo, collectBeacons(), createBeaconMesh(), LANDMARK_BUILDERS, glowMaterials, resetSceneDynamicLists() (+42 more)

### Community 27 - ".oxfmtrc.json"
Cohesion: 0.22
Nodes (8): ignorePatterns, printWidth, $schema, semi, singleQuote, tabWidth, trailingComma, useTabs

### Community 28 - ".oxlintrc.json"
Cohesion: 0.22
Nodes (8): categories, correctness, suspicious, ignorePatterns, plugins, rules, react/react-in-jsx-scope, $schema

### Community 29 - "landmarkGeometryAudit.test.ts"
Cohesion: 0.15
Nodes (16): PILOT_PLINTH_SPECS, clamp(), clampToStand(), smoothstep(), STAND_EDGE_ALLOWANCE, standContains(), StandPolygon, standPolygonFor() (+8 more)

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
Cohesion: 0.29
Nodes (7): CloudDrift, cloudDrift(), CloudAssets, CloudPuffInstance, createCloudPuffMesh(), createSliceCloudLayer(), SliceCloudLayer

### Community 35 - "material.ts"
Cohesion: 0.18
Nodes (12): CreatureAnimation, createCreatureMaterial(), CREATURE_ANIM_STATES, CREATURE_STATE_VALUE, CREATURE_UNIFORMS, CreatureMaterialOptions, CreatureUniforms, deformation() (+4 more)

### Community 36 - "PlacesOverlay.tsx"
Cohesion: 0.07
Nodes (51): @phosphor-icons/react, GlobeOverlay(), GlobeOverlayProps, EditorialMarkers(), EditorialSources(), MOBILE_WEATHER_ICONS, placeCardCondition(), PlacesOverlay() (+43 more)

### Community 37 - "overrides"
Cohesion: 0.33
Nodes (5): allowBuilds, puppeteer, overrides, three, workbox-build>glob

### Community 38 - "capture-contact-sheets.mjs"
Cohesion: 0.17
Nodes (16): acquirePageTarget(), BASELINE_PATH, captureHour(), CdpSession, checkPerfGuardrails(), HOUR_KEYS, main(), pad() (+8 more)

### Community 39 - "ScaleRulerModal.tsx"
Cohesion: 0.12
Nodes (23): barWidth(), REFERENCE_OPTIONS, RulerRow, RulerScale, RulerSort, SCALE_OPTIONS, ScaleRulerModal(), ScaleRulerModalProps (+15 more)

### Community 40 - "siteVisuals.ts"
Cohesion: 0.12
Nodes (20): BIOME_FALLBACK, normalizeRuleKey(), REGIONAL_PALETTES, RegionalPalette, RegionalPaletteKey, resolveRegionalPalette(), rule(), SITE_RULES (+12 more)

### Community 41 - "globeScene.ts"
Cohesion: 0.32
Nodes (13): easeInOutCubic(), easeOutCubic(), GLOBE_RADIUS, latLonToVec3(), mulberry32(), pointInPoly(), provinceVisitRatio(), slerpDirection() (+5 more)

### Community 44 - "ref_node_assert"
Cohesion: 0.16
Nodes (8): vite, condenseHistoryText(), splitSentences(), bridgeStayAnchors(), catenaryArchHeight(), StayAnchor, adjacentRouteStop(), VISUAL_FIELDS

### Community 45 - "run"
Cohesion: 0.38
Nodes (5): CDP, i0(), listTargets(), run(), sleep()

### Community 46 - "osmService.ts"
Cohesion: 0.12
Nodes (20): cacheKey(), fallbackPatch(), GEO_CACHE, loadElevation(), loadOsmPlace(), LocalPoint, MEMORY_CACHE, MEMORY_CACHE_SIZES (+12 more)

### Community 47 - "measure-idle-pacing.mjs"
Cohesion: 0.15
Nodes (5): cdp, CdpSession, ROOT, server, tab

### Community 48 - "species.ts"
Cohesion: 0.16
Nodes (31): AssembledGeometry, assembleParts(), AXIS_DEFAULT, axisId(), ball(), box(), buildBat(), buildButterfly() (+23 more)

### Community 49 - "placesInteriors.ts"
Cohesion: 0.09
Nodes (51): BESPOKE_INTERIORS, buildThemedInterior(), bx(), co(), colonnade(), compactShell(), cy(), emptyMats() (+43 more)

### Community 50 - "qualityBenchmark.ts"
Cohesion: 0.09
Nodes (14): BenchmarkConfig, BenchmarkTier, CachedBenchmark, computeFrameStats(), DEFAULT_BENCHMARK_CONFIG, FrameStats, FrameTimeBenchmark, percentile() (+6 more)

### Community 51 - "DaylightBirdsController"
Cohesion: 0.13
Nodes (13): computeBirdSpawnIntervalSec(), computeFoliageSwayAngle(), computeFoliageWindStrength(), isDaylightForBirds(), BIOME_PALETTES, BirdAgent, BirdPalette, BirdState (+5 more)

### Community 52 - "compare-metrics.mjs"
Cohesion: 0.12
Nodes (12): fakeCtx, rows, after, afterByKey, before, breaches, key(), mean() (+4 more)

### Community 53 - "AmbientAudioController"
Cohesion: 0.07
Nodes (19): AmbientAudioController, AnimalAudioEvent, BIOME_HAPTIC_PATTERNS, clamp01(), equalPower(), extractRegionName(), FilterBand, REGION_HAPTIC_ACCENTS (+11 more)

### Community 54 - "nativeHost.ts"
Cohesion: 0.31
Nodes (6): detectNativeHost(), hasCinematicHost(), isHost(), NativeCinematicHost, nativeHostUrl(), Window

### Community 55 - "season.ts"
Cohesion: 0.30
Nodes (10): getSeasonMonth(), isSpeciesBlooming(), monthToSeasonWeights(), normalizeMonth(), PLANT_SPECIES, PlantSpecies, PlantSpeciesInfo, setSeasonMonth() (+2 more)

### Community 56 - "fitMath.ts"
Cohesion: 0.21
Nodes (20): boundsFitPlinth(), boundsFitStand(), fitBoundsToPlinth(), fitBoundsToStand(), footprintInsidePolygon(), innerStandPolygon(), PlanarBounds, PLINTH_FRAME_WIDTH (+12 more)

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
Cohesion: 0.12
Nodes (24): formatCoords(), INFO_TABS, InfoDrawer(), InfoDrawerProps, InfoDrawerTab, LANDMARK_DETAILS, LandmarkDetail, tabFadeTransition (+16 more)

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

### Community 68 - "globeData.ts"
Cohesion: 0.21
Nodes (11): AFRICA_POLYS, ENCLAVE_POLYS, GLOBE_NEIGHBOR_LABELS, GLOBE_PROVINCES, NEIGHBOR_POLYS, PROVINCE_STYLE, ProvinceGlobeEntry, GEO_AFRICA (+3 more)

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
Nodes (10): angularDistance(), createRng(), easeOutBack(), hashString(), mulberry32(), poissonInterval(), ScatterOptions, scatterRing() (+2 more)

### Community 74 - "run-qa-capture.mjs"
Cohesion: 0.22
Nodes (7): args, explicitBaseUrl, explicitCdp, port, requestedCdp, requestedUrl, server

### Community 75 - "benchmark-performance.mjs"
Cohesion: 0.14
Nodes (12): devDependencies, playwright@^1.65.1, puppeteer@^25.18.1, puppeteer, idleSeconds, switchCount, { values }, outDir (+4 more)

### Community 76 - "CreatureField"
Cohesion: 0.13
Nodes (11): angleDelta(), CreatureField, CreatureFieldOptions, CreatureFieldStats, M_PERCH, CreatureZone, SpeciesId, CreatureAnimState (+3 more)

### Community 77 - "Sheet.tsx"
Cohesion: 0.09
Nodes (25): react-dom, PostcardModal(), SKY_PRESETS, AdaptiveDialog(), AdaptiveDialogProps, SettleModal(), Sheet(), SheetProps (+17 more)

### Community 78 - "windowLights.ts"
Cohesion: 0.23
Nodes (11): bake(), FacadeRecord, facades, hash01(), OCCUPANCY_KEYFRAMES, tmpLit, updateWindowLights(), WindowFacade (+3 more)

### Community 80 - "three"
Cohesion: 0.22
Nodes (5): three, n8ao, N8AOPass, N8AOPassConfiguration, N8AOQualityMode

### Community 81 - "createRenderer.ts"
Cohesion: 0.12
Nodes (13): createWebGLRendererSelection(), decideRendererBackend(), GPUCapableNavigator, readRendererPreference(), RendererProbe, selectRenderer(), StubWindow, wantsMsaa() (+5 more)

### Community 82 - "roadRibbon.ts"
Cohesion: 0.38
Nodes (5): catmullRom(), RoadControlPoint, RoadSample, sampleRoadRibbon(), addRoadRibbon()

### Community 83 - "timePresets.ts"
Cohesion: 0.43
Nodes (5): GOLDEN_HOUR_END, GOLDEN_HOUR_START, TIME_PRESETS, TimePreset, TimePresetKey

### Community 84 - "webgpuPostFX.ts"
Cohesion: 0.11
Nodes (14): createMiniaturePass(), DitherShader, fallbackDepth, MiniatureBlurShader, MiniatureGradeOptions, MiniatureShader, MiniatureTuning, createSceneRenderer() (+6 more)

### Community 85 - "package.json"
Cohesion: 0.07
Nodes (41): dependencies, goeist@0.1.0, motion@14.14.0, n8ao@2.1.0, oxfmt@0.79.0, oxlint@1.94.0, @phosphor-icons/react@2.1.10, react@19.3.1 (+33 more)

### Community 86 - "creaturesLab.ts"
Cohesion: 0.08
Nodes (22): KEY_DAY, KEY_NIGHT, KEY_WARM, labelled(), mountCreaturesLab(), SKY_DAWN, SKY_DAY, SKY_DUSK (+14 more)

### Community 87 - "cloudShape.ts"
Cohesion: 0.36
Nodes (7): cloudOpacity(), LOBES, sampleCloudDensity(), smoothstep(), addDioramaClouds(), getDioramaCloudMat(), getDioramaCloudTexture()

### Community 88 - "make-contact-sheet.mjs"
Cohesion: 0.53
Nodes (4): delta(), loadStats(), main(), parseCli()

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
Cohesion: 0.07
Nodes (14): attachEquirect(), buildProbeData(), Equirect, HORIZ_DIRS, installGI(), probeGrid, probeOrigin, probeSize (+6 more)

### Community 96 - "addWildlifeLayer"
Cohesion: 0.67
Nodes (3): getAnimalSeasonMonth(), addWildlifeLayer(), appendLayerTargets()

### Community 97 - "webgpuCompat.ts"
Cohesion: 0.25
Nodes (7): ALPHA_UNIFORMS, COLOR_UNIFORMS, INTENSITY_UNIFORMS, TSLModule, UniformLink, UV_MAP_KEYS, WebGPUModule

### Community 100 - "tide.test.ts"
Cohesion: 0.60
Nodes (4): computeCoastalTideOffset(), TIDE_CENTER_OFFSET, TIDE_HALF_AMPLITUDE, TIDE_WAVE_AMPLITUDE

### Community 101 - "placesScene.ts"
Cohesion: 0.12
Nodes (21): OsmPlaceData, createContactShadowMaterial(), BiomeWeights, createHorizonRing(), createHorizonScenery(), HorizonSceneryController, HorizonUpdateOptions, weightsForBiome() (+13 more)

## Knowledge Gaps
- **4 isolated node(s):** `NitroUIApp`, `NitroUIDev`, `UIKit`, `nitro-ui-cli/tsconfig.json`
  These have ≤1 connection - possible missing edges. (Counts symbols only; 757 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **11 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `three` connect `three` to `landmarksB.ts`, `lightingRig.ts`, `placesSliceBuilders.ts`, `placesShaders.ts`, `dioramaKit.ts`, `animalKit.ts`, `osmSlice.ts`, `terrainHeight.ts`, `prepareCanvasTexture`, `plinthKit.ts`, `habitat.ts`, `CitylitEngine.ts`, `landmarkGeometryAudit.test.ts`, `placesClouds.ts`, `material.ts`, `globeScene.ts`, `species.ts`, `placesInteriors.ts`, `DaylightBirdsController`, `compare-metrics.mjs`, `vehicleLightKit.ts`, `siteAtmosphere.ts`, `CreatureField`, `windowLights.ts`, `createRenderer.ts`, `webgpuPostFX.ts`, `package.json`, `creaturesLab.ts`, `.constructor`, `webgpuCompat.ts`, `placesScene.ts`?**
  _High betweenness centrality (0.218) - this node is a cross-community bridge._
- **What connects `NitroUIApp`, `NitroUIDev`, `UIKit` to the rest of the system?**
  _4 weakly-connected nodes found - possible missing edges._
- **Should `landmarksB.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.05322709163346614 - nodes in this community are weakly interconnected._
- **Why does `CitylitEngine` connect `CitylitEngine` to `App.tsx`, `weatherData.ts`, `animalKit.ts`, `citylit.ts`, `viewportFraming.ts`, `LandmarkCard.tsx`, `motion.ts`, `CitylitEngine.ts`, `ScaleRulerModal.tsx`, `siteVisuals.ts`, `SceneRenderer`, `qualityBenchmark.ts`, `DaylightBirdsController`, `siteAtmosphere.ts`, `contact-sheet.ts`, `framePacing.ts`, `createRenderer.ts`, `webgpuPostFX.ts`, `.constructor`, `placesScene.ts`?**
  _High betweenness centrality (0.073) - this node is a cross-community bridge._
- **Should `native/src/App.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.05454545454545454 - nodes in this community are weakly interconnected._
- **Why does `puppeteer` connect `benchmark-performance.mjs` to `run-qa-capture.mjs`, `package.json`?**
  _High betweenness centrality (0.050) - this node is a cross-community bridge._
- **Should `lightingRig.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.06956521739130435 - nodes in this community are weakly interconnected._