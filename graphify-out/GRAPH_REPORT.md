# Graph Report - citylit-pwa  (2026-12-04)

## Corpus Check
- 302 files · ~542,331 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 28 file(s) not represented in the graph (top: .xml 5, (none) 4, .woff2 4)

## Summary
- 2956 nodes · 8487 edges · 116 communities (100 shown, 16 thin omitted)
- Extraction: 97% EXTRACTED · 3% INFERRED · 0% AMBIGUOUS · INFERRED: 264 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `dd7d5b87`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- primitives.ts
- native/src/App.tsx
- dioramaPhysics.ts
- lightingRig.ts
- server.js
- App.tsx
- placesSliceBuilders.ts
- placesShaders.ts
- PlacesOverlay.tsx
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
- Sheet.tsx
- CreatureLayer
- animal.py
- LandmarkCard.tsx
- CitylitEngine.ts
- .oxfmtrc.json
- .oxlintrc.json
- debugBounds.ts
- albedoAudit.ts
- scripts
- applyDioramaUpgrade
- with
- placesClouds.ts
- PassportModal.tsx
- vehicleLightKit.ts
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
- globeData.ts
- placesInteriors.ts
- qualityBenchmark.ts
- AmbientSiteProfile
- compare-metrics.mjs
- AmbientAudioController
- run-qa-capture.mjs
- season.ts
- DaylightBirdsController
- WebGPUSceneRenderer
- InfoDrawer.tsx
- capture-visual-matrix.mjs
- WebGLSceneRenderer
- roadKit.ts
- siteAtmosphere.ts
- memory.js
- AnimalScaffold
- AppDelegate.swift
- add
- check-exposure.mjs
- roadRibbon.ts
- SearchSheet.tsx
- contact-sheet.ts
- framePacing.ts
- vite.config.ts
- ambientAudio.ts
- landmarksB.ts
- benchmark-performance.mjs
- .constructor
- createWebGPUCompat
- motion.ts
- habitat.ts
- addWildlifeLayer
- createRenderer.ts
- LandmarkBiome
- .buildLandmarkGroup
- package.json
- creaturesLab.ts
- cloudShape.ts
- citylit.ts
- native/tsconfig.json
- material.ts
- MainActivity.kt
- addCraftedRim
- app.json
- MStone
- landmarksA.ts
- placesScene.ts
- markSharedGeo
- budget.ts
- PMREMGeneratorLike
- webgpuPostFX.ts
- terrainHeight.ts
- n8ao.d.ts
- tide.test.ts
- SceneRenderer.ts
- globeScene.ts
- geometryMerge.test.ts
- addSiteMotion
- WebGPUPostFX
- ref_node_assert
- solarPosition.ts
- PassportStatsChart.tsx

## God Nodes (most connected - your core abstractions)
1. `CitylitEngine` - 179 edges
2. `add()` - 114 edges
3. `M()` - 90 edges
4. `C()` - 87 edges
5. `CB()` - 77 edges
6. `App()` - 69 edges
7. `MStone()` - 69 edges
8. `three` - 66 edges
9. `R()` - 59 edges
10. `addStreetLampSet()` - 56 edges

## Surprising Connections (you probably didn't know these)
- `CompassProps` --references--> `CitylitEngine`  [EXTRACTED]
  src/components/Compass.tsx → src/three/CitylitEngine.ts
- `PassportModalProps` --references--> `LandmarkNote`  [EXTRACTED]
  src/components/PassportModal.tsx → src/types/citylit.ts
- `PostcardModalProps` --references--> `LandmarkNote`  [EXTRACTED]
  src/components/PostcardModal.tsx → src/types/citylit.ts
- `DebugBoundsOptions` --references--> `PropScaleGroupId`  [EXTRACTED]
  src/three/debugBounds.ts → src/types/citylit.ts
- `AtmosphereSite` --references--> `LandmarkBiome`  [EXTRACTED]
  src/three/siteAtmosphere.ts → src/types/citylit.ts

## Import Cycles
- 2-file cycle: `src/three/builders/primitives.ts -> src/three/builders/quadruped.ts -> src/three/builders/primitives.ts`
- 2-file cycle: `src/three/builders/primitives.ts -> src/three/builders/roadKit.ts -> src/three/builders/primitives.ts`

