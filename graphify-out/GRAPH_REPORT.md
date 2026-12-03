# Graph Report - citylit-pwa  (2026-12-03)

## Corpus Check
- 282 files · ~513,479 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 29 file(s) not represented in the graph (top: .xml 5, (none) 4, .woff2 4)

## Summary
- 2756 nodes · 7773 edges · 117 communities (101 shown, 16 thin omitted)
- Extraction: 97% EXTRACTED · 3% INFERRED · 0% AMBIGUOUS · INFERRED: 245 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `ff98b7d2`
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
- add
- CreatureLayer
- animal.py
- LandmarkCard.tsx
- CitylitEngine.ts
- .oxfmtrc.json
- .oxlintrc.json
- webgpuPostFX.ts
- albedoAudit.ts
- scripts
- applyDioramaUpgrade
- with
- placesClouds.ts
- landmarksB.ts
- PlacesOverlay.tsx
- overrides
- capture-contact-sheets.mjs
- ScaleRulerModal.tsx
- siteVisuals.ts
- skyEvents.ts
- .frame
- species.ts
- field.ts
- osmService.ts
- measure-idle-pacing.mjs
- placesScene.ts
- placesInteriors.ts
- qualityBenchmark.ts
- native/src/App.tsx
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
- propKit.ts
- AppDelegate.swift
- .constructor
- check-exposure.mjs
- LandmarkCard.tsx
- EraResults.tsx
- contact-sheet.ts
- framePacing.ts
- vite.config.ts
- ambientAudio.ts
- make-contact-sheet.mjs
- benchmark-performance.mjs
- .constructor
- createWebGPUCompat
- motion.ts
- habitat.ts
- weatherData.ts
- createRenderer.ts
- LandmarkBiome
- MPlaster
- grounding.ts
- package.json
- creaturesLab.ts
- cloudShape.ts
- native/tsconfig.json
- material.ts
- MainActivity.kt
- addCraftedRim
- app.json
- solarPosition.ts
- .fitHeroCamera
- landmarksA.ts
- TopBar.tsx
- markSharedGeo
- budget.ts
- globalIllumination.ts
- windParticles.ts
- terrainHeight.ts
- n8ao.d.ts
- tide.test.ts
- MiniaturePass
- globeScene.ts
- personalState.ts
- geometryMerge.test.ts
- addSiteMotion
- ref_node_assert
- PassportStatsChart.tsx

## God Nodes (most connected - your core abstractions)
1. `CitylitEngine` - 164 edges
2. `add()` - 117 edges
3. `M()` - 96 edges
4. `C()` - 90 edges
5. `CB()` - 84 edges
6. `App()` - 69 edges
7. `MStone()` - 66 edges
8. `mergeByMaterial()` - 63 edges
9. `R()` - 59 edges
10. `three` - 57 edges

## Surprising Connections (you probably didn't know these)
- `matchingLandmarks()` --calls--> `filterLandmarks()`  [EXTRACTED]
  apps/native/src/App.tsx → src/lib/landmarkSearch.ts
- `matchingLandmarks()` --calls--> `parseSearch()`  [EXTRACTED]
  apps/native/src/App.tsx → src/lib/landmarkSearch.ts
- `main()` --indirect_call--> `setupEval()`  [INFERRED]
  scripts/capture-visual-matrix.mjs → scripts/capture-contact-sheets.mjs
- `CompassProps` --references--> `CitylitEngine`  [EXTRACTED]
  src/components/Compass.tsx → src/three/CitylitEngine.ts
- `AtmosphereSite` --references--> `LandmarkBiome`  [EXTRACTED]
  src/three/siteAtmosphere.ts → src/types/citylit.ts

## Import Cycles
- 2-file cycle: `src/three/builders/primitives.ts -> src/three/builders/quadruped.ts -> src/three/builders/primitives.ts`

## Communities (117 total, 16 thin omitted)

