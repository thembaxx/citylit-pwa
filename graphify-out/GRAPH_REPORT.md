# Graph Report - citylit-pwa  (2026-11-30)

## Corpus Check
- 234 files · ~474,425 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 11 file(s) not represented in the graph (top: .woff2 4, (none) 3, .css 2)

## Summary
- 2410 nodes · 6971 edges · 98 communities (94 shown, 4 thin omitted)
- Extraction: 96% EXTRACTED · 4% INFERRED · 0% AMBIGUOUS · INFERRED: 244 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `f8c07d52`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- landmarksB.ts
- placesScene.ts
- primitives.ts
- LandmarkCard.tsx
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
- SettingsModal.tsx
- osmSlice.ts
- lightingRig.ts
- TopBar.tsx
- viewportFraming.ts
- ref_node_assert
- prepareCanvasTexture
- playwright
- package.json
- habitat.ts
- ScaleRulerModal.tsx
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
- memory.js
- siteVisuals.ts
- SceneRenderer
- landmarkGeometryAudit.test.ts
- run
- osmService.ts
- measure-idle-pacing.mjs
- species.ts
- placesInteriors.ts
- qualityBenchmark.ts
- DaylightBirdsController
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
- PassportModal.tsx
- CreatureTier
- siteAtmosphere.ts
- check-exposure.mjs
- standFootprint.ts
- budget.ts
- contact-sheet.ts
- framePacing.ts
- material.ts
- .constructor
- run-qa-capture.mjs
- make-contact-sheet.mjs
- CreatureField
- windowLights.ts
- createWebGPUCompat
- MiniaturePass
- weatherScene.ts
- three
- tide.test.ts
- markSharedGeo
- textureCache.ts
- timePresets.ts
- creaturesLab.ts
- cloudShape.ts
- createWeatherScene
- solarPosition.ts
- getSeasonMonth
- addWildlifeLayer
- nativeHost.ts
- addCraftedRim
- terrainHeight.ts
- .constructor
- addSiteMotion
- vehicleLightKit.ts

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
- `memoryApiPlugin()` --calls--> `createMemoryMiddleware()`  [EXTRACTED]
  vite.config.ts → server/memory.js
- `AtmosphereSite` --references--> `LandmarkBiome`  [EXTRACTED]
  src/three/siteAtmosphere.ts → src/types/citylit.ts
- `CreatureEnvSnapshot` --references--> `CreatureTier`  [EXTRACTED]
  src/three/creatures/env.ts → src/three/creatures/budget.ts
- `currentTimeBand()` --calls--> `timeBandForHour()`  [EXTRACTED]
  src/three/creatures/env.ts → src/three/creatures/habitat.ts
- `main()` --indirect_call--> `setupEval()`  [INFERRED]
  scripts/capture-visual-matrix.mjs → scripts/capture-contact-sheets.mjs

## Import Cycles
- None detected.

## Communities (98 total, 4 thin omitted)

### Community 0 - "landmarksB.ts"
Cohesion: 0.08
Nodes (182): headingYaw(), leftLaneOffset(), normalizePlanar(), PlanarVector, registerBeacons(), addAnchor(), addBaseScatter(), addBollards() (+174 more)

### Community 1 - "placesScene.ts"
Cohesion: 0.20
Nodes (12): OsmPlaceData, createPlacesScene(), ExplorerInfo, HERO_CAM, HERO_TARGET, PlacesController, createPlacesShaderEnv(), createPlacesVolumetricFogLayer() (+4 more)

### Community 2 - "primitives.ts"
Cohesion: 0.04
Nodes (55): archGeo(), buildTreeGeometry(), buildTreeLodGeometry(), cableDir, cableEnd, cableMid, cableStart, cableUp (+47 more)

### Community 3 - "LandmarkCard.tsx"
Cohesion: 0.09
Nodes (29): GalleryDialog(), GalleryModal(), GalleryModalProps, airQualityInsight(), CAMERA_PRESETS, cardContentVariants, CARDINALS, cardItemVariants (+21 more)

### Community 4 - "server.js"
Cohesion: 0.20
Nodes (6): express@5.3.0, express, app, __dirname, distDir, __filename

### Community 5 - "App.tsx"
Cohesion: 0.07
Nodes (45): App(), INITIAL_GLOBE, INITIAL_ROUTE_ID, readInitialLandmarkIndex(), readSettings(), readStoredEggs(), readStoredNotes(), readStoredSavedPlaces() (+37 more)

