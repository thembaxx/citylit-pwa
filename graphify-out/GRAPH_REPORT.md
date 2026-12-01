# Graph Report - citylit-pwa  (2026-12-01)

## Corpus Check
- 233 files · ~474,566 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 11 file(s) not represented in the graph (top: .woff2 4, (none) 3, .css 2)

## Summary
- 2399 nodes · 6949 edges · 110 communities (97 shown, 13 thin omitted)
- Extraction: 96% EXTRACTED · 4% INFERRED · 0% AMBIGUOUS · INFERRED: 244 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `93531a5f`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- landmarksB.ts
- .isStudio
- postfx.ts
- LandmarkCard.tsx
- server.js
- App.tsx
- placesSliceBuilders.ts
- placesShaders.ts
- WeatherWidget.tsx
- dioramaKit.ts
- animalKit.ts
- motion.ts
- CitylitEngine
- compilerOptions
- SettingsModal.tsx
- placesScene.ts
- lightingRig.ts
- TopBar.tsx
- viewportFraming.ts
- .updateSpatial
- prepareCanvasTexture
- playwright
- package.json
- habitat.ts
- InfoDrawer.tsx
- Sheet.tsx
- CitylitEngine.ts
- .oxfmtrc.json
- .oxlintrc.json
- vite.config.ts
- albedoAudit.ts
- scripts
- applyDioramaUpgrade
- with
- placesClouds.ts
- three
- PlacesOverlay.tsx
- overrides
- capture-contact-sheets.mjs
- ScaleRulerModal.tsx
- siteVisuals.ts
- .setQualityIndex
- SceneRenderer
- landmarkGeometryAudit.test.ts
- run
- osmService.ts
- measure-idle-pacing.mjs
- species.ts
- placesInteriors.ts
- qualityBenchmark.ts
- daylightBirds.ts
- compare-metrics.mjs
- AmbientAudioController
- plinthKit.ts
- season.ts
- fitMath.ts
- WebGPUSceneRenderer
- skyEvents.ts
- capture-visual-matrix.mjs
- WebGLSceneRenderer
- globeScene.ts
- plinthProfiles.ts
- run
- landmarkSearch.ts
- CreatureTier
- siteAtmosphere.ts
- check-exposure.mjs
- ref_node_assert
- budget.ts
- contact-sheet.ts
- framePacing.ts
- material.ts
- .constructor
- run-qa-capture.mjs
- make-contact-sheet.mjs
- CreatureField
- WebGPUPostFX
- createWebGPUCompat
- webgpuCompat.ts
- three
- getSoftTexture
- markSharedGeo
- .fitHeroCamera
- dependencies
- creaturesLab.ts
- cloudShape.ts
- DaylightBirdsController
- windowLights.ts
- standAudit.ts
- addWildlifeLayer
- nativeHost.ts
- addCraftedRim
- siteVisuals.ts
- .constructor
- globalIllumination.ts
- windParticles.ts
- roadRibbon.ts
- timePresets.ts
- tide.test.ts
- LandmarkBiome
- solarPosition.ts
- addSiteMotion
- oxfmt@0.79.0
- vehicleLightKit.ts
- recharts
- @types/three@0.187.0
- @ui-sdk/react
- boostBuiltVibrancy

## God Nodes (most connected - your core abstractions)
1. `CitylitEngine` - 162 edges
2. `add()` - 112 edges
3. `M()` - 91 edges
4. `C()` - 88 edges
5. `CB()` - 78 edges
6. `MStone()` - 62 edges
7. `App()` - 62 edges
8. `mergeByMaterial()` - 60 edges
9. `R()` - 59 edges
10. `addStreetLampSet()` - 56 edges

## Surprising Connections (you probably didn't know these)
- `CompassProps` --references--> `CitylitEngine`  [EXTRACTED]
  src/components/Compass.tsx → src/three/CitylitEngine.ts
- `LandmarkFilterOptions` --references--> `LandmarkTag`  [EXTRACTED]
  src/lib/landmarkSearch.ts → src/types/citylit.ts
- `ScaleReferenceEntry` --references--> `ScaleReferenceKind`  [EXTRACTED]
  src/three/builders/dioramaKit.ts → src/types/citylit.ts
- `currentTimeBand()` --calls--> `timeBandForHour()`  [EXTRACTED]
  src/three/creatures/env.ts → src/three/creatures/habitat.ts
