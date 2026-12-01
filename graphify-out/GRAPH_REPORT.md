# Graph Report - citylit-pwa  (2026-12-01)

## Corpus Check
- 241 files · ~482,565 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 11 file(s) not represented in the graph (top: .woff2 4, (none) 3, .css 2)

## Summary
- 2444 nodes · 7155 edges · 95 communities (89 shown, 6 thin omitted)
- Extraction: 97% EXTRACTED · 3% INFERRED · 0% AMBIGUOUS · INFERRED: 250 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `0fa1ae90`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- landmarksB.ts
- field.ts
- verify_phase2.mjs
- lightingRig.ts
- server.js
- App.tsx
- placesSliceBuilders.ts
- placesShaders.ts
- WeatherWidget.tsx
- dioramaKit.ts
- animalKit.ts
- InfoDrawer.tsx
- CitylitEngine
- compilerOptions
- citylit.ts
- osmSlice.ts
- terrainHeight.ts
- viewportFraming.ts
- ambientAudio.ts
- prepareCanvasTexture
- playwright
- LandmarkBiome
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
- DaylightBirdsController
- compare-metrics.mjs
- AmbientAudioController
- timePresets.ts
- season.ts
- plinthKit.ts
- WebGPUSceneRenderer
- skyEvents.ts
- capture-visual-matrix.mjs
- WebGLSceneRenderer
- globeScene.ts
- run
- wildlife.ts
- siteAtmosphere.ts
- check-exposure.mjs
- budget.ts
- contact-sheet.ts
- framePacing.ts
- material.ts
- .constructor
- run-qa-capture.mjs
- benchmark-performance.mjs
- CreatureField
- Sheet.tsx
- .dispose
- createRenderer.ts
- MiniaturePass
- postfx.ts
- package.json
- creaturesLab.ts
- cloudShape.ts
- createWebGPUCompat
- windowLights.ts
- addCraftedRim
- .constructor
- nativeHost.ts
- webgpuCompat.ts
- roadRibbon.ts
- n8ao.d.ts
- tide.test.ts
- horizonScenery.ts
- addSiteMotion
- AnimalScaffold
- vehicleLightKit.ts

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
- `AtmosphereSite` --references--> `LandmarkBiome`  [EXTRACTED]
  src/three/siteAtmosphere.ts → src/types/citylit.ts
- `ScaleReferenceEntry` --references--> `ScaleReferenceKind`  [EXTRACTED]
  src/three/builders/dioramaKit.ts → src/types/citylit.ts
- `main()` --indirect_call--> `setupEval()`  [INFERRED]
  scripts/capture-visual-matrix.mjs → scripts/capture-contact-sheets.mjs
- `App()` --calls--> `getMonthCondition()`  [EXTRACTED]
  src/App.tsx → src/data/weatherData.ts
- `placeCardCondition()` --calls--> `getMonthCondition()`  [EXTRACTED]
  src/components/PlacesOverlay.tsx → src/data/weatherData.ts

## Import Cycles
- None detected.

## Communities (95 total, 6 thin omitted)

### Community 0 - "landmarksB.ts"
Cohesion: 0.05
Nodes (246): headingYaw(), leftLaneOffset(), normalizePlanar(), PlanarVector, registerBeacons(), addAnchor(), addBaseScatter(), addBollards() (+238 more)

### Community 1 - "field.ts"
Cohesion: 0.17
Nodes (13): CreatureEffectsStats, DEFAULT_DUST_COLOR, DEFAULT_RIPPLE_COLOR, DEFAULT_SPLASH_COLOR, POOL_CAPS, CreatureFieldOptions, CreatureFieldStats, M_PERCH (+5 more)

### Community 2 - "verify_phase2.mjs"
Cohesion: 0.38
Nodes (10): captureSite(), main(), orbit(), setFullscreen(), setHourViaScrubber(), setWeatherControls(), sleep(), waitAnimationFrames() (+2 more)

### Community 3 - "lightingRig.ts"
Cohesion: 0.08
Nodes (37): clamp01(), LiveWeatherVisual, liveWeatherVisual(), MID_MONTH_DAY, solarDeclination(), southernSunDirection(), createContactShadowMaterial(), AUTO_EXPOSURE_ADAPT_RATE (+29 more)