### Community 0 - "primitives.ts"
Cohesion: 0.03
Nodes (66): ensureUvAttribute(), mergeDescendantMeshesByMaterial(), platteklip(), warpTable(), archGeo(), buildTreeGeometry(), buildTreeLodGeometry(), cableDir (+58 more)

### Community 1 - "native/src/App.tsx"
Cohesion: 0.08
Nodes (30): dependencies, nitro-mmkv@0.2.1, nitro-ui-cli@0.2.1, nitro-ui-core@0.2.1, nitro-ui-glass@0.2.1, nitro-ui-navigation@0.2.1, nitro-ui-renderer@0.2.1, react@19.3.0 (+22 more)

### Community 2 - ".showLandmarkImmediate"
Cohesion: 0.18
Nodes (3): setContactShadowFade(), streetLampNightFactor(), sunAltitudeDeg()

### Community 3 - "lightingRig.ts"
Cohesion: 0.08
Nodes (24): AUTO_EXPOSURE_ADAPT_RATE, BIOME_BOUNCE_COLORS, bounceDayTmp, bounceMixTmp, bounceNightTmp, DIORAMA_SHADOW_EXTENT, GOD_RAY_STRENGTH, GOD_RAYS_ENABLED (+16 more)

### Community 4 - "server.js"
Cohesion: 0.20
Nodes (6): express@5.3.0, express, app, __dirname, distDir, __filename

### Community 5 - "App.tsx"
Cohesion: 0.07
Nodes (55): App(), INITIAL_GLOBE, INITIAL_ROUTE_ID, PassportModal, readInitialLandmarkIndex(), AudioVisualizerBar(), BootSplash(), BootSplashProps (+47 more)

### Community 6 - "placesSliceBuilders.ts"
Cohesion: 0.09
Nodes (38): catmullRom(), RoadControlPoint, RoadSample, sampleRoadRibbon(), getGrassMaterial(), BESPOKE_INTERIORS, createCutawayWaterTopMaterial(), createCutawayWaterWallMaterial() (+30 more)

### Community 7 - "placesShaders.ts"
Cohesion: 0.14
Nodes (20): bindVolumetricFogUniforms(), createStrataTerrainMaterial(), patchPlacesVolumetricFog(), PlacesSliceEmitterSpec, WaterConfluenceSpec, WaterTideSpec, CLOUD_FRAGMENT, CLOUD_VERTEX (+12 more)

### Community 8 - "WeatherWidget.tsx"
Cohesion: 0.06
Nodes (55): ForecastChart(), ForecastChartProps, ForecastHeaderRow(), ForecastHeaderRowProps, HourlyForecast(), HourlyForecastProps, ANIMATED_BY_CONDITION, WeatherIcon() (+47 more)

### Community 9 - "dioramaKit.ts"
Cohesion: 0.05
Nodes (39): getAnimalSeasonMonth(), accentFor(), addWildlifeLayer(), AnchorKind, appendLayerTargets(), CorniceBandSpec, DioramaFx, DoorSurroundSpec (+31 more)

### Community 10 - "animalKit.ts"
Cohesion: 0.07
Nodes (41): IDLES, KINDS, SEASONS, WILDLIFE, WildlifeSpot, advanceAnimalTime(), AnimalIdle, AnimalKind (+33 more)

### Community 11 - "PassportModal.tsx"
Cohesion: 0.10
Nodes (37): downloadJson(), JournalPhotoPreview(), JournalPhotoThumb(), kmForItinerary(), MyCitylitSheet(), MyCitylitTab, TABS, useJournalPhotoUrl() (+29 more)

### Community 12 - "CitylitEngine"
Cohesion: 0.07
Nodes (4): SwayItem, WetMaterialEntry, CitylitEngine, NoteCategory

### Community 13 - "compilerOptions"
Cohesion: 0.11
Nodes (18): compilerOptions, allowImportingTsExtensions, isolatedModules, jsx, lib, module, moduleDetection, moduleResolution (+10 more)