- `main()` --indirect_call--> `setupEval()`  [INFERRED]
  scripts/capture-visual-matrix.mjs → scripts/capture-contact-sheets.mjs

## Import Cycles
- None detected.

## Communities (110 total, 13 thin omitted)

### Community 0 - "landmarksB.ts"
Cohesion: 0.05
Nodes (238): headingYaw(), leftLaneOffset(), normalizePlanar(), PlanarVector, registerBeacons(), addAnchor(), addBaseScatter(), addBollards() (+230 more)

### Community 1 - ".isStudio"
Cohesion: 0.17
Nodes (3): setContactShadowFade(), streetLampNightFactor(), sunAltitudeDeg()

### Community 2 - "postfx.ts"
Cohesion: 0.11
Nodes (14): createMiniaturePass(), DitherShader, fallbackDepth, MiniatureBlurShader, MiniatureGradeOptions, MiniatureShader, MiniatureTuning, createSceneRenderer() (+6 more)

### Community 3 - "LandmarkCard.tsx"
Cohesion: 0.08
Nodes (33): GalleryDialog(), GalleryModalProps, airQualityInsight(), CAMERA_PRESETS, cardContentVariants, CARDINALS, cardItemVariants, getCategoryMeta() (+25 more)

### Community 4 - "server.js"
Cohesion: 0.20
Nodes (6): express@5.3.0, express, app, __dirname, distDir, __filename

### Community 5 - "App.tsx"
Cohesion: 0.08
Nodes (39): App(), INITIAL_GLOBE, INITIAL_ROUTE_ID, PassportModal, readInitialLandmarkIndex(), readSettings(), readStoredEggs(), readStoredNotes() (+31 more)

### Community 6 - "placesSliceBuilders.ts"
Cohesion: 0.09
Nodes (42): computeTerrainContactLift(), createTerrainHeightSampler(), createTriangulatedTerrainSampler(), TerrainGridSamplerOptions, TerrainSurfaceNormal, TriangulatedTerrainSampler, treeMaterial(), BESPOKE_INTERIORS (+34 more)

### Community 7 - "placesShaders.ts"
Cohesion: 0.13
Nodes (22): bindVolumetricFogUniforms(), createStrataTerrainMaterial(), patchPlacesVolumetricFog(), PlacesSliceEmitterSpec, WaterConfluenceSpec, WaterTideSpec, CLOUD_FRAGMENT, CLOUD_VERTEX (+14 more)

### Community 8 - "WeatherWidget.tsx"
Cohesion: 0.07
Nodes (46): HourlyForecast(), HourlyForecastProps, WeatherIcon(), pad2(), PRESET_ICONS, PresetKey, SKY_EVENT_ICON, TIME_PRESETS (+38 more)

### Community 9 - "dioramaKit.ts"
Cohesion: 0.05
Nodes (39): accentFor(), AnchorKind, CorniceBandSpec, DioramaFx, DoorSurroundSpec, FacadeWindowSpec, FALLBACK_PROFILE, getLampBulbMat() (+31 more)

### Community 10 - "animalKit.ts"
Cohesion: 0.07
Nodes (41): IDLES, KINDS, SEASONS, WILDLIFE, WildlifeSpot, advanceAnimalTime(), AnimalIdle, AnimalKind (+33 more)

### Community 11 - "motion.ts"
Cohesion: 0.09
Nodes (25): motion, CARDINAL_TARGETS, CARDINALS_8, Compass(), CompassProps, formatBearing(), TICKS, AnimatedNumberProps (+17 more)

### Community 12 - "CitylitEngine"
Cohesion: 0.05
Nodes (3): SwayItem, WetMaterialEntry, CitylitEngine

### Community 13 - "compilerOptions"
Cohesion: 0.11
Nodes (18): compilerOptions, allowImportingTsExtensions, isolatedModules, jsx, lib, module, moduleDetection, moduleResolution (+10 more)

### Community 14 - "SettingsModal.tsx"
Cohesion: 0.07
Nodes (38): ambientAudio, AnimalAudioEvent, BIOME_HAPTIC_PATTERNS, FilterBand, REGION_HAPTIC_ACCENTS, SpatialEmitter, SpatialListener, UI_CUE_CATEGORY (+30 more)