## Communities (116 total, 16 thin omitted)

### Community 0 - "primitives.ts"
Cohesion: 0.03
Nodes (69): animal(), archGeo(), buildTreeGeometry(), buildTreeLodGeometry(), cableDir, cableEnd, cableMid, cableStart (+61 more)

### Community 1 - "native/src/App.tsx"
Cohesion: 0.05
Nodes (52): dependencies, nitro-mmkv@0.2.1, nitro-ui-cli@0.2.1, nitro-ui-core@0.2.1, nitro-ui-glass@0.2.1, nitro-ui-navigation@0.2.1, nitro-ui-renderer@0.2.1, react@19.3.0 (+44 more)

### Community 2 - "dioramaPhysics.ts"
Cohesion: 0.08
Nodes (33): buildCinematicWaypoints(), CameraCollisionConfig, CinematicWaypointConfig, findClosestSplineParameter(), intersectSegmentAabb(), pushCameraPointOutOfBox(), rayDirScratch, validateCameraCollisionVector() (+25 more)

### Community 3 - "lightingRig.ts"
Cohesion: 0.07
Nodes (39): clamp01(), LiveWeatherVisual, liveWeatherVisual(), WEATHER_CONDITIONS, SeasonWeights, AUTO_EXPOSURE_ADAPT_RATE, BIOME_BOUNCE_COLORS, bounceDayTmp (+31 more)

### Community 4 - "server.js"
Cohesion: 0.20
Nodes (6): express@5.3.0, express, app, __dirname, distDir, __filename

### Community 5 - "App.tsx"
Cohesion: 0.08
Nodes (49): App(), INITIAL_GLOBE, INITIAL_ROUTE_ID, readInitialLandmarkIndex(), BootSplash(), BootSplashProps, GalleryModal(), MyCitylitSheetProps (+41 more)

### Community 6 - "placesSliceBuilders.ts"
Cohesion: 0.12
Nodes (31): BespokeInteriorKind, createCutawayWaterTopMaterial(), createCutawayWaterWallMaterial(), createSliceMistMaterial(), CutawayWaterOptions, getOrlandoMuralTexture(), addInstancedFlowers(), addInstancedTrees() (+23 more)

### Community 7 - "placesShaders.ts"
Cohesion: 0.13
Nodes (21): bindVolumetricFogUniforms(), patchPlacesVolumetricFog(), PlacesSliceEmitterSpec, WaterConfluenceSpec, WaterTideSpec, CLOUD_FRAGMENT, CLOUD_VERTEX, NOISE_GLSL (+13 more)

### Community 8 - "PlacesOverlay.tsx"
Cohesion: 0.10
Nodes (28): EditorialMarkers(), EditorialSources(), MOBILE_WEATHER_ICONS, placeCardCondition(), PlacesOverlay(), PlacesOverlayProps, QUICK_TIMES, WEATHER_MODES (+20 more)

### Community 9 - "dioramaKit.ts"
Cohesion: 0.05
Nodes (36): STAND_BLOCK_HALF, accentFor(), AnchorKind, CorniceBandSpec, DioramaFx, DoorSurroundSpec, FacadeWindowSpec, FALLBACK_PROFILE (+28 more)

### Community 10 - "animalKit.ts"
Cohesion: 0.12
Nodes (23): advanceAnimalTime(), AnimalLodSpec, AnimalMember, AnimalPose, AnimalScaffoldSpec, animalSeasonForMonth(), AnimalVec3, createAnimalScaffold() (+15 more)

### Community 11 - "PassportModal.tsx"
Cohesion: 0.17
Nodes (21): downloadJson(), JournalPhotoPreview(), JournalPhotoThumb(), kmForItinerary(), MyCitylitSheet(), MyCitylitTab, TABS, useJournalPhotoUrl() (+13 more)

### Community 12 - "CitylitEngine"
Cohesion: 0.07
Nodes (5): setContactShadowFade(), SwayItem, WetMaterialEntry, CitylitEngine, NoteCategory

### Community 13 - "compilerOptions"
Cohesion: 0.11
Nodes (18): compilerOptions, allowImportingTsExtensions, isolatedModules, jsx, lib, module, moduleDetection, moduleResolution (+10 more)