### Community 14 - "citylit.ts"
Cohesion: 0.09
Nodes (32): ambientAudio, AtmosphereSection(), AudioSection(), BUILTIN_MIXER_PRESETS, DEFAULT_MIXER, FPS_OPTIONS, MIXER_CHANNELS, MOTION_OPTIONS (+24 more)

### Community 15 - "osmSlice.ts"
Cohesion: 0.14
Nodes (20): LocalPoint, OsmArea, OsmBuilding, StreetLampSpec, centroid(), clamp(), createOsmSlice(), createRibbon() (+12 more)

### Community 16 - "plinthKit.ts"
Cohesion: 0.05
Nodes (82): boundsFitPlinth(), boundsFitStand(), clamp(), fitBoundsToPlinth(), fitBoundsToStand(), footprintInsidePolygon(), innerStandPolygon(), PlanarBounds (+74 more)

### Community 17 - "quadruped.ts"
Cohesion: 0.10
Nodes (31): fract(), GaitKind, gaitLegOffsets(), GaitOptions, GaitPose, gaitPose(), LEG_OFFSETS, smoothstep() (+23 more)

### Community 18 - "viewportFraming.ts"
Cohesion: 0.09
Nodes (34): useSheetLifecycle(), clearSafeArea(), EMPTY, listeners, merged(), publish(), SafeAreaInsets, SafeAreaSource (+26 more)

### Community 19 - "surfaceBakePass.ts"
Cohesion: 0.11
Nodes (26): Adjacency, bakeSurface(), buildAdjacency(), clamp(), DEFAULTS, SurfaceBakeInput, SurfaceBakeOptions, flat (+18 more)

### Community 20 - "shaders.ts"
Cohesion: 0.07
Nodes (56): getRoofDirtMap(), windowPaneMaterial(), applyDissolveToShader(), cascadeize(), flagWindy(), getBrushedNormalTexture(), getBrushedRoughnessTexture(), getCanvasBumpTexture() (+48 more)

### Community 21 - "playwright"
Cohesion: 0.08
Nodes (21): playwright, errors, errors, names, errors, failed, report, sites (+13 more)

### Community 22 - "add"
Cohesion: 0.14
Nodes (58): addAnchor(), addBollards(), addDeck(), addHiddenDetail(), addJetty(), addReedbed(), addVibrantAccents(), addWindpump() (+50 more)

### Community 24 - "animal.py"
Cohesion: 0.15
Nodes (12): build_blobs(), build_curve(), decimate(), hex_to_rgb(), join(), main(), material_for(), paint() (+4 more)

### Community 25 - "LandmarkCard.tsx"
Cohesion: 0.09
Nodes (30): applyGalleryKey(), clampIndex(), GalleryCaptureBar(), GalleryCaptureBarProps, GalleryDeck(), GalleryDeckProps, GalleryDialog(), GalleryHeader() (+22 more)

### Community 26 - "CitylitEngine.ts"
Cohesion: 0.05
Nodes (44): auditGrounding(), GroundAnchor, GroundingOptions, GroundingReport, GroundOffender, GroundProbe, GroundSample, settleOffset() (+36 more)

### Community 27 - ".oxfmtrc.json"
Cohesion: 0.22
Nodes (8): ignorePatterns, printWidth, $schema, semi, singleQuote, tabWidth, trailingComma, useTabs

### Community 28 - ".oxlintrc.json"
Cohesion: 0.22
Nodes (8): categories, correctness, suspicious, ignorePatterns, plugins, rules, react/react-in-jsx-scope, $schema

### Community 29 - "webgpuPostFX.ts"
Cohesion: 0.10
Nodes (15): createDitherPass(), createMiniaturePass(), DitherShader, fallbackDepth, MiniatureBlurShader, MiniatureGradeOptions, MiniatureShader, MiniatureTuning (+7 more)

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