### Community 15 - "placesScene.ts"
Cohesion: 0.10
Nodes (32): HIGHLIGHT_COLORS, LocalPoint, OsmArea, OsmBuilding, OsmPlaceData, StreetLampSpec, centroid(), clamp() (+24 more)

### Community 16 - "lightingRig.ts"
Cohesion: 0.07
Nodes (39): clamp01(), LiveWeatherVisual, liveWeatherVisual(), AUTO_EXPOSURE_ADAPT_RATE, BIOME_BOUNCE_COLORS, bounceDayTmp, bounceMixTmp, bounceNightTmp (+31 more)

### Community 17 - "TopBar.tsx"
Cohesion: 0.15
Nodes (19): AudioVisualizerBarProps, DARK_PALETTE, LIGHT_PALETTE, IconButton(), IconButtonProps, TopBar(), TopBarProps, swapTransition (+11 more)

### Community 18 - "viewportFraming.ts"
Cohesion: 0.14
Nodes (23): clampShift(), EMPTY_INSETS, FramingPlan, freeFitFactor(), freeRect(), isCompactViewport(), LayoutMode, layoutModeFor() (+15 more)

### Community 19 - ".updateSpatial"
Cohesion: 0.27
Nodes (4): clamp01(), equalPower(), smoothBell(), smoothstep()

### Community 20 - "prepareCanvasTexture"
Cohesion: 0.09
Nodes (41): applyDissolveToShader(), cascadeize(), flagWindy(), getBrushedNormalTexture(), getBrushedRoughnessTexture(), getCanvasBumpTexture(), getCanvasNormalTexture(), getOrCreateCanvas() (+33 more)

### Community 21 - "playwright"
Cohesion: 0.08
Nodes (21): playwright, errors, errors, names, errors, failed, report, sites (+13 more)

### Community 22 - "package.json"
Cohesion: 0.12
Nodes (15): tailwindcss@4.3.5, @types/node@^24.0.0, @types/react-dom@19.3.0, typescript@7.0.2, workbox-window@7.4.1, description, name, private (+7 more)

### Community 23 - "habitat.ts"
Cohesion: 0.19
Nodes (19): DAY, tierDensity(), clampHour(), HabitatConditions, habitatForSpecies(), HABITATS, habitatSeasonForMonth(), matchesList() (+11 more)

### Community 24 - "InfoDrawer.tsx"
Cohesion: 0.07
Nodes (42): react, formatCoords(), INFO_TABS, InfoDrawer(), InfoDrawerProps, InfoDrawerTab, CATEGORY_COLORS, PASSPORT_TABS (+34 more)

### Community 25 - "Sheet.tsx"
Cohesion: 0.12
Nodes (19): react-dom, Sheet(), SheetProps, SheetSide, useFocusTrap(), shouldDismiss(), Z, clearSafeArea() (+11 more)

### Community 26 - "CitylitEngine.ts"
Cohesion: 0.06
Nodes (35): BeaconAnchor, beaconGeo, collectBeacons(), createBeaconMesh(), LANDMARK_BUILDERS, glowMaterials, resetSceneDynamicLists(), updateWetSurfaces() (+27 more)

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
Cohesion: 0.13
Nodes (15): scripts, build, dev, format, format:check, lint, preview, qa:capture (+7 more)

### Community 32 - "applyDioramaUpgrade"
Cohesion: 0.16
Nodes (20): addCreatureLife(), addEdgeWaterfall(), addScaleReference(), addSoaringBirds(), addSquareWaterPlate(), applyDioramaUpgrade(), buildSpatialSources(), finalizeLandmarkGroup() (+12 more)

### Community 33 - "with"
Cohesion: 0.11
Nodes (17): jobs, verify, name, on, pull_request, push, branches, name (+9 more)

### Community 34 - "placesClouds.ts"
Cohesion: 0.26
Nodes (8): CloudDrift, cloudDrift(), CloudAssets, CloudPuffInstance, createCloudPuffMesh(), createSliceCloudLayer(), SliceCloudLayer, WU

### Community 35 - "three"
Cohesion: 0.12
Nodes (13): createWebGLRendererSelection(), decideRendererBackend(), GPUCapableNavigator, readRendererPreference(), RendererProbe, selectRenderer(), StubWindow, wantsMsaa() (+5 more)