### Community 6 - "placesSliceBuilders.ts"
Cohesion: 0.09
Nodes (39): catmullRom(), RoadControlPoint, RoadSample, sampleRoadRibbon(), BespokeInteriorContext, BespokeInteriorKind, createCutawayWaterTopMaterial(), createCutawayWaterWallMaterial() (+31 more)

### Community 7 - "placesShaders.ts"
Cohesion: 0.14
Nodes (20): bindVolumetricFogUniforms(), createStrataTerrainMaterial(), patchPlacesVolumetricFog(), PlacesSliceEmitterSpec, WaterConfluenceSpec, WaterTideSpec, CLOUD_FRAGMENT, CLOUD_VERTEX (+12 more)

### Community 8 - "WeatherWidget.tsx"
Cohesion: 0.07
Nodes (50): HourlyForecast(), HourlyForecastProps, AnimatedNumber(), PillNavigation(), WeatherIcon(), pad2(), PRESET_ICONS, PresetKey (+42 more)

### Community 9 - "dioramaKit.ts"
Cohesion: 0.05
Nodes (38): STAND_BLOCK_HALF, accentFor(), AnchorKind, CorniceBandSpec, DioramaFx, DoorSurroundSpec, FacadeWindowSpec, FALLBACK_PROFILE (+30 more)

### Community 10 - "animalKit.ts"
Cohesion: 0.07
Nodes (40): IDLES, KINDS, SEASONS, WILDLIFE, WildlifeSpot, advanceAnimalTime(), AnimalIdle, AnimalKind (+32 more)

### Community 11 - "InfoDrawer.tsx"
Cohesion: 0.11
Nodes (25): formatCoords(), INFO_TABS, InfoDrawer(), InfoDrawerProps, InfoDrawerTab, LANDMARK_DETAILS, LandmarkDetail, revealItem (+17 more)

### Community 12 - "CitylitEngine"
Cohesion: 0.05
Nodes (6): CompassProps, setContactShadowFade(), SwayItem, WetMaterialEntry, CitylitEngine, fitDioramaShadowBounds()

### Community 13 - "compilerOptions"
Cohesion: 0.11
Nodes (18): compilerOptions, allowImportingTsExtensions, isolatedModules, jsx, lib, module, moduleDetection, moduleResolution (+10 more)

### Community 14 - "SettingsModal.tsx"
Cohesion: 0.07
Nodes (34): ambientAudio, AnimalAudioEvent, BIOME_HAPTIC_PATTERNS, FilterBand, REGION_HAPTIC_ACCENTS, SpatialEmitter, SpatialListener, UI_CUE_CATEGORY (+26 more)

### Community 15 - "osmSlice.ts"
Cohesion: 0.23
Nodes (14): StreetLampSpec, centroid(), clamp(), createOsmSlice(), createRibbon(), OsmSliceResult, pointOnRoad(), polygonShape() (+6 more)

### Community 16 - "lightingRig.ts"
Cohesion: 0.12
Nodes (16): AUTO_EXPOSURE_ADAPT_RATE, BIOME_BOUNCE_COLORS, bounceDayTmp, bounceMixTmp, bounceNightTmp, DIORAMA_SHADOW_EXTENT, GOD_RAY_STRENGTH, GOD_RAYS_ENABLED (+8 more)

### Community 17 - "TopBar.tsx"
Cohesion: 0.07
Nodes (36): AudioVisualizerBar(), AudioVisualizerBarProps, DARK_PALETTE, LIGHT_PALETTE, CARDINAL_TARGETS, CARDINALS_8, Compass(), formatBearing() (+28 more)

### Community 18 - "viewportFraming.ts"
Cohesion: 0.10
Nodes (24): clampShift(), EMPTY_INSETS, FramingPlan, freeFitFactor(), freeRect(), isCompactViewport(), LayoutMode, layoutModeFor() (+16 more)

### Community 19 - "ref_node_assert"
Cohesion: 0.15
Nodes (9): vite, condenseHistoryText(), splitSentences(), bridgeStayAnchors(), catenaryArchHeight(), StayAnchor, adjacentRouteStop(), VISUAL_FIELDS (+1 more)

### Community 20 - "prepareCanvasTexture"
Cohesion: 0.15
Nodes (29): getRoofDirtMap(), getBrushedNormalTexture(), getBrushedRoughnessTexture(), getCanvasBumpTexture(), getCanvasNormalTexture(), getOrCreateCanvas(), getPlasterBumpTexture(), getPlasterNormalTexture() (+21 more)

