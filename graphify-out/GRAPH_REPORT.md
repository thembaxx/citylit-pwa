# Graph Report - citylit-pwa  (2026-12-01)

## Corpus Check
- 237 files · ~480,972 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 11 file(s) not represented in the graph (top: .woff2 4, (none) 3, .css 2)

## Summary
- 2428 nodes · 7073 edges · 109 communities (91 shown, 18 thin omitted)
- Extraction: 96% EXTRACTED · 4% INFERRED · 0% AMBIGUOUS · INFERRED: 251 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `5a412222`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- landmarksB.ts
- landmarkGeometryAudit.test.ts
- plinthKit.ts
- lightingRig.ts
- server.js
- App.tsx
- placesSliceBuilders.ts
- placesShaders.ts
- WeatherWidget.tsx
- dioramaKit.ts
- animalKit.ts
- mediaService.ts
- CitylitEngine
- compilerOptions
- citylit.ts
- osmSlice.ts
- plinthProfiles.ts
- terrainHeight.ts
- viewportFraming.ts
- .updateSpatial
- prepareCanvasTexture
- playwright
- dependencies
- habitat.ts
- InfoDrawer.tsx
- motion.ts
- CitylitEngine.ts
- .oxfmtrc.json
- .oxlintrc.json
- vite.config.ts
- albedoAudit.ts
- scripts
- applyDioramaUpgrade
- with
- placesClouds.ts
- .frame
- PlacesOverlay.tsx
- overrides
- capture-contact-sheets.mjs
- ScaleRulerModal.tsx
- siteVisuals.ts
- SearchSheet.tsx
- .frame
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
- journalPhotoService.ts
- season.ts
- fitMath.ts
- WebGPUSceneRenderer
- skyEvents.ts
- capture-visual-matrix.mjs
- WebGLSceneRenderer
- globeScene.ts
- placesScene.ts
- run
- wildlife.ts
- goeist@0.1.0
- siteAtmosphere.ts
- check-exposure.mjs
- oxlint@1.94.0
- budget.ts
- contact-sheet.ts
- framePacing.ts
- material.ts
- .constructor
- run-qa-capture.mjs
- make-contact-sheet.mjs
- CreatureField
- Sheet.tsx
- tailwindcss@4.3.5
- windParticles.ts
- createRenderer.ts
- .setQualityIndex
- markSharedGeo
- postfx.ts
- package.json
- creaturesLab.ts
- cloudShape.ts
- .constructor
- DaylightBirdsController
- .showLandmarkImmediate
- createWebGPUCompat
- windowLights.ts
- addCraftedRim
- WebGPUPostFX
- globalIllumination.ts
- nativeHost.ts
- webgpuCompat.ts
- roadRibbon.ts
- n8ao.d.ts
- tide.test.ts
- horizonScenery.ts
- CreatureLayer
- addSiteMotion
- AnimalScaffold
- vehicleLightKit.ts
- recharts
- @types/react@19.3.0
- addTreeRing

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
- `main()` --indirect_call--> `setupEval()`  [INFERRED]
  scripts/capture-visual-matrix.mjs → scripts/capture-contact-sheets.mjs
- `ScaleReferenceEntry` --references--> `ScaleReferenceKind`  [EXTRACTED]
  src/three/builders/dioramaKit.ts → src/types/citylit.ts
- `SiteProfile` --references--> `LandmarkBiome`  [EXTRACTED]
  src/three/builders/dioramaKit.ts → src/types/citylit.ts
- `addEdgeWaterfall()` --calls--> `R()`  [EXTRACTED]
  src/three/builders/dioramaKit.ts → src/three/builders/primitives.ts
- `addSquareWaterPlate()` --calls--> `waterize()`  [EXTRACTED]
  src/three/builders/dioramaKit.ts → src/three/shaders.ts

## Import Cycles
- None detected.

## Communities (109 total, 18 thin omitted)