### Community 14 - "citylit.ts"
Cohesion: 0.07
Nodes (41): AudioVisualizerBar(), AtmosphereSection(), AudioSection(), BUILTIN_MIXER_PRESETS, DEFAULT_MIXER, FPS_OPTIONS, MIXER_CHANNELS, MOTION_OPTIONS (+33 more)

### Community 15 - "osmSlice.ts"
Cohesion: 0.23
Nodes (14): centroid(), clamp(), createOsmSlice(), createRibbon(), OsmSliceResult, pointOnRoad(), polygonShape(), readTag() (+6 more)

### Community 16 - "plinthKit.ts"
Cohesion: 0.06
Nodes (72): boundsFitPlinth(), boundsFitStand(), clamp(), fitBoundsToPlinth(), fitBoundsToStand(), footprintInsidePolygon(), innerStandPolygon(), PlanarBounds (+64 more)

### Community 17 - "quadruped.ts"
Cohesion: 0.09
Nodes (66): AnimalColorSampler, AnimalLoftOptions, AnimalSection, buildLoftedBody(), buildSculptedBlade(), catmullRom(), computeSmoothNormals(), hexToRgbNorm() (+58 more)

### Community 18 - "viewportFraming.ts"
Cohesion: 0.10
Nodes (25): clampShift(), EMPTY_INSETS, FramingPlan, freeFitFactor(), freeRect(), isCompactViewport(), LayoutMode, layoutModeFor() (+17 more)

### Community 19 - "surfaceBakePass.ts"
Cohesion: 0.09
Nodes (28): Adjacency, bakeSurface(), buildAdjacency(), clamp(), DEFAULTS, SurfaceBakeInput, SurfaceBakeOptions, flat (+20 more)

### Community 20 - "shaders.ts"
Cohesion: 0.07
Nodes (56): getRoofDirtMap(), windowPaneMaterial(), applyDissolveToShader(), cascadeize(), flagWindy(), getBrushedNormalTexture(), getBrushedRoughnessTexture(), getCanvasBumpTexture() (+48 more)

### Community 21 - "playwright"
Cohesion: 0.08
Nodes (21): playwright, errors, errors, names, errors, failed, report, sites (+13 more)

### Community 22 - "Sheet.tsx"
Cohesion: 0.11
Nodes (28): DragEndContext, handleSheetDragEnd(), Sheet(), sheetDragProps(), SheetHandle(), sheetMotionProps(), SheetPanel(), sheetPanelClass() (+20 more)

### Community 24 - "animal.py"
Cohesion: 0.15
Nodes (12): build_blobs(), build_curve(), decimate(), hex_to_rgb(), join(), main(), material_for(), paint() (+4 more)

### Community 25 - "LandmarkCard.tsx"
Cohesion: 0.09
Nodes (31): applyGalleryKey(), clampIndex(), GalleryCaptureBar(), GalleryCaptureBarProps, GalleryDeck(), GalleryDeckProps, GalleryDialog(), GalleryHeader() (+23 more)

### Community 26 - "CitylitEngine.ts"
Cohesion: 0.04
Nodes (56): BeaconAnchor, beaconGeo, collectBeacons(), createBeaconMesh(), LANDMARK_BUILDERS, glowMaterials, resetSceneDynamicLists(), wetMaterials (+48 more)

### Community 27 - ".oxfmtrc.json"
Cohesion: 0.22
Nodes (8): ignorePatterns, printWidth, $schema, semi, singleQuote, tabWidth, trailingComma, useTabs

### Community 28 - ".oxlintrc.json"
Cohesion: 0.22
Nodes (8): categories, correctness, suspicious, ignorePatterns, plugins, rules, react/react-in-jsx-scope, $schema

### Community 29 - "debugBounds.ts"
Cohesion: 0.10
Nodes (8): COLORS, createDebugBoundsLayer(), createLabelSprite(), DebugBoundsLayer, DebugBoundsOptions, FAMILY_LABEL, shortName(), applyPropScaleFactors()

### Community 30 - "albedoAudit.ts"
Cohesion: 0.18
Nodes (23): ALBEDO_CONTRACT, AlbedoAudit, AlbedoBand, auditAlbedo(), auditHeroLuminance(), clamp(), conditionSurfaceHex(), DEFAULT_SATURATION_REDUCTION (+15 more)