### Community 35 - "landmarksB.ts"
Cohesion: 0.24
Nodes (45): amphi(), baobab(), bourke(), golden(), hole(), holewall(), lump(), palace() (+37 more)

### Community 36 - "PlacesOverlay.tsx"
Cohesion: 0.13
Nodes (24): EditorialMarkers(), EditorialSources(), MOBILE_WEATHER_ICONS, placeCardCondition(), PlacesOverlay(), PlacesOverlayProps, QUICK_TIMES, WEATHER_MODES (+16 more)

### Community 37 - "overrides"
Cohesion: 0.33
Nodes (5): allowBuilds, puppeteer, overrides, three, workbox-build>glob

### Community 38 - "capture-contact-sheets.mjs"
Cohesion: 0.17
Nodes (16): acquirePageTarget(), BASELINE_PATH, captureHour(), CdpSession, checkPerfGuardrails(), HOUR_KEYS, main(), pad() (+8 more)

### Community 39 - "ScaleRulerModal.tsx"
Cohesion: 0.18
Nodes (14): ScaleRulerModalProps, formatMetres(), REFERENCE_HEIGHTS, referenceHeightM(), SCALE_FACTS, ScaleFact, ScaleMeasure, scaleRatio() (+6 more)

### Community 40 - "siteVisuals.ts"
Cohesion: 0.12
Nodes (20): BIOME_FALLBACK, normalizeRuleKey(), REGIONAL_PALETTES, RegionalPalette, RegionalPaletteKey, resolveRegionalPalette(), rule(), SITE_RULES (+12 more)

### Community 41 - "skyEvents.ts"
Cohesion: 0.21
Nodes (15): dayIndex(), daysInMonth(), entryIntensity(), EVENT_PRIORITY, formatWhen(), getSkyEvent(), getUpcomingSkyEvents(), MONTH_LABELS (+7 more)

### Community 44 - "species.ts"
Cohesion: 0.17
Nodes (31): AssembledGeometry, assembleParts(), AXIS_DEFAULT, axisId(), ball(), box(), buildBat(), buildButterfly() (+23 more)

### Community 45 - "field.ts"
Cohesion: 0.11
Nodes (11): angleDelta(), CreatureField, CreatureFieldOptions, CreatureFieldStats, M_PERCH, CreatureZone, SpeciesId, CreatureAnimState (+3 more)

### Community 46 - "osmService.ts"
Cohesion: 0.15
Nodes (17): cacheKey(), fallbackPatch(), GEO_CACHE, loadElevation(), loadOsmPlace(), MEMORY_CACHE, MEMORY_CACHE_SIZES, OsmRoad (+9 more)

### Community 47 - "measure-idle-pacing.mjs"
Cohesion: 0.15
Nodes (5): cdp, CdpSession, ROOT, server, tab

### Community 48 - "placesScene.ts"
Cohesion: 0.15
Nodes (16): HIGHLIGHT_COLORS, OsmPlaceData, BespokeInteriorKind, createPlacesScene(), ExplorerInfo, HERO_CAM, HERO_TARGET, PlacesController (+8 more)

### Community 49 - "placesInteriors.ts"
Cohesion: 0.09
Nodes (50): buildThemedInterior(), bx(), co(), colonnade(), compactShell(), cy(), emptyMats(), fBench() (+42 more)

### Community 50 - "qualityBenchmark.ts"
Cohesion: 0.09
Nodes (13): BenchmarkConfig, BenchmarkTier, CachedBenchmark, computeFrameStats(), DEFAULT_BENCHMARK_CONFIG, FrameStats, FrameTimeBenchmark, percentile() (+5 more)

### Community 51 - "native/src/App.tsx"
Cohesion: 0.12
Nodes (24): DARK, ExploreScreen(), LandmarkRow(), LandmarkScreen(), LIGHT, matchingLandmarks(), NativeNavigation, PersonalContext (+16 more)