### Community 36 - "PlacesOverlay.tsx"
Cohesion: 0.07
Nodes (46): @phosphor-icons/react, GlobeOverlayProps, EditorialMarkers(), EditorialSources(), MOBILE_WEATHER_ICONS, placeCardCondition(), PlacesOverlay(), PlacesOverlayProps (+38 more)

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
Cohesion: 0.22
Nodes (10): BIOME_FALLBACK, normalizeRuleKey(), REGIONAL_PALETTES, RegionalPalette, RegionalPaletteKey, resolveRegionalPalette(), rule(), SITE_RULES (+2 more)

### Community 41 - ".setQualityIndex"
Cohesion: 0.12
Nodes (3): MiniaturePass, configureTextureQuality(), QualitySetting

### Community 44 - "landmarkGeometryAudit.test.ts"
Cohesion: 0.22
Nodes (8): PILOT_PLINTH_SPECS, standPolygonFor(), auditLandmarkGeometry(), LandmarkGeometryAudit, LandmarkGeometryAuditOptions, objectLabel(), material, canvas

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
Nodes (50): buildThemedInterior(), bx(), co(), colonnade(), compactShell(), cy(), emptyMats(), fBench() (+42 more)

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
Cohesion: 0.14
Nodes (3): AmbientAudioController, SiteProfile, AmbientSiteProfile

### Community 54 - "plinthKit.ts"
Cohesion: 0.18
Nodes (19): formatDmsCoords(), getPlinthOutlinePoints, mapDomainToPlinth, PlinthSiteSpec, UndergroundStoryKind, getStandOutlinePoints(), TerrainNormal, terrainNormalFromTangents() (+11 more)

### Community 55 - "season.ts"
Cohesion: 0.27
Nodes (11): getSeasonMonth(), isSpeciesBlooming(), monthToSeasonWeights(), normalizeMonth(), PLANT_SPECIES, PlantSpecies, PlantSpeciesInfo, SeasonWeights (+3 more)

### Community 56 - "fitMath.ts"
Cohesion: 0.14
Nodes (29): boundsFitPlinth(), boundsFitStand(), fitBoundsToPlinth(), fitBoundsToStand(), footprintInsidePolygon(), innerStandPolygon(), PlanarBounds, PLINTH_FRAME_WIDTH (+21 more)

### Community 58 - "skyEvents.ts"
Cohesion: 0.21
Nodes (15): dayIndex(), daysInMonth(), entryIntensity(), EVENT_PRIORITY, formatWhen(), getSkyEvent(), getUpcomingSkyEvents(), MONTH_LABELS (+7 more)

### Community 59 - "capture-visual-matrix.mjs"
Cohesion: 0.32
Nodes (7): captureState(), Cdp, main(), parseCli(), sampleEval(), sleep(), stateEval()

### Community 61 - "globeScene.ts"
Cohesion: 0.15
Nodes (25): three, AFRICA_POLYS, ENCLAVE_POLYS, GLOBE_NEIGHBOR_LABELS, GLOBE_PROVINCES, NEIGHBOR_POLYS, PROVINCE_STYLE, ProvinceGlobeEntry (+17 more)

### Community 62 - "plinthProfiles.ts"
Cohesion: 0.30
Nodes (13): clamp(), bouldersGroundHeight(), fbm2(), getPilotGroundHeightFn(), hash2(), krugerGroundHeight(), noise2(), orlandoGroundHeight() (+5 more)

### Community 63 - "run"
Cohesion: 0.32
Nodes (5): CDP, clickAria(), listTargets(), run(), sleep()

### Community 64 - "landmarkSearch.ts"
Cohesion: 0.29
Nodes (9): countLandmarksByTag(), filterLandmarks(), IndexedLandmark, LandmarkFilterOptions, matchesBaseCriteria(), ParsedSearch, parseSearch(), TIME_PHRASES (+1 more)

### Community 65 - "CreatureTier"
Cohesion: 0.12
Nodes (10): CreatureTier, CreatureEffectsStats, DEFAULT_DUST_COLOR, DEFAULT_RIPPLE_COLOR, DEFAULT_SPLASH_COLOR, POOL_CAPS, CreatureEnvSnapshot, CreatureLayer (+2 more)

### Community 66 - "siteAtmosphere.ts"
Cohesion: 0.19
Nodes (13): AtmosphereEffect, AtmosphereLayer, AtmosphereProfile, AtmosphereSceneController, AtmosphereUpdateOptions, BIOME_EFFECTS, createAtmosphereScene(), effectOpacity() (+5 more)