### Community 4 - "server.js"
Cohesion: 0.20
Nodes (6): express@5.3.0, express, app, __dirname, distDir, __filename

### Community 5 - "App.tsx"
Cohesion: 0.07
Nodes (59): App(), INITIAL_GLOBE, INITIAL_ROUTE_ID, PassportModal, readInitialLandmarkIndex(), AudioVisualizerBar(), BootSplash(), BootSplashProps (+51 more)

### Community 6 - "placesSliceBuilders.ts"
Cohesion: 0.12
Nodes (33): createCloudPuffMesh(), createSliceCloudLayer(), createCutawayWaterTopMaterial(), createCutawayWaterWallMaterial(), createSliceMistMaterial(), CutawayWaterOptions, getOrlandoMuralTexture(), addInstancedFlowers() (+25 more)

### Community 7 - "placesShaders.ts"
Cohesion: 0.11
Nodes (27): createPlacesScene(), bindVolumetricFogUniforms(), createPlacesShaderEnv(), createPlacesVolumetricFogLayer(), createPlacesWeatherParticles(), createSliceCloudMaterial(), createStrataTerrainMaterial(), patchPlacesVolumetricFog() (+19 more)

### Community 8 - "WeatherWidget.tsx"
Cohesion: 0.07
Nodes (43): HourlyForecast(), HourlyForecastProps, pad2(), PRESET_ICONS, PresetKey, SKY_EVENT_ICON, TIME_PRESETS, WARNING_STYLE (+35 more)

### Community 9 - "dioramaKit.ts"
Cohesion: 0.05
Nodes (51): getAnimalSeasonMonth(), accentFor(), addLampWaterReflections(), addWetRoadStreaks(), addWildlifeLayer(), AnchorKind, appendLayerTargets(), CorniceBandSpec (+43 more)

### Community 10 - "animalKit.ts"
Cohesion: 0.09
Nodes (31): advanceAnimalTime(), AnimalLodSpec, AnimalMember, AnimalPose, AnimalScaffoldSpec, animalSeasonForMonth(), AnimalVec3, ArticulationAxis (+23 more)

### Community 11 - "InfoDrawer.tsx"
Cohesion: 0.13
Nodes (23): formatCoords(), INFO_TABS, InfoDrawer(), InfoDrawerProps, InfoDrawerTab, UnfoldAccordion(), LANDMARK_DETAILS, LandmarkDetail (+15 more)

### Community 12 - "CitylitEngine"
Cohesion: 0.06
Nodes (4): CompassProps, SwayItem, WetMaterialEntry, CitylitEngine

### Community 13 - "compilerOptions"
Cohesion: 0.11
Nodes (18): compilerOptions, allowImportingTsExtensions, isolatedModules, jsx, lib, module, moduleDetection, moduleResolution (+10 more)

### Community 14 - "citylit.ts"
Cohesion: 0.07
Nodes (48): motion, ambientAudio, AudioVisualizerBarProps, DARK_PALETTE, LIGHT_PALETTE, BUILTIN_MIXER_PRESETS, DEFAULT_MIXER, FPS_OPTIONS (+40 more)

### Community 15 - "osmSlice.ts"
Cohesion: 0.11
Nodes (27): HIGHLIGHT_COLORS, LocalPoint, OsmArea, OsmBuilding, OsmPlaceData, StreetLampSpec, centroid(), clamp() (+19 more)

### Community 17 - "terrainHeight.ts"
Cohesion: 0.33
Nodes (6): computeTerrainContactLift(), createTerrainHeightSampler(), createTriangulatedTerrainSampler(), TerrainGridSamplerOptions, TerrainSurfaceNormal, TriangulatedTerrainSampler

### Community 18 - "viewportFraming.ts"
Cohesion: 0.08
Nodes (25): clampShift(), EMPTY_INSETS, FramingPlan, freeFitFactor(), freeRect(), isCompactViewport(), LayoutMode, layoutModeFor() (+17 more)