### Community 0 - "landmarksB.ts"
Cohesion: 0.05
Nodes (242): headingYaw(), leftLaneOffset(), normalizePlanar(), PlanarVector, registerBeacons(), addAnchor(), addBaseScatter(), addBollards() (+234 more)

### Community 1 - "landmarkGeometryAudit.test.ts"
Cohesion: 0.18
Nodes (10): PILOT_PLINTH_SPECS, standPolygonFor(), standPolygonOverflow(), material, canvas, auditStandContainment(), isStandGeometry(), labelFor() (+2 more)

### Community 2 - "plinthKit.ts"
Cohesion: 0.18
Nodes (19): formatDmsCoords(), getPlinthOutlinePoints, mapDomainToPlinth, PlinthSiteSpec, UndergroundStoryKind, getStandOutlinePoints(), TerrainNormal, terrainNormalFromTangents() (+11 more)

### Community 3 - "lightingRig.ts"
Cohesion: 0.07
Nodes (42): clamp01(), LiveWeatherVisual, liveWeatherVisual(), MID_MONTH_DAY, solarDeclination(), southernSunDirection(), AUTO_EXPOSURE_ADAPT_RATE, BIOME_BOUNCE_COLORS (+34 more)

### Community 4 - "server.js"
Cohesion: 0.20
Nodes (6): express@5.3.0, express, app, __dirname, distDir, __filename

### Community 5 - "App.tsx"
Cohesion: 0.05
Nodes (71): App(), INITIAL_GLOBE, INITIAL_ROUTE_ID, PassportModal, readInitialLandmarkIndex(), readSettings(), readStoredCollections(), readStoredEggs() (+63 more)

### Community 6 - "placesSliceBuilders.ts"
Cohesion: 0.11
Nodes (34): getGrassMaterial(), BespokeInteriorKind, createCutawayWaterTopMaterial(), createCutawayWaterWallMaterial(), createSliceMistMaterial(), CutawayWaterOptions, getOrlandoMuralTexture(), addInstancedFlowers() (+26 more)

### Community 7 - "placesShaders.ts"
Cohesion: 0.15
Nodes (19): bindVolumetricFogUniforms(), patchPlacesVolumetricFog(), PlacesSliceEmitterSpec, WaterConfluenceSpec, WaterTideSpec, CLOUD_FRAGMENT, CLOUD_VERTEX, NOISE_GLSL (+11 more)

### Community 8 - "WeatherWidget.tsx"
Cohesion: 0.07
Nodes (41): HourlyForecast(), HourlyForecastProps, pad2(), PRESET_ICONS, PresetKey, SKY_EVENT_ICON, TIME_PRESETS, WARNING_STYLE (+33 more)

### Community 9 - "dioramaKit.ts"
Cohesion: 0.06
Nodes (37): getAnimalSeasonMonth(), accentFor(), addWildlifeLayer(), AnchorKind, appendLayerTargets(), CorniceBandSpec, DioramaFx, DoorSurroundSpec (+29 more)

### Community 10 - "animalKit.ts"
Cohesion: 0.09
Nodes (31): advanceAnimalTime(), AnimalLodSpec, AnimalMember, AnimalPose, AnimalScaffoldSpec, animalSeasonForMonth(), AnimalVec3, ArticulationAxis (+23 more)

### Community 11 - "mediaService.ts"
Cohesion: 0.21
Nodes (10): GalleryModalProps, cleanCaption(), CommonsImageInfo, CommonsPage, loadLandmarkMedia(), MEDIA_CACHE, stripHtml(), SUMMARY_CACHE (+2 more)

### Community 12 - "CitylitEngine"
Cohesion: 0.08
Nodes (4): CompassProps, UiInsets, CitylitEngine, fitDioramaShadowBounds()

### Community 13 - "compilerOptions"
Cohesion: 0.11
Nodes (18): compilerOptions, allowImportingTsExtensions, isolatedModules, jsx, lib, module, moduleDetection, moduleResolution (+10 more)