### Community 52 - "compare-metrics.mjs"
Cohesion: 0.12
Nodes (12): fakeCtx, rows, after, afterByKey, before, breaches, key(), mean() (+4 more)

### Community 54 - "run-qa-capture.mjs"
Cohesion: 0.22
Nodes (7): args, explicitBaseUrl, explicitCdp, port, requestedCdp, requestedUrl, server

### Community 55 - "season.ts"
Cohesion: 0.27
Nodes (11): getSeasonMonth(), isSpeciesBlooming(), monthToSeasonWeights(), normalizeMonth(), PLANT_SPECIES, PlantSpecies, PlantSpeciesInfo, SeasonWeights (+3 more)

### Community 56 - "DaylightBirdsController"
Cohesion: 0.13
Nodes (13): computeBirdSpawnIntervalSec(), computeFoliageSwayAngle(), computeFoliageWindStrength(), isDaylightForBirds(), BIOME_PALETTES, BirdAgent, BirdPalette, BirdState (+5 more)

### Community 57 - "WebGPUSceneRenderer"
Cohesion: 0.08
Nodes (5): createSceneRenderer(), WebGPUSceneRenderer, RendererSelection, WebGPUCompat, WebGPUPostFX

### Community 58 - "InfoDrawer.tsx"
Cohesion: 0.08
Nodes (34): CARDINAL_TARGETS, CARDINALS_8, Compass(), CompassProps, formatBearing(), TICKS, formatCoords(), HistoryPane() (+26 more)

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

### Community 64 - "propKit.ts"
Cohesion: 0.23
Nodes (21): markGrounded(), salt(), B(), cableBatch(), MSteel(), awning(), bench(), cairn() (+13 more)

### Community 65 - "AppDelegate.swift"
Cohesion: 0.14
Nodes (6): AppDelegate, SceneDelegate, NitroUIApp, NitroUIDev, NitroUIRuntime, UIKit

### Community 66 - ".constructor"
Cohesion: 0.12
Nodes (13): createContactShadowMaterial(), BiomeWeights, createHorizonRing(), createHorizonScenery(), HorizonUpdateOptions, weightsForBiome(), configureDioramaShadow(), createBounceLight() (+5 more)

### Community 67 - "check-exposure.mjs"
Cohesion: 0.22
Nodes (8): dir, evaluate(), files, pending, send(), target, { values, positionals }, ws

### Community 68 - "LandmarkCard.tsx"
Cohesion: 0.14
Nodes (17): airQualityInsight(), CAMERA_PRESETS, cardContentVariants, CARDINALS, cardItemVariants, getCategoryMeta(), LandmarkCard(), LandmarkCardProps (+9 more)

### Community 69 - "EraResults.tsx"
Cohesion: 0.19
Nodes (17): EraRail(), EraResults(), EraResultsProps, EraRow(), EraRowProps, SearchResultsProps, ERA_CHAPTERS, EraChapter (+9 more)

### Community 70 - "contact-sheet.ts"
Cohesion: 0.25
Nodes (8): build(), engine, grid, hour, params, stage, status, syncButtons()

### Community 71 - "framePacing.ts"
Cohesion: 0.31
Nodes (8): DEFAULT_QUIET_SECONDS, FramePacingInput, frameThrottleMs(), IDLE_QUIET_MS, IDLE_REDUCED_MS, IDLE_SOFTWARE_MS, stageQuiet(), StageQuietInput

### Community 72 - "vite.config.ts"
Cohesion: 0.20
Nodes (8): @tailwindcss/vite@4.3.5, vite@8.3.8, vite-plugin-pwa@2.0.0, @vitejs/plugin-react@6.3.0, @tailwindcss/vite, vite, vite-plugin-pwa, @vitejs/plugin-react

### Community 73 - "ambientAudio.ts"
Cohesion: 0.13
Nodes (16): AnimalAudioEvent, BIOME_HAPTIC_PATTERNS, clamp01(), equalPower(), FilterBand, REGION_HAPTIC_ACCENTS, smoothBell(), smoothstep() (+8 more)