### Community 19 - "ambientAudio.ts"
Cohesion: 0.15
Nodes (15): AnimalAudioEvent, BIOME_HAPTIC_PATTERNS, clamp01(), equalPower(), FilterBand, REGION_HAPTIC_ACCENTS, smoothBell(), smoothstep() (+7 more)

### Community 20 - "prepareCanvasTexture"
Cohesion: 0.09
Nodes (42): treeMaterial(), applyDissolveToShader(), cascadeize(), flagWindy(), getBrushedNormalTexture(), getBrushedRoughnessTexture(), getCanvasBumpTexture(), getCanvasNormalTexture() (+34 more)

### Community 21 - "playwright"
Cohesion: 0.07
Nodes (14): devDependencies, playwright@^1.65.1, puppeteer@^25.18.1, playwright, errors, errors, names, errors (+6 more)

### Community 22 - "LandmarkBiome"
Cohesion: 0.29
Nodes (3): extractRegionName(), HorizonSceneryController, LandmarkBiome

### Community 23 - "habitat.ts"
Cohesion: 0.10
Nodes (26): DAY, CreatureTier, CREATURE_ENV, CreatureEnvSnapshot, currentTimeBand(), publishCreatureEnvironment(), setCreatureEnvironment(), clampHour() (+18 more)

### Community 24 - "InfoDrawer.tsx"
Cohesion: 0.09
Nodes (37): downloadJson(), kmForItinerary(), MyCitylitSheet(), MyCitylitTab, TABS, VisitDetailsEditor(), CATEGORY_COLORS, PASSPORT_TABS (+29 more)

### Community 25 - "motion.ts"
Cohesion: 0.05
Nodes (47): CARDINAL_TARGETS, CARDINALS_8, Compass(), formatBearing(), TICKS, GalleryDialog(), GalleryModal(), airQualityInsight() (+39 more)

### Community 26 - "CitylitEngine.ts"
Cohesion: 0.07
Nodes (37): BeaconAnchor, beaconGeo, collectBeacons(), createBeaconMesh(), LANDMARK_BUILDERS, audioForward, audioRight, compassDir (+29 more)

### Community 27 - ".oxfmtrc.json"
Cohesion: 0.22
Nodes (8): ignorePatterns, printWidth, $schema, semi, singleQuote, tabWidth, trailingComma, useTabs

### Community 28 - ".oxlintrc.json"
Cohesion: 0.22
Nodes (8): categories, correctness, suspicious, ignorePatterns, plugins, rules, react/react-in-jsx-scope, $schema

### Community 29 - "vite.config.ts"
Cohesion: 0.20
Nodes (8): @tailwindcss/vite@4.3.5, vite@8.3.8, vite-plugin-pwa@2.0.0, @vitejs/plugin-react@6.3.0, @tailwindcss/vite, vite, vite-plugin-pwa, @vitejs/plugin-react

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
Cohesion: 0.33
Nodes (5): CloudDrift, cloudDrift(), CloudAssets, CloudPuffInstance, SliceCloudLayer

### Community 35 - ".frame"
Cohesion: 0.14
Nodes (7): resetSceneDynamicLists(), setContactShadowFade(), EngineCallbacks, setBounceLightBiome(), PlacesSelectionInfo, streetLampNightFactor(), sunAltitudeDeg()

### Community 36 - "PlacesOverlay.tsx"
Cohesion: 0.08
Nodes (37): @phosphor-icons/react, GlobeOverlay(), GlobeOverlayProps, EditorialMarkers(), EditorialSources(), MOBILE_WEATHER_ICONS, placeCardCondition(), PlacesOverlay() (+29 more)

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

### Community 41 - "SearchSheet.tsx"
Cohesion: 0.16
Nodes (19): SearchSheet(), SearchSheetProps, LANDMARK_TAGS, BeforeInstallPromptEvent, usePWAInstall(), countLandmarksByTag(), filterLandmarks(), IndexedLandmark (+11 more)

### Community 42 - ".frame"
Cohesion: 0.07
Nodes (10): updateWetSurfaces(), setSpatialListener(), auditLandmarkGeometry(), LandmarkGeometryAudit, LandmarkGeometryAuditOptions, objectLabel(), updateBounceLightMood(), updateRimLight() (+2 more)