### Community 21 - "playwright"
Cohesion: 0.08
Nodes (21): playwright, errors, errors, names, errors, failed, report, sites (+13 more)

### Community 22 - "package.json"
Cohesion: 0.06
Nodes (42): dependencies, goeist@0.1.0, motion@14.14.0, n8ao@2.1.0, oxfmt@0.79.0, oxlint@1.94.0, pastdotdev@^0.0.1, @phosphor-icons/react@2.1.10 (+34 more)

### Community 23 - "habitat.ts"
Cohesion: 0.18
Nodes (21): DAY, tierDensity(), clampHour(), HabitatConditions, HabitatEntry, habitatForSpecies(), HABITATS, habitatSeasonForMonth() (+13 more)

### Community 24 - "ScaleRulerModal.tsx"
Cohesion: 0.07
Nodes (40): motion, react, react-dom, GlobeOverlay(), GlobeOverlayProps, PostcardModal(), SKY_PRESETS, barWidth() (+32 more)

### Community 25 - "Sheet.tsx"
Cohesion: 0.15
Nodes (18): Sheet(), SheetProps, SheetSide, useFocusTrap(), shouldDismiss(), Z, clearSafeArea(), EMPTY (+10 more)

### Community 26 - "CitylitEngine.ts"
Cohesion: 0.05
Nodes (52): BeaconAnchor, beaconGeo, collectBeacons(), createBeaconMesh(), LANDMARK_BUILDERS, glowMaterials, resetSceneDynamicLists(), swayItems (+44 more)

### Community 27 - ".oxfmtrc.json"
Cohesion: 0.22
Nodes (8): ignorePatterns, printWidth, $schema, semi, singleQuote, tabWidth, trailingComma, useTabs

### Community 28 - ".oxlintrc.json"
Cohesion: 0.22
Nodes (8): categories, correctness, suspicious, ignorePatterns, plugins, rules, react/react-in-jsx-scope, $schema

### Community 29 - "vite.config.ts"
Cohesion: 0.22
Nodes (7): @tailwindcss/vite@4.3.5, vite-plugin-pwa@2.0.0, @vitejs/plugin-react@6.3.0, @tailwindcss/vite, vite-plugin-pwa, @vitejs/plugin-react, memoryApiPlugin()

### Community 30 - "albedoAudit.ts"
Cohesion: 0.18
Nodes (23): ALBEDO_CONTRACT, AlbedoAudit, AlbedoBand, auditAlbedo(), auditHeroLuminance(), clamp(), conditionSurfaceHex(), DEFAULT_SATURATION_REDUCTION (+15 more)

### Community 31 - "scripts"
Cohesion: 0.13
Nodes (15): scripts, build, dev, format, format:check, lint, preview, qa:capture (+7 more)

### Community 32 - "applyDioramaUpgrade"
Cohesion: 0.16
Nodes (19): addCreatureLife(), addEdgeWaterfall(), addScaleReference(), addSoaringBirds(), addSquareWaterPlate(), applyDioramaUpgrade(), buildSpatialSources(), finalizeLandmarkGroup() (+11 more)

### Community 33 - "with"
Cohesion: 0.11
Nodes (17): jobs, verify, name, on, pull_request, push, branches, name (+9 more)

### Community 34 - "placesClouds.ts"
Cohesion: 0.24
Nodes (9): CloudDrift, cloudDrift(), CloudAssets, CloudPuffInstance, createCloudPuffMesh(), createSliceCloudLayer(), SliceCloudLayer, getSoftTexture() (+1 more)

### Community 35 - "three"
Cohesion: 0.07
Nodes (29): three, createDitherPass(), createMiniaturePass(), DitherShader, fallbackDepth, MiniatureBlurShader, MiniatureGradeOptions, MiniatureShader (+21 more)

### Community 36 - "PlacesOverlay.tsx"
Cohesion: 0.11
Nodes (27): @phosphor-icons/react, EditorialMarkers(), EditorialSources(), MOBILE_WEATHER_ICONS, placeCardCondition(), PlacesOverlay(), PlacesOverlayProps, QUICK_TIMES (+19 more)

### Community 37 - "overrides"
Cohesion: 0.33
Nodes (5): allowBuilds, puppeteer, overrides, three, workbox-build>glob