### Community 74 - "make-contact-sheet.mjs"
Cohesion: 0.53
Nodes (4): delta(), loadStats(), main(), parseCli()

### Community 75 - "benchmark-performance.mjs"
Cohesion: 0.14
Nodes (12): devDependencies, playwright@^1.65.1, puppeteer@^25.18.1, puppeteer, idleSeconds, switchCount, { values }, outDir (+4 more)

### Community 76 - ".constructor"
Cohesion: 0.21
Nodes (10): angularDistance(), createRng(), easeOutBack(), hashString(), mulberry32(), poissonInterval(), ScatterOptions, scatterRing() (+2 more)

### Community 77 - "createWebGPUCompat"
Cohesion: 0.18
Nodes (19): ALPHA_UNIFORMS, COLOR_UNIFORMS, createWebGPUCompat(), convert(), findAlphaUniform(), findColorUniform(), findIntensityUniform(), tryGroundSheen() (+11 more)

### Community 78 - "motion.ts"
Cohesion: 0.05
Nodes (66): motion, @phosphor-icons/react, BrowseView, BrowseViewToggle(), BrowseViewToggleProps, VIEWS, GlobeOverlayProps, SKY_PRESETS (+58 more)

### Community 79 - "habitat.ts"
Cohesion: 0.12
Nodes (28): DAY, addCreatureLife(), CreatureTier, tierDensity(), CREATURE_ENV, CreatureEnvSnapshot, currentTimeBand(), publishCreatureEnvironment() (+20 more)

### Community 80 - "weatherData.ts"
Cohesion: 0.08
Nodes (35): buildLiveForecast(), clamp01(), conditionFromCode(), ExtremeWeatherWarning, fetchLiveWeather(), getBestMonths(), getClimateRegime(), getForecastSlots() (+27 more)

### Community 81 - "createRenderer.ts"
Cohesion: 0.14
Nodes (13): three, createWebGLRendererSelection(), decideRendererBackend(), GPUCapableNavigator, readRendererPreference(), RendererProbe, selectRenderer(), StubWindow (+5 more)

### Community 82 - "LandmarkBiome"
Cohesion: 0.25
Nodes (6): extractRegionName(), SiteProfile, CreatureLayerOptions, HorizonSceneryController, AmbientSiteProfile, LandmarkBiome

### Community 83 - "MPlaster"
Cohesion: 0.21
Nodes (18): addLighthouseSweep(), agulhas(), bokaap(), constitutionHill(), donkin(), pilgrimsRest(), saFlagTexture(), cacheMat() (+10 more)

### Community 84 - "grounding.ts"
Cohesion: 0.53
Nodes (4): footprint(), gridFootprint(), GroundPoint, stance()

### Community 85 - "package.json"
Cohesion: 0.07
Nodes (40): dependencies, goeist@0.1.0, motion@14.14.0, n8ao@2.1.0, oxfmt@0.79.0, oxlint@1.94.0, @phosphor-icons/react@2.1.10, react@19.3.1 (+32 more)

### Community 86 - "creaturesLab.ts"
Cohesion: 0.09
Nodes (23): KEY_DAY, KEY_NIGHT, KEY_WARM, labelled(), mountCreaturesLab(), SKY_DAWN, SKY_DAY, SKY_DUSK (+15 more)

### Community 87 - "cloudShape.ts"
Cohesion: 0.36
Nodes (7): cloudOpacity(), LOBES, sampleCloudDensity(), smoothstep(), addDioramaClouds(), getDioramaCloudMat(), getDioramaCloudTexture()

### Community 90 - "native/tsconfig.json"
Cohesion: 0.50
Nodes (3): extends, include, nitro-ui-cli/tsconfig.json