### Community 67 - "check-exposure.mjs"
Cohesion: 0.22
Nodes (8): dir, evaluate(), files, pending, send(), target, { values, positionals }, ws

### Community 68 - "ref_node_assert"
Cohesion: 0.16
Nodes (7): condenseHistoryText(), splitSentences(), bridgeStayAnchors(), catenaryArchHeight(), StayAnchor, adjacentRouteStop(), VISUAL_FIELDS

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

### Community 78 - "createWebGPUCompat"
Cohesion: 0.41
Nodes (12): createWebGPUCompat(), convert(), findAlphaUniform(), findColorUniform(), findIntensityUniform(), tryGroundSheen(), tryHorizonRing(), trySkyMaterial() (+4 more)

### Community 80 - "webgpuCompat.ts"
Cohesion: 0.25
Nodes (7): ALPHA_UNIFORMS, COLOR_UNIFORMS, INTENSITY_UNIFORMS, TSLModule, UniformLink, UV_MAP_KEYS, WebGPUModule

### Community 81 - "three"
Cohesion: 0.25
Nodes (4): n8ao, N8AOPass, N8AOPassConfiguration, N8AOQualityMode

### Community 82 - "getSoftTexture"
Cohesion: 0.36
Nodes (7): BiomeWeights, createHorizonRing(), createHorizonScenery(), HorizonSceneryController, HorizonUpdateOptions, weightsForBiome(), getSoftTexture()

### Community 83 - "markSharedGeo"
Cohesion: 0.18
Nodes (11): addLampWaterReflections(), addWetRoadStreaks(), getLampBulbGeo(), getLampConeGeo(), getLampHaloGeo(), getLampHardwareGeo(), getLampPoolGeo(), getLampReflectionGeo() (+3 more)

### Community 85 - "dependencies"
Cohesion: 0.12
Nodes (16): dependencies, goeist@0.1.0, motion@14.14.0, n8ao@2.1.0, oxlint@1.94.0, @phosphor-icons/react@2.1.10, react@19.3.1, react-dom@19.3.1 (+8 more)

### Community 86 - "creaturesLab.ts"
Cohesion: 0.09
Nodes (22): KEY_DAY, KEY_NIGHT, KEY_WARM, labelled(), mountCreaturesLab(), SKY_DAWN, SKY_DAY, SKY_DUSK (+14 more)

### Community 87 - "cloudShape.ts"
Cohesion: 0.36
Nodes (7): cloudOpacity(), LOBES, sampleCloudDensity(), smoothstep(), addDioramaClouds(), getDioramaCloudMat(), getDioramaCloudTexture()

### Community 88 - "DaylightBirdsController"
Cohesion: 0.29
Nodes (3): DaylightBirdsController, paletteKeyForBiome(), tagBirdPart()

### Community 89 - "windowLights.ts"
Cohesion: 0.23
Nodes (11): bake(), FacadeRecord, facades, hash01(), OCCUPANCY_KEYFRAMES, tmpLit, updateWindowLights(), WindowFacade (+3 more)

### Community 90 - "standAudit.ts"
Cohesion: 0.25
Nodes (7): standPolygonOverflow(), auditStandContainment(), isStandGeometry(), labelFor(), StandAudit, StandAuditOptions, StandOverflow

### Community 91 - "addWildlifeLayer"
Cohesion: 0.67
Nodes (3): getAnimalSeasonMonth(), addWildlifeLayer(), appendLayerTargets()

### Community 92 - "nativeHost.ts"
Cohesion: 0.31
Nodes (6): detectNativeHost(), hasCinematicHost(), isHost(), NativeCinematicHost, nativeHostUrl(), Window

### Community 93 - "addCraftedRim"
Cohesion: 0.36
Nodes (8): addCraftedRim(), addRimEdgeContinuity(), addSquareRim(), getRimMaterial(), getRimPalette(), paintRadial(), paintStrata(), rimEdgeColor()

### Community 94 - "siteVisuals.ts"
Cohesion: 0.24
Nodes (10): blendHex(), DEFAULT_BY_BIOME, getSiteVisualProfile(), normalizeSiteVisualKey(), REGIONAL_BLEND_WEIGHTS, RegionalColourField, SITE_VISUALS_MAP, SitePointLightSpec (+2 more)