### Community 31 - "scripts"
Cohesion: 0.09
Nodes (22): scripts, assets:gemsbok, assets:spec, build, dev, format, format:check, lint (+14 more)

### Community 32 - "applyDioramaUpgrade"
Cohesion: 0.19
Nodes (17): addEdgeWaterfall(), addScaleReference(), addSoaringBirds(), addSquareWaterPlate(), applyDioramaUpgrade(), buildSpatialSources(), finalizeLandmarkGroup(), getSiteProfile() (+9 more)

### Community 33 - "with"
Cohesion: 0.11
Nodes (17): jobs, verify, name, on, pull_request, push, branches, name (+9 more)

### Community 34 - "placesClouds.ts"
Cohesion: 0.29
Nodes (7): CloudDrift, cloudDrift(), CloudAssets, CloudPuffInstance, createCloudPuffMesh(), createSliceCloudLayer(), SliceCloudLayer

### Community 35 - "PassportModal.tsx"
Cohesion: 0.11
Nodes (23): PassportModal, CATEGORY_COLORS, EMPTY_EGGS, EMPTY_NOTES, PASSPORT_TABS, PassportModal(), PassportModalProps, PassportStatsChart (+15 more)

### Community 36 - "vehicleLightKit.ts"
Cohesion: 0.13
Nodes (19): getCarHeadlightMat(), getCarPoolMat(), getCarTaillightMat(), createVehicleLightBatch(), ensureLightGeometries(), LightGeometries, markLightMesh(), placeInstance() (+11 more)

### Community 37 - "overrides"
Cohesion: 0.33
Nodes (5): allowBuilds, puppeteer, overrides, three, workbox-build>glob

### Community 38 - "capture-contact-sheets.mjs"
Cohesion: 0.17
Nodes (16): acquirePageTarget(), BASELINE_PATH, captureHour(), CdpSession, checkPerfGuardrails(), HOUR_KEYS, main(), pad() (+8 more)

### Community 39 - "ScaleRulerModal.tsx"
Cohesion: 0.09
Nodes (28): PropScaleSection(), PropScaleSectionProps, clampPropScale(), DEFAULT_PROP_SCALES, formatMetres(), formatPropScale(), normalizePropScales(), PROP_SCALE_GROUP_IDS (+20 more)

### Community 40 - "siteVisuals.ts"
Cohesion: 0.12
Nodes (20): BIOME_FALLBACK, normalizeRuleKey(), REGIONAL_PALETTES, RegionalPalette, RegionalPaletteKey, resolveRegionalPalette(), rule(), SITE_RULES (+12 more)

### Community 41 - "skyEvents.ts"
Cohesion: 0.21
Nodes (15): dayIndex(), daysInMonth(), entryIntensity(), EVENT_PRIORITY, formatWhen(), getSkyEvent(), getUpcomingSkyEvents(), MONTH_LABELS (+7 more)

### Community 42 - ".frame"
Cohesion: 0.07
Nodes (4): updateWetSurfaces(), setSpatialListener(), MiniaturePass, SceneRenderer

### Community 44 - "species.ts"
Cohesion: 0.16
Nodes (33): BladePlanPoint, AssembledGeometry, assembleParts(), AXIS_DEFAULT, axisId(), ball(), bladeGeo(), box() (+25 more)

### Community 45 - "field.ts"
Cohesion: 0.14
Nodes (11): angleDelta(), CreatureField, CreatureFieldOptions, CreatureFieldStats, M_PERCH, CreatureZone, SpeciesId, CreatureAnimState (+3 more)

### Community 46 - "osmService.ts"
Cohesion: 0.12
Nodes (20): cacheKey(), fallbackPatch(), GEO_CACHE, loadElevation(), loadOsmPlace(), LocalPoint, MEMORY_CACHE, MEMORY_CACHE_SIZES (+12 more)

### Community 47 - "measure-idle-pacing.mjs"
Cohesion: 0.17
Nodes (5): cdp, CdpSession, ROOT, server, tab

### Community 48 - "globeData.ts"
Cohesion: 0.21
Nodes (11): AFRICA_POLYS, ENCLAVE_POLYS, GLOBE_NEIGHBOR_LABELS, GLOBE_PROVINCES, NEIGHBOR_POLYS, PROVINCE_STYLE, ProvinceGlobeEntry, GEO_AFRICA (+3 more)