### Community 91 - "material.ts"
Cohesion: 0.20
Nodes (11): CreatureAnimation, createCreatureMaterial(), CREATURE_ANIM_STATES, CREATURE_STATE_VALUE, CREATURE_UNIFORMS, CreatureMaterialOptions, CreatureUniforms, deformation() (+3 more)

### Community 93 - "addCraftedRim"
Cohesion: 0.47
Nodes (6): addCraftedRim(), addSquareRim(), addSquareStandUnderside(), getRimMaterial(), getStandUndersideGeometry(), paintStandColors()

### Community 95 - "solarPosition.ts"
Cohesion: 0.70
Nodes (3): MID_MONTH_DAY, solarDeclination(), southernSunDirection()

### Community 97 - "landmarksA.ts"
Cohesion: 0.17
Nodes (38): bridgeStayAnchors(), catenaryArchHeight(), StayAnchor, headingYaw(), leftLaneOffset(), normalizePlanar(), PlanarVector, registerBeacons() (+30 more)

### Community 100 - "TopBar.tsx"
Cohesion: 0.15
Nodes (19): AudioVisualizerBarProps, DARK_PALETTE, LIGHT_PALETTE, IconButton(), IconButtonProps, TopBar(), TopBarProps, swapTransition (+11 more)

### Community 101 - "markSharedGeo"
Cohesion: 0.18
Nodes (11): addLampWaterReflections(), addWetRoadStreaks(), getLampBulbGeo(), getLampConeGeo(), getLampHaloGeo(), getLampHardwareGeo(), getLampPoolGeo(), getLampReflectionGeo() (+3 more)

### Community 103 - "budget.ts"
Cohesion: 0.14
Nodes (9): CREATURE_TIER_CAPS, CREATURE_TIER_LABELS, CreatureBudget, CreatureBudgetStats, CreaturePriority, CreatureReservation, PRIORITY_WEIGHT, TierCaps (+1 more)

### Community 104 - "globalIllumination.ts"
Cohesion: 0.24
Nodes (9): attachEquirect(), buildProbeData(), Equirect, HORIZ_DIRS, installGI(), probeGrid, probeOrigin, probeSize (+1 more)

### Community 105 - "windParticles.ts"
Cohesion: 0.31
Nodes (8): GlobeController, BIOME_PALETTES, createLeafWispTexture(), createWindParticles(), seeded(), WindParticlesController, WindParticlesUpdateOptions, QualityIndex

### Community 106 - "terrainHeight.ts"
Cohesion: 0.31
Nodes (7): computeTerrainContactLift(), createTerrainHeightSampler(), createTriangulatedTerrainSampler(), TerrainGridSamplerOptions, TerrainSurfaceNormal, TriangulatedTerrainSampler, addInstancedRocks()

### Community 107 - "n8ao.d.ts"
Cohesion: 0.25
Nodes (4): n8ao, N8AOPass, N8AOPassConfiguration, N8AOQualityMode

### Community 108 - "tide.test.ts"
Cohesion: 0.60
Nodes (4): computeCoastalTideOffset(), TIDE_CENTER_OFFSET, TIDE_HALF_AMPLITUDE, TIDE_WAVE_AMPLITUDE

### Community 111 - "globeScene.ts"
Cohesion: 0.16
Nodes (24): AFRICA_POLYS, ENCLAVE_POLYS, GLOBE_NEIGHBOR_LABELS, GLOBE_PROVINCES, NEIGHBOR_POLYS, PROVINCE_STYLE, ProvinceGlobeEntry, GEO_AFRICA (+16 more)

### Community 112 - "personalState.ts"
Cohesion: 0.38
Nodes (6): App(), NativePersonalState, parseNativePersonalState(), SerializedNativePersonalState, serializeNativePersonalState(), stringSet()

### Community 115 - "addSiteMotion"
Cohesion: 0.50
Nodes (4): addSiteMotion(), addWeatherFx(), stream(), normalMapsActive()