### Community 96 - "globalIllumination.ts"
Cohesion: 0.24
Nodes (9): attachEquirect(), buildProbeData(), Equirect, HORIZ_DIRS, installGI(), probeGrid, probeOrigin, probeSize (+1 more)

### Community 97 - "windParticles.ts"
Cohesion: 0.31
Nodes (8): GlobeController, BIOME_PALETTES, createLeafWispTexture(), createWindParticles(), seeded(), WindParticlesController, WindParticlesUpdateOptions, QualityIndex

### Community 98 - "roadRibbon.ts"
Cohesion: 0.38
Nodes (5): catmullRom(), RoadControlPoint, RoadSample, sampleRoadRibbon(), addRoadRibbon()

### Community 99 - "timePresets.ts"
Cohesion: 0.43
Nodes (5): GOLDEN_HOUR_END, GOLDEN_HOUR_START, TIME_PRESETS, TimePreset, TimePresetKey

### Community 100 - "tide.test.ts"
Cohesion: 0.60
Nodes (4): computeCoastalTideOffset(), TIDE_CENTER_OFFSET, TIDE_HALF_AMPLITUDE, TIDE_WAVE_AMPLITUDE

### Community 101 - "LandmarkBiome"
Cohesion: 0.50
Nodes (3): extractRegionName(), AtmosphereSite, LandmarkBiome

### Community 102 - "solarPosition.ts"
Cohesion: 0.70
Nodes (3): MID_MONTH_DAY, solarDeclination(), southernSunDirection()

### Community 103 - "addSiteMotion"
Cohesion: 0.50
Nodes (4): addSiteMotion(), addWeatherFx(), stream(), normalMapsActive()

### Community 105 - "vehicleLightKit.ts"
Cohesion: 0.16
Nodes (16): getCarHeadlightMat(), getCarPoolMat(), getCarTaillightMat(), createVehicleLightBatch(), ensureLightGeometries(), LightGeometries, markLightMesh(), placeInstance() (+8 more)

## Knowledge Gaps
- **13 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `three` connect `globeScene.ts` to `landmarksB.ts`, `postfx.ts`, `placesSliceBuilders.ts`, `placesShaders.ts`, `dioramaKit.ts`, `animalKit.ts`, `placesScene.ts`, `lightingRig.ts`, `prepareCanvasTexture`, `package.json`, `habitat.ts`, `CitylitEngine.ts`, `placesClouds.ts`, `three`, `landmarkGeometryAudit.test.ts`, `species.ts`, `placesInteriors.ts`, `daylightBirds.ts`, `compare-metrics.mjs`, `plinthKit.ts`, `CreatureTier`, `siteAtmosphere.ts`, `material.ts`, `CreatureField`, `webgpuCompat.ts`, `three`, `getSoftTexture`, `dependencies`, `creaturesLab.ts`, `windowLights.ts`, `standAudit.ts`, `globalIllumination.ts`, `windParticles.ts`, `vehicleLightKit.ts`?**
  _High betweenness centrality (0.234) - this node is a cross-community bridge._
- **Should `landmarksB.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.054189480670316904 - nodes in this community are weakly interconnected._
- **Why does `CitylitEngine` connect `CitylitEngine` to `.isStudio`, `postfx.ts`, `LandmarkCard.tsx`, `App.tsx`, `WeatherWidget.tsx`, `animalKit.ts`, `motion.ts`, `SettingsModal.tsx`, `placesScene.ts`, `CitylitEngine.ts`, `three`, `ScaleRulerModal.tsx`, `.setQualityIndex`, `SceneRenderer`, `qualityBenchmark.ts`, `fitMath.ts`, `siteAtmosphere.ts`, `contact-sheet.ts`, `framePacing.ts`, `getSoftTexture`, `.fitHeroCamera`, `DaylightBirdsController`, `standAudit.ts`, `siteVisuals.ts`, `.constructor`, `windParticles.ts`?**
  _High betweenness centrality (0.108) - this node is a cross-community bridge._
- **Should `postfx.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.11428571428571428 - nodes in this community are weakly interconnected._
- **Why does `puppeteer` connect `run-qa-capture.mjs` to `package.json`?**
  _High betweenness centrality (0.052) - this node is a cross-community bridge._
- **Should `LandmarkCard.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.07549361207897794 - nodes in this community are weakly interconnected._
- **Should `App.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.08392156862745098 - nodes in this community are weakly interconnected._