### Community 14 - "citylit.ts"
Cohesion: 0.06
Nodes (43): AnimalAudioEvent, BIOME_HAPTIC_PATTERNS, FilterBand, REGION_HAPTIC_ACCENTS, SpatialEmitter, SpatialListener, UI_CUE_CATEGORY, UiCueCategory (+35 more)

### Community 15 - "osmSlice.ts"
Cohesion: 0.16
Nodes (18): LocalPoint, OsmArea, OsmBuilding, StreetLampSpec, centroid(), clamp(), createOsmSlice(), createRibbon() (+10 more)

### Community 16 - "plinthProfiles.ts"
Cohesion: 0.30
Nodes (13): clamp(), bouldersGroundHeight(), fbm2(), getPilotGroundHeightFn(), hash2(), krugerGroundHeight(), noise2(), orlandoGroundHeight() (+5 more)

### Community 17 - "terrainHeight.ts"
Cohesion: 0.31
Nodes (7): computeTerrainContactLift(), createTerrainHeightSampler(), createTriangulatedTerrainSampler(), TerrainGridSamplerOptions, TerrainSurfaceNormal, TriangulatedTerrainSampler, addInstancedRocks()

### Community 18 - "viewportFraming.ts"
Cohesion: 0.14
Nodes (23): clampShift(), EMPTY_INSETS, FramingPlan, freeFitFactor(), freeRect(), isCompactViewport(), LayoutMode, layoutModeFor() (+15 more)

### Community 19 - ".updateSpatial"
Cohesion: 0.31
Nodes (4): clamp01(), equalPower(), smoothBell(), smoothstep()

### Community 20 - "prepareCanvasTexture"
Cohesion: 0.09
Nodes (42): applyDissolveToShader(), cascadeize(), flagWindy(), getBrushedNormalTexture(), getBrushedRoughnessTexture(), getCanvasBumpTexture(), getCanvasNormalTexture(), getOrCreateCanvas() (+34 more)

### Community 21 - "playwright"
Cohesion: 0.08
Nodes (21): playwright, errors, errors, names, errors, failed, report, sites (+13 more)

### Community 22 - "dependencies"
Cohesion: 0.13
Nodes (15): dependencies, motion@14.14.0, oxfmt@0.79.0, @phosphor-icons/react@2.1.10, react@19.3.1, react-dom@19.3.1, three@0.187.0, @types/react-dom@19.3.0 (+7 more)

### Community 23 - "habitat.ts"
Cohesion: 0.13
Nodes (26): DAY, CreatureTier, tierDensity(), CREATURE_ENV, CreatureEnvSnapshot, currentTimeBand(), setCreatureEnvironment(), clampHour() (+18 more)

### Community 24 - "InfoDrawer.tsx"
Cohesion: 0.06
Nodes (57): formatCoords(), INFO_TABS, InfoDrawer(), InfoDrawerProps, InfoDrawerTab, downloadJson(), kmForItinerary(), MyCitylitSheet() (+49 more)

### Community 25 - "motion.ts"
Cohesion: 0.05
Nodes (62): motion, @phosphor-icons/react, react, ambientAudio, AudioVisualizerBarProps, DARK_PALETTE, LIGHT_PALETTE, CARDINAL_TARGETS (+54 more)

### Community 26 - "CitylitEngine.ts"
Cohesion: 0.05
Nodes (47): STAND_BLOCK_HALF, BeaconAnchor, beaconGeo, collectBeacons(), createBeaconMesh(), LANDMARK_BUILDERS, glowMaterials, resetSceneDynamicLists() (+39 more)

### Community 27 - ".oxfmtrc.json"
Cohesion: 0.22
Nodes (8): ignorePatterns, printWidth, $schema, semi, singleQuote, tabWidth, trailingComma, useTabs

### Community 28 - ".oxlintrc.json"
Cohesion: 0.22
Nodes (8): categories, correctness, suspicious, ignorePatterns, plugins, rules, react/react-in-jsx-scope, $schema