### Community 49 - "placesInteriors.ts"
Cohesion: 0.08
Nodes (54): BESPOKE_INTERIORS, BespokeInteriorContext, buildThemedInterior(), bx(), co(), colonnade(), compactShell(), cy() (+46 more)

### Community 50 - "qualityBenchmark.ts"
Cohesion: 0.10
Nodes (13): BenchmarkConfig, BenchmarkTier, CachedBenchmark, computeFrameStats(), DEFAULT_BENCHMARK_CONFIG, FrameStats, FrameTimeBenchmark, percentile() (+5 more)

### Community 52 - "compare-metrics.mjs"
Cohesion: 0.12
Nodes (12): fakeCtx, rows, after, afterByKey, before, breaches, key(), mean() (+4 more)

### Community 54 - "run-qa-capture.mjs"
Cohesion: 0.13
Nodes (13): devDependencies, playwright@^1.65.1, puppeteer@^25.18.1, puppeteer, startQaServer(), args, explicitBaseUrl, explicitCdp (+5 more)

### Community 55 - "season.ts"
Cohesion: 0.30
Nodes (10): getSeasonMonth(), isSpeciesBlooming(), monthToSeasonWeights(), normalizeMonth(), PLANT_SPECIES, PlantSpecies, PlantSpeciesInfo, setSeasonMonth() (+2 more)

### Community 56 - "DaylightBirdsController"
Cohesion: 0.13
Nodes (13): computeBirdSpawnIntervalSec(), computeFoliageSwayAngle(), computeFoliageWindStrength(), isDaylightForBirds(), BIOME_PALETTES, BirdAgent, BirdPalette, BirdState (+5 more)

### Community 58 - "InfoDrawer.tsx"
Cohesion: 0.11
Nodes (26): formatCoords(), HistoryPane(), HistorySummary(), INFO_TABS, InfoDrawer(), InfoDrawerBody(), InfoDrawerHeader(), InfoDrawerProps (+18 more)

### Community 59 - "capture-visual-matrix.mjs"
Cohesion: 0.32
Nodes (7): captureState(), Cdp, main(), parseCli(), sampleEval(), sleep(), stateEval()

### Community 61 - "roadKit.ts"
Cohesion: 0.07
Nodes (47): buildRoadRibbonBuffers(), clamp(), computeCorneringDynamics(), computeRoadBasis(), computeVehicleRoadPose(), cross(), normalizeVec3(), parseHexRgb() (+39 more)

### Community 62 - "siteAtmosphere.ts"
Cohesion: 0.17
Nodes (14): AtmosphereEffect, AtmosphereLayer, AtmosphereProfile, AtmosphereSceneController, AtmosphereSite, AtmosphereUpdateOptions, BIOME_EFFECTS, createAtmosphereScene() (+6 more)

### Community 63 - "memory.js"
Cohesion: 0.32
Nodes (11): createMemoryMiddleware(), getClient(), HttpError, isTimestamp(), optionalEnum(), optionalInt(), optionalString(), pick() (+3 more)

### Community 65 - "AppDelegate.swift"
Cohesion: 0.14
Nodes (6): AppDelegate, SceneDelegate, NitroUIApp, NitroUIDev, NitroUIRuntime, UIKit

### Community 66 - "add"
Cohesion: 0.14
Nodes (60): addAnchor(), addBollards(), addDeck(), addHiddenDetail(), addJetty(), addVibrantAccents(), addWindpump(), anchorGroup() (+52 more)

### Community 67 - "check-exposure.mjs"
Cohesion: 0.22
Nodes (8): dir, evaluate(), files, pending, send(), target, { values, positionals }, ws

### Community 68 - "roadRibbon.ts"
Cohesion: 0.38
Nodes (5): catmullRom(), RoadControlPoint, RoadSample, sampleRoadRibbon(), addRoadRibbon()

### Community 69 - "SearchSheet.tsx"
Cohesion: 0.10
Nodes (40): matchingLandmarks(), @phosphor-icons/react@2.1.10, @phosphor-icons/react, BrowseViewToggle(), EraRail(), EraResults(), EraResultsProps, EraRow() (+32 more)

### Community 70 - "contact-sheet.ts"
Cohesion: 0.25
Nodes (8): build(), engine, grid, hour, params, stage, status, syncButtons()