### Community 38 - "capture-contact-sheets.mjs"
Cohesion: 0.17
Nodes (16): acquirePageTarget(), BASELINE_PATH, captureHour(), CdpSession, checkPerfGuardrails(), HOUR_KEYS, main(), pad() (+8 more)

### Community 39 - "memory.js"
Cohesion: 0.36
Nodes (11): createMemoryMiddleware(), getClient(), HttpError, isTimestamp(), optionalEnum(), optionalInt(), optionalString(), pick() (+3 more)

### Community 40 - "siteVisuals.ts"
Cohesion: 0.12
Nodes (20): BIOME_FALLBACK, normalizeRuleKey(), REGIONAL_PALETTES, RegionalPalette, RegionalPaletteKey, resolveRegionalPalette(), rule(), SITE_RULES (+12 more)

### Community 42 - "SceneRenderer"
Cohesion: 0.08
Nodes (11): updateWetSurfaces(), setSpatialListener(), publishCreatureEnvironment(), auditLandmarkGeometry(), LandmarkGeometryAudit, LandmarkGeometryAuditOptions, objectLabel(), updateBounceLightMood() (+3 more)

### Community 44 - "landmarkGeometryAudit.test.ts"
Cohesion: 0.17
Nodes (9): PILOT_PLINTH_SPECS, material, canvas, auditStandContainment(), isStandGeometry(), labelFor(), StandAudit, StandAuditOptions (+1 more)

### Community 45 - "run"
Cohesion: 0.38
Nodes (5): CDP, i0(), listTargets(), run(), sleep()

### Community 46 - "osmService.ts"
Cohesion: 0.14
Nodes (17): cacheKey(), fallbackPatch(), GEO_CACHE, loadElevation(), loadOsmPlace(), LocalPoint, MEMORY_CACHE, OsmArea (+9 more)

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
Cohesion: 0.10
Nodes (8): AmbientAudioController, clamp01(), equalPower(), extractRegionName(), smoothBell(), smoothstep(), SiteProfile, AmbientSiteProfile

### Community 54 - "plinthKit.ts"
Cohesion: 0.17
Nodes (18): formatDmsCoords(), getPlinthOutlinePoints, mapDomainToPlinth, TerrainNormal, terrainNormalFromTangents(), TerrainTangent, buildNameplateMesh(), buildPilotPlinth() (+10 more)

### Community 55 - "season.ts"
Cohesion: 0.42
Nodes (7): isSpeciesBlooming(), monthToSeasonWeights(), normalizeMonth(), PLANT_SPECIES, PlantSpecies, PlantSpeciesInfo, setSeasonMonth()

### Community 56 - "fitMath.ts"
Cohesion: 0.23
Nodes (16): boundsFitPlinth(), boundsFitStand(), fitBoundsToPlinth(), fitBoundsToStand(), footprintInsidePolygon(), innerStandPolygon(), PlanarBounds, PLINTH_FRAME_WIDTH (+8 more)

### Community 57 - "WebGPUSceneRenderer"
Cohesion: 0.07
Nodes (4): WebGPUSceneRenderer, WebGPUCompat, makeUniforms(), WebGPUPostFX

### Community 58 - "skyEvents.ts"
Cohesion: 0.21
Nodes (15): dayIndex(), daysInMonth(), entryIntensity(), EVENT_PRIORITY, formatWhen(), getSkyEvent(), getUpcomingSkyEvents(), MONTH_LABELS (+7 more)

### Community 59 - "capture-visual-matrix.mjs"
Cohesion: 0.32
Nodes (7): captureState(), Cdp, main(), parseCli(), sampleEval(), sleep(), stateEval()

### Community 61 - "globeScene.ts"
Cohesion: 0.16
Nodes (24): AFRICA_POLYS, ENCLAVE_POLYS, GLOBE_NEIGHBOR_LABELS, GLOBE_PROVINCES, NEIGHBOR_POLYS, PROVINCE_STYLE, ProvinceGlobeEntry, GEO_AFRICA (+16 more)

### Community 62 - "plinthProfiles.ts"
Cohesion: 0.24
Nodes (15): clamp(), bouldersGroundHeight(), fbm2(), getPilotGroundHeightFn(), hash2(), krugerGroundHeight(), noise2(), orlandoGroundHeight() (+7 more)

### Community 63 - "run"
Cohesion: 0.32
Nodes (5): CDP, clickAria(), listTargets(), run(), sleep()