### Community 118 - "ref_node_assert"
Cohesion: 0.15
Nodes (7): AssetBox, AssetFit, fitAssetToHeight(), condenseHistoryText(), splitSentences(), adjacentRouteStop(), VISUAL_FIELDS

### Community 126 - "PassportStatsChart.tsx"
Cohesion: 0.27
Nodes (13): recharts, Bar, BarChart, CartesianGrid, PassportStatsChart(), PassportStatsChartProps, ProvinceStatRow, ResponsiveContainer (+5 more)

## Knowledge Gaps
- **4 isolated node(s):** `NitroUIApp`, `NitroUIDev`, `UIKit`, `nitro-ui-cli/tsconfig.json`
  These have ≤1 connection - possible missing edges. (Counts symbols only; 821 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **16 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `three` connect `createRenderer.ts` to `primitives.ts`, `lightingRig.ts`, `placesSliceBuilders.ts`, `placesShaders.ts`, `dioramaKit.ts`, `animalKit.ts`, `osmSlice.ts`, `plinthKit.ts`, `quadruped.ts`, `surfaceBakePass.ts`, `shaders.ts`, `CitylitEngine.ts`, `webgpuPostFX.ts`, `placesClouds.ts`, `landmarksB.ts`, `species.ts`, `field.ts`, `placesScene.ts`, `placesInteriors.ts`, `compare-metrics.mjs`, `DaylightBirdsController`, `WebGPUSceneRenderer`, `vehicleLightKit.ts`, `siteAtmosphere.ts`, `propKit.ts`, `.constructor`, `createWebGPUCompat`, `habitat.ts`, `weatherData.ts`, `package.json`, `creaturesLab.ts`, `material.ts`, `landmarksA.ts`, `globalIllumination.ts`, `windParticles.ts`, `terrainHeight.ts`, `n8ao.d.ts`, `globeScene.ts`, `geometryMerge.test.ts`?**
  _High betweenness centrality (0.224) - this node is a cross-community bridge._
- **What connects `NitroUIApp`, `NitroUIDev`, `UIKit` to the rest of the system?**
  _4 weakly-connected nodes found - possible missing edges._
- **Should `primitives.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.03299798792756539 - nodes in this community are weakly interconnected._
- **Why does `CitylitEngine` connect `CitylitEngine` to `.showLandmarkImmediate`, `App.tsx`, `WeatherWidget.tsx`, `animalKit.ts`, `citylit.ts`, `plinthKit.ts`, `CitylitEngine.ts`, `webgpuPostFX.ts`, `landmarksB.ts`, `ScaleRulerModal.tsx`, `siteVisuals.ts`, `.frame`, `placesScene.ts`, `qualityBenchmark.ts`, `DaylightBirdsController`, `InfoDrawer.tsx`, `siteAtmosphere.ts`, `.constructor`, `contact-sheet.ts`, `framePacing.ts`, `weatherData.ts`, `createRenderer.ts`, `LandmarkBiome`, `.fitHeroCamera`, `windParticles.ts`, `MiniaturePass`, `.dispose`?**
  _High betweenness centrality (0.075) - this node is a cross-community bridge._
- **Should `native/src/App.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.08064516129032258 - nodes in this community are weakly interconnected._
- **Why does `LANDMARKS` connect `PassportModal.tsx` to `App.tsx`, `placesSliceBuilders.ts`, `animalKit.ts`, `LandmarkCard.tsx`, `CitylitEngine.ts`, `PlacesOverlay.tsx`, `ScaleRulerModal.tsx`, `siteVisuals.ts`, `native/src/App.tsx`, `InfoDrawer.tsx`, `LandmarkCard.tsx`, `EraResults.tsx`, `contact-sheet.ts`, `motion.ts`, `weatherData.ts`, `landmarksA.ts`, `TopBar.tsx`, `globeScene.ts`, `ref_node_assert`?**
  _High betweenness centrality (0.034) - this node is a cross-community bridge._
- **Should `lightingRig.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.08333333333333333 - nodes in this community are weakly interconnected._