### Community 71 - "framePacing.ts"
Cohesion: 0.31
Nodes (8): DEFAULT_QUIET_SECONDS, FramePacingInput, frameThrottleMs(), IDLE_QUIET_MS, IDLE_REDUCED_MS, IDLE_SOFTWARE_MS, stageQuiet(), StageQuietInput

### Community 72 - "vite.config.ts"
Cohesion: 0.25
Nodes (6): @tailwindcss/vite@4.3.5, vite-plugin-pwa@2.0.0, @vitejs/plugin-react@6.3.0, @tailwindcss/vite, vite-plugin-pwa, @vitejs/plugin-react

### Community 73 - "ambientAudio.ts"
Cohesion: 0.13
Nodes (16): AnimalAudioEvent, BIOME_HAPTIC_PATTERNS, clamp01(), equalPower(), FilterBand, REGION_HAPTIC_ACCENTS, smoothBell(), smoothstep() (+8 more)

### Community 74 - "landmarksB.ts"
Cohesion: 0.23
Nodes (36): addLighthouseSweep(), corniceBand(), doorSurround(), facadeWindow(), agulhas(), bokaap(), capePoint(), castle() (+28 more)

### Community 75 - "benchmark-performance.mjs"
Cohesion: 0.16
Nodes (10): idleSeconds, switchCount, { values }, outDir, results, viewports, delta(), loadStats() (+2 more)

### Community 76 - ".constructor"
Cohesion: 0.21
Nodes (10): angularDistance(), createRng(), easeOutBack(), hashString(), mulberry32(), poissonInterval(), ScatterOptions, scatterRing() (+2 more)

### Community 77 - "createWebGPUCompat"
Cohesion: 0.35
Nodes (15): createWebGPUCompat(), convert(), findAlphaUniform(), findColorUniform(), findIntensityUniform(), tryGlobeAtmosphere(), tryGlobeOcean(), tryGroundSheen() (+7 more)

### Community 78 - "motion.ts"
Cohesion: 0.04
Nodes (71): react-dom@19.3.1, motion, react-dom, ambientAudio, AudioVisualizerBarProps, DARK_PALETTE, LIGHT_PALETTE, BrowseView (+63 more)

### Community 79 - "habitat.ts"
Cohesion: 0.12
Nodes (29): DAY, getPilotGroundHeightFn(), addCreatureLife(), CreatureTier, tierDensity(), CREATURE_ENV, CreatureEnvSnapshot, currentTimeBand() (+21 more)

### Community 80 - "addWildlifeLayer"
Cohesion: 0.67
Nodes (3): getAnimalSeasonMonth(), addWildlifeLayer(), appendLayerTargets()

### Community 81 - "createRenderer.ts"
Cohesion: 0.12
Nodes (13): createWebGLRendererSelection(), decideRendererBackend(), GPUCapableNavigator, readRendererPreference(), RendererProbe, selectRenderer(), StubWindow, wantsMsaa() (+5 more)

### Community 82 - "LandmarkBiome"
Cohesion: 0.29
Nodes (7): extractRegionName(), WildlifeSpot, AnimalIdle, AnimalKind, AnimalSeason, HabitatEntry, LandmarkBiome

### Community 84 - ".buildLandmarkGroup"
Cohesion: 0.09
Nodes (21): auditGrounding(), GroundAnchor, GroundingOptions, GroundingReport, GroundOffender, GroundProbe, GroundSample, settleOffset() (+13 more)

### Community 85 - "package.json"
Cohesion: 0.07
Nodes (38): dependencies, goeist@0.1.0, motion@14.14.0, n8ao@2.1.0, oxfmt@0.79.0, oxlint@1.94.0, react@19.3.1, recharts@3.11.0 (+30 more)

### Community 86 - "creaturesLab.ts"
Cohesion: 0.10
Nodes (19): KEY_DAY, KEY_NIGHT, KEY_WARM, labelled(), mountCreaturesLab(), SKY_DAWN, SKY_DAY, SKY_DUSK (+11 more)

### Community 87 - "cloudShape.ts"
Cohesion: 0.36
Nodes (7): cloudOpacity(), LOBES, sampleCloudDensity(), smoothstep(), addDioramaClouds(), getDioramaCloudMat(), getDioramaCloudTexture()