### Community 64 - "PassportModal.tsx"
Cohesion: 0.09
Nodes (36): PassportModal, CATEGORY_COLORS, PASSPORT_TABS, PassportModal(), PassportTab, ProvinceRing(), ProvinceRingProps, ProvinceStatRow (+28 more)

### Community 65 - "CreatureTier"
Cohesion: 0.13
Nodes (9): CreatureTier, CreatureEffectsStats, DEFAULT_DUST_COLOR, DEFAULT_RIPPLE_COLOR, DEFAULT_SPLASH_COLOR, POOL_CAPS, CreatureLayer, CreatureLayerOptions (+1 more)

### Community 66 - "siteAtmosphere.ts"
Cohesion: 0.17
Nodes (14): AtmosphereEffect, AtmosphereLayer, AtmosphereProfile, AtmosphereSceneController, AtmosphereSite, AtmosphereUpdateOptions, BIOME_EFFECTS, createAtmosphereScene() (+6 more)

### Community 67 - "check-exposure.mjs"
Cohesion: 0.22
Nodes (8): dir, evaluate(), files, pending, send(), target, { values, positionals }, ws

### Community 68 - "standFootprint.ts"
Cohesion: 0.26
Nodes (15): clamp(), clampToStand(), getStandOutlinePoints(), mapStandDomain(), pointInStandPolygon(), smoothstep(), STAND_DETAIL_HALF, STAND_EDGE_ALLOWANCE (+7 more)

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
Cohesion: 0.21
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

### Community 77 - "windowLights.ts"
Cohesion: 0.12
Nodes (20): windowPaneMaterial(), applyDissolveToShader(), cascadeize(), flagWindy(), installDissolveShader(), interiorParallaxShader(), lights(), wetPuddleShader() (+12 more)

### Community 78 - "createWebGPUCompat"
Cohesion: 0.18
Nodes (19): ALPHA_UNIFORMS, COLOR_UNIFORMS, createWebGPUCompat(), convert(), findAlphaUniform(), findColorUniform(), findIntensityUniform(), tryGroundSheen() (+11 more)

### Community 80 - "weatherScene.ts"
Cohesion: 0.20
Nodes (9): clamp01(), LiveWeatherVisual, liveWeatherVisual(), SeasonWeights, KELVIN_KEY_MIX, KELVIN_LIGHTING, MIDDAY_HIGHLIGHT_TRIM, SKY_NOISE_GLSL (+1 more)

### Community 81 - "three"
Cohesion: 0.25
Nodes (4): n8ao, N8AOPass, N8AOPassConfiguration, N8AOQualityMode

### Community 82 - "tide.test.ts"
Cohesion: 0.60
Nodes (4): computeCoastalTideOffset(), TIDE_CENTER_OFFSET, TIDE_HALF_AMPLITUDE, TIDE_WAVE_AMPLITUDE

### Community 83 - "markSharedGeo"
Cohesion: 0.18
Nodes (11): addLampWaterReflections(), addWetRoadStreaks(), getLampBulbGeo(), getLampConeGeo(), getLampHaloGeo(), getLampHardwareGeo(), getLampPoolGeo(), getLampReflectionGeo() (+3 more)

### Community 84 - "textureCache.ts"
Cohesion: 0.36
Nodes (7): preloadProceduralTextures(), canvasCache, openTextureDb(), persistCanvas(), preloadProceduralCanvases(), StoredCanvas, storeGeneratedCanvas()

### Community 85 - "timePresets.ts"
Cohesion: 0.43
Nodes (5): GOLDEN_HOUR_END, GOLDEN_HOUR_START, TIME_PRESETS, TimePreset, TimePresetKey

### Community 86 - "creaturesLab.ts"
Cohesion: 0.09
Nodes (22): KEY_DAY, KEY_NIGHT, KEY_WARM, labelled(), mountCreaturesLab(), SKY_DAWN, SKY_DAY, SKY_DUSK (+14 more)

### Community 87 - "cloudShape.ts"
Cohesion: 0.36
Nodes (7): cloudOpacity(), LOBES, sampleCloudDensity(), smoothstep(), addDioramaClouds(), getDioramaCloudMat(), getDioramaCloudTexture()

### Community 88 - "createWeatherScene"
Cohesion: 0.43
Nodes (6): kelvinToRgb(), middayHighlightGuard(), sunKelvinForHour(), writeKelvinRgb(), writeTimeOfDaySunColour(), createWeatherScene()