### Community 44 - "ref_node_assert"
Cohesion: 0.16
Nodes (7): condenseHistoryText(), splitSentences(), bridgeStayAnchors(), catenaryArchHeight(), StayAnchor, adjacentRouteStop(), VISUAL_FIELDS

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
Cohesion: 0.08
Nodes (54): BESPOKE_INTERIORS, BespokeInteriorContext, buildThemedInterior(), bx(), co(), colonnade(), compactShell(), cy() (+46 more)

### Community 50 - "qualityBenchmark.ts"
Cohesion: 0.08
Nodes (15): GalleryModalProps, BenchmarkConfig, BenchmarkTier, CachedBenchmark, computeFrameStats(), DEFAULT_BENCHMARK_CONFIG, FrameStats, FrameTimeBenchmark (+7 more)

### Community 51 - "DaylightBirdsController"
Cohesion: 0.13
Nodes (13): computeBirdSpawnIntervalSec(), computeFoliageSwayAngle(), computeFoliageWindStrength(), isDaylightForBirds(), BIOME_PALETTES, BirdAgent, BirdPalette, BirdState (+5 more)

### Community 52 - "compare-metrics.mjs"
Cohesion: 0.12
Nodes (12): fakeCtx, rows, after, afterByKey, before, breaches, key(), mean() (+4 more)

### Community 53 - "AmbientAudioController"
Cohesion: 0.13
Nodes (3): AmbientAudioController, SiteProfile, AmbientSiteProfile

### Community 54 - "timePresets.ts"
Cohesion: 0.43
Nodes (5): GOLDEN_HOUR_END, GOLDEN_HOUR_START, TIME_PRESETS, TimePreset, TimePresetKey

### Community 55 - "season.ts"
Cohesion: 0.27
Nodes (11): getSeasonMonth(), isSpeciesBlooming(), monthToSeasonWeights(), normalizeMonth(), PLANT_SPECIES, PlantSpecies, PlantSpeciesInfo, SeasonWeights (+3 more)

### Community 56 - "plinthKit.ts"
Cohesion: 0.06
Nodes (72): boundsFitPlinth(), boundsFitStand(), clamp(), fitBoundsToPlinth(), fitBoundsToStand(), footprintInsidePolygon(), innerStandPolygon(), PlanarBounds (+64 more)

### Community 57 - "WebGPUSceneRenderer"
Cohesion: 0.07
Nodes (5): createSceneRenderer(), WebGPUSceneRenderer, RendererSelection, WebGPUCompat, WebGPUPostFX

### Community 58 - "skyEvents.ts"
Cohesion: 0.21
Nodes (15): dayIndex(), daysInMonth(), entryIntensity(), EVENT_PRIORITY, formatWhen(), getSkyEvent(), getUpcomingSkyEvents(), MONTH_LABELS (+7 more)

### Community 59 - "capture-visual-matrix.mjs"
Cohesion: 0.32
Nodes (7): captureState(), Cdp, main(), parseCli(), sampleEval(), sleep(), stateEval()

### Community 61 - "globeScene.ts"
Cohesion: 0.16
Nodes (24): AFRICA_POLYS, ENCLAVE_POLYS, GLOBE_NEIGHBOR_LABELS, GLOBE_PROVINCES, NEIGHBOR_POLYS, PROVINCE_STYLE, ProvinceGlobeEntry, GEO_AFRICA (+16 more)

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

### Community 69 - "budget.ts"
Cohesion: 0.14
Nodes (10): CREATURE_TIER_CAPS, CREATURE_TIER_LABELS, CreatureBudget, CreatureBudgetStats, CreaturePriority, CreatureReservation, PRIORITY_WEIGHT, TierCaps (+2 more)

### Community 70 - "contact-sheet.ts"
Cohesion: 0.25
Nodes (8): build(), engine, grid, hour, params, stage, status, syncButtons()