### Community 88 - "citylit.ts"
Cohesion: 0.04
Nodes (83): ForecastChart(), ForecastChartProps, ForecastHeaderRow(), ForecastHeaderRowProps, HourlyForecast(), HourlyForecastProps, LandmarkCardProps, ScaleRulerModalProps (+75 more)

### Community 90 - "native/tsconfig.json"
Cohesion: 0.50
Nodes (3): extends, include, nitro-ui-cli/tsconfig.json

### Community 91 - "material.ts"
Cohesion: 0.20
Nodes (11): CreatureAnimation, createCreatureMaterial(), CREATURE_ANIM_STATES, CREATURE_STATE_VALUE, CREATURE_UNIFORMS, CreatureMaterialOptions, CreatureUniforms, deformation() (+3 more)

### Community 93 - "addCraftedRim"
Cohesion: 0.32
Nodes (8): addCraftedRim(), addRimEdgeContinuity(), addSquareRim(), addSquareStandUnderside(), getRimMaterial(), getStandUndersideGeometry(), paintSolidColor(), paintStandColors()

### Community 95 - "MStone"
Cohesion: 0.26
Nodes (36): addStreetLampSet(), amphi(), bourke(), golden(), hole(), holewall(), palace(), rondavels() (+28 more)

### Community 96 - "landmarksA.ts"
Cohesion: 0.14
Nodes (33): registerBeacons(), addBaseScatter(), addReedbed(), StreetLampSpec, boulders(), kruger(), landmarkMetaByKey, lump() (+25 more)

### Community 97 - "placesScene.ts"
Cohesion: 0.13
Nodes (21): OsmPlaceData, createContactShadowMaterial(), BiomeWeights, createHorizonRing(), createHorizonScenery(), HorizonSceneryController, HorizonUpdateOptions, weightsForBiome() (+13 more)

### Community 101 - "markSharedGeo"
Cohesion: 0.18
Nodes (11): addLampWaterReflections(), addWetRoadStreaks(), getLampBulbGeo(), getLampConeGeo(), getLampHaloGeo(), getLampHardwareGeo(), getLampPoolGeo(), getLampReflectionGeo() (+3 more)

### Community 103 - "budget.ts"
Cohesion: 0.10
Nodes (14): CREATURE_TIER_CAPS, CREATURE_TIER_LABELS, CreatureBudget, CreatureBudgetStats, CreaturePriority, CreatureReservation, PRIORITY_WEIGHT, TierCaps (+6 more)

### Community 105 - "webgpuPostFX.ts"
Cohesion: 0.11
Nodes (15): createDitherPass(), createMiniaturePass(), DitherShader, fallbackDepth, MiniatureBlurShader, MiniatureGradeOptions, MiniatureShader, MiniatureTuning (+7 more)

### Community 106 - "terrainHeight.ts"
Cohesion: 0.31
Nodes (7): computeTerrainContactLift(), createTerrainHeightSampler(), createTriangulatedTerrainSampler(), TerrainGridSamplerOptions, TerrainSurfaceNormal, TriangulatedTerrainSampler, addInstancedRocks()

### Community 107 - "n8ao.d.ts"
Cohesion: 0.25
Nodes (4): n8ao, N8AOPass, N8AOPassConfiguration, N8AOQualityMode

### Community 108 - "tide.test.ts"
Cohesion: 0.60
Nodes (4): computeCoastalTideOffset(), TIDE_CENTER_OFFSET, TIDE_HALF_AMPLITUDE, TIDE_WAVE_AMPLITUDE

### Community 109 - "SceneRenderer.ts"
Cohesion: 0.25
Nodes (7): ALPHA_UNIFORMS, COLOR_UNIFORMS, INTENSITY_UNIFORMS, TSLModule, UniformLink, UV_MAP_KEYS, WebGPUModule

### Community 111 - "globeScene.ts"
Cohesion: 0.32
Nodes (13): easeInOutCubic(), easeOutCubic(), GLOBE_RADIUS, latLonToVec3(), mulberry32(), pointInPoly(), provinceVisitRatio(), slerpDirection() (+5 more)

### Community 113 - "geometryMerge.test.ts"
Cohesion: 0.29
Nodes (6): three, ensureUvAttribute(), mergeByMaterial(), mergeDescendantMeshesByMaterial(), bareTube(), mixedGroup()