### Community 29 - "vite.config.ts"
Cohesion: 0.25
Nodes (6): @tailwindcss/vite@4.3.5, vite-plugin-pwa@2.0.0, @vitejs/plugin-react@6.3.0, @tailwindcss/vite, vite-plugin-pwa, @vitejs/plugin-react

### Community 30 - "albedoAudit.ts"
Cohesion: 0.18
Nodes (23): ALBEDO_CONTRACT, AlbedoAudit, AlbedoBand, auditAlbedo(), auditHeroLuminance(), clamp(), conditionSurfaceHex(), DEFAULT_SATURATION_REDUCTION (+15 more)

### Community 31 - "scripts"
Cohesion: 0.13
Nodes (15): scripts, build, dev, format, format:check, lint, preview, qa:capture (+7 more)

### Community 32 - "applyDioramaUpgrade"
Cohesion: 0.16
Nodes (20): addCreatureLife(), addEdgeWaterfall(), addScaleReference(), addSoaringBirds(), addSquareWaterPlate(), applyDioramaUpgrade(), buildSpatialSources(), finalizeLandmarkGroup() (+12 more)

### Community 33 - "with"
Cohesion: 0.11
Nodes (17): jobs, verify, name, on, pull_request, push, branches, name (+9 more)

### Community 34 - "placesClouds.ts"
Cohesion: 0.29
Nodes (7): CloudDrift, cloudDrift(), CloudAssets, CloudPuffInstance, createCloudPuffMesh(), createSliceCloudLayer(), SliceCloudLayer

### Community 36 - "PlacesOverlay.tsx"
Cohesion: 0.11
Nodes (27): EditorialMarkers(), EditorialSources(), MOBILE_WEATHER_ICONS, placeCardCondition(), PlacesOverlay(), PlacesOverlayProps, QUICK_TIMES, WEATHER_MODES (+19 more)

### Community 37 - "overrides"
Cohesion: 0.33
Nodes (5): allowBuilds, puppeteer, overrides, three, workbox-build>glob

### Community 38 - "capture-contact-sheets.mjs"
Cohesion: 0.17
Nodes (16): acquirePageTarget(), BASELINE_PATH, captureHour(), CdpSession, checkPerfGuardrails(), HOUR_KEYS, main(), pad() (+8 more)

### Community 39 - "ScaleRulerModal.tsx"
Cohesion: 0.17
Nodes (14): barWidth(), REFERENCE_OPTIONS, RulerRow, RulerScale, RulerSort, SCALE_OPTIONS, ScaleRulerModal(), ScaleRulerModalProps (+6 more)

### Community 40 - "siteVisuals.ts"
Cohesion: 0.12
Nodes (20): BIOME_FALLBACK, normalizeRuleKey(), REGIONAL_PALETTES, RegionalPalette, RegionalPaletteKey, resolveRegionalPalette(), rule(), SITE_RULES (+12 more)

### Community 41 - "SearchSheet.tsx"
Cohesion: 0.16
Nodes (19): SearchSheet(), SearchSheetProps, LANDMARK_TAGS, BeforeInstallPromptEvent, usePWAInstall(), countLandmarksByTag(), filterLandmarks(), IndexedLandmark (+11 more)

### Community 44 - "ref_node_assert"
Cohesion: 0.12
Nodes (13): vite, condenseHistoryText(), splitSentences(), bridgeStayAnchors(), catenaryArchHeight(), StayAnchor, adjacentRouteStop(), GOLDEN_HOUR_END (+5 more)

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
Cohesion: 0.14
Nodes (12): BenchmarkConfig, BenchmarkTier, CachedBenchmark, computeFrameStats(), DEFAULT_BENCHMARK_CONFIG, FrameStats, FrameTimeBenchmark, percentile() (+4 more)

### Community 51 - "daylightBirds.ts"
Cohesion: 0.20
Nodes (10): computeBirdSpawnIntervalSec(), computeFoliageSwayAngle(), computeFoliageWindStrength(), isDaylightForBirds(), BIOME_PALETTES, BirdAgent, BirdPalette, BirdState (+2 more)