### Community 71 - "framePacing.ts"
Cohesion: 0.31
Nodes (8): DEFAULT_QUIET_SECONDS, FramePacingInput, frameThrottleMs(), IDLE_QUIET_MS, IDLE_REDUCED_MS, IDLE_SOFTWARE_MS, stageQuiet(), StageQuietInput

### Community 72 - "material.ts"
Cohesion: 0.18
Nodes (12): CreatureAnimation, createCreatureMaterial(), CREATURE_ANIM_STATES, CREATURE_STATE_VALUE, CREATURE_UNIFORMS, CreatureMaterialOptions, CreatureUniforms, deformation() (+4 more)

### Community 73 - ".constructor"
Cohesion: 0.21
Nodes (10): angularDistance(), createRng(), easeOutBack(), hashString(), mulberry32(), poissonInterval(), ScatterOptions, scatterRing() (+2 more)

### Community 74 - "run-qa-capture.mjs"
Cohesion: 0.17
Nodes (10): puppeteer, startQaServer(), args, explicitBaseUrl, explicitCdp, port, requestedCdp, requestedUrl (+2 more)

### Community 75 - "benchmark-performance.mjs"
Cohesion: 0.16
Nodes (10): idleSeconds, switchCount, { values }, outDir, results, viewports, delta(), loadStats() (+2 more)

### Community 76 - "CreatureField"
Cohesion: 0.13
Nodes (5): angleDelta(), CreatureField, SpeciesId, CreatureAnimState, encodeCreatureState()

### Community 77 - "Sheet.tsx"
Cohesion: 0.11
Nodes (21): react, react-dom, AdaptiveDialog(), AdaptiveDialogProps, SettleModal(), Sheet(), SheetProps, SheetSide (+13 more)

### Community 81 - "createRenderer.ts"
Cohesion: 0.14
Nodes (13): three, createWebGLRendererSelection(), decideRendererBackend(), GPUCapableNavigator, readRendererPreference(), RendererProbe, selectRenderer(), StubWindow (+5 more)

### Community 84 - "postfx.ts"
Cohesion: 0.10
Nodes (15): createDitherPass(), createMiniaturePass(), DitherShader, fallbackDepth, MiniatureBlurShader, MiniatureGradeOptions, MiniatureShader, MiniatureTuning (+7 more)

### Community 85 - "package.json"
Cohesion: 0.07
Nodes (39): dependencies, goeist@0.1.0, motion@14.14.0, n8ao@2.1.0, oxfmt@0.79.0, oxlint@1.94.0, @phosphor-icons/react@2.1.10, react@19.3.1 (+31 more)

### Community 86 - "creaturesLab.ts"
Cohesion: 0.12
Nodes (17): KEY_DAY, KEY_NIGHT, KEY_WARM, labelled(), mountCreaturesLab(), SKY_DAWN, SKY_DAY, SKY_DUSK (+9 more)

### Community 87 - "cloudShape.ts"
Cohesion: 0.36
Nodes (7): cloudOpacity(), LOBES, sampleCloudDensity(), smoothstep(), addDioramaClouds(), getDioramaCloudMat(), getDioramaCloudTexture()

### Community 91 - "createWebGPUCompat"
Cohesion: 0.41
Nodes (12): createWebGPUCompat(), convert(), findAlphaUniform(), findColorUniform(), findIntensityUniform(), tryGroundSheen(), tryHorizonRing(), trySkyMaterial() (+4 more)

### Community 92 - "windowLights.ts"
Cohesion: 0.23
Nodes (11): bake(), FacadeRecord, facades, hash01(), OCCUPANCY_KEYFRAMES, tmpLit, updateWindowLights(), WindowFacade (+3 more)

### Community 93 - "addCraftedRim"
Cohesion: 0.83
Nodes (4): addCraftedRim(), addSquareRim(), getRimMaterial(), paintStandColors()

### Community 95 - ".constructor"
Cohesion: 0.11
Nodes (13): attachEquirect(), buildProbeData(), Equirect, HORIZ_DIRS, installGI(), probeGrid, probeOrigin, probeSize (+5 more)

### Community 96 - "nativeHost.ts"
Cohesion: 0.31
Nodes (6): detectNativeHost(), hasCinematicHost(), isHost(), NativeCinematicHost, nativeHostUrl(), Window