### Community 115 - "addSiteMotion"
Cohesion: 0.50
Nodes (4): addSiteMotion(), addWeatherFx(), stream(), normalMapsActive()

### Community 118 - "ref_node_assert"
Cohesion: 0.08
Nodes (17): vite, IDLES, KINDS, SEASONS, WILDLIFE, AssetBox, AssetFit, fitAssetToHeight() (+9 more)

### Community 121 - "solarPosition.ts"
Cohesion: 0.70
Nodes (3): MID_MONTH_DAY, solarDeclination(), southernSunDirection()

### Community 126 - "PassportStatsChart.tsx"
Cohesion: 0.30
Nodes (12): recharts, Bar, BarChart, CartesianGrid, PassportStatsChart(), PassportStatsChartProps, ResponsiveContainer, StatsTooltip() (+4 more)

## Knowledge Gaps
- **4 isolated node(s):** `NitroUIApp`, `NitroUIDev`, `UIKit`, `nitro-ui-cli/tsconfig.json`
  These have ≤1 connection - possible missing edges. (Counts symbols only; 856 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **16 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `three` connect `geometryMerge.test.ts` to `primitives.ts`, `dioramaPhysics.ts`, `lightingRig.ts`, `placesSliceBuilders.ts`, `placesShaders.ts`, `dioramaKit.ts`, `animalKit.ts`, `osmSlice.ts`, `plinthKit.ts`, `quadruped.ts`, `surfaceBakePass.ts`, `shaders.ts`, `CitylitEngine.ts`, `debugBounds.ts`, `placesClouds.ts`, `vehicleLightKit.ts`, `ScaleRulerModal.tsx`, `species.ts`, `field.ts`, `placesInteriors.ts`, `compare-metrics.mjs`, `DaylightBirdsController`, `roadKit.ts`, `siteAtmosphere.ts`, `add`, `landmarksB.ts`, `habitat.ts`, `createRenderer.ts`, `.buildLandmarkGroup`, `package.json`, `creaturesLab.ts`, `material.ts`, `landmarksA.ts`, `placesScene.ts`, `budget.ts`, `webgpuPostFX.ts`, `terrainHeight.ts`, `n8ao.d.ts`, `SceneRenderer.ts`, `globeScene.ts`, `ref_node_assert`?**
  _High betweenness centrality (0.246) - this node is a cross-community bridge._
- **What connects `NitroUIApp`, `NitroUIDev`, `UIKit` to the rest of the system?**
  _4 weakly-connected nodes found - possible missing edges._
- **Should `primitives.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.03219315895372234 - nodes in this community are weakly interconnected._
- **Why does `CitylitEngine` connect `CitylitEngine` to `dioramaPhysics.ts`, `App.tsx`, `animalKit.ts`, `citylit.ts`, `plinthKit.ts`, `viewportFraming.ts`, `CitylitEngine.ts`, `debugBounds.ts`, `ScaleRulerModal.tsx`, `siteVisuals.ts`, `.frame`, `qualityBenchmark.ts`, `DaylightBirdsController`, `siteAtmosphere.ts`, `contact-sheet.ts`, `framePacing.ts`, `motion.ts`, `createRenderer.ts`, `.buildLandmarkGroup`, `citylit.ts`, `MStone`, `placesScene.ts`, `PMREMGeneratorLike`, `webgpuPostFX.ts`?**
  _High betweenness centrality (0.064) - this node is a cross-community bridge._
- **Should `native/src/App.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.0514216575922565 - nodes in this community are weakly interconnected._
- **Why does `LANDMARKS` connect `SearchSheet.tsx` to `landmarksA.ts`, `native/src/App.tsx`, `PassportModal.tsx`, `CitylitEngine.ts`, `App.tsx`, `contact-sheet.ts`, `ScaleRulerModal.tsx`, `PlacesOverlay.tsx`, `siteVisuals.ts`, `placesSliceBuilders.ts`, `PassportModal.tsx`, `motion.ts`, `globeScene.ts`, `citylit.ts`, `ref_node_assert`, `citylit.ts`, `LandmarkCard.tsx`, `InfoDrawer.tsx`?**
  _High betweenness centrality (0.031) - this node is a cross-community bridge._
- **Should `dioramaPhysics.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.08350168350168351 - nodes in this community are weakly interconnected._