### Community 52 - "compare-metrics.mjs"
Cohesion: 0.12
Nodes (12): fakeCtx, rows, after, afterByKey, before, breaches, key(), mean() (+4 more)

### Community 53 - "AmbientAudioController"
Cohesion: 0.13
Nodes (3): AmbientAudioController, SiteProfile, AmbientSiteProfile

### Community 54 - "journalPhotoService.ts"
Cohesion: 0.52
Nodes (6): deleteJournalPhoto(), loadJournalPhoto(), makePhotoId(), openDatabase(), resizedJpeg(), saveJournalPhoto()

### Community 55 - "season.ts"
Cohesion: 0.33
Nodes (9): getSeasonMonth(), isSpeciesBlooming(), monthToSeasonWeights(), normalizeMonth(), PLANT_SPECIES, PlantSpecies, PlantSpeciesInfo, SeasonWeights (+1 more)

### Community 56 - "fitMath.ts"
Cohesion: 0.16
Nodes (28): boundsFitPlinth(), boundsFitStand(), fitBoundsToPlinth(), fitBoundsToStand(), footprintInsidePolygon(), innerStandPolygon(), PlanarBounds, PLINTH_FRAME_WIDTH (+20 more)

### Community 58 - "skyEvents.ts"
Cohesion: 0.21
Nodes (15): dayIndex(), daysInMonth(), entryIntensity(), EVENT_PRIORITY, formatWhen(), getSkyEvent(), getUpcomingSkyEvents(), MONTH_LABELS (+7 more)

### Community 59 - "capture-visual-matrix.mjs"
Cohesion: 0.32
Nodes (7): captureState(), Cdp, main(), parseCli(), sampleEval(), sleep(), stateEval()

### Community 61 - "globeScene.ts"
Cohesion: 0.15
Nodes (25): three, AFRICA_POLYS, ENCLAVE_POLYS, GLOBE_NEIGHBOR_LABELS, GLOBE_PROVINCES, NEIGHBOR_POLYS, PROVINCE_STYLE, ProvinceGlobeEntry (+17 more)

### Community 62 - "placesScene.ts"
Cohesion: 0.16
Nodes (17): OsmPlaceData, createContactShadowMaterial(), OsmSliceResult, createPlacesScene(), ExplorerInfo, HERO_CAM, HERO_TARGET, PlacesController (+9 more)

### Community 63 - "run"
Cohesion: 0.32
Nodes (5): CDP, clickAria(), listTargets(), run(), sleep()

### Community 64 - "wildlife.ts"
Cohesion: 0.17
Nodes (12): extractRegionName(), IDLES, KINDS, SEASONS, WILDLIFE, WildlifeSpot, AnimalIdle, AnimalKind (+4 more)

### Community 66 - "siteAtmosphere.ts"
Cohesion: 0.19
Nodes (13): AtmosphereEffect, AtmosphereLayer, AtmosphereProfile, AtmosphereSceneController, AtmosphereUpdateOptions, BIOME_EFFECTS, createAtmosphereScene(), effectOpacity() (+5 more)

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

### Community 72 - "material.ts"
Cohesion: 0.20
Nodes (11): CreatureAnimation, createCreatureMaterial(), CREATURE_ANIM_STATES, CREATURE_STATE_VALUE, CREATURE_UNIFORMS, CreatureMaterialOptions, CreatureUniforms, deformation() (+3 more)

### Community 73 - ".constructor"
Cohesion: 0.19
Nodes (10): angularDistance(), createRng(), easeOutBack(), hashString(), mulberry32(), poissonInterval(), ScatterOptions, scatterRing() (+2 more)

### Community 74 - "run-qa-capture.mjs"
Cohesion: 0.09
Nodes (18): devDependencies, playwright@^1.65.1, puppeteer@^25.18.1, puppeteer, idleSeconds, switchCount, { values }, outDir (+10 more)

### Community 75 - "make-contact-sheet.mjs"
Cohesion: 0.70
Nodes (4): delta(), loadStats(), main(), parseCli()