### Community 89 - "solarPosition.ts"
Cohesion: 0.70
Nodes (3): MID_MONTH_DAY, solarDeclination(), southernSunDirection()

### Community 90 - "getSeasonMonth"
Cohesion: 0.67
Nodes (3): getSeasonMonth(), addTreeRing(), getSpeciesParts()

### Community 91 - "addWildlifeLayer"
Cohesion: 0.67
Nodes (3): getAnimalSeasonMonth(), addWildlifeLayer(), appendLayerTargets()

### Community 92 - "nativeHost.ts"
Cohesion: 0.31
Nodes (6): detectNativeHost(), hasCinematicHost(), isHost(), NativeCinematicHost, nativeHostUrl(), Window

### Community 93 - "addCraftedRim"
Cohesion: 0.36
Nodes (8): addCraftedRim(), addRimEdgeContinuity(), addSquareRim(), getRimMaterial(), getRimPalette(), paintRadial(), paintStrata(), rimEdgeColor()

### Community 94 - "terrainHeight.ts"
Cohesion: 0.31
Nodes (7): computeTerrainContactLift(), createTerrainHeightSampler(), createTriangulatedTerrainSampler(), TerrainGridSamplerOptions, TerrainSurfaceNormal, TriangulatedTerrainSampler, addInstancedRocks()

### Community 95 - ".constructor"
Cohesion: 0.10
Nodes (14): attachEquirect(), buildProbeData(), Equirect, HORIZ_DIRS, installGI(), probeGrid, probeOrigin, probeSize (+6 more)

### Community 103 - "addSiteMotion"
Cohesion: 0.50
Nodes (4): addSiteMotion(), addWeatherFx(), stream(), normalMapsActive()

### Community 105 - "vehicleLightKit.ts"
Cohesion: 0.16
Nodes (16): getCarHeadlightMat(), getCarPoolMat(), getCarTaillightMat(), createVehicleLightBatch(), ensureLightGeometries(), LightGeometries, markLightMesh(), placeInstance() (+8 more)

## Knowledge Gaps
- **4 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `three` connect `three` to `landmarksB.ts`, `placesScene.ts`, `primitives.ts`, `placesSliceBuilders.ts`, `placesShaders.ts`, `dioramaKit.ts`, `animalKit.ts`, `osmSlice.ts`, `lightingRig.ts`, `prepareCanvasTexture`, `package.json`, `habitat.ts`, `CitylitEngine.ts`, `placesClouds.ts`, `SceneRenderer`, `landmarkGeometryAudit.test.ts`, `species.ts`, `placesInteriors.ts`, `DaylightBirdsController`, `compare-metrics.mjs`, `plinthKit.ts`, `globeScene.ts`, `CreatureTier`, `siteAtmosphere.ts`, `material.ts`, `CreatureField`, `windowLights.ts`, `createWebGPUCompat`, `weatherScene.ts`, `three`, `creaturesLab.ts`, `createWeatherScene`, `terrainHeight.ts`, `.constructor`, `vehicleLightKit.ts`?**
  _High betweenness centrality (0.322) - this node is a cross-community bridge._
- **Should `landmarksB.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.08362726134941403 - nodes in this community are weakly interconnected._
- **Why does `puppeteer` connect `run-qa-capture.mjs` to `package.json`?**
  _High betweenness centrality (0.098) - this node is a cross-community bridge._
- **Should `primitives.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.040726817042606514 - nodes in this community are weakly interconnected._
- **Why does `CitylitEngine` connect `CitylitEngine` to `landmarksB.ts`, `placesScene.ts`, `LandmarkCard.tsx`, `App.tsx`, `WeatherWidget.tsx`, `animalKit.ts`, `SettingsModal.tsx`, `TopBar.tsx`, `viewportFraming.ts`, `ScaleRulerModal.tsx`, `CitylitEngine.ts`, `three`, `siteVisuals.ts`, `SceneRenderer`, `landmarkGeometryAudit.test.ts`, `qualityBenchmark.ts`, `DaylightBirdsController`, `fitMath.ts`, `siteAtmosphere.ts`, `contact-sheet.ts`, `framePacing.ts`, `MiniaturePass`, `.constructor`?**
  _High betweenness centrality (0.085) - this node is a cross-community bridge._
- **Should `LandmarkCard.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.0873015873015873 - nodes in this community are weakly interconnected._
- **Should `App.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.0715846994535519 - nodes in this community are weakly interconnected._