### Community 97 - "webgpuCompat.ts"
Cohesion: 0.25
Nodes (7): ALPHA_UNIFORMS, COLOR_UNIFORMS, INTENSITY_UNIFORMS, TSLModule, UniformLink, UV_MAP_KEYS, WebGPUModule

### Community 98 - "roadRibbon.ts"
Cohesion: 0.47
Nodes (4): catmullRom(), RoadControlPoint, RoadSample, sampleRoadRibbon()

### Community 99 - "n8ao.d.ts"
Cohesion: 0.25
Nodes (4): n8ao, N8AOPass, N8AOPassConfiguration, N8AOQualityMode

### Community 100 - "tide.test.ts"
Cohesion: 0.60
Nodes (4): computeCoastalTideOffset(), TIDE_CENTER_OFFSET, TIDE_HALF_AMPLITUDE, TIDE_WAVE_AMPLITUDE

### Community 101 - "horizonScenery.ts"
Cohesion: 0.47
Nodes (5): BiomeWeights, createHorizonRing(), createHorizonScenery(), HorizonUpdateOptions, weightsForBiome()

### Community 103 - "addSiteMotion"
Cohesion: 0.50
Nodes (4): addSiteMotion(), addWeatherFx(), stream(), normalMapsActive()

### Community 105 - "vehicleLightKit.ts"
Cohesion: 0.16
Nodes (16): getCarHeadlightMat(), getCarPoolMat(), getCarTaillightMat(), createVehicleLightBatch(), ensureLightGeometries(), LightGeometries, markLightMesh(), placeInstance() (+8 more)

## Knowledge Gaps
- **6 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `three` connect `createRenderer.ts` to `landmarksB.ts`, `field.ts`, `lightingRig.ts`, `placesSliceBuilders.ts`, `placesShaders.ts`, `dioramaKit.ts`, `animalKit.ts`, `osmSlice.ts`, `terrainHeight.ts`, `prepareCanvasTexture`, `habitat.ts`, `CitylitEngine.ts`, `placesClouds.ts`, `.frame`, `species.ts`, `placesInteriors.ts`, `DaylightBirdsController`, `compare-metrics.mjs`, `plinthKit.ts`, `WebGPUSceneRenderer`, `globeScene.ts`, `siteAtmosphere.ts`, `material.ts`, `postfx.ts`, `package.json`, `creaturesLab.ts`, `windowLights.ts`, `.constructor`, `webgpuCompat.ts`, `n8ao.d.ts`, `horizonScenery.ts`, `vehicleLightKit.ts`?**
  _High betweenness centrality (0.253) - this node is a cross-community bridge._
- **Should `landmarksB.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.051752354485101126 - nodes in this community are weakly interconnected._
- **Why does `puppeteer` connect `run-qa-capture.mjs` to `playwright`, `benchmark-performance.mjs`, `package.json`?**
  _High betweenness centrality (0.092) - this node is a cross-community bridge._
- **Should `lightingRig.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.08013937282229965 - nodes in this community are weakly interconnected._
- **Why does `CitylitEngine` connect `CitylitEngine` to `landmarksB.ts`, `App.tsx`, `WeatherWidget.tsx`, `animalKit.ts`, `citylit.ts`, `osmSlice.ts`, `viewportFraming.ts`, `LandmarkBiome`, `motion.ts`, `CitylitEngine.ts`, `.frame`, `ScaleRulerModal.tsx`, `siteVisuals.ts`, `.frame`, `qualityBenchmark.ts`, `DaylightBirdsController`, `plinthKit.ts`, `siteAtmosphere.ts`, `contact-sheet.ts`, `framePacing.ts`, `.dispose`, `createRenderer.ts`, `MiniaturePass`, `postfx.ts`, `.constructor`?**
  _High betweenness centrality (0.079) - this node is a cross-community bridge._
- **Should `App.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.06558558558558558 - nodes in this community are weakly interconnected._
- **Should `placesSliceBuilders.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.11764705882352941 - nodes in this community are weakly interconnected._