### Community 76 - "CreatureField"
Cohesion: 0.14
Nodes (11): angleDelta(), CreatureField, CreatureFieldOptions, CreatureFieldStats, M_PERCH, CreatureZone, SpeciesId, CreatureAnimState (+3 more)

### Community 77 - "Sheet.tsx"
Cohesion: 0.13
Nodes (17): react-dom, Sheet(), SheetProps, SheetSide, useFocusTrap(), shouldDismiss(), clearSafeArea(), EMPTY (+9 more)

### Community 79 - "windParticles.ts"
Cohesion: 0.31
Nodes (8): GlobeController, BIOME_PALETTES, createLeafWispTexture(), createWindParticles(), seeded(), WindParticlesController, WindParticlesUpdateOptions, QualityIndex

### Community 81 - "createRenderer.ts"
Cohesion: 0.12
Nodes (13): createWebGLRendererSelection(), decideRendererBackend(), GPUCapableNavigator, readRendererPreference(), RendererProbe, selectRenderer(), StubWindow, wantsMsaa() (+5 more)

### Community 83 - "markSharedGeo"
Cohesion: 0.18
Nodes (11): addLampWaterReflections(), addWetRoadStreaks(), getLampBulbGeo(), getLampConeGeo(), getLampHaloGeo(), getLampHardwareGeo(), getLampPoolGeo(), getLampReflectionGeo() (+3 more)

### Community 84 - "postfx.ts"
Cohesion: 0.11
Nodes (14): createMiniaturePass(), DitherShader, fallbackDepth, MiniatureBlurShader, MiniatureGradeOptions, MiniatureShader, MiniatureTuning, createSceneRenderer() (+6 more)

### Community 85 - "package.json"
Cohesion: 0.12
Nodes (15): n8ao@2.1.0, @types/node@^24.0.0, @types/three@0.187.0, typescript@7.0.2, @ui-sdk/react@0.1.0-beta.13, description, name, private (+7 more)

### Community 86 - "creaturesLab.ts"
Cohesion: 0.08
Nodes (23): KEY_DAY, KEY_NIGHT, KEY_WARM, labelled(), mountCreaturesLab(), SKY_DAWN, SKY_DAY, SKY_DUSK (+15 more)

### Community 87 - "cloudShape.ts"
Cohesion: 0.36
Nodes (7): cloudOpacity(), LOBES, sampleCloudDensity(), smoothstep(), addDioramaClouds(), getDioramaCloudMat(), getDioramaCloudTexture()

### Community 89 - "DaylightBirdsController"
Cohesion: 0.29
Nodes (3): DaylightBirdsController, paletteKeyForBiome(), tagBirdPart()

### Community 91 - "createWebGPUCompat"
Cohesion: 0.41
Nodes (12): createWebGPUCompat(), convert(), findAlphaUniform(), findColorUniform(), findIntensityUniform(), tryGroundSheen(), tryHorizonRing(), trySkyMaterial() (+4 more)

### Community 92 - "windowLights.ts"
Cohesion: 0.23
Nodes (11): bake(), FacadeRecord, facades, hash01(), OCCUPANCY_KEYFRAMES, tmpLit, updateWindowLights(), WindowFacade (+3 more)

### Community 93 - "addCraftedRim"
Cohesion: 0.47
Nodes (6): addCraftedRim(), addRimEdgeContinuity(), addSquareRim(), getRimMaterial(), paintSolidColor(), paintStandColors()

### Community 95 - "globalIllumination.ts"
Cohesion: 0.24
Nodes (9): attachEquirect(), buildProbeData(), Equirect, HORIZ_DIRS, installGI(), probeGrid, probeOrigin, probeSize (+1 more)

### Community 96 - "nativeHost.ts"
Cohesion: 0.31
Nodes (6): detectNativeHost(), hasCinematicHost(), isHost(), NativeCinematicHost, nativeHostUrl(), Window

### Community 97 - "webgpuCompat.ts"
Cohesion: 0.25
Nodes (7): ALPHA_UNIFORMS, COLOR_UNIFORMS, INTENSITY_UNIFORMS, TSLModule, UniformLink, UV_MAP_KEYS, WebGPUModule

### Community 98 - "roadRibbon.ts"
Cohesion: 0.38
Nodes (5): catmullRom(), RoadControlPoint, RoadSample, sampleRoadRibbon(), addRoadRibbon()

### Community 99 - "n8ao.d.ts"
Cohesion: 0.25
Nodes (4): n8ao, N8AOPass, N8AOPassConfiguration, N8AOQualityMode

### Community 100 - "tide.test.ts"
Cohesion: 0.60
Nodes (4): computeCoastalTideOffset(), TIDE_CENTER_OFFSET, TIDE_HALF_AMPLITUDE, TIDE_WAVE_AMPLITUDE

### Community 101 - "horizonScenery.ts"
Cohesion: 0.38
Nodes (6): BiomeWeights, createHorizonRing(), createHorizonScenery(), HorizonSceneryController, HorizonUpdateOptions, weightsForBiome()

### Community 103 - "addSiteMotion"
Cohesion: 0.50
Nodes (4): addSiteMotion(), addWeatherFx(), stream(), normalMapsActive()

### Community 105 - "vehicleLightKit.ts"
Cohesion: 0.16
Nodes (16): getCarHeadlightMat(), getCarPoolMat(), getCarTaillightMat(), createVehicleLightBatch(), ensureLightGeometries(), LightGeometries, markLightMesh(), placeInstance() (+8 more)

## Knowledge Gaps
- **18 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `three` connect `globeScene.ts` to `landmarksB.ts`, `landmarkGeometryAudit.test.ts`, `plinthKit.ts`, `lightingRig.ts`, `placesSliceBuilders.ts`, `placesShaders.ts`, `dioramaKit.ts`, `animalKit.ts`, `osmSlice.ts`, `terrainHeight.ts`, `prepareCanvasTexture`, `dependencies`, `habitat.ts`, `CitylitEngine.ts`, `placesClouds.ts`, `species.ts`, `placesInteriors.ts`, `daylightBirds.ts`, `compare-metrics.mjs`, `placesScene.ts`, `siteAtmosphere.ts`, `material.ts`, `CreatureField`, `windParticles.ts`, `createRenderer.ts`, `postfx.ts`, `package.json`, `creaturesLab.ts`, `windowLights.ts`, `globalIllumination.ts`, `webgpuCompat.ts`, `n8ao.d.ts`, `horizonScenery.ts`, `vehicleLightKit.ts`?**
  _High betweenness centrality (0.263) - this node is a cross-community bridge._
- **Should `landmarksB.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.05303585657370518 - nodes in this community are weakly interconnected._
- **Why does `CitylitEngine` connect `CitylitEngine` to `App.tsx`, `WeatherWidget.tsx`, `animalKit.ts`, `citylit.ts`, `motion.ts`, `CitylitEngine.ts`, `.frame`, `ScaleRulerModal.tsx`, `siteVisuals.ts`, `.frame`, `qualityBenchmark.ts`, `fitMath.ts`, `placesScene.ts`, `siteAtmosphere.ts`, `contact-sheet.ts`, `framePacing.ts`, `windParticles.ts`, `.dispose`, `createRenderer.ts`, `.setQualityIndex`, `postfx.ts`, `.constructor`, `DaylightBirdsController`, `.showLandmarkImmediate`, `horizonScenery.ts`?**
  _High betweenness centrality (0.087) - this node is a cross-community bridge._
- **Should `lightingRig.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.0666049953746531 - nodes in this community are weakly interconnected._
- **Why does `puppeteer` connect `run-qa-capture.mjs` to `package.json`?**
  _High betweenness centrality (0.053) - this node is a cross-community bridge._
- **Should `App.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.05118601747815231 - nodes in this community are weakly interconnected._
- **Should `placesSliceBuilders.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.11092436974789915 - nodes in this community are weakly interconnected._