import { FrameHandoff } from './renderer/frameHandoff';
import { LandmarkGeometry, landmarkKey } from './landmarkGeometry';
import { BackgroundBudget } from './backgroundBudget';
import { ResidentScene, advanceUploads } from './renderer/residentScene';
import { ShaderVariants } from './shaderVariants';
import { drainSteps } from './builders/buildSteps';
import { installTransparencyMasks } from './transparencyMasks';
import { stopBakeWorker, warmBakeWorkers } from '../lib/occlusionWorker';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import type { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import type { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import type { N8AOPass } from 'n8ao';
import { ambientAudio } from '../audio/ambientAudio';
import { LANDMARKS } from '../data/landmarks';
import { clampPropScale, PROP_SCALE_GROUP_IDS } from '../data/scaleFacts';
import { WILDLIFE } from '../data/wildlife';
import { createAutoScaleState, evaluateAutoScale } from '../lib/autoScale';
import { getEraMorphStage } from '../lib/atmosphereMoods';
import { advanceSweep, frameThrottleMs, nextFrameStamp, stageQuiet } from '../lib/framePacing';
import { detectMobileProfile, type MobileRenderProfile } from '../lib/mobileProfile';
import { loadSkyHdr } from '../lib/skyHdrLoader';
import type { DecodedHdr } from '../lib/hdrCodec';
import { SLICE_HALF } from '../data/placeSliceSpecs';
import { prefetchFbm2Grid } from '../lib/terrainWorkerClient';
import skyHdrUrl from '../assets/env/sky.hdr?url';
import { collectUninitializedTextures, uploadUninitializedTexturesPerFrame } from './textureUpload';
import { computeDeterministicExposure } from './engine/exposure';
import { resolveQualityPassPolicy } from './engine/qualityPolicy';
import { prefetchCachedOsmPlace, type OsmPlaceData } from '../services/osmService';
import type {
  AmbientSiteProfile,
  CameraPreset,
  CompassState,
  EraMorphId,
  FpsCapSetting,
  LandmarkNote,
  LiveWeatherSample,
  MediaItem,
  NoteCategory,
  PostcardFramingId,
  QualityIndex,
  QualitySetting,
  ResolvedTheme,
  PropScaleGroupId,
  PropScales,
  ScaleReferenceKind,
  SkyEvent,
  ThemeSetting,
  WeatherConditionKey,
  WeatherMoment,
} from '../types/citylit';
import { boundsFitStand, fitBoundsToStand } from '../lib/fitMath';
import {
  defaultStandPolygon,
  insetStandPolygon,
  STAND_BLOCK_HALF,
  STAND_HALF,
  STAND_MARGIN,
  type StandPolygon,
} from '../lib/standFootprint';
import { auditStandContainment, type StandAudit } from './standAudit';
import { auditLandmarkGeometry } from './landmarkGeometryAudit';
import {
  computeFoliageSwayAngle,
  computeFoliageWindStrength,
  isDaylightForBirds,
} from '../lib/foliageWind';
import { computeLunarPhase, type MoonPhaseInfo } from '../lib/lunarPhase';
import { getSeasonMonth, setSeasonMonth as setFoliageSeasonMonth } from '../lib/season';
import { computeCoastalTideOffset, TIDE_CENTER_OFFSET, TIDE_HALF_AMPLITUDE } from '../lib/tide';
import { resolveTheme } from '../lib/theme';
import {
  EMPTY_INSETS,
  freeFitFactor,
  isCompactViewport,
  layoutModeFor,
  lodShortViewportBias,
  planFraming,
  renderScaleFloor,
  touchPickRadius,
  viewOffsetForShift,
  type UiInsets,
} from '../lib/viewportFraming';
import { setAnimalSeasonMonth } from './builders/animalKit';
import {
  getLoadedLandmarkBuilder,
  isLandmarkBuilderLoaded,
  loadLandmarkBuilder,
  prefetchAdjacentLandmarks,
  prefetchLandmarkBuilder,
  shouldPrefetchBuilders,
} from './builders/lazyLandmarkBuilders';
import {
  collectProtectedResources,
  estimateResidentBytes,
  computeMaxLandmarkCacheSize,
  choosePrewarmTarget,
  disposeObjectResources,
} from './disposeUtils';
import {
  preloadLandmark,
  preloadGroupGeometries,
  setGeometryMemoryBudgetBytes,
} from './geometryCache';
import { tierFromQualityIndex } from './creatures/budget';
import { publishCreatureEnvironment } from './creatures/env';
import {
  glowMaterials,
  G,
  Mc,
  MCascade,
  MWater,
  finalizeContactShadows,
  resetSceneDynamicLists,
  settleVehicles,
  stampContactShadowsFromMeshes,
  setContactShadowFade,
  SwayItem,
  swayItems,
  updateWetSurfaces,
  WetMaterialEntry,
  wetMaterials,
} from './builders/primitives';
import type { PlacesSelectionInfo } from './placesScene';
import {
  CAMERA_SPRING_OMEGA,
  LAMP_IGNITE_FLICKER_SECONDS,
  makeGroundProbe,
  setSpatialListener,
  SKY_COLOR,
  type EngineCallbacks,
  type InteractiveKind,
  type InteractiveTarget,
} from './engine/engineTypes';
export { type EngineCallbacks, type InteractiveKind, type InteractiveTarget };
type Mutable<T> = { -readonly [K in keyof T]: T[K] };

/** Minimal shape of three's WebGLProgram wrapper used for readiness checks. */
interface ShaderProgramHandle {
  program?: unknown;
  isReady?: () => boolean;
  getUniforms?: () => unknown;
}

/** Upper bound for waiting on a landmark's shader programs before drawing anyway. */
const SHADER_READY_TIMEOUT_MS = 25000;
import {
  createLazyGlobeController,
  createLazyPlacesController,
  type LazyGlobeController,
  type LazyPlacesController,
} from './lazyControllers';
import {
  createMiniaturePass,
  configureSmaaTargets,
  injectDitherIntoSmaaPass,
  type MiniaturePass,
  type MiniatureTuning,
} from './postfx';
import {
  createCoastalTideIndicator,
  findCoastalTideAnchor,
  type CoastalTideIndicatorHandle,
} from './coastalMarineEffects';
import {
  createCoastalSurfAndSpray,
  findCoastalShorelineSites,
  type CoastalSurfAndSprayHandle,
} from './coastalSurfEffects';
import {
  configureTextureQuality,
  getSoftTexture,
  grassWindy,
  installDissolveShader,
  preloadProceduralTextures,
  windy,
  WU,
} from './shaders';
import {
  AUTO_EXPOSURE_ADAPT_RATE,
  applyShadowMapTuning,
  configureDioramaShadow,
  GOD_RAYS_ENABLED,
  GOD_RAY_STRENGTH,
  TIME_OF_DAY_GRADE_SHIFT,
  createBounceLight,
  createRimLight,
  fitDioramaShadowBounds,
  setBounceLightBiome,
  shadowKeyMoveThresholdSq,
  updateBounceLightMood,
  updateRimLight,
  updateShadowMood,
} from './lightingRig';
import { getSiteVisualProfile, type SiteVisualProfile } from './siteVisuals';
import {
  createHorizonScenery,
  type HorizonSceneryController,
  type HorizonUpdateOptions,
} from './horizonScenery';
import {
  createAtmosphereScene,
  type AtmosphereSceneController,
  type AtmosphereUpdateOptions,
} from './siteAtmosphere';
import {
  createWeatherScene,
  type WeatherSceneController,
  type WeatherUpdateOptions,
} from './weatherScene';
import {
  createWindParticles,
  type WindParticlesController,
  type WindParticlesUpdateOptions,
} from './windParticles';
import {
  createWebGPUParticleCompute,
  type ComputeAmbientOptions,
  type ComputeCoastalOptions,
  type ComputeSnowOptions,
  type WebGPUParticleComputeController,
} from './gpuComputeParticles';
import {
  attachEquirect,
  installGI,
  setGlobalIlluminationVolumeEnabled,
} from './globalIllumination';
import {
  createDioramaArrivalState,
  stepDioramaArrival,
  triggerDioramaArrival,
} from '../lib/dioramaArrival';
import {
  createPostRainWetness,
  stepPostRainWetness,
  wetnessEnvBoost,
} from '../lib/postRainWetness';
import { resolveAdaptiveShadowStride } from '../lib/thermalPacing';
import {
  collectStreetLampAnchors,
  createStreetLampPool,
  lampTintForBiome,
  streetLampNightFactor,
  sunAltitudeDeg,
  type StreetLampAnchor,
} from './streetLights';
import { disposeWindowFacades, updateWindowLights, windowLitFraction } from './windowLights';
import { collectBeacons, createBeaconMesh } from './beacons';
import { collectBirdPerchPoints, DaylightBirdsController } from './daylightBirds';
import { nightPaletteForBiome, type NightPalette } from './nightPalette';
import {
  FrameTimeBenchmark,
  pickQualityTier,
  readCachedBenchmark,
  writeCachedBenchmark,
} from '../lib/qualityBenchmark';
import { detectSoftwareGl as detectSoftwareGlBackend } from './renderer/detectSoftwareGl';
import {
  createWebGLRendererSelection,
  prefersGpuProbe,
  selectRenderer,
} from './renderer/createRenderer';
import { createSceneRenderer } from './renderer/SceneRenderer';
import { applyMicroDetail, setMicroDetailEnabled, setMicroDetailQuality } from './detailPass';
import {
  bakeGroupSurfaces,
  BUILD_BAKE_SLICE_MS,
  createSurfaceBakeJob,
  setSurfaceBakeQuality,
  type SurfaceBakeJob,
} from './surfaceBakePass';
import { batchStaticMeshes, createMegaPbrMaterial, setMegaBatchEnabled } from './staticBatcher';
import { auditOpenShells } from '../lib/openShellAudit';
import {
  applyPropScaleFactors,
  collectPropScaleTargets,
  type PropScaleTarget,
} from './propScaleGroups';
import { createDebugBoundsLayer, type DebugBoundsLayer } from './debugBounds';
import {
  auditGrounding,
  settleOffset,
  type GroundAnchor,
  type GroundSample,
  type GroundingReport,
} from '../lib/groundAudit';
import { CinematicCamera, type CinematicCameraDebugState } from './cinematic/CinematicCamera';
import { DioramaPhysicsController, type PhysicsStats } from './dioramaPhysicsSystem';
import { CutawayController } from './engine/cutaway';
import { createDissolveDustRig, type DissolveDustRig } from './engine/dissolveDust';
import {
  computeAtmosphereTransitionBlend,
  computeDissolveSweepBounds,
  computeOverlapHandoffProgress,
  sampleDissolveIn,
  sampleDissolveOut,
} from './engine/switchTransition';
import { computeTrailCameraFraming } from '../lib/eyeLevelCamera';
import {
  collectNightEmissives,
  VehicleNightLightRig,
  type NightEmissiveSet,
} from './engine/nightRig';
import { VisualReviewController, type VisualReviewMode } from './engine/visualReview';
import {
  captureGalleryShots as runGalleryCapture,
  capturePostcardImage,
  generateThumbnailsAsync as runThumbnailsAsync,
  generateThumbnailsSync,
  type CaptureHost,
} from './engine/captureThumbnails';
import type {
  PMREMGeneratorLike,
  RendererBackend,
  RendererSelection,
  SceneRenderer,
} from './renderer/types';

const audioRight = new THREE.Vector3();
const audioForward = new THREE.Vector3();
const compassOffset = new THREE.Vector3();
const compassDir = new THREE.Vector3();

/**
 * Build a proxy object that keeps the renderable traits three uses in its
 * shader program key (geometry attributes, material maps, instancing, skinning)
 * without touching or drawing the real object.
 */
function createCompileProxy(object: THREE.Object3D): THREE.Object3D | null {
  const mesh = object as THREE.Mesh;
  const isMesh = mesh.isMesh === true;
  const isPoints = (object as THREE.Points).isPoints === true;
  const isLine = (object as THREE.Line).isLine === true;
  const isSprite = (object as THREE.Sprite).isSprite === true;
  if (!isMesh && !isPoints && !isLine && !isSprite) return null;
  if ((object as { isBatchedMesh?: boolean }).isBatchedMesh === true) return null;
  const rawMaterial = mesh.material;
  if (!rawMaterial) return null;
  let material: THREE.Material | THREE.Material[];
  if (Array.isArray(rawMaterial)) {
    const visible = rawMaterial.filter((mat) => mat && mat.visible !== false);
    if (!visible.length) return null;
    material = visible;
  } else {
    if (rawMaterial.visible === false) return null;
    material = rawMaterial;
  }
  const geometry = mesh.geometry;
  if (!geometry) return null;
  let proxy: THREE.Object3D;
  if ((object as THREE.SkinnedMesh).isSkinnedMesh === true) {
    proxy = new THREE.SkinnedMesh(geometry, material);
  } else if ((object as THREE.InstancedMesh).isInstancedMesh === true) {
    const instanced = object as THREE.InstancedMesh;
    const instanceProxy = new THREE.InstancedMesh(geometry, material, 1);
    if (instanced.instanceColor) instanceProxy.instanceColor = instanced.instanceColor;
    if (instanced.morphTexture) instanceProxy.morphTexture = instanced.morphTexture;
    proxy = instanceProxy;
  } else if (isPoints) {
    proxy = new THREE.Points(geometry, material);
  } else if (isLine) {
    proxy = new THREE.Line(geometry, material);
  } else if (isSprite) {
    const spriteMaterial = Array.isArray(material) ? material[0] : material;
    proxy = new THREE.Sprite(spriteMaterial as THREE.SpriteMaterial);
  } else {
    proxy = new THREE.Mesh(geometry, material);
  }
  return proxy;
}

export class CitylitEngine {
  readonly container: HTMLElement;
  readonly renderer: SceneRenderer;
  readonly rendererBackend: RendererBackend;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly controls: OrbitControls;
  readonly isSoftwareGl: boolean;
  readonly weather: WeatherSceneController;
  readonly windParticles: WindParticlesController;
  readonly horizon: HorizonSceneryController;
  readonly globe: LazyGlobeController;
  readonly places: LazyPlacesController;
  readonly atmosphere: AtmosphereSceneController;

  readonly miniatureTuning: MiniatureTuning = {
    focusY: 0.49,
    focusRange: 0.24,
    blur: 2.0,
    vignette: 0.22,
    aperture: 1.0,
  };

  private readonly pmrem: PMREMGeneratorLike;
  private envTex!: THREE.Texture;
  private dayEnvTex!: THREE.Texture;
  private goldenEnvTex: THREE.Texture | null = null;
  private nightEnvTex: THREE.Texture | null = null;
  private readonly composer: EffectComposer;
  private readonly renderPass: RenderPass;
  private n8aoPass: N8AOPass | null = null;
  private n8aoLoading: Promise<void> | null = null;
  private autoExposureValue = 1.08;
  private readonly mobileProfile: MobileRenderProfile = detectMobileProfile();
  private bloomPass: UnrealBloomPass | null = null;
  private bloomLoading: Promise<void> | null = null;
  private readonly miniaturePass: MiniaturePass;
  private smaaPass: SMAAPass | null = null;
  private smaaLoading: Promise<void> | null = null;
  private smaaHasDither = false;
  /** Shared obstruction-beacon mesh for the active landmark. */
  private beaconMesh: THREE.InstancedMesh | null = null;
  /** Per-city night palette (spill, counter accent, sky pollution tint). */
  private nightPalette: NightPalette = nightPaletteForBiome(undefined);
  private readonly pollutionTintCol = new THREE.Color('#ff9a52');
  private readonly paletteCounterCol = new THREE.Color('#cfe0ff');
  /** Dim cool fill standing in for the moon, aimed at the moon disc. */
  private readonly moonLight: THREE.DirectionalLight;

  private readonly keyLight: THREE.DirectionalLight;
  private readonly fillLight: THREE.DirectionalLight;
  private readonly rimLight: THREE.DirectionalLight;
  /** Soft, shadowless biome-tinted bounce fill. Deliberately not driven by weather. */
  private readonly bounceLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  /** Faint overhead blue sky bounce visible on horizontal surface undersides at midday. */
  private readonly skyFillLight: THREE.HemisphereLight;
  /** Subtle warm ground/apron spill lighting architectural facades at dusk & night. */
  private readonly nightApronLight: THREE.PointLight;
  /** Pooled secondary non-shadowing accent light anchored to each site's focal landmark light. */
  private readonly nightAccentLight: THREE.PointLight;
  private activeSiteVisual: SiteVisualProfile = getSiteVisualProfile('Table Mountain', 'mountain');
  private readonly nightPrimaryPos = new THREE.Vector3(1.0, 2.0, 5.8);
  private readonly nightSecondaryPos = new THREE.Vector3(0.8, 3.8, 2.6);
  private readonly nightPrimaryCol = new THREE.Color('#ffd394');
  private readonly nightSecondaryCol = new THREE.Color('#9cc4ff');
  private nightPrimaryIntensity = 1.85;
  /** Fixed pool of streetlamp point lights (see syncStreetLamps). */
  private streetLampPool: THREE.PointLight[] = [];
  private streetLampAnchors: StreetLampAnchor[] = [];
  /** Fixed pool of moving vehicle emitters & point lights active during night mode. */
  private readonly vehicleLights: VehicleNightLightRig;
  private readonly visitedNightEmissiveMats = new Set<THREE.Material>();
  private currentNightEmissives: NightEmissiveSet | null = null;
  private outgoingNightEmissives: NightEmissiveSet | null = null;
  private coastalWaterMeshes: Array<{ mesh: THREE.Object3D; baseY: number }> = [];
  private coastalTideOffset = 0;
  private coastalTideIndicator: CoastalTideIndicatorHandle | null = null;
  private coastalSurfSpray: CoastalSurfAndSprayHandle | null = null;
  private readonly gpuParticles: WebGPUParticleComputeController | null = null;
  private lunarPhaseInfo: MoonPhaseInfo = computeLunarPhase(2026, 6, 15);
  private readonly daylightBirds: DaylightBirdsController;
  /** Per-biome lamp colour temperature, refreshed on each landmark switch. */
  private readonly streetLampTint = new THREE.Color('#ffd280');
  /** Dynamic material lists of the showing landmark, kept for cache recycling. */
  private currentDynamic: {
    glow: THREE.MeshStandardMaterial[];
    sway: SwayItem[];
    wet: WetMaterialEntry[];
    nightEmissives: NightEmissiveSet;
    hoverMeshes: THREE.Object3D[];
    hoverSphere: THREE.Sphere;
  } | null = null;
  private nightSecondaryIntensity = 1.35;
  private nightPrimaryDistance = 16;
  private nightSecondaryDistance = 16;
  private lastPostNightFactor = -1;
  // Preallocated scratch for the screen-space sun glow and time-of-day grade.
  private readonly sunScreenTmp = new THREE.Vector3();
  private readonly gradeShadowBase = new THREE.Vector3(1, 1, 1);
  private readonly gradeHighlightBase = new THREE.Vector3(1, 1, 1);
  private readonly gradeShadowNow = new THREE.Vector3(1, 1, 1);
  private readonly gradeHighlightNow = new THREE.Vector3(1, 1, 1);
  private readonly duskShadowTint = new THREE.Vector3(0.86, 0.94, 1.12);
  private readonly duskHighlightTint = new THREE.Vector3(1.12, 1.01, 0.88);
  private readonly nightShadowTint = new THREE.Vector3(0.8, 0.94, 1.14);
  private readonly nightHighlightTint = new THREE.Vector3(0.98, 1.02, 1.06);
  private lastGradeHour = -Infinity;
  private readonly plinthGroup: THREE.Group;
  private readonly plinthRing: THREE.Mesh;
  private readonly defaultPlinthRingGeo: THREE.BufferGeometry;
  private readonly ringMat: THREE.MeshStandardMaterial;
  /** Lazily built so daytime/mobile boots skip the extra RoomEnvironment PMREM bake. */
  private roomEnvTex: THREE.Texture | null = null;
  /** Soft elliptical shadow that makes the block read as a floating paper miniature. */
  private readonly studioShadow: THREE.Mesh;
  private readonly heroRoot: THREE.Group;
  private readonly markerGroup: THREE.Group;
  private readonly directionGroup: THREE.Group;
  private readonly directionGeo: THREE.BufferGeometry;
  private readonly directionPointsMat: THREE.ShaderMaterial;
  private readonly directionChevron: THREE.Mesh;
  private readonly directionChevronMat: THREE.MeshBasicMaterial;
  private readonly directionPulse: THREE.Mesh;
  private readonly directionPulseMat: THREE.MeshBasicMaterial;
  private readonly dust: DissolveDustRig;

  private currentGroup: THREE.Group | null = null;
  /** Landmark currently mounted in currentGroup; activeIndex may lead during a dissolve. */
  private currentGroupIndex = 0;
  private outgoingGroup: THREE.Group | null = null;
  private markerSprites: THREE.Sprite[] = [];
  private interactives: InteractiveTarget[] = [];
  private foundEggIds: ReadonlySet<string> = new Set<string>();
  private scaleReference: ScaleReferenceKind | null = null;
  /** Prop-family calibration: the UI goal and the eased value on screen. */
  private readonly propScaleGoal: PropScales = { human: 1, vehicle: 1, flora: 1 };
  private readonly propScaleCurrent: PropScales = { human: 1, vehicle: 1, flora: 1 };
  private propScaleTargets: PropScaleTarget[] = [];
  /** Diagnostic wireframe bounds, enabled from the Settings toggle. */
  private debugBoundsEnabled = false;
  private debugBoundsLayer: DebugBoundsLayer | null = null;
  private wildlifeEnabled = true;
  private hiddenDetailsEnabled = true;
  private readonly pickRaycaster = new THREE.Raycaster();
  private readonly pickNdc = new THREE.Vector2();
  private readonly pickWorld = new THREE.Vector3();
  private activeLods: THREE.LOD[] = [];
  private activeAnimalLods: THREE.Object3D[] = [];
  private activeIndex = 0;

  private dissolvePhase = 0;
  private dissolveT = 0;
  private dissolveTopY = 6.5;
  private dissolveBottomY = -0.35;
  private dissolveOutDuration = 0.44;
  private dissolveInDuration = 0.62;
  private dissolveOutColor = new THREE.Color('#ffd98a');
  private dissolveInColor = new THREE.Color('#ffd98a');
  private readonly dissolveWarmGold = new THREE.Color('#ffd98a');
  private readonly dissolveMistCol = new THREE.Color('#e9eef5');
  private switchYawOffset = 0;
  private switchScale = 1;
  private ringTransitionBoost = 0;
  private prewarmIdleId: number | null = null;
  private prefetchedNeighborsFor = -1;
  private prewarmIdleQueuedFor = -1;
  private readonly dissolveFogLiftTmp = new THREE.Color();
  private readonly lastMountedBounds = new THREE.Box3();
  private pendingIndex: number | null = null;
  private lastTick = 0;
  private elapsed = 0;
  /** Accumulated, motion-scaled time for shader animations. Continuous when motion toggles. */
  private shaderTime = 0;
  private rafId = 0;
  private disposed = false;
  private paused = false;
  private warmupDone = false;
  private readonly retainedWarmMaterials: THREE.Material[] = [];
  private hiddenSceneWarmStarted = false;
  /** Pending timer for the sliced shader warmup (see prewarmShaders). */
  private warmupSliceId: number | null = null;
  private afterDrawTimer = 0;

  private qualitySetting: QualitySetting = 'auto';
  private qualityIndex: QualityIndex = 0;
  /** Active first-load measurement; null once a tier has been committed. */
  private qualityBenchmark: FrameTimeBenchmark | null = null;
  private qualityTierResolved = false;
  /** Continuous frame interval from the user cap; 0 keeps adaptive pacing. */
  private fpsCapMs = 0;
  private readonly visualReview: VisualReviewController;
  /** Optional WebGL approximation of ThreeRT-style path-traced lighting. */
  private cinematic = false;
  private theme: ResolvedTheme = 'daylight';
  private studioWeight = 0;
  private targetRingCol = new THREE.Color('#e8b04a');
  private targetRingEmissive = 0.35;
  private targetBloomThreshold = 0.9;
  private targetBloomStrength = 0.18;
  private motionScale = 1;
  private autoRotateSpeed = 0.3;
  private contextLost = false;
  private usingSkyHdr = false;
  private shadowFrameCounter = 0;
  private refreshAfterOrbit = false;
  private animalLodFrameCounter = 0;
  private sunGlowZero = false;
  private hasAnimatedShadowScene = false;
  private hasDayBloomEmitters = false;
  private lastGlowLit = -1;
  private hoveredMarkerIndex = -1;
  private lastHoveredMarkerIndex = -2;
  private hoveredHero = false;
  private hoverRimBoost = 0;
  private readonly hoverRaycaster = new THREE.Raycaster();
  private readonly hoverNdc = new THREE.Vector2();
  private readonly hoverHits: THREE.Intersection[] = [];
  private activeHoverMeshes: THREE.Object3D[] = [];
  private readonly hoverBoundsSphere = new THREE.Sphere();
  private viewportHeight = typeof window !== 'undefined' ? Math.max(1, window.innerHeight) : 720;
  private autoScaleTimer = 0;
  private autoScaleSamples = 0;
  private autoScaleAcc = 0;
  private autoScaleRenderAcc = 0;
  private autoScaleGpuAcc = 0;
  private autoScaleGpuSamples = 0;
  private autoScaleState = createAutoScaleState(1);
  private lastRenderMs = 0;
  /** Dynamic resolution scale used in auto mode to hold the 60fps target. */
  private renderScale = 1;
  private appliedRenderScale = -1;
  private secondaryStagesPrewarmed = false;
  private idleSimDtAccum = 0;
  private readonly landmarkCache = new Map<
    number,
    {
      group: THREE.Group;
      glow: THREE.MeshStandardMaterial[];
      sway: SwayItem[];
      wet: WetMaterialEntry[];
      nightEmissives: NightEmissiveSet;
      hoverMeshes: THREE.Object3D[];
      hoverSphere: THREE.Sphere;
    }
  >();
  private handoffAttempted = false;
  private readonly handoff = new FrameHandoff();
  private readonly residentScene = new ResidentScene();
  private predictedIndex = -1;
  private intentIndex = -1;
  private readonly backgroundBudget = new BackgroundBudget();
  private readonly stagingGroups = new WeakSet<THREE.Group>();
  private readonly prewarmInFlight = new Set<number>();
  private switchAbortController: AbortController | null = null;
  /** Promise that resolves once a group's WebGL programs are linked and uniforms cached. */
  private readonly shaderVariants = new WeakMap<THREE.Object3D, ShaderVariants>();
  private readonly earlyShaderWarms = new WeakMap<THREE.Group, Promise<void>>();
  private readonly shaderWarmPromises = new WeakMap<THREE.Group, Promise<void>>();
  /** Prewarm index for a group whose shader warmup starts after its deferred bake ends. */
  private readonly prewarmTargetByGroup = new WeakMap<THREE.Group, number>();
  /** Programs currently linking in the background; awaited before first draw. */
  private readonly pendingShaderPrograms = new Set<ShaderProgramHandle>();
  /**
   * Surface bakes that the idle prewarm deferred instead of blocking the build.
   * The group still renders (un-baked) while the job drains in idle slices; see
   * `scheduleBakeSlice`. Any landmark shown before it finishes has the job
   * drained synchronously at that moment, so its colours are always correct.
   */
  private readonly deferredBakeJobs = new Map<THREE.Group, SurfaceBakeJob>();
  private bakeSliceIdleId: number | null = null;
  /**
   * Wall-clock stamp of the last landmark switch. The idle prewarm gate below
   * must not use `elapsed`: that clock advances by a capped 0.05s per frame, so
   * on a slow frame loop it takes ~50 frames to pass the 2.5s threshold and the
   * prewarm never runs — leaving the next switch to pay ~19 synchronous shader
   * links (measured as multi-second stalls).
   */
  private lastSwitchWallAt = -1e9;
  private isUserOrbiting = false;
  private timeLapsePlaying = false;
  private baseAperture = 0.78;
  private rackFocusBlend = 0;
  private switchDir: 1 | -1 = 1;
  private switchSettle = 0;
  private readonly arrivalSpring = createDioramaArrivalState();
  private readonly postRainWetness = createPostRainWetness();
  private cardParallaxTarget = 0;
  private cardParallaxCurrent = 0;
  private baseTargetX = 0;
  /**
   * HUD coverage in CSS pixels, published by the app shell. The diorama is
   * composed inside the free (unoccluded) part of the viewport: an off-axis
   * lens shift moves the rendered image and a fit factor keeps the subject
   * inside the free area, so a panel never sits on top of the landmark.
   */
  private uiInsets: UiInsets = EMPTY_INSETS;
  /** The framing mode the lens shift was last applied for. */
  private lensMode = '';
  /** True while the stage renders at reduced resolution after a viewport change. */
  private resizeTransient = false;
  /** Timestamp (ms) until which the reduced-resolution mode stays on. */
  private resizeSettleUntil = 0;
  /** Desired depth-of-field state, remembered across resize transitions. */
  private dofEnabled = true;
  private baseTargetY = 1.5;
  /** Per-landmark hero framing, recomputed only on switch/reset/resize/theme change. */
  private readonly heroFitCenter = new THREE.Vector3();
  private readonly heroFitDirection = new THREE.Vector3();
  private hasHeroFit = false;
  private readonly lodCamProxy = new THREE.PerspectiveCamera();
  private readonly lastLodCamPos = new THREE.Vector3(Infinity, Infinity, Infinity);
  private lastLodQuality = -1;
  private readonly lastShadowKeyPos = new THREE.Vector3(Infinity, Infinity, Infinity);
  private lastAudioMode: 'hero' | 'places' | '' = '';
  private readonly lastAudioCamPos = new THREE.Vector3(Infinity, Infinity, Infinity);
  private readonly lastAudioCamQuat = new THREE.Quaternion(0, 0, 0, 1);
  private readonly lastAudioTarget = new THREE.Vector3(Infinity, Infinity, Infinity);
  private readonly tmpCasterSize = new THREE.Vector3();
  private readonly tmpAnimalLodPos = new THREE.Vector3();
  /** Reused per-frame option records so the render loop allocates no closures or object literals. */
  private readonly weatherOpts = {} as WeatherUpdateOptions;
  private readonly atmosphereOpts = {} as AtmosphereUpdateOptions;
  private readonly horizonOpts = {} as HorizonUpdateOptions;
  private readonly windOpts = {} as WindParticlesUpdateOptions;
  private readonly gpuAmbientOpts = {} as Mutable<ComputeAmbientOptions>;
  private readonly gpuCoastalOpts = {} as Mutable<ComputeCoastalOptions>;
  private readonly gpuSnowOpts = {} as Mutable<ComputeSnowOptions>;
  private readonly coastalSurfOpts = {} as Mutable<
    Parameters<CoastalSurfAndSprayHandle['update']>[0]
  >;
  private readonly fitSizeTmp = new THREE.Vector3();
  private readonly fitCenterTmp = new THREE.Vector3();
  private readonly settleWorldTmp = new THREE.Vector3();
  private readonly settleScaleTmp = new THREE.Vector3();

  private tiltEnabled = false;
  private tiltOffsetX = 0;
  private tiltOffsetY = 0;
  private camGoal: THREE.Vector3 | null = null;
  private camStart = new THREE.Vector3();
  private camTargetPos = new THREE.Vector3();
  private camGoalT = 1;
  private camGoalOrbital = false;
  private camStartAzimuth = 0;
  private camTargetAzimuth = 0;
  private camGoalHorizDist = 0;
  private camGoalHeightOffset = 0;
  /** Spring progress (0..1) and velocity, in normalised path units per second. */
  private camSpringV = 0;
  private camGoalAzDelta = 0;
  /** Latest camera motion while the user orbits, used to hand a flick into a preset. */
  private camOrbitVelX = 0;
  private camOrbitVelY = 0;
  private camOrbitVelZ = 0;
  private camOrbitAzVel = 0;
  private camHandoffVelX = 0;
  private camHandoffVelY = 0;
  private camHandoffVelZ = 0;
  private camHandoffAzVel = 0;
  private camHandoffAt = -100;
  private lastCamX = 0;
  private lastCamY = 0;
  private lastCamZ = 0;
  private lastCamAzimuth = 0;
  /** Dusk ignition envelope for the emissive lamp bulbs. */
  private lampIgniteRemaining = 0;
  private lampIgniteStyle: 'cobra' | 'victorian' | 'lantern' = 'victorian';
  private prevLampGlow = -1;
  private targetStart = new THREE.Vector3();
  private targetEnd = new THREE.Vector3();
  private targetGoalActive = false;
  private hasCustomFocus = false;
  private streetPresetActive = false;
  private readonly factFocusDir = new THREE.Vector3();
  private readonly groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.35);
  private readonly cursorWorld = new THREE.Vector3();
  private cursorStrengthTarget = 0;
  /** Fades the Places water wake when the pointer leaves or motion is reduced. */
  private wakeStrengthTarget = 0;
  private directionActive = false;
  private directionStrength = 0;
  private directionTargetYaw = 0;
  private directionCurrentYaw = 0;
  private lastInteractAt = 0;
  /** Countdowns for the discrete animal voices (no per-frame allocations). */
  private elephantAudioTimer = 4;
  private penguinAudioTimer = 2.5;
  private hippoAudioTimer = 5;
  private hadedaAudioTimer = 3;
  private whaleBreachPrevU = 0;
  private lastRenderAt = 0;
  /** Previous-frame camera poses per stage, used to detect motion for idle pacing. */
  private readonly prevPlacesCamPos = new THREE.Vector3();
  private readonly prevPlacesTarget = new THREE.Vector3();
  private readonly prevGlobeCamPos = new THREE.Vector3();
  private readonly onThunder = (): void => {
    ambientAudio.playSfx('thunder');
    this.callbacks.onThunder?.();
  };
  private tapDown = { x: 0, y: 0, t: 0 };
  private lastPlaceTap = { sliceIndex: -1, t: 0 };
  private lastGlobeTap = 0;
  private lastPlaceSliceIndex = -1;
  private lastHoverCheck = 0;
  private lastHeroHoverCheck = 0;
  private pinchDist = 0;
  private pinDropMode = false;
  private cutawayActive = false;
  private cutawayAmount = 0;
  private readonly cutaway: CutawayController;
  private activePinCursor = -1;
  private readonly prevFrameCamPos = new THREE.Vector3();
  private readonly dropLocalTmp = new THREE.Vector3();
  private readonly dropWorldTmp = new THREE.Vector3();
  private readonly dropNormalTmp = new THREE.Vector3();
  private readonly dioramaPhysics = new DioramaPhysicsController();
  private readonly cinematicCamera = new CinematicCamera();

  private callbacks: EngineCallbacks;

  /**
   * Async factory: WebGPU needs `await renderer.init()`. Existing synchronous
   * callers (contact-sheet tooling) keep the WebGL constructor default.
   */
  static async create(
    container: HTMLElement,
    callbacks: EngineCallbacks = {},
    options?: { initialLandmarkIndex?: number }
  ): Promise<CitylitEngine> {
    // Do not allocate a throwaway WebGL context on the WebGPU path.
    const probeGpu = prefersGpuProbe();
    const softwareGl = probeGpu ? undefined : detectSoftwareGlBackend();
    let sky: DecodedHdr | undefined;
    if (probeGpu)
      void loadSkyHdr(skyHdrUrl).then(
        (value) => {
          sky = value;
        },
        () => {}
      );
    const nav =
      typeof navigator !== 'undefined'
        ? (navigator as Navigator & { deviceMemory?: number })
        : null;
    const mobileGpu = detectMobileProfile().isMobileGpu;
    const isLowMemory = softwareGl || (nav?.deviceMemory !== undefined && nav.deviceMemory <= 4);
    // Mobile TBDR GPUs share system RAM with the browser, so keep the in-memory
    // geometry cache small there even when the device reports plenty of RAM.
    // Desktop gets a larger cache to hold more geometry resident.
    if (isLowMemory || mobileGpu) {
      setGeometryMemoryBudgetBytes(4 * 1024 * 1024);
    } else {
      setGeometryMemoryBudgetBytes(12 * 1024 * 1024);
    }
    const rawIdx = options?.initialLandmarkIndex ?? 0;
    const initialIdx =
      Number.isInteger(rawIdx) && rawIdx >= 0 && rawIdx < LANDMARKS.length ? rawIdx : 0;
    const initialKey = LANDMARKS[initialIdx].k;
    // Start renderer selection, initial landmark chunk download, and cached
    // texture/geometry hydration concurrently. Cap the IndexedDB wait so slow
    // mobile storage never stalls first paint; hydration finishes in background.
    const hydration = Promise.all([
      preloadProceduralTextures(isLowMemory),
      preloadLandmark(landmarkKey(initialKey, false)),
      preloadGroupGeometries('trees:v1'),
    ]).catch(() => {});
    const hydrateBounded = Promise.race([
      hydration,
      new Promise<void>((resolve) => window.setTimeout(resolve, 150)),
    ]);
    void loadLandmarkBuilder(initialKey).catch(() => {});
    const [selection] = await Promise.all([selectRenderer(softwareGl), hydrateBounded]);
    if (import.meta.env.DEV)
      console.info('[citylit] renderer:', selection.backend, selection.reason);
    const instance = new CitylitEngine(container, callbacks, selection, { deferEnv: true });
    if (selection.backend === 'webgl' && !instance.isSoftwareGl) {
      await instance.prepareEnvironmentAsync();
    } else {
      instance.initEnvironment(undefined, selection.backend === 'webgpu' ? sky : undefined);
      instance.setPaused(false);
    }
    if (new URLSearchParams(window.location.search).get('overdraw') === '1') {
      instance.setOverdrawDebug(true);
    }
    return instance;
  }

  constructor(
    container: HTMLElement,
    callbacks: EngineCallbacks = {},
    selection?: RendererSelection,
    options?: { deferEnv?: boolean }
  ) {
    this.container = container;
    this.callbacks = callbacks;
    const deferEnv = options?.deferEnv === true;
    installDissolveShader();
    installGI();
    // Handle for browser evals and perf measurements.
    (window as { citylitEngine?: CitylitEngine }).citylitEngine = this;

    this.isSoftwareGl = selection?.software ?? detectSoftwareGlBackend();
    const resolved =
      selection ?? createWebGLRendererSelection(this.isSoftwareGl, 'default WebGL renderer');
    this.renderer = createSceneRenderer(resolved);
    this.rendererBackend = resolved.backend;
    this.renderer.setDissolveSource?.(WU.dy, WU.dissolveColor);
    // GLSL material patches only run on the WebGL2 backend; keep WebGPU on the
    // unpatched materials rather than risking a broken program.
    setMicroDetailEnabled(resolved.backend === 'webgl');
    setMegaBatchEnabled(resolved.backend === 'webgl');
    // three's shader diagnostics call getProgramInfoLog on first link, which
    // synchronously stalls the frame that first draws a landmark. Keep them in
    // development, drop them in production (all shaders are exercised in dev).
    if (import.meta.env.PROD) this.renderer.debug.checkShaderErrors = false;
    const initW = Math.max(1, window.innerWidth);
    const initH = Math.max(1, window.innerHeight);
    this.renderer.setSize(initW, initH);
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : this.mobileProfile.maxPixelRatio);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    if (!this.isSoftwareGl) {
      this.renderer.shadowMap.enabled = true;
      // PCFSoftShadowMap was removed in Three r187; PCFShadowMap is the
      // supported equivalent and avoids a runtime fallback warning.
      this.renderer.shadowMap.type = THREE.PCFShadowMap;
      this.renderer.shadowMap.autoUpdate = false;
    }
    // Anisotropy and procedural normal maps are set up before any landmark
    // texture is generated; software GL keeps the cheaper height-map path.
    // halfResNormals starts false here; setQualityIndex overrides it once the
    // quality tier is resolved.
    const maxAniso = this.mobileProfile.isMobileGpu ? 4 : 16;
    configureTextureQuality(
      Math.min(this.renderer.capabilities.getMaxAnisotropy(), maxAniso),
      !this.isSoftwareGl,
      false
    );

    const canvas = this.renderer.domElement;
    canvas.className = 'block fixed inset-0 w-full h-full touch-none';
    this.container.appendChild(canvas);

    this.scene = new THREE.Scene();
    this.scene.background = SKY_COLOR.clone();
    this.scene.fog = new THREE.FogExp2(SKY_COLOR.clone(), 0.01);

    this.camera = new THREE.PerspectiveCamera(42, initW / initH, 0.2, 200);
    this.camera.position.set(11.5, 6.2, 13);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.06;
    this.computeResponsiveFraming();
    this.controls.target.set(this.baseTargetX, this.baseTargetY, 0);
    this.controls.minDistance = 6;
    this.controls.maxDistance = 30;
    this.controls.maxPolarAngle = Math.PI * 0.485;
    this.controls.autoRotate = !this.isSoftwareGl;
    this.controls.autoRotateSpeed = 0.3;

    this.pmrem = this.renderer.createPMREM();
    // The async factory prewarms the sky and PMREM shaders before building the
    // environment; direct constructor callers build it now. Golden, night and
    // studio PMREM cubemaps are generated on first use so mobile boots perform
    // 1 cubemap convolution instead of 4.
    if (!deferEnv) this.initEnvironment();

    this.hemiLight = new THREE.HemisphereLight('#c4dafb', '#382c22', 0.72);
    this.scene.add(this.hemiLight);

    // Faint pure blue-sky overhead bounce. Near-zero ground colour so it only
    // affects upward-facing surfaces (eaves, table tops, rock overhangs), adding
    // the characteristic sky-blue reflection visible on South African midday surfaces.
    this.skyFillLight = new THREE.HemisphereLight('#bcd2f8', '#000000', 0.0);
    this.scene.add(this.skyFillLight);

    this.keyLight = new THREE.DirectionalLight('#fff0d2', 3.18);
    this.keyLight.position.set(12, 18, 10);
    if (!this.isSoftwareGl) {
      this.keyLight.castShadow = true;
      configureDioramaShadow(this.keyLight);
      this.renderer.shadowMap.bindLight?.(this.keyLight.shadow);
    }
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);

    this.fillLight = new THREE.DirectionalLight('#648fc9', 1.04);
    this.fillLight.position.set(-12, 8, -10);
    this.scene.add(this.fillLight);

    this.rimLight = createRimLight();
    this.scene.add(this.rimLight);
    this.scene.add(this.rimLight.target);

    this.bounceLight = createBounceLight();
    this.scene.add(this.bounceLight);
    this.scene.add(this.bounceLight.target);

    this.nightApronLight = new THREE.PointLight('#ffb86b', 0, 16, 1.5);
    this.nightApronLight.position.set(1.2, 3.1, 1.6);
    this.nightApronLight.castShadow = false;
    this.scene.add(this.nightApronLight);

    this.nightAccentLight = new THREE.PointLight('#8ab8ff', 0, 15, 1.5);
    this.nightAccentLight.position.set(-1.5, 3.2, -1.2);
    this.nightAccentLight.castShadow = false;
    this.scene.add(this.nightAccentLight);

    // Moonlight: the disc already existed, but it only ever showed up as a water
    // highlight. A dim, shadowless directional light gives night silhouettes a
    // direction to read against.
    this.moonLight = new THREE.DirectionalLight('#a8c2f0', 0);
    this.moonLight.position.set(-9, 14, -8);
    this.moonLight.castShadow = false;
    this.scene.add(this.moonLight);
    this.scene.add(this.moonLight.target);

    // Post-processing pipeline (depth-aware DoF + N8AO + Bloom + Tilt-Shift + SMAA + Output)
    const initialPr = this.renderer.getPixelRatio();
    const initialW = Math.max(1, Math.floor(window.innerWidth * initialPr));
    const initialH = Math.max(1, Math.floor(window.innerHeight * initialPr));
    const composerTarget = new THREE.WebGLRenderTarget(initialW, initialH, {
      type: THREE.HalfFloatType,
      samples: 0,
      stencilBuffer: false,
      depthTexture: new THREE.DepthTexture(initialW, initialH),
    });
    this.composer = new EffectComposer(this.renderer.raw as THREE.WebGLRenderer, composerTarget);
    this.composer.setPixelRatio(initialPr);
    this.composer.setSize(initW, initH);

    this.renderPass = new RenderPass(this.scene, this.camera);
    // N8AO, UnrealBloomPass, and SMAAPass are lazy-loaded only on desktop
    // High/Cinematic so mobile GPUs never download, parse, or allocate their
    // extra render targets, lookup textures, or shader programs at boot.
    this.miniaturePass = createMiniaturePass(this.miniatureTuning);
    this.miniaturePass.setInlineDither(true);

    this.composer.addPass(this.renderPass);
    // Tone mapping, grading and depth-of-field live in the miniature pass, so
    // SMAA goes last when loaded: its edge detection expects final sRGB pixels.
    this.composer.addPass(this.miniaturePass);

    // Plinth & glowing ring
    this.plinthGroup = new THREE.Group();
    this.scene.add(this.plinthGroup);

    // No display slab: every landmark already grows its own carved strata
    // block, exactly like the Places dioramas. A wide plinth under it only hid
    // that block behind a pale apron.

    this.ringMat = new THREE.MeshPhysicalMaterial({
      color: '#dfb057',
      emissive: '#e8b04a',
      emissiveIntensity: 0.06,
      roughness: 0.34,
      metalness: 0.72,
      anisotropy: 0.55,
      clearcoat: 0.18,
      clearcoatRoughness: 0.26,
      // A solid stand, never a see-through outline.
      transparent: false,
      opacity: 1,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.ringMat.userData.i = 0.6;
    // The stand's trim: a thin glowing line around the cut block's top edge.
    // The block itself carries the painted terrain lip, so the stand must not
    // cover it with a flat plate.
    const trimOuter = STAND_BLOCK_HALF;
    const trimInner = STAND_BLOCK_HALF - 0.07;
    const trimY = 0.014;
    const trimOuterPts: Array<[number, number]> = [
      [-trimOuter, -trimOuter],
      [trimOuter, -trimOuter],
      [trimOuter, trimOuter],
      [-trimOuter, trimOuter],
    ];
    const trimInnerPts: Array<[number, number]> = [
      [-trimInner, -trimInner],
      [trimInner, -trimInner],
      [trimInner, trimInner],
      [-trimInner, trimInner],
    ];
    const trimPos: number[] = [];
    const trimIdx: number[] = [];
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      const base = trimPos.length / 3;
      trimPos.push(
        trimOuterPts[i][0],
        trimY,
        trimOuterPts[i][1],
        trimOuterPts[j][0],
        trimY,
        trimOuterPts[j][1],
        trimInnerPts[i][0],
        trimY,
        trimInnerPts[i][1],
        trimInnerPts[j][0],
        trimY,
        trimInnerPts[j][1]
      );
      trimIdx.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
    }
    const trimGeo = new THREE.BufferGeometry();
    trimGeo.setAttribute('position', new THREE.Float32BufferAttribute(trimPos, 3));
    trimGeo.setIndex(trimIdx);
    trimGeo.computeVertexNormals();
    trimGeo.computeBoundingSphere();
    this.defaultPlinthRingGeo = trimGeo;
    this.defaultPlinthRingGeo.userData.sharedResource = true;
    this.plinthRing = new THREE.Mesh(this.defaultPlinthRingGeo, this.ringMat);
    this.plinthRing.position.y = 0;
    this.plinthGroup.add(this.plinthRing);

    this.studioShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(9, 9),
      new THREE.MeshBasicMaterial({
        map: getSoftTexture(),
        color: '#94a0ad',
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
      })
    );
    this.studioShadow.rotation.x = -Math.PI / 2;
    this.studioShadow.visible = false;
    this.studioShadow.renderOrder = -1;
    this.studioShadow.userData.cannotReceiveAO = true;
    this.scene.add(this.studioShadow);

    this.heroRoot = new THREE.Group();
    this.scene.add(this.heroRoot);
    this.daylightBirds = new DaylightBirdsController(this.heroRoot);

    this.cutaway = new CutawayController(this.scene);

    // Local clipping is opt-in per material; global clipping would also slice
    // markers, star points and weather, which must stay whole.
    this.renderer.localClippingEnabled = true;

    // One fixed-size pool of streetlamp lights for the whole session. It lives
    // in the scene at all times (dark when unused) so the renderer's point-light
    // count never changes between landmarks: a change would recompile every
    // material on the frame a lamp-heavy diorama swaps in or out.
    this.streetLampPool = createStreetLampPool(this.scene);
    this.vehicleLights = new VehicleNightLightRig(this.scene);

    this.markerGroup = new THREE.Group();
    this.scene.add(this.markerGroup);

    // Next-landmark geographic direction indicator (GPU-driven soft particle stream + ground chevron)
    const DIR_COUNT = 36;
    this.directionGroup = new THREE.Group();
    this.directionGroup.visible = false;
    this.scene.add(this.directionGroup);

    const dirSeedData = new Float32Array(DIR_COUNT * 3);
    for (let i = 0; i < DIR_COUNT; i++) {
      dirSeedData[i * 3] = i / DIR_COUNT;
      dirSeedData[i * 3 + 1] = i;
      dirSeedData[i * 3 + 2] = Math.sin(i * 2.31);
    }
    this.directionGeo = new THREE.BufferGeometry();
    this.directionGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array(DIR_COUNT * 3), 3)
    );
    this.directionGeo.setAttribute('aSeed', new THREE.BufferAttribute(dirSeedData, 3));
    this.directionPointsMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uMap: { value: getSoftTexture() },
        uAnimTime: { value: 0 },
        uOpacity: { value: 0 },
        uDayWarmth: { value: 1 },
        uPointScale: { value: 180 },
      },
      vertexShader: /* glsl */ `
        attribute vec3 aSeed;
        uniform float uAnimTime;
        uniform float uPointScale;
        varying float vGlow;
        void main() {
          float phase = aSeed.x;
          float u = fract(phase + uAnimTime);
          float fade = sin(u * 3.14159265);
          float dist = 4.2 + u * 6.4;
          float arcY = 0.22 + sin(u * 3.14159265) * 1.18 + sin(phase * 18.0 + uAnimTime * 3.46) * 0.06;
          float spreadZ = sin(aSeed.y * 2.31 + uAnimTime * 1.73) * (0.28 - u * 0.14);
          vGlow = fade * (0.62 + 0.38 * sin(phase * 12.0 - uAnimTime * 6.15));
          vec4 mvPosition = modelViewMatrix * vec4(dist, arcY, spreadZ, 1.0);
          gl_PointSize = clamp((0.44 * uPointScale) / max(1.0, -mvPosition.z), 4.0, 26.0);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        uniform float uOpacity;
        uniform float uDayWarmth;
        varying float vGlow;
        void main() {
          vec4 tex = texture2D(uMap, gl_PointCoord);
          if (tex.a < 0.02) discard;
          vec3 col = vec3(1.0, 0.78, 0.36) * (vGlow * uDayWarmth);
          gl_FragColor = vec4(col, tex.a * uOpacity);
        }
      `,
    });
    this.directionPointsMat.userData.noDissolve = true;
    const directionPoints = new THREE.Points(this.directionGeo, this.directionPointsMat);
    directionPoints.frustumCulled = false;
    directionPoints.userData.noDissolve = true;
    directionPoints.userData.cannotReceiveAO = true;
    directionPoints.userData.noShadow = true;
    directionPoints.renderOrder = 3;
    this.directionGroup.add(directionPoints);

    const chevShape = new THREE.Shape();
    chevShape.moveTo(0.45, 0);
    chevShape.lineTo(-0.22, 0.34);
    chevShape.lineTo(-0.08, 0);
    chevShape.lineTo(-0.22, -0.34);
    chevShape.closePath();
    this.directionChevronMat = new THREE.MeshBasicMaterial({
      color: '#f5c56b',
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.directionChevron = new THREE.Mesh(
      new THREE.ShapeGeometry(chevShape).rotateX(-Math.PI / 2),
      this.directionChevronMat
    );
    this.directionChevron.position.set(7.7, 0.04, 0);
    this.directionChevron.userData.noDissolve = true;
    this.directionChevron.userData.cannotReceiveAO = true;
    this.directionChevron.userData.noShadow = true;
    this.directionChevron.renderOrder = 3;
    this.directionGroup.add(this.directionChevron);

    this.directionPulseMat = new THREE.MeshBasicMaterial({
      color: '#e8b04a',
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.directionPulse = new THREE.Mesh(
      new THREE.RingGeometry(0.24, 0.36, 24).rotateX(-Math.PI / 2),
      this.directionPulseMat
    );
    this.directionPulse.position.set(7.7, 0.036, 0);
    this.directionPulse.userData.noDissolve = true;
    this.directionPulse.userData.cannotReceiveAO = true;
    this.directionPulse.userData.noShadow = true;
    this.directionPulse.renderOrder = 3;
    this.directionGroup.add(this.directionPulse);

    this.dust = createDissolveDustRig(160, 0.9, SKY_COLOR);
    this.scene.add(this.dust.points);

    // Weather, Wind Particles, Horizon Scenery & Globe sub-controllers
    this.weather = createWeatherScene(this.scene);
    this.windParticles = createWindParticles(this.scene);
    const webgpuRes = this.renderer.getWebGPUResources?.() ?? null;
    if (webgpuRes && !this.isSoftwareGl) {
      const nav =
        typeof navigator !== 'undefined'
          ? (navigator as Navigator & { deviceMemory?: number })
          : null;
      try {
        this.gpuParticles = createWebGPUParticleCompute(
          this.scene,
          webgpuRes,
          this.qualityIndex,
          isCompactViewport(window.innerWidth, window.innerHeight),
          nav?.deviceMemory
        );
        // Compute pipeline replaces legacy GLSL wind particles on WebGPU.
        this.windParticles.setHidden(true);
      } catch {
        this.gpuParticles = null;
      }
    }
    this.horizon = createHorizonScenery(this.scene);
    this.atmosphere = createAtmosphereScene(this.scene);
    this.globe = createLazyGlobeController(
      canvas,
      window.innerWidth / window.innerHeight,
      this.isSoftwareGl,
      this.isSoftwareGl ? 2 : 0
    );
    this.scene.add(this.globe.group);
    this.places = createLazyPlacesController(
      canvas,
      window.innerWidth / window.innerHeight,
      this.isSoftwareGl,
      (root, reveal) => {
        void this.stagePlaceSliceForReveal(root, reveal);
      }
    );
    this.scene.add(this.places.group);

    this.visualReview = new VisualReviewController({
      scene: this.scene,
      renderer: this.renderer,
      camera: this.camera,
      controls: this.controls,
      heroRoot: this.heroRoot,
      studioShadow: this.studioShadow,
      getCurrentGroup: () => this.currentGroup,
      getTheme: () => this.theme,
      setTheme: (theme, immediate) => this.setTheme(theme, immediate),
      computeFormBounds: (group) => this.computeDioramaBounds(group, false, true),
      clearCameraGoal: () => {
        this.camGoal = null;
        this.camGoalT = 1;
        this.camSpringV = 0;
        this.camGoalOrbital = false;
        this.targetGoalActive = false;
      },
    });

    this.initialiseQuality();
    this.bindEvents(canvas);
    this.lastTick = performance.now();
    if (deferEnv) this.paused = true;
    this.scheduleNextFrame();
  }

  /**
   * Boot path for desktop WebGL: link the sky dome and three's internal PMREM
   * filter materials together before rendering the environment map. Rendering
   * them one at a time used to stall the constructor for each link.
   */
  private async prepareEnvironmentAsync(): Promise<void> {
    const domeMat = this.createSkyDomeMaterial(
      '#5c95d6',
      '#cce2f2',
      '#fff3d6',
      '#545044',
      [10, 14, 8],
      1.15
    );
    await this.prewarmEnvironmentShaders(domeMat);
    if (!this.disposed) {
      this.initEnvironment(domeMat);
      this.setPaused(false);
    } else {
      domeMat.dispose();
    }
  }

  private async prewarmEnvironmentShaders(domeMat: THREE.ShaderMaterial): Promise<void> {
    if (this.rendererBackend !== 'webgl' || this.isSoftwareGl) return;
    // Three's PMREM helper materials are created lazily on the first bake.
    // Create them without rendering, then link the sky dome and all three
    // helper programs in one parallel warm batch instead of on demand.
    const internals = this.pmrem as unknown as Record<string, unknown>;
    const cube = internals['_cubeMapGenerator'] as
      | { render: (...args: unknown[]) => void }
      | undefined;
    const setSize = internals['_setSize'] as ((size: number) => void) | undefined;
    const getSourceTarget = internals['_getSourceTarget'] as
      | ((depthBuffer?: boolean) => THREE.WebGLRenderTarget)
      | undefined;
    const allocateTarget = internals['_allocateTarget'] as
      | (() => THREE.WebGLRenderTarget)
      | undefined;
    const blur = internals['_blur'] as ((target: unknown, sigma: number) => void) | undefined;
    const applyPMREM = internals['_applyPMREM'] as ((target: unknown) => void) | undefined;
    if (
      !cube ||
      typeof cube.render !== 'function' ||
      typeof setSize !== 'function' ||
      typeof getSourceTarget !== 'function' ||
      typeof allocateTarget !== 'function' ||
      typeof blur !== 'function' ||
      typeof applyPMREM !== 'function'
    ) {
      return;
    }
    const warmScene = new THREE.Scene();
    const domeGeo = new THREE.SphereGeometry(12, 24, 16);
    warmScene.add(new THREE.Mesh(domeGeo, domeMat));
    const boxGeo = new THREE.BoxGeometry(5, 5, 5);
    const pmremTarget = this.pmrem;
    let target: THREE.WebGLRenderTarget | null = null;
    try {
      const originalRender = cube.render;
      cube.render = () => {};
      try {
        setSize.call(pmremTarget, 256);
        getSourceTarget.call(pmremTarget, true);
        target = allocateTarget.call(pmremTarget);
        blur.call(pmremTarget, target, 0.035);
        applyPMREM.call(pmremTarget, target);
      } finally {
        cube.render = originalRender;
      }
      const mats = [
        internals['_blurMaterial'],
        internals['_ggxMaterial'],
        internals['_integrationMaterial'],
      ] as (THREE.Material | null | undefined)[];
      let added = 0;
      for (const mat of mats) {
        if (!mat) continue;
        warmScene.add(new THREE.Mesh(boxGeo, mat));
        added++;
      }
      if (added === 0) return;
      await this.warmRootsShaders([warmScene], warmScene);
    } catch {
      // A changed PMREM layout falls back to the normal environment build.
    } finally {
      target?.dispose();
      domeGeo.dispose();
      boxGeo.dispose();
    }
  }

  /** Bake the decoded linear HDR sky into the daylight environment map. */
  private createHdrEnvironment(decoded: DecodedHdr): THREE.Texture {
    const hdrTex = new THREE.DataTexture(
      decoded.data,
      decoded.width,
      decoded.height,
      THREE.RGBAFormat,
      THREE.HalfFloatType
    );
    hdrTex.colorSpace = THREE.LinearSRGBColorSpace;
    hdrTex.minFilter = THREE.LinearFilter;
    hdrTex.magFilter = THREE.LinearFilter;
    hdrTex.wrapS = THREE.ClampToEdgeWrapping;
    hdrTex.wrapT = THREE.ClampToEdgeWrapping;
    hdrTex.generateMipmaps = false;
    hdrTex.flipY = true;
    hdrTex.needsUpdate = true;
    try {
      attachEquirect(hdrTex);
      return this.pmrem.fromEquirectangular(hdrTex).texture;
    } finally {
      hdrTex.dispose();
    }
  }

  private initEnvironment(domeMaterial?: THREE.ShaderMaterial, sky?: DecodedHdr): void {
    // When decoding finished during device startup, bake only the final probe.
    if (sky) {
      try {
        this.dayEnvTex = this.createHdrEnvironment(sky);
        this.usingSkyHdr = true;
        this.scene.environment = this.envTex = this.dayEnvTex;
        this.scene.environmentIntensity = 0.6;
        return;
      } catch {
        // Keep the procedural fallback on unsupported adapters.
      }
    }
    this.dayEnvTex = this.createProceduralSkyEnv(
      '#5c95d6',
      '#cce2f2',
      '#fff3d6',
      '#545044',
      [10, 14, 8],
      1.15,
      domeMaterial
    );
    this.envTex = this.dayEnvTex;
    this.scene.environment = this.envTex;
    this.scene.environmentIntensity = 0.6;

    // RGBE parse + >3.0 luminance knee run in a worker (main-thread fallback);
    // PMREM is deferred to a later macrotask so it never stacks on the parse task.
    void loadSkyHdr(skyHdrUrl)
      .then((decoded) => {
        if (this.disposed) return;
        window.setTimeout(() => {
          if (this.disposed) return;
          const prevDay = this.dayEnvTex;
          try {
            this.dayEnvTex = this.createHdrEnvironment(decoded);
            this.usingSkyHdr = true;
            if (this.envTex === prevDay) {
              this.envTex = this.dayEnvTex;
              if (!this.isStudio()) this.scene.environment = this.envTex;
            }
            if (prevDay && prevDay !== this.dayEnvTex && prevDay !== this.roomEnvTex) {
              prevDay.dispose();
            }
          } catch {
            // Keep procedural sky PMREM fallback on constrained drivers.
          }
        }, 0);
      })
      .catch(() => {
        // Keep procedural sky PMREM fallback when offline or unavailable
      });
  }

  private createMarkerTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.beginPath();
      ctx.arc(32, 32, 22, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(232,176,74,.25)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(32, 32, 11, 0, Math.PI * 2);
      ctx.fillStyle = '#e8b04a';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#fff';
      ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createUserPinTexture(category: NoteCategory): THREE.CanvasTexture {
    const palette: Record<NoteCategory, { halo: string; fill: string; ink: string }> = {
      memory: {
        halo: 'rgba(92, 214, 169, 0.25)',
        fill: '#38c793',
        ink: '#0e1f18',
      },
      photo: {
        halo: 'rgba(232, 176, 74, 0.26)',
        fill: '#e8b04a',
        ink: '#1f1606',
      },
      history: {
        halo: 'rgba(255, 122, 138, 0.26)',
        fill: '#ff7a8a',
        ink: '#240b10',
      },
    };
    const colors = palette[category];
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.beginPath();
      ctx.arc(32, 30, 23, 0, Math.PI * 2);
      ctx.fillStyle = colors.halo;
      ctx.fill();

      ctx.beginPath();
      ctx.arc(32, 27, 14, Math.PI * 0.85, Math.PI * 0.15, false);
      ctx.quadraticCurveTo(42, 41, 32, 50);
      ctx.quadraticCurveTo(22, 41, 19.3, 33.4);
      ctx.closePath();
      ctx.fillStyle = colors.fill;
      ctx.fill();
      ctx.lineWidth = 2.6;
      ctx.strokeStyle = '#f6f3eb';
      ctx.stroke();

      ctx.strokeStyle = colors.ink;
      ctx.fillStyle = colors.ink;
      ctx.lineWidth = 2.1;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (category === 'photo') {
        // Miniature viewfinder camera glyph
        ctx.strokeRect(24.5, 23, 15, 10.5);
        ctx.beginPath();
        ctx.arc(32, 28.2, 2.8, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(28.5, 23);
        ctx.lineTo(30, 20.5);
        ctx.lineTo(34, 20.5);
        ctx.lineTo(35.5, 23);
        ctx.stroke();
      } else if (category === 'history') {
        // Miniature hourglass / heritage monument glyph
        ctx.beginPath();
        ctx.moveTo(26.5, 21.5);
        ctx.lineTo(37.5, 21.5);
        ctx.lineTo(26.5, 33.5);
        ctx.lineTo(37.5, 33.5);
        ctx.closePath();
        ctx.stroke();
      } else {
        // Note lines glyph
        ctx.beginPath();
        ctx.moveTo(26, 23.5);
        ctx.lineTo(38, 23.5);
        ctx.moveTo(26, 28);
        ctx.lineTo(38, 28);
        ctx.moveTo(26, 32.5);
        ctx.lineTo(34, 32.5);
        ctx.stroke();
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private markerTexture: THREE.CanvasTexture | null = null;
  private userPinTextures: Partial<Record<NoteCategory, THREE.CanvasTexture>> = {};
  private readonly userNotesByIndex = new Map<number, LandmarkNote[]>();
  private readonly userPinPopTimers = new Map<string, number>();

  private getUserPinTexture(category: NoteCategory = 'memory'): THREE.CanvasTexture {
    let tex = this.userPinTextures[category];
    if (!tex) {
      tex = this.createUserPinTexture(category);
      this.userPinTextures[category] = tex;
    }
    return tex;
  }

  computeDefaultNotePosition(
    landmarkIndex: number,
    existingCount: number
  ): [number, number, number] {
    const existingNotes = this.userNotesByIndex.get(landmarkIndex) ?? [];
    const factDots = LANDMARKS[landmarkIndex]?.dots ?? [];
    let cx = 0;
    let cz = 0;
    let baseMinY = 0.2;
    let heightSpan = 3.0;
    let radiusX = 2.4;
    let radiusZ = 2.4;

    if (landmarkIndex === this.activeIndex && this.currentGroup) {
      const box = this.computeDioramaBounds(this.currentGroup);
      if (!box.isEmpty()) {
        const size = box.getSize(this.fitSizeTmp);
        const center = box.getCenter(this.fitCenterTmp);
        cx = center.x;
        cz = center.z;
        baseMinY = box.min.y;
        heightSpan = Math.max(1.2, size.y);
        radiusX = THREE.MathUtils.clamp(size.x * 0.34, 1.35, 4.4);
        radiusZ = THREE.MathUtils.clamp(size.z * 0.34, 1.35, 4.4);
      }
    }

    const baseAngle = existingCount * 2.39996 + 0.65;
    for (let attempt = 0; attempt < 8; attempt++) {
      const angle = baseAngle + attempt * 0.42;
      const radialBoost = 1 + (attempt > 0 ? 0.12 * attempt : 0);
      const px = Number((cx + Math.cos(angle) * radiusX * radialBoost).toFixed(2));
      const pz = Number((cz + Math.sin(angle) * radiusZ * radialBoost).toFixed(2));
      const py = Number(
        THREE.MathUtils.clamp(
          baseMinY + heightSpan * 0.54 + ((existingCount + attempt) % 2) * 0.55,
          1.45,
          5.2
        ).toFixed(2)
      );

      const collidesFact = factDots.some(
        ([fx, fy, fz]) => Math.hypot(px - fx, py - fy, pz - fz) < 1.05
      );
      const collidesNote = existingNotes.some(
        (n) => Math.hypot(px - n.position[0], py - n.position[1], pz - n.position[2]) < 1.05
      );
      if (!collidesFact && !collidesNote) {
        return [px, py, pz];
      }
    }

    return [
      Number((cx + Math.cos(baseAngle) * radiusX).toFixed(2)),
      Number(THREE.MathUtils.clamp(baseMinY + heightSpan * 0.62, 1.6, 5.2).toFixed(2)),
      Number((cz + Math.sin(baseAngle) * radiusZ).toFixed(2)),
    ];
  }

  setUserNotes(
    landmarkIndex: number,
    notes: readonly LandmarkNote[],
    highlightNewId?: string
  ): void {
    this.userNotesByIndex.set(landmarkIndex, [...notes]);
    if (highlightNewId) {
      this.userPinPopTimers.set(highlightNewId, 1);
    }
    if (landmarkIndex === this.activeIndex) {
      this.rebuildMarkers(landmarkIndex);
    }
  }

  focusUserNote(noteId: string): void {
    const targetSprite = this.markerSprites.find((s) => s.userData.noteId === noteId);
    if (!targetSprite) return;
    this.activePinCursor = this.markerSprites.indexOf(targetSprite);
    this.userPinPopTimers.set(noteId, 0.85);
    this.focusOnFactPoint(targetSprite.position);
  }

  setPinDropMode(active: boolean): void {
    this.pinDropMode = active;
    this.lastInteractAt = this.elapsed;
    if (!this.globe.isOpen && !this.places.isOpen) {
      this.renderer.domElement.style.cursor = active ? 'crosshair' : 'default';
    }
  }

  setCutawayMode(active: boolean): void {
    if (this.cutawayActive === active) return;
    this.cutawayActive = active;
    this.lastInteractAt = this.elapsed;
    if (this.motionScale === 0) {
      this.cutawayAmount = active ? 1 : 0;
      this.applyCutawayAmount(this.cutawayAmount);
      if (!this.isSoftwareGl) {
        this.renderer.shadowMap.needsUpdate = true;
      }
    }
  }

  setCutawayDepth(ratio: number): void {
    this.cutaway.setSliceRatio(ratio, this.motionScale === 0);
    this.lastInteractAt = this.elapsed;
    if (this.cutawayActive && !this.isSoftwareGl) {
      this.renderer.shadowMap.needsUpdate = true;
    }
  }

  setStargazing(enabled: boolean): void {
    this.weather.setStargazing(enabled);
    this.lastInteractAt = this.elapsed;
  }

  private eraMorph: EraMorphId = 'contemporary';

  setEraMorph(eraId: EraMorphId): void {
    this.eraMorph = eraId;
    const stage = getEraMorphStage(eraId);
    const vehicleTarget = Math.max(0.001, stage.vehicleScale);
    this.propScaleGoal.vehicle = stage.vehicleScale === 0 ? 0.001 : vehicleTarget;
    if (this.motionScale === 0) {
      this.propScaleCurrent.vehicle = this.propScaleGoal.vehicle;
      this.applyPropScaleCalibration(false);
    }
    const g = this.activeSiteVisual.grade;
    const sep = stage.sepiaGrade;
    const sat = Math.max(0.62, g.saturation * (1 - sep * 0.65));
    const hiTint: [number, number, number] = [
      g.highlightTint[0] + sep * 0.14,
      g.highlightTint[1] + sep * 0.05,
      g.highlightTint[2] - sep * 0.16,
    ];
    this.miniaturePass.setGrade({
      saturation: sat,
      highlightTint: hiTint,
    });
    this.gradeHighlightBase.set(hiTint[0], hiTint[1], hiTint[2]);
    this.lastGradeHour = -Infinity;
    this.lastInteractAt = this.elapsed;
  }

  getEraMorph(): EraMorphId {
    return this.eraMorph;
  }

  stepInteractivePin(
    dir: 1 | -1
  ): { kind: 'fact' | 'note'; text?: string; noteId?: string } | null {
    if (this.markerSprites.length === 0 || this.globe.isOpen || this.places.isOpen) {
      return null;
    }
    const len = this.markerSprites.length;
    const nextCursor =
      this.activePinCursor < 0 ? (dir > 0 ? 0 : len - 1) : (this.activePinCursor + dir + len) % len;
    this.activePinCursor = nextCursor;
    const sp = this.markerSprites[nextCursor];
    if (!sp) return null;
    this.focusOnFactPoint(sp.position);
    ambientAudio.playSfx('ping');
    ambientAudio.vibrate(10);
    if (sp.userData.pinKind === 'note') {
      const noteId = sp.userData.noteId as string | undefined;
      if (noteId) {
        this.userPinPopTimers.set(noteId, 0.85);
        return { kind: 'note', noteId };
      }
    }
    const text = sp.userData.factText as string | undefined;
    return { kind: 'fact', text };
  }

  // Pulse, pop and hover animate sprite transforms, never the material.
  // Keep one material per pin texture so the last pin leaving the scene
  // doesn't release the linked sprite program just before we need it again.
  private readonly pinMaterials = new Map<THREE.CanvasTexture, THREE.SpriteMaterial>();

  private pinMaterial(map: THREE.CanvasTexture): THREE.SpriteMaterial {
    let material = this.pinMaterials.get(map);
    if (!material) {
      material = new THREE.SpriteMaterial({
        map,
        depthTest: false,
        depthWrite: false,
        transparent: true,
      });
      this.pinMaterials.set(map, material);
    }
    return material;
  }

  private rebuildMarkers(index: number): void {
    this.markerSprites.forEach((s) => {
      this.markerGroup.remove(s);
    });
    this.markerSprites = [];
    this.activePinCursor = -1;
    if (!this.markerTexture) {
      this.markerTexture = this.createMarkerTexture();
    }
    const dots = LANDMARKS[index].dots;
    dots.forEach(([x, y, z, text]) => {
      const sprite = new THREE.Sprite(this.pinMaterial(this.markerTexture!));
      sprite.position.set(x, y, z);
      sprite.scale.setScalar(0.6);
      sprite.userData.pinKind = 'fact';
      sprite.userData.factText = text;
      sprite.userData.cannotReceiveAO = true;
      sprite.renderOrder = 2;
      this.markerGroup.add(sprite);
      this.markerSprites.push(sprite);
    });

    const userNotes = this.userNotesByIndex.get(index) ?? [];
    userNotes.forEach((note) => {
      const category = note.category ?? 'memory';
      const sprite = new THREE.Sprite(this.pinMaterial(this.getUserPinTexture(category)));
      sprite.position.set(note.position[0], note.position[1], note.position[2]);
      sprite.scale.setScalar(0.68);
      sprite.userData.pinKind = 'note';
      sprite.userData.noteId = note.id;
      sprite.userData.noteText = note.text;
      sprite.userData.baseY = note.position[1];
      sprite.userData.cannotReceiveAO = true;
      sprite.renderOrder = 3;
      this.markerGroup.add(sprite);
      this.markerSprites.push(sprite);
    });
    this.rebuildInteractives();
  }

  /** Pick the closest enabled interactive, with a touch-friendly pixel fallback. */
  private pickInteractive(
    clientX: number,
    clientY: number,
    isTouch: boolean
  ): InteractiveTarget | null {
    const ndcX = (clientX / window.innerWidth) * 2 - 1;
    const ndcY = -(clientY / window.innerHeight) * 2 + 1;
    this.pickNdc.set(ndcX, ndcY);
    this.pickRaycaster.setFromCamera(this.pickNdc, this.camera);
    const enabled = this.interactives.filter((t) => t.isEnabled?.() !== false);
    if (enabled.length === 0) return null;

    const hits = this.pickRaycaster.intersectObjects(
      enabled.map((t) => t.object),
      false
    );
    if (hits.length > 0) {
      const picked = enabled.find((t) => t.object === hits[0].object);
      if (picked) return picked;
    }

    // Screen-space fallback: fingers never miss small pins or animals. Hidden
    // details have touchRadius 0 and deliberately stay exact-hit only.
    let best: InteractiveTarget | null = null;
    let bestDist = Infinity;
    for (const target of enabled) {
      if (target.touchRadius <= 0) continue;
      target.object.getWorldPosition(this.pickWorld);
      this.pickWorld.project(this.camera);
      if (this.pickWorld.z > 1) continue;
      const sx = (this.pickWorld.x * 0.5 + 0.5) * window.innerWidth;
      const sy = (-this.pickWorld.y * 0.5 + 0.5) * window.innerHeight;
      const dist = Math.hypot(sx - clientX, sy - clientY);
      const radius = isTouch
        ? Math.max(touchPickRadius(window.innerWidth, window.innerHeight), target.touchRadius)
        : target.touchRadius;
      if (dist <= radius && dist < bestDist) {
        best = target;
        bestDist = dist;
      }
    }
    return best;
  }

  /** Rebuild the shared pick list from pins plus the active diorama's layers. */
  private rebuildInteractives(): void {
    const fromSprites: InteractiveTarget[] = this.markerSprites.map((sp) => ({
      object: sp,
      kind: sp.userData.pinKind === 'note' ? 'note' : 'fact',
      text: sp.userData.factText as string | undefined,
      noteId: sp.userData.noteId as string | undefined,
      touchRadius: 16,
    }));
    const fromGroup =
      (this.currentGroup?.userData.interactiveTargets as InteractiveTarget[] | undefined) ?? [];
    this.interactives = [...fromSprites, ...fromGroup];
    this.applyLayerVisibility();
  }

  /** Toggle scale/wildlife/egg groups without rebuilding the cached diorama. */
  private applyLayerVisibility(): void {
    const group = this.currentGroup;
    if (!group) return;
    const refs = group.userData.scaleReferences as
      | Array<{ kind: ScaleReferenceKind; object: THREE.Object3D }>
      | undefined;
    refs?.forEach((ref) => {
      ref.object.visible = this.scaleReference === ref.kind;
    });
    const wildlife = group.userData.wildlifeGroups as
      | Array<{ object: THREE.Object3D; inner: THREE.Object3D }>
      | undefined;
    wildlife?.forEach((w) => {
      w.object.visible = this.wildlifeEnabled;
    });
    const eggs = group.userData.eggGroups as
      | Array<{ object: THREE.Object3D; id: string }>
      | undefined;
    eggs?.forEach((e) => {
      e.object.visible = this.hiddenDetailsEnabled && !this.foundEggIds.has(e.id);
    });
  }

  setScaleReference(kind: ScaleReferenceKind | null): void {
    this.scaleReference = kind;
    this.applyLayerVisibility();
  }

  /** How far the visible silhouette was enlarged (or reduced) for legibility. */
  getScaleDisplayFactor(): number | null {
    const refs = this.currentGroup?.userData.scaleReferences as
      | Array<{ kind: ScaleReferenceKind; object: THREE.Object3D }>
      | undefined;
    const active = refs?.find((ref) => ref.kind === this.scaleReference && ref.object.visible);
    const factor = active?.object.userData.displayFactor as number | undefined;
    return typeof factor === 'number' && Number.isFinite(factor) ? factor : null;
  }

  /**
   * Calibration UI: multiply one prop family's authored scale. Values ease to
   * their goal in the frame loop, so dragging a slider resizes every figure,
   * car or tree gracefully instead of snapping a hundred props at once.
   */
  setPropScales(scales: Partial<PropScales>, immediate = false): void {
    let appliedNow = false;
    for (const id of PROP_SCALE_GROUP_IDS) {
      const requested = scales[id];
      if (typeof requested !== 'number' || !Number.isFinite(requested)) continue;
      const next = clampPropScale(id, requested);
      if (next === this.propScaleGoal[id]) continue;
      this.propScaleGoal[id] = next;
      if (immediate || this.motionScale === 0) {
        this.propScaleCurrent[id] = next;
        appliedNow = true;
      }
    }
    if (appliedNow) this.applyPropScaleCalibration(true);
  }

  /** The multipliers currently on screen (not the eased goal). */
  getPropScales(): PropScales {
    return { ...this.propScaleCurrent };
  }

  /** Dev diagnostic: wireframe bounds + live scale labels for every model. */
  setDebugBounds(enabled: boolean): void {
    if (this.debugBoundsEnabled === enabled) return;
    this.debugBoundsEnabled = enabled;
    this.rebuildDebugBounds();
  }

  /** Collect the prop roots of the mounted diorama for the calibration UI. */
  private refreshPropScaleTargets(): void {
    this.propScaleTargets = this.currentGroup ? collectPropScaleTargets(this.currentGroup) : [];
    this.applyPropScaleCalibration(true);
  }

  private applyPropScaleCalibration(refreshDebug: boolean): void {
    applyPropScaleFactors(this.propScaleTargets, this.propScaleCurrent);
    if (refreshDebug) this.debugBoundsLayer?.refresh();
  }

  /** Ease every family toward its goal once per frame. */
  private updatePropScaleCalibration(dt: number): void {
    let changed = false;
    for (const id of PROP_SCALE_GROUP_IDS) {
      const goal = this.propScaleGoal[id];
      const current = this.propScaleCurrent[id];
      if (goal === current) continue;
      changed = true;
      const next =
        this.motionScale === 0 ? goal : current + (goal - current) * (1 - Math.exp(-dt * 9));
      this.propScaleCurrent[id] = Math.abs(goal - next) < 1e-3 ? goal : next;
    }
    if (!changed) return;
    applyPropScaleFactors(this.propScaleTargets, this.propScaleCurrent);
    if (PROP_SCALE_GROUP_IDS.every((id) => this.propScaleGoal[id] === this.propScaleCurrent[id])) {
      this.debugBoundsLayer?.refresh();
    }
  }

  private rebuildDebugBounds(): void {
    this.debugBoundsLayer?.dispose();
    this.debugBoundsLayer = null;
    if (!this.debugBoundsEnabled || !this.currentGroup) return;
    const families = new Map<THREE.Object3D, { group: PropScaleGroupId; factor: number }>();
    for (const target of this.propScaleTargets) {
      families.set(target.object, {
        group: target.group,
        factor: this.propScaleCurrent[target.group],
      });
    }
    this.debugBoundsLayer = createDebugBoundsLayer(this.heroRoot, this.currentGroup, {
      familyOf: (object) => families.get(object)?.group ?? null,
      factorOf: (object) => families.get(object)?.factor ?? null,
    });
  }

  setWildlifeEnabled(enabled: boolean): void {
    this.wildlifeEnabled = enabled;
    this.applyLayerVisibility();
  }

  setHiddenDetailsEnabled(enabled: boolean): void {
    this.hiddenDetailsEnabled = enabled;
    this.applyLayerVisibility();
  }

  setFoundEggs(ids: ReadonlySet<string>): void {
    this.foundEggIds = ids;
    this.applyLayerVisibility();
  }

  /**
   * Anchor the streetlamp light pool to the active landmark's fixtures and fade
   * it with the sun. The lights stay `visible` (only intensity drops to zero)
   * so nothing about the lighting layout changes as the diorama or the hour
   * changes; `immediate` snaps instead of easing for landmark switches.
   */
  private syncStreetLamps(dt: number, immediate = false): void {
    if (this.streetLampPool.length === 0) return;
    const hour = this.weather.current.timeOfDay;
    const heroActive = this.heroRoot.visible && !this.globe.isOpen && !this.places.isOpen;
    const lerp = immediate || this.motionScale === 0 ? 1 : Math.min(1, dt * 4);
    // Low quality keeps only the first two fixtures lit, saving two forward
    // lights without changing the light count (which would recompile).
    const activeCount =
      this.isSoftwareGl || this.qualityIndex >= 2 ? 2 : this.streetLampPool.length;
    if (heroActive) this.heroRoot.updateWorldMatrix(true, false);
    for (let i = 0; i < this.streetLampPool.length; i++) {
      const light = this.streetLampPool[i];
      const anchor = heroActive && i < activeCount ? this.streetLampAnchors[i] : undefined;
      if (anchor) {
        light.position.set(anchor.x, anchor.y, anchor.z).applyMatrix4(this.heroRoot.matrixWorld);
        // Per-biome night palette: sodium amber in the city, mercury blue on the
        // coast, warmer tungsten in the bushveld.
        light.color
          .set(anchor.color)
          .lerp(this.streetLampTint, 0.45)
          // A slight push toward the city's counter accent keeps neighbouring
          // cities from reading as the same lighting rig.
          .lerp(this.paletteCounterCol, 0.1);
        light.distance = anchor.distance;
      }
      // Each fixture has its own photocell offset, so a street switches on over
      // a spread of minutes instead of in one frame.
      const night = anchor ? streetLampNightFactor(hour, anchor.offset, WU.season.value) : 0;
      const goal = anchor ? anchor.intensity * night : 0;
      const on = goal > 0.001;
      if (on && light.userData.lampOn !== true) light.userData.ignite = 1.4;
      light.userData.lampOn = on;
      let ignite = (light.userData.ignite as number | undefined) ?? 0;
      if (ignite > 0) {
        ignite = Math.max(0, ignite - dt);
        light.userData.ignite = ignite;
      }
      if (immediate) {
        light.intensity = goal;
        light.userData.ignite = 0;
      } else {
        // Discharge-lamp warm-up: a brief flicker as the fixture strikes.
        const flicker =
          ignite > 0 ? 0.3 + 0.7 * Math.abs(Math.sin((1.4 - ignite) * 22 + i * 1.7)) : 1;
        light.intensity += (goal * flicker - light.intensity) * lerp;
      }
    }
  }

  /**
   * Detect whether the active scene time is within nighttime hours
   * (19:00–06:00 or sun below the horizon in winter).
   */
  isNighttimeHours(hour = this.weather.current.timeOfDay): boolean {
    const h = ((hour % 24) + 24) % 24;
    if (h < 6 || h >= 19) return true;
    return sunAltitudeDeg(h, WU.season.value) < -0.6;
  }

  /** True when vehicle night lights should be active (night hours or dark backdrop). */
  isNightModeActive(): boolean {
    return (
      !this.isStudio() &&
      (this.isNighttimeHours() || this.theme === 'dark' || this.weather.current.night > 0.25)
    );
  }

  /**
   * Spawn (or show/hide) small headlight/taillight emitter sources on vehicle
   * models inside the target landmark group during night mode and register
   * vehicles for moving point-light animation.
   */
  spawnVehicleNightLights(root: THREE.Object3D | null = this.currentGroup): void {
    this.vehicleLights.spawn(root, this.currentGroup, this.isNightModeActive());
  }

  animateVehicleNightLights(dt: number, immediate = false): void {
    this.vehicleLights.animate({
      dt,
      immediate,
      motionScale: this.motionScale,
      shaderTime: this.shaderTime,
      heroRoot: this.heroRoot,
      currentGroup: this.currentGroup,
      heroActive: this.heroRoot.visible && !this.globe.isOpen && !this.places.isOpen,
      nightMode: this.isNightModeActive(),
      overcastBoost: this.isStudio() ? 0 : this.weather.current.cover * 0.3,
      lowPower: this.isSoftwareGl || this.qualityIndex >= 2,
    });
  }

  /**
   * Detect nighttime hours and toggle emissive materials for building windows
   * and streetlights across all loaded and cached landmark models.
   */
  /**
   * Two-to-three-frame ignition envelope for the emissive bulb shader. The
   * bulb material already staggers instances by a world-position hash
   * (`smoothstep(hh*0.45, hh*0.45+0.28, uLit)`), so briefly sweeping the shared
   * `uLit` uniform plays differently across fixtures: urban cobra bulbs strike
   * instantly, heritage victorian ones warm up, coastal/mountain lanterns
   * flutter. Emissive only — no new lights, geometry or draw calls.
   */
  private updateLampIgnitionFlicker(dt: number, lampGlow: number, immediate: boolean): void {
    const rising = lampGlow > 0.02 && this.prevLampGlow <= 0.02;
    this.prevLampGlow = lampGlow;
    if (immediate || this.motionScale === 0) {
      this.lampIgniteRemaining = 0;
      return;
    }
    if (rising) {
      const biome = LANDMARKS[this.activeIndex]?.biome;
      this.lampIgniteStyle =
        biome === 'urban'
          ? 'cobra'
          : biome === 'coastal' || biome === 'mountain'
            ? 'victorian'
            : 'lantern';
      this.lampIgniteRemaining = LAMP_IGNITE_FLICKER_SECONDS;
    }
    if (this.lampIgniteRemaining <= 0) return;

    const u = 1 - this.lampIgniteRemaining / LAMP_IGNITE_FLICKER_SECONDS;
    let envelope: number;
    if (this.lampIgniteStyle === 'cobra') {
      // Instant strike with a single stutter before it holds.
      envelope = u < 0.22 ? 1 : u < 0.38 ? 0.32 : 1;
    } else if (this.lampIgniteStyle === 'victorian') {
      // Warm filament fade-in.
      envelope = Math.min(1, 0.18 + u * 1.15);
    } else {
      // Lantern flutter: a few uneven pulses that settle.
      envelope = 0.55 + 0.45 * Math.sin(u * Math.PI * 5) * (1 - u);
    }
    WU.streetLampLit.value *= envelope;
    this.lampIgniteRemaining = Math.max(0, this.lampIgniteRemaining - dt);
  }

  updateNighttimeEmissives(dt = 0, immediate = false): boolean {
    const nightHours = !this.isStudio() && this.isNighttimeHours();
    const hour = this.weather.current.timeOfDay;
    const windowGlow = nightHours ? streetLampNightFactor(hour, 0, WU.season.value) : 0;
    const lampGlow = nightHours ? Math.max(0.24, windowGlow) : 0;
    const windowHaze = 1 - this.weather.current.rain * 0.22;
    const litStrength = WU.lit.value;
    const rate = immediate || this.motionScale === 0 ? 1 : Math.min(1, dt * 5);

    WU.streetLampLit.value = immediate
      ? lampGlow
      : WU.streetLampLit.value + (lampGlow - WU.streetLampLit.value) * rate;
    this.updateLampIgnitionFlicker(dt, lampGlow, immediate);

    const glowKey = litStrength + windowGlow * 2 + (nightHours ? 10 : 0);
    if (immediate || Math.abs(glowKey - this.lastGlowLit) >= 0.002) {
      this.lastGlowLit = glowKey;
      const visited = this.visitedNightEmissiveMats;
      visited.clear();
      const windowIntensityMul = nightHours ? (0.06 + windowGlow * 1.55) * windowHaze : 0;
      const lampIntensityMul = nightHours ? 0.35 + lampGlow * 1.35 : 0;
      const glowIntensityMul = 0.15 + litStrength * 1.45;

      const applyEmissiveSet = (set: NightEmissiveSet | null | undefined) => {
        if (!set) return;
        for (let i = 0; i < set.windows.length; i++) {
          const mat = set.windows[i];
          if (visited.has(mat)) continue;
          visited.add(mat);
          mat.emissiveIntensity =
            ((mat.userData.i as number | undefined) ?? 1) * windowIntensityMul;
        }
        for (let i = 0; i < set.lamps.length; i++) {
          const mat = set.lamps[i];
          if (visited.has(mat)) continue;
          visited.add(mat);
          mat.emissiveIntensity = ((mat.userData.i as number | undefined) ?? 1) * lampIntensityMul;
        }
      };

      applyEmissiveSet(this.currentNightEmissives);
      applyEmissiveSet(this.outgoingNightEmissives);
      for (const cached of this.landmarkCache.values()) {
        applyEmissiveSet(cached.nightEmissives);
        for (let i = 0; i < cached.glow.length; i++) {
          const mat = cached.glow[i];
          if (visited.has(mat) || mat === this.ringMat) continue;
          visited.add(mat);
          mat.emissiveIntensity = ((mat.userData.i as number | undefined) ?? 1) * glowIntensityMul;
        }
      }
      for (let i = 0; i < glowMaterials.length; i++) {
        const mat = glowMaterials[i];
        if (visited.has(mat) || mat === this.ringMat) continue;
        visited.add(mat);
        mat.emissiveIntensity = ((mat.userData.i as number | undefined) ?? 1) * glowIntensityMul;
      }
    }

    this.syncStreetLamps(dt, immediate);
    this.syncVehicleLightVisibility(this.currentGroup);
    this.syncVehicleLightVisibility(this.outgoingGroup);
    return nightHours;
  }

  private syncVehicleLightVisibility(group: THREE.Object3D | null): void {
    if (!group) return;
    let list = group.userData.vehicleLightEffectMeshes as
      | Array<{ mesh: THREE.Mesh; isPool: boolean }>
      | undefined;
    if (!list) {
      list = [];
      group.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh && obj.userData?.vehicleLightEffect) {
          const mat = (obj as THREE.Mesh).material as THREE.ShaderMaterial | undefined;
          const isPool = Boolean(mat?.uniforms && 'uRain' in mat.uniforms);
          list!.push({ mesh: obj as THREE.Mesh, isPool });
        }
      });
      group.userData.vehicleLightEffectMeshes = list;
    }
    if (list.length === 0) return;
    const showLights = WU.vehicleNightLit.value > 0.12;
    const showPools = showLights && WU.rain.value > 0.3;
    for (let i = 0; i < list.length; i++) {
      const entry = list[i];
      entry.mesh.visible = entry.isPool ? showPools : showLights;
    }
  }

  private isCoastalLandmark(group: THREE.Object3D | null = this.currentGroup): boolean {
    return (
      (group?.userData.biome as string | undefined) === 'coastal' ||
      LANDMARKS[this.activeIndex]?.biome === 'coastal'
    );
  }

  /**
   * Register all coastal water surface meshes (plus tide-riding surf rings) so
   * tidal oscillation never drifts when landmarks are recycled from the LRU cache.
   */
  private collectCoastalWaterSurfaces(group: THREE.Object3D | null): void {
    this.coastalWaterMeshes = [];
    this.coastalTideIndicator = null;
    this.coastalSurfSpray = null;
    if (!group || !this.isCoastalLandmark(group)) return;
    const pureWaterMeshes: THREE.Mesh[] = [];
    group.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      if (obj.userData.isCoastalTideIndicator || obj.userData.isCoastalMarineEffect) return;
      let isWater = obj.userData.isWaterSurface === true || obj.userData.tracksCoastalTide === true;
      if (!isWater) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (let i = 0; i < mats.length; i++) {
          if (mats[i]?.userData?.isWaterSurface === true) {
            isWater = true;
            break;
          }
        }
      }
      if (!isWater) return;
      const storedBase = obj.userData.baseWaterY as number | undefined;
      const baseY = typeof storedBase === 'number' ? storedBase : obj.position.y;
      obj.userData.baseWaterY = baseY;
      this.coastalWaterMeshes.push({ mesh: obj, baseY });
      if (obj.userData.isWaterSurface === true) {
        pureWaterMeshes.push(obj);
      }
    });

    const probeMeshes =
      pureWaterMeshes.length > 0
        ? pureWaterMeshes
        : this.coastalWaterMeshes
            .map((entry) => entry.mesh)
            .filter((m): m is THREE.Mesh => m instanceof THREE.Mesh);

    const cachedIndicator = group.userData.coastalTideIndicator as
      | CoastalTideIndicatorHandle
      | undefined;
    if (cachedIndicator) {
      this.coastalTideIndicator = cachedIndicator;
    } else {
      const anchor = findCoastalTideAnchor(group, probeMeshes);
      if (anchor) {
        const handle = createCoastalTideIndicator(anchor.waterY);
        handle.group.position.set(anchor.x, 0, anchor.z);
        // Orient tide scale face outward toward camera foreground
        handle.group.rotation.y = Math.atan2(anchor.x, Math.max(2.5, anchor.z + 2.5));
        group.add(handle.group);
        group.userData.coastalTideIndicator = handle;
        this.coastalTideIndicator = handle;
      }
    }

    const cachedSurfSpray = group.userData.coastalSurfSpray as
      | CoastalSurfAndSprayHandle
      | undefined;
    if (cachedSurfSpray) {
      this.coastalSurfSpray = cachedSurfSpray;
      this.gpuParticles?.setCoastalSites(cachedSurfSpray.sites);
    } else {
      const sites = findCoastalShorelineSites(group, probeMeshes);
      if (sites.length > 0) {
        const surfHandle = createCoastalSurfAndSpray(sites);
        group.add(surfHandle.group);
        group.userData.coastalSurfSpray = surfHandle;
        this.coastalSurfSpray = surfHandle;
        this.gpuParticles?.setCoastalSites(sites);
      } else {
        this.gpuParticles?.setCoastalSites([]);
      }
    }
  }

  /**
   * Subtly oscillate water surface meshes on coastal landmarks across the
   * 24-hour cycle to simulate semidiurnal tides, spring/neap lunar range, and
   * drive the 3D harbour tide gauge + shoreline wave breakers & sea-spray.
   */
  updateCoastalTide(dt = 0, immediate = false): void {
    if (this.coastalWaterMeshes.length === 0) {
      this.coastalTideOffset = 0;
      WU.coastalTide.value = 0;
      WU.coastalTideNorm.value = 0.5;
      if (this.coastalTideIndicator) {
        this.coastalTideIndicator.group.visible = false;
      }
      if (this.coastalSurfSpray) {
        this.coastalSurfSpray.group.visible = false;
      }
      this.gpuParticles?.setCoastalSites([]);
      return;
    }
    const target = this.isStudio()
      ? 0
      : computeCoastalTideOffset(
          this.weather.current.timeOfDay,
          this.shaderTime,
          this.motionScale,
          this.lunarPhaseInfo.tidalRangeMultiplier
        );
    const rate = immediate || this.motionScale === 0 ? 1 : Math.min(1, dt * 4.5);
    this.coastalTideOffset = immediate
      ? target
      : this.coastalTideOffset + (target - this.coastalTideOffset) * rate;
    WU.coastalTide.value = this.coastalTideOffset;
    const minOff = TIDE_CENTER_OFFSET - TIDE_HALF_AMPLITUDE * 1.24;
    const tideNorm = THREE.MathUtils.clamp(
      (this.coastalTideOffset - minOff) / (TIDE_HALF_AMPLITUDE * 2.48),
      0,
      1
    );
    WU.coastalTideNorm.value = tideNorm;
    for (let i = 0; i < this.coastalWaterMeshes.length; i++) {
      const entry = this.coastalWaterMeshes[i];
      if (entry.mesh.userData.shaderHandlesTide) continue;
      entry.mesh.position.y = entry.baseY + this.coastalTideOffset;
    }
    this.coastalTideIndicator?.update({
      tideOffset: this.coastalTideOffset,
      lunar: this.lunarPhaseInfo,
      elapsed: this.shaderTime,
      nightStrength: WU.lit.value,
      moonRadiance: WU.moonRadiance.value,
      isStudio: this.isStudio(),
      dt,
      motionScale: this.motionScale,
      immediate,
    });
    const useGpuSpray = Boolean(this.gpuParticles?.hasCoastalSites);
    const surfPointScale = Math.min(260, Math.max(110, this.viewportHeight * 0.24));
    const surfOpts = this.coastalSurfOpts;
    surfOpts.tideOffset = this.coastalTideOffset;
    surfOpts.tideNorm = tideNorm;
    surfOpts.tidalRangeMultiplier = this.lunarPhaseInfo.tidalRangeMultiplier;
    surfOpts.elapsed = this.shaderTime;
    surfOpts.wind = this.weather.current.wind;
    surfOpts.windDir = WU.windDir.value;
    surfOpts.sun = WU.sun.value;
    surfOpts.hor = WU.sunHor.value;
    surfOpts.moonRadiance = WU.moonRadiance.value;
    surfOpts.rain = this.weather.current.rain;
    surfOpts.isStudio = this.isStudio();
    surfOpts.pointScale = surfPointScale;
    surfOpts.hideSprayPoints = useGpuSpray;
    this.coastalSurfSpray?.update(surfOpts);
    if (this.gpuParticles) {
      const coastalOpts = this.gpuCoastalOpts;
      coastalOpts.tideOffset = this.coastalTideOffset;
      coastalOpts.tideNorm = tideNorm;
      coastalOpts.tidalRangeMultiplier = this.lunarPhaseInfo.tidalRangeMultiplier;
      coastalOpts.wind = this.weather.current.wind;
      coastalOpts.windDir = WU.windDir.value;
      coastalOpts.sun = WU.sun.value;
      coastalOpts.hor = WU.sunHor.value;
      coastalOpts.moonRadiance = WU.moonRadiance.value;
      coastalOpts.isStudio = this.isStudio();
      coastalOpts.pointScale = surfPointScale;
      coastalOpts.storm = this.weather.current.storm;
      coastalOpts.rain = this.weather.current.rain;
      coastalOpts.fog = this.weather.current.fog;
      coastalOpts.night = this.weather.current.night;
      this.gpuParticles.updateCoastal(dt, coastalOpts);
    }
  }

  private isDaylightBirdsActive(): boolean {
    return (
      this.heroRoot.visible &&
      !this.globe.isOpen &&
      !this.places.isOpen &&
      isDaylightForBirds(
        this.isNighttimeHours(),
        this.isStudio(),
        this.weather.current.rain,
        this.weather.current.storm
      )
    );
  }

  /**
   * Spawn a composite daylight bird model circling above or landing on the
   * active landmark when daylight conditions allow.
   */
  spawnDaylightBird(): boolean {
    if (!this.isDaylightBirdsActive()) return false;
    return this.daylightBirds.spawnBird(false);
  }

  /**
   * Periodically spawn and animate circling/landing birds during daylight hours
   * and gently scatter them away at dusk, night, storms, or Studio mode.
   */
  updateDaylightBirds(dt = 0, immediate = false): void {
    this.daylightBirds.update(
      dt,
      this.shaderTime,
      this.isDaylightBirdsActive(),
      this.weather.current.wind,
      WU.windDir.value,
      this.motionScale,
      immediate
    );
  }

  /**
   * Modulate shader-driven tree/shrub/grass wind sway and update directional
   * CPU-hinged foliage sway according to current weather wind intensity.
   */
  updateFoliageWindSway(dt = 0, immediate = false): void {
    const studio = this.isStudio();
    const targetWind = studio
      ? 0
      : computeFoliageWindStrength(
          this.weather.current.wind,
          this.weather.current.storm,
          this.weather.current.rain,
          this.shaderTime,
          this.motionScale
        );
    const windRate = immediate || this.motionScale === 0 ? 1 : 1 - Math.exp(-Math.max(dt, 0) * 3.8);
    WU.foliageWind.value += (targetWind - WU.foliageWind.value) * windRate;

    const effectiveWind = WU.foliageWind.value;
    const wx = WU.windDir.value.x;
    const wz = WU.windDir.value.y;
    for (let i = 0; i < swayItems.length; i++) {
      const sw = swayItems[i];
      if (sw.o.userData.baseRx === undefined) sw.o.userData.baseRx = sw.o.rotation.x;
      if (sw.o.userData.baseRz === undefined) sw.o.userData.baseRz = sw.o.rotation.z;
      const baseRx = sw.o.userData.baseRx as number;
      const baseRz = sw.o.userData.baseRz as number;
      if (studio) {
        sw.o.rotation.x = baseRx;
        sw.o.rotation.z = baseRz;
        continue;
      }
      const wave = computeFoliageSwayAngle(
        this.shaderTime,
        sw.ph,
        sw.sp,
        sw.a,
        effectiveWind,
        this.motionScale
      );
      const lean = Math.min(0.14, effectiveWind * sw.a * 0.65);
      const disp = wave + lean;
      sw.o.rotation.z = baseRz - wx * disp;
      sw.o.rotation.x = baseRx + wz * disp * 0.72;
    }
  }

  /**
   * The stand's own outer boundary for a landmark group: the pilot plinth's
   * silhouette when the site has one, otherwise the engine's square plate.
   */
  private standPolygonFor(group: THREE.Group): StandPolygon {
    const outline = group.userData.standOutline as
      | ReadonlyArray<readonly [number, number]>
      | undefined;
    if (outline && outline.length >= 3) return outline;
    return defaultStandPolygon(STAND_HALF);
  }

  /**
   * Re-anchors the stand geometry after a fit changed the group's transform.
   *
   * The stand is the container, so it must keep the size it was built at: a
   * content fit that scales the group would otherwise shrink the cut block
   * away from the engine's stand plate and open a seam around the diorama.
   */
  private restoreStandTransform(
    group: THREE.Group,
    scale: number,
    baseScale: number,
    baseX: number,
    baseZ: number,
    posX: number,
    posZ: number
  ): void {
    if (scale === 0 || !Number.isFinite(scale)) return;
    const inv = baseScale / scale;
    const ox = (baseX - posX) * inv;
    const oz = (baseZ - posZ) * inv;
    const cached = group.userData.standRoots as THREE.Object3D[] | undefined;
    let roots: THREE.Object3D[];
    if (cached) {
      roots = cached;
    } else {
      roots = [];
      group.traverse((obj) => {
        if (!obj.userData.standGeometry) return;
        // Nested stand parts inherit their parent's correction.
        if (obj.parent && obj.parent.userData.standGeometry) return;
        roots.push(obj);
      });
      group.userData.standRoots = roots;
    }
    for (const obj of roots) {
      const authored = (obj.userData.standAuthored as
        | { s: number; px: number; py: number; pz: number }
        | undefined) ?? {
        s: obj.scale.x,
        px: obj.position.x,
        py: obj.position.y,
        pz: obj.position.z,
      };
      obj.userData.standAuthored = authored;
      obj.scale.setScalar(authored.s * inv);
      obj.position.set(authored.px * inv + ox, authored.py, authored.pz * inv + oz);
    }
  }

  /**
   * Scale and centre a freshly built diorama onto the plinth using the same
   * pure fit maths the audit uses. Applied at build time so cached, prewarmed
   * and freshly built groups all share the transform before anchors, markers,
   * cutaway entries, shadow bounds and camera framing are collected.
   *
   * The fit is silhouette-aware: a pilot plinth's chamfered corners are part
   * of its boundary, so content is fitted to the stand's real footprint
   * rather than to a square that would let it spill over a corner. The stand
   * geometry itself is excluded from the measurement and re-anchored
   * afterwards, so the cut block always keeps the size it was built at.
   */
  private fitGroupToPlinth(group: THREE.Group): void {
    // Re-runnable: restore the builder's transform first so repeated fits
    // (build + mount, or a cached group revisited) never compound scale/offset.
    let authored = group.userData.plinthAuthored as
      | { sx: number; x: number; z: number }
      | undefined;
    if (!authored) {
      authored = { sx: group.scale.x, x: group.position.x, z: group.position.z };
      group.userData.plinthAuthored = authored;
    }
    const standPolygon = insetStandPolygon(this.standPolygonFor(group), STAND_MARGIN);
    let fit: ReturnType<typeof fitBoundsToStand> | null = null;
    let fits = false;
    // The first bounds query after a transform restore can see stale child
    // matrices (e.g. a bridge deck revealed by LOD selection). Re-measure from
    // the authored transform until the verified footprint is actually inside
    // the stand; three passes is ample for the layouts in this app.
    for (let pass = 0; pass < 3; pass++) {
      group.scale.setScalar(authored.sx);
      // Preserve any authored Y placement; only centre the X/Z footprint.
      group.position.x = authored.x;
      group.position.z = authored.z;
      this.restoreStandTransform(
        group,
        authored.sx,
        authored.sx,
        authored.x,
        authored.z,
        authored.x,
        authored.z
      );
      const box = this.computeDioramaBounds(group, true, true);
      if (box.isEmpty()) return;
      fit = fitBoundsToStand(
        {
          minX: box.min.x,
          maxX: box.max.x,
          minZ: box.min.z,
          maxZ: box.max.z,
        },
        standPolygon
      );
      group.scale.setScalar(authored.sx * fit.scale);
      group.position.x = authored.x + fit.offsetX;
      group.position.z = authored.z + fit.offsetZ;
      this.restoreStandTransform(
        group,
        authored.sx * fit.scale,
        authored.sx,
        authored.x,
        authored.z,
        authored.x + fit.offsetX,
        authored.z + fit.offsetZ
      );
      const fittedBox = this.computeDioramaBounds(group, true, true);
      fits = boundsFitStand(
        {
          minX: fittedBox.min.x,
          maxX: fittedBox.max.x,
          minZ: fittedBox.min.z,
          maxZ: fittedBox.max.z,
        },
        standPolygon
      );
      if (fits) break;
    }
    if (!fit) return;
    group.userData.plinthFit = fit;
    group.userData.needsPlinthScale = fit.scale < 0.999;
    group.userData.fitsPlinth = fits;
    group.userData.standPolygon = standPolygon;
    if (this.standAuditEnabled) {
      const audit = auditStandContainment(group, standPolygon, {
        maxVertexSamples: 256,
      });
      group.userData.standAudit = audit;
      if (!audit.ok) {
        console.warn(
          `[citylit] stand overflow: ${audit.worst.toFixed(3)} outside the stand —`,
          audit.offenders.map((o) => `${o.label} (+${o.overflow.toFixed(3)})`).join(', ')
        );
      }
    }
  }

  /** Dev-only: run the stand containment audit on every built landmark. */
  standAuditEnabled = false;

  /** Dev-only: run geometry integrity checks on every built landmark. */
  geometryAuditEnabled = false;

  /**
   * Dev-only (?ground=1): prove every tyred, footed and legged prop actually
   * touches the surface under it. Off by default: the gate ray-casts every
   * contact point of every prop each time a landmark is built.
   */
  groundAuditEnabled = new URLSearchParams(location.search).has('ground');

  /** Dev-only: the last containment audit for the mounted landmark. */
  get standAudit(): StandAudit | undefined {
    return this.currentGroup?.userData.standAudit as StandAudit | undefined;
  }

  /**
   * Dev-only grounding audit: what does every prop actually stand on?
   *
   * A prop's origin is not its contact patch, so anything that declared contact
   * points is sampled at those points. Older builders that never declared any
   * fall back to their origin so they still get checked. The report is the same
   * shape the settle stage reads, so "settled" and "grounded" cannot disagree.
   */
  private auditLandmarkGrounding(group: THREE.Group): GroundingReport {
    group.updateMatrixWorld(true);
    const anchored: THREE.Object3D[] = [];
    const samples: GroundSample[] = [];
    const world = this.settleWorldTmp;
    group.traverse((object) => {
      if (object.userData.groundAnchor || object.userData.isVehicle) anchored.push(object);
    });
    if (!anchored.length) return auditGrounding(samples, () => null);
    // Exclude the props themselves from the ray targets, not the whole group:
    // ignoring everything leaves the probe with nothing to hit and reports every
    // prop as unsupported, which is exactly how this audit lied the first time.
    const probe = makeGroundProbe(group, anchored);
    for (const object of anchored) {
      const anchor = object.userData.groundAnchor as GroundAnchor | undefined;
      if (!anchor) {
        object.getWorldPosition(world);
        samples.push({
          label: object.name || `vehicle#${object.id}`,
          x: world.x,
          y: world.y,
          z: world.z,
        });
        continue;
      }
      // Sample the contact points, not the origin: a figure's origin is the middle
      // of its stride, so an origin test calls a person hovering even when their
      // soles are exactly on the plaza.
      const baseLabel = object.name || anchor.label;
      const label = `${baseLabel}#${object.id}`;
      for (const point of anchor.points) {
        world.set(point.x, point.y, point.z).applyMatrix4(object.matrixWorld);
        samples.push({ label, x: world.x, y: world.y, z: world.z });
      }
    }
    return auditGrounding(samples, probe, { spreadByLabel: { person: 0.55 } });
  }

  /**
   * Drop every prop that declared contact points onto the surface beneath it.
   *
   * The correction is the median offset across all of a prop's points, so one
   * foot over a kerb does not drag the whole figure under the road. Returns the
   * number of props moved, which the diagnostics report and the audit both read.
   */
  private *settleGroundedProps(group: THREE.Object3D, maxSnap = 2): Generator<void, number> {
    const anchored: THREE.Object3D[] = [];
    anchored.length = 0;
    group.traverse((object) => {
      if (object.userData.groundAnchor) anchored.push(object);
    });
    if (!anchored.length) return 0;
    group.updateMatrixWorld(true);
    // Exclude the props themselves, not every object: excluding the whole group
    // leaves the probe with no targets and nothing would ever be measured.
    const probe = makeGroundProbe(group, anchored);
    const deltas: number[] = [];
    const world = this.settleWorldTmp;
    const scale = this.settleScaleTmp;
    const pending: { object: THREE.Object3D; delta: number }[] = [];
    for (const object of anchored) {
      yield;
      const anchor = object.userData.groundAnchor as GroundAnchor;
      deltas.length = 0;
      for (const point of anchor.points) {
        world.set(point.x, point.y, point.z).applyMatrix4(object.matrixWorld);
        const surface = probe(world.x, world.z, world.y + 0.25);
        if (surface === null) continue;
        const delta = surface - world.y;
        if (Math.abs(delta) <= maxSnap) deltas.push(delta);
      }
      const delta = settleOffset(deltas);
      if (delta === null || Math.abs(delta) < 1e-3) continue;
      const parent = object.parent ?? group;
      // The group hierarchy was updated once above and offsets are staged.
      scale.setFromMatrixScale(parent.matrixWorld);
      const sy = scale.y > 1e-6 ? scale.y : 1;
      pending.push({ object, delta: delta / sy });
    }
    for (const { object, delta } of pending) object.position.y += delta;
    anchored.length = 0;
    deltas.length = 0;
    if (pending.length) group.updateMatrixWorld(true);
    return pending.length;
  }
  private buildLandmarkGroup(index: number, deferBake = false): THREE.Group {
    return drainSteps(this.landmarkBuildSteps(index, deferBake));
  }

  private readonly readingLandmarks = new WeakSet<THREE.Group>();
  private readonly pendingSnapshots = new WeakMap<THREE.Group, LandmarkGeometry>();
  private batchLandmark(group: THREE.Group) {
    const cache = this.pendingSnapshots.get(group);
    group.userData.staticBatchReport = batchStaticMeshes(group, cache);
    cache?.commit();
    this.pendingSnapshots.delete(group);
  }

  private *landmarkBuildSteps(
    index: number,
    deferBake: boolean,
    thumbnail = false
  ): Generator<void, THREE.Group> {
    const meta = LANDMARKS[index];
    const builder = getLoadedLandmarkBuilder(meta.k);
    const group = builder?.steps ? yield* builder.steps() : builder ? builder() : new THREE.Group();
    yield;
    // Contact first, then everything else. A tyre, a foot or a bench leg that
    // floats is dropped onto the surface under it before the audit and the
    // light bake read the layout: settlement is a build gate, not an afterthought.
    group.userData.groundedProps = yield* this.settleGroundedProps(group);
    yield;
    // Vehicles that never declared contact points still get the wider sweep,
    // so no hand-typed Y can leave a car standing in the air.
    settleVehicles(group);
    yield;
    const cache =
      this.isSoftwareGl || thumbnail ? undefined : new LandmarkGeometry(meta.k, deferBake);
    if (cache) this.pendingSnapshots.set(group, cache);
    // Depth cue: bake pocket occlusion + sky exposure into the vertex colours.
    // The idle prewarm defers this: the bake is the single most expensive part
    // of a build, and a deferred group renders un-baked for a moment while the
    // job drains in idle slices (drained early if the landmark is shown first).
    if (deferBake) {
      this.deferredBakeJobs.set(group, createSurfaceBakeJob(group, {}, undefined, cache));
      this.scheduleBakeSlice();
    } else {
      group.userData.surfaceBake = bakeGroupSurfaces(group, {}, cache);
    }
    // Contact pooling: every prop that has just been placed drops a soft dark
    // patch at its footprint. At diorama scale this is the cheap trick that
    // glues a hundred small things to the ground; without it every figure
    // reads as a decal pasted on the plaza, however good the mesh is.
    stampContactShadowsFromMeshes(group);
    finalizeContactShadows(group);
    if (this.groundAuditEnabled) {
      // Tick-driven props only reach their real pose after one animation step:
      // a car that follows a route sits at the origin until the first tick, and
      // auditing that build-time pose reports a floating car that the player
      // never sees. Step the group once so the audit judges the layout on
      // screen rather than the layout before it was moved into place.
      const tick = group.userData.tick as ((t: number, lit: number) => void) | undefined;
      if (tick) tick(0, 0);
      const grounding = this.auditLandmarkGrounding(group);
      group.userData.groundAudit = grounding;
      if (!grounding.ok) {
        console.warn(
          `[citylit] grounding audit failed for ${meta.k} — ${grounding.offenders.length} contact points off the ground`,
          grounding.offenders.slice(0, 8)
        );
      }
    }
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh && !obj.userData.noShadow) {
        const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
        const transparent = Boolean(mat && mat.transparent && mat.opacity < 0.85);
        let tinyStatic = false;
        if (!transparent && !(obj instanceof THREE.InstancedMesh) && obj.geometry) {
          if (!obj.geometry.boundingBox) obj.geometry.computeBoundingBox();
          const bb = obj.geometry.boundingBox;
          if (bb) {
            bb.getSize(this.tmpCasterSize);
            if (this.tmpCasterSize.length() < 0.09) tinyStatic = true;
          }
        }
        obj.castShadow = !this.isSoftwareGl && !transparent && !tinyStatic;
        obj.receiveShadow = !this.isSoftwareGl;
      }
    });
    if (!deferBake) {
      this.batchLandmark(group);
    }
    this.fitGroupToPlinth(group);
    if (this.geometryAuditEnabled) {
      const audit = auditLandmarkGeometry(group);
      group.userData.geometryAudit = audit;
      const openShells: { label: string; edges: number }[] = [];
      group.traverse((object) => {
        if (!(object as THREE.Mesh).isMesh) return;
        if (object.userData.openShellAllowed) return;
        const geometry = (object as THREE.Mesh).geometry;
        if (!geometry?.index || geometry.index.count > 600_000) return;
        const shell = auditOpenShells(geometry.index.array, geometry.attributes.position.count);
        if (shell.boundaryEdges > 0) {
          openShells.push({
            label: object.name || `mesh#${object.id}`,
            edges: shell.boundaryEdges,
          });
        }
      });
      group.userData.openShells = openShells;
      if (openShells.length > 0) {
        console.warn(
          `[citylit] ${openShells.length} open shells in ${meta.k} (uncapped ribbon ends):`,
          openShells.slice(0, 8)
        );
      }
      if (!audit.ok) {
        console.warn(
          `[citylit] geometry audit failed for ${meta.k} (${audit.triangles.toLocaleString()} triangles) —`,
          audit.issues.slice(0, 12).join('; ')
        );
      }
    }
    return group;
  }

  private collectHoverTargetData(group: THREE.Group): {
    meshes: THREE.Object3D[];
    sphere: THREE.Sphere;
  } {
    const meshes: THREE.Object3D[] = [];
    group.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh) || !obj.visible) return;
      if (obj.userData.noDissolve && obj.userData.noShadow && obj.userData.cannotReceiveAO) {
        return;
      }
      meshes.push(obj);
    });
    const sphere = new THREE.Sphere();
    this.computeDioramaBounds(group, false, false).getBoundingSphere(sphere);
    sphere.radius = Math.max(2.5, sphere.radius + 0.6);
    return { meshes, sphere };
  }

  private deferSpeculation(index?: number): boolean {
    return (
      (this.isUserOrbiting || this.dissolvePhase !== 0) &&
      (index === undefined || index !== this.pendingIndex)
    );
  }

  // A nested setTimeout(0) pays the browser's timer clamp on every slice.
  // Yield to rendering and input, then resume an explicit selection promptly.
  private resumeBuild(run: () => void) {
    const scheduler = (window as Window & { scheduler?: { yield?: () => Promise<void> } })
      .scheduler;
    if (scheduler?.yield) void scheduler.yield().then(run, run);
    else window.setTimeout(run, 0);
  }

  /**
   * Build and compile a single upcoming/previous landmark while idle and hold up
   * to 4 entries in an LRU pool so switches cost neither a rebuild nor a shader link.
   */
  private prewarmLandmarkIndex(targetIndex: number): void {
    if (
      this.disposed ||
      this.isSoftwareGl ||
      this.getMaxLandmarkCacheSize() === 0 ||
      this.globe.isOpen ||
      this.places.isOpen ||
      (targetIndex === this.activeIndex && this.pendingIndex !== targetIndex) ||
      this.landmarkCache.has(targetIndex) ||
      this.prewarmInFlight.has(targetIndex)
    ) {
      return;
    }

    const meta = LANDMARKS[targetIndex];
    const source = this.activeIndex;
    const obsolete = () =>
      targetIndex !== this.pendingIndex &&
      targetIndex !== this.predictedIndex &&
      source !== this.activeIndex;
    if (!isLandmarkBuilderLoaded(meta.k)) {
      if (!shouldPrefetchBuilders()) return;
      this.prewarmInFlight.add(targetIndex);

      void loadLandmarkBuilder(meta.k)
        .then(() => {
          this.prewarmInFlight.delete(targetIndex);
          if (obsolete()) return;
          if (
            !this.disposed &&
            !this.globe.isOpen &&
            !this.places.isOpen &&
            (targetIndex !== this.activeIndex || this.pendingIndex === targetIndex)
          ) {
            this.prewarmLandmarkIndex(targetIndex);
          }
        })
        .catch(() => {
          this.prewarmInFlight.delete(targetIndex);
        });
      return;
    }

    // Start one indexed read alongside the builder. Don't count time spent
    // in foreground build slices against the storage fallback deadline.
    const hydration = preloadLandmark(landmarkKey(meta.k, true));
    const steps = this.landmarkBuildSteps(targetIndex, true);
    const glow: THREE.MeshStandardMaterial[] = [],
      sway: SwayItem[] = [],
      wet: WetMaterialEntry[] = [];
    this.prewarmInFlight.add(targetIndex);
    const slice = () => {
      if (this.disposed || obsolete()) {
        this.prewarmInFlight.delete(targetIndex);
        return;
      }
      if (
        this.deferSpeculation(targetIndex) ||
        (targetIndex !== this.pendingIndex &&
          (this.paused ||
            document.hidden ||
            (targetIndex !== this.intentIndex && this.backgroundBudget.remaining <= 0)))
      ) {
        window.setTimeout(slice, this.paused || document.hidden ? 200 : 12);
        return;
      }
      const g = glowMaterials.length,
        s = swayItems.length,
        w = wetMaterials.length;
      let step: IteratorResult<void, THREE.Group>;
      try {
        step = this.runBuildSlice(targetIndex, steps);
      } catch {
        this.prewarmInFlight.delete(targetIndex);
        return;
      } finally {
        // Each slice owns only its additions. The visible landmark can change
        // while this builder is suspended, so never restore an old snapshot.
        glow.push(...glowMaterials.splice(g));
        sway.push(...swayItems.splice(s));
        wet.push(...wetMaterials.splice(w));
      }
      if (!step.done) {
        if (this.pendingIndex === targetIndex) this.resumeBuild(slice);
        else window.setTimeout(slice, 0);
        return;
      }
      const group = step.value;
      // activeIndex changes on selection. Only discard a late result after
      // the mount has consumed pendingIndex, or if a cache entry won the race.
      if (
        (this.activeIndex === targetIndex && this.pendingIndex !== targetIndex) ||
        this.landmarkCache.has(targetIndex)
      ) {
        this.prewarmInFlight.delete(targetIndex);
        this.disposeTransientResources(group);
        return;
      }
      const hover = this.collectHoverTargetData(group);
      const entry = {
        group,
        glow,
        sway,
        wet,
        nightEmissives: collectNightEmissives(group, this.ringMat),
        hoverMeshes: hover.meshes,
        hoverSphere: hover.sphere,
      };
      const maxCache = this.getMaxLandmarkCacheSize();
      if (maxCache === 0) {
        this.prewarmInFlight.delete(targetIndex);
        this.disposeTransientResources(entry.group);
        return;
      }
      this.trimLandmarkCache(maxCache - 1);
      this.landmarkCache.set(targetIndex, entry);
      this.lastGlowLit = -1;

      this.prewarmTargetByGroup.set(group, targetIndex);
      this.readingLandmarks.add(group);
      const timer = window.setTimeout(() => this.readingLandmarks.delete(group), 150);
      void hydration.finally(() => {
        window.clearTimeout(timer);
        this.readingLandmarks.delete(group);
      });
      this.trimLandmarkCache(maxCache);
    };
    slice();
  }

  private runBuildSlice(index: number, steps: Generator<void, THREE.Group>) {
    const start = performance.now();
    const background = index !== this.pendingIndex && index !== this.intentIndex;
    const deadline =
      start + (background ? this.backgroundBudget.remaining : this.pendingIndex === index ? 6 : 4);
    let step;
    do {
      step = steps.next();
    } while (!step.done && performance.now() < deadline);
    if (background) this.backgroundBudget.charge(start, performance.now());
    return step;
  }

  /** Drain a deferred bake and collect the final static batches for a landmark. */
  private finalizeLandmarkGroupBake(group: THREE.Group): void {
    const pendingBake = this.deferredBakeJobs.get(group);
    if (pendingBake) {
      this.deferredBakeJobs.delete(group);
      group.userData.surfaceBake = pendingBake.finish();
    }
    if (!group.userData.staticBatchReport) {
      this.batchLandmark(group);
      this.residentBytes.delete(group);
    }
  }

  /**
   * Compile a group's materials, then wait asynchronously for their programs to
   * finish linking before the first draw.
   *
   * three's first draw calls `getProgramParameter(ACTIVE_UNIFORMS)` through
   * `program.getUniforms()`. On ANGLE/D3D11 that query blocks the main thread
   * until the driver finishes compiling the shader (measured 0.8-1.4 s per
   * program, 15-20 s for a whole landmark). `KHR_parallel_shader_compile` lets us
   * poll `isReady()` without blocking, so we wait here and warm the uniform
   * cache in small slices instead of freezing the frame that first draws a landmark.
   */
  private sceneWarmPromise: Promise<void> | null = null;

  private resetSwitchAbort(): AbortSignal {
    this.switchAbortController?.abort();
    const controller = new AbortController();
    this.switchAbortController = controller;
    return controller.signal;
  }

  private async stagePlaceSliceForReveal(root: THREE.Group, reveal: () => void): Promise<void> {
    if (this.disposed) return;
    if (this.rendererBackend !== 'webgl' || this.isSoftwareGl) {
      reveal();
      return;
    }
    const signal = this.switchAbortController?.signal;
    const uninitialized = collectUninitializedTextures(root, this.renderer);
    if (uninitialized.length > 0) {
      await uploadUninitializedTexturesPerFrame(uninitialized, this.renderer, {
        signal,
        isAborted: () => this.disposed || !root.parent,
      });
    }
    if (this.disposed || signal?.aborted || !root.parent) return;
    const pendingCompile = this.compileObjectForComposer(root, true);
    if (pendingCompile) {
      try {
        await pendingCompile;
      } catch {
        // Fallback to ordinary draw-time compilation if the driver rejects compileAsync.
      }
    }
    if (this.disposed || signal?.aborted || !root.parent) return;
    reveal();
  }

  private warmGroupShaders(group: THREE.Group, signal?: AbortSignal): Promise<void> {
    if (group.userData.shadersReady) return Promise.resolve();
    const existing = this.shaderWarmPromises.get(group);
    if (existing) return existing;
    const promise = Promise.all([
      this.earlyShaderWarms.get(group),
      this.warmObjectShaders(group),
      this.uploadGroupTextures(group, signal),
    ]).then(async () => {
      if (this.disposed || signal?.aborted) {
        this.shaderWarmPromises.delete(group);
        return;
      }
      if (
        group.parent &&
        // The boot batch already covers visible shaders for the linear composer
        // target, and warmObjectShaders compiles group variants against that
        // target. Only fall back to compileAsync when no composer target exists.
        !this.composer &&
        (this.initialShaderWarmComplete || this.qualityIndex >= 3) &&
        this.rendererBackend === 'webgl' &&
        !this.isSoftwareGl &&
        typeof this.renderer.compileAsync === 'function'
      ) {
        try {
          await this.renderer.compileAsync(group, this.camera, this.scene);
        } catch {
          // Ignore compileAsync errors on constrained drivers; draw-time compile remains active.
        }
      }
      if (this.disposed || signal?.aborted) {
        this.shaderWarmPromises.delete(group);
        return;
      }
      this.shaderVariants.delete(group);
      group.userData.shadersReady = true;
    });
    this.shaderWarmPromises.set(group, promise);
    return promise;
  }

  /**
   * Upload each uninitialized landmark texture across consecutive animation frames
   * using spare time before shadersReady reveals the group.
   */
  private async uploadGroupTextures(group: THREE.Group, signal?: AbortSignal): Promise<void> {
    if (this.rendererBackend !== 'webgl' || this.isSoftwareGl || this.disposed) return;
    const textures = collectUninitializedTextures(group, this.renderer);
    if (textures.length === 0) return;
    await uploadUninitializedTexturesPerFrame(textures, this.renderer, {
      batchBudgetMs: () =>
        this.isUserOrbiting
          ? 0
          : !this.initialShaderWarmComplete
            ? 5
            : this.dissolvePhase !== 0
              ? 2
              : Math.min(1, this.backgroundBudget.remaining),
      signal,
      isAborted: () => this.disposed,
    });
  }

  /**
   * Compile every material under `root` and wait until the GPU has linked the
   * programs, then build their uniform caches in small slices. Waits must not
   * block the main thread: the first draw of an unlinked program freezes for
   * about a second per program while `getProgramParameter(ACTIVE_UNIFORMS)`
   * waits for ANGLE/D3D11 to finish linking.
   */
  private warmObjectShaders(root: THREE.Object3D): Promise<void> {
    if (this.rendererBackend !== 'webgl' || !root.children.length)
      return this.warmRootsShaders([root]);
    let variants = this.shaderVariants.get(root);
    if (!variants) {
      variants = new ShaderVariants();
      this.shaderVariants.set(root, variants);
    }
    const target = variants.collect(root);
    return target ? this.warmRootsShaders([target]) : Promise.resolve();
  }

  /**
   * Compile several roots in one batch so the driver can link all of their
   * programs in parallel, then poll and warm them together.
   */
  private warmRootsShaders(
    roots: THREE.Object3D[],
    targetScene: THREE.Scene = this.scene,
    renderTarget: THREE.WebGLRenderTarget | null = this.composer?.readBuffer ?? null
  ): Promise<void> {
    // WebGPU's compile() aliases compileAsync(). Compiling detached roots
    // for the swapchain queues unused pipelines ahead of the first HDR pass.
    // Preserve material adaptation, then let the actual passes build pipelines.
    if (this.renderer.isWebGPU && !this.initialShaderWarmComplete) {
      for (const root of roots) this.renderer.adaptScene(root);
      return Promise.resolve();
    }
    return new Promise<void>((resolve) => {
      const done = () => resolve();
      const compileAll = () => {
        for (const root of roots) this.renderer.compile(root, this.camera, targetScene);
      };
      if (this.disposed || this.rendererBackend !== 'webgl' || this.isSoftwareGl) {
        try {
          compileAll();
        } catch {
          // Ignore warm-up failures on constrained drivers.
        }
        done();
        return;
      }
      const raw = this.renderer.raw as THREE.WebGLRenderer;
      const programs = Array.isArray(raw.info?.programs)
        ? (raw.info.programs as unknown as ShaderProgramHandle[])
        : null;
      if (!programs) {
        try {
          compileAll();
        } catch {
          // Ignore warm-up failures on constrained drivers.
        }
        done();
        return;
      }
      const before = new Set(programs);
      // The hero composer draws into its linear HalfFloat buffer, not the
      // screen: output colour space and tone mapping are part of three's
      // program cache key. Compile against that target so we create the same
      // programs the first composer frame will use, not screen variants.
      const prevTarget = raw.getRenderTarget();
      let switchedTarget = false;
      try {
        const composerTarget = renderTarget;
        if (prevTarget !== composerTarget) {
          raw.setRenderTarget(composerTarget);
          switchedTarget = true;
        }
        compileAll();
      } catch {
        if (switchedTarget) raw.setRenderTarget(prevTarget);
        done();
        return;
      }
      if (switchedTarget) raw.setRenderTarget(prevTarget);
      const targets = new Set<ShaderProgramHandle>();
      for (const program of programs) if (!before.has(program)) targets.add(program);
      // A prior prelink may own the same program. Include only the pending
      // programs actually referenced by this batch before declaring it ready.
      if (this.pendingShaderPrograms.size) {
        const include = (material: THREE.Material) => {
          const data = raw.properties.get(material) as { currentProgram?: ShaderProgramHandle };
          if (data.currentProgram && this.pendingShaderPrograms.has(data.currentProgram))
            targets.add(data.currentProgram);
        };
        for (const root of roots)
          root.traverse((obj) => {
            const material = (obj as THREE.Mesh).material;
            if (Array.isArray(material)) material.forEach(include);
            else if (material) include(material);
          });
      }
      for (const program of targets) this.pendingShaderPrograms.add(program);
      const warmed = new Set<ShaderProgramHandle>();
      const startedAt = performance.now();
      const poll = (): void => {
        if (this.disposed) {
          for (const program of targets) this.pendingShaderPrograms.delete(program);
          resolve();
          return;
        }
        let pending = false;
        const sliceStart = performance.now();
        let warmedThisSlice = 0;
        for (const program of targets) {
          // A program released while another group is warming has no GL handle
          // left; treat it as done so its counter cannot stall later warms.
          if (!program.program) {
            warmed.add(program);
            this.pendingShaderPrograms.delete(program);
            continue;
          }
          let ready = true;
          try {
            ready = typeof program.isReady === 'function' ? program.isReady() : true;
          } catch {
            ready = true;
          }
          if (!ready) {
            pending = true;
            continue;
          }
          if (warmed.has(program)) {
            this.pendingShaderPrograms.delete(program);
            continue;
          }
          const maxWarmPerSlice = this.mobileProfile.isMobileGpu ? 1 : 2;
          if (
            this.initialShaderWarmComplete
              ? warmedThisSlice >= maxWarmPerSlice
              : warmedThisSlice > 0 && performance.now() - sliceStart >= 4
          ) {
            pending = true;
            continue;
          }
          warmed.add(program);
          warmedThisSlice++;
          this.pendingShaderPrograms.delete(program);
          try {
            program.getUniforms?.();
          } catch {
            // Ignore diagnostics failures on constrained drivers.
          }
        }
        if (!pending || performance.now() - startedAt > SHADER_READY_TIMEOUT_MS) {
          for (const program of targets) {
            warmed.add(program);
            this.pendingShaderPrograms.delete(program);
          }
          done();
          return;
        }
        window.setTimeout(poll, 8);
      };
      poll();
    });
  }

  /**
   * Warm the shared hero scene objects (sky, weather, markers, particles,
   * plinth). Skip the hero root (warmed per landmark) and the global globe /
   * places groups, whose hidden materials would compile unused programs. The
   * scene keeps weather, night and atmosphere effects hidden until they are
   * used; compiling them at boot would link many unused programs behind the
   * splash, so boot compiles only the objects that are visible now and the
   * hidden ones warm after the first frame.
   */
  private sceneWarmRoots(): THREE.Object3D[] {
    const skip = new Set<THREE.Object3D>([this.heroRoot, this.globe.group, this.places.group]);
    return this.scene.children.filter((child) => !skip.has(child));
  }

  private warmShadowCaster(): Promise<void> {
    if (this.rendererBackend !== 'webgl' || this.isSoftwareGl || !this.renderer.shadowMap.enabled)
      return Promise.resolve();
    // WebGLShadowMap renders double-sided casters with the scene light
    // counts but no fog, environment or local clipping planes.
    const scene = new THREE.Scene();
    this.scene.traverseVisible((obj) => {
      if ((obj as THREE.Light).isLight) scene.children.push(obj);
    });
    const depth = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
    this.retainedWarmMaterials.push(depth);
    const caster = new THREE.Mesh(new THREE.BoxGeometry(), depth);
    return this.warmRootsShaders([caster], scene).finally(() => caster.geometry.dispose());
  }

  private warmSceneShaders(): Promise<void> {
    if (this.renderer.isWebGPU) return Promise.resolve();
    if (!this.sceneWarmPromise) {
      const roots = this.sceneWarmRoots();
      const visible = new THREE.Group();
      for (const root of roots) {
        this.collectCompileProxies(root, visible, true);
      }

      // Hidden until the first outgoing sweep, but needed on its first frame.
      if (this.rendererBackend === 'webgl' && !this.isSoftwareGl) {
        this.collectCompileProxies(this.dust.points, visible, false);
      }
      this.sceneWarmPromise = this.warmRootsShaders(visible.children.length ? [visible] : roots);
    }
    return this.sceneWarmPromise;
  }

  /** True when the object and all of its ancestors are visible. */
  private isEffectivelyVisible(object: THREE.Object3D): boolean {
    for (let node: THREE.Object3D | null = object; node; node = node.parent) {
      if (!node.visible) return false;
    }
    return true;
  }

  /**
   * Add lightweight proxies for the renderable objects under `root` that match
   * the requested visibility to `target`. Proxies share geometry and materials
   * so three's shader program key matches a real draw without moving or drawing
   * the original objects. `renderer.compile()` walks all objects regardless of
   * `visible`, so this is the only way to compile visible-only variants.
   */
  private collectCompileProxies(
    root: THREE.Object3D,
    target: THREE.Group,
    wantVisible: boolean
  ): void {
    root.traverse((object) => {
      if (this.isEffectivelyVisible(object) !== wantVisible) return;
      const proxy = createCompileProxy(object);
      if (proxy) target.add(proxy);
    });
  }

  private stageCachedGroup(index: number, group: THREE.Group): void {
    if (
      this.predictedIndex !== index ||
      this.rendererBackend !== 'webgl' ||
      this.isSoftwareGl ||
      this.stagingGroups.has(group) ||
      group.userData.uploadReady
    )
      return;
    this.stagingGroups.add(group);
    const draws = this.residentScene.stage(
      this.renderer.raw as THREE.WebGLRenderer,
      this.scene,
      this.camera,
      group
    );
    const run = () => {
      if (
        this.disposed ||
        this.predictedIndex !== index ||
        this.contextLost ||
        this.landmarkCache.get(index)?.group !== group
      ) {
        this.stagingGroups.delete(group);
        return;
      }
      if (
        !this.deferSpeculation() &&
        (this.intentIndex === index || this.backgroundBudget.remaining > 0) &&
        !this.paused &&
        !document.hidden &&
        !this.places.isOpen &&
        !this.globe.isOpen
      ) {
        try {
          const started = performance.now();
          const uploaded = this.intentIndex === index ? advanceUploads(draws) : draws.next().value;
          this.backgroundBudget.charge(started, performance.now());
          if (typeof uploaded === 'number') {
            group.userData.stagedMeshes = uploaded;
            group.userData.uploadReady = true;
            this.stagingGroups.delete(group);
            return;
          }
        } catch {
          // The visible render still has the ordinary Three upload path.
          this.stagingGroups.delete(group);
          return;
        }
      }
      if (this.deferSpeculation() || this.paused || document.hidden) window.setTimeout(run, 160);
      else window.requestAnimationFrame(run);
    };
    window.requestAnimationFrame(run);
  }

  // Dense cold selections can keep the GPU busy for hundreds of ms after
  // the first draw. Spread uploads over the outgoing sweep, then let the
  // visible pass handle anything left when the short staging window expires.
  private async stageIncoming(
    index: number,
    group: THREE.Group,
    vehiclesOnly = false
  ): Promise<void> {
    const entry = this.landmarkCache.get(index);
    if (
      entry?.group !== group ||
      entry.hoverMeshes.length < 120 ||
      this.pendingIndex !== index ||
      !this.canBlendGroup(index, vehiclesOnly) ||
      this.stagingGroups.has(group) ||
      group.userData.uploadReady
    )
      return;
    // Static architecture can be merged. Only pay the extra upload
    // latency for traffic with separately animated vehicle assemblies.
    let vehicles = 0;
    group.traverseVisible((obj) => {
      if (obj.userData.isVehicle) vehicles++;
    });
    if (vehicles < 2) return;
    const draws = this.residentScene.stage(
      this.renderer.raw as THREE.WebGLRenderer,
      this.scene,
      this.camera,
      group,
      vehiclesOnly
    );
    const deadline = performance.now() + 220;
    this.stagingGroups.add(group);
    try {
      while (
        !this.disposed &&
        !this.contextLost &&
        !this.paused &&
        !document.hidden &&
        this.pendingIndex === index &&
        this.landmarkCache.get(index) === entry &&
        performance.now() < deadline
      ) {
        const total = advanceUploads(draws);
        if (total !== null) {
          if (!vehiclesOnly) {
            group.userData.stagedMeshes = total;
            group.userData.uploadReady = true;
          }
          break;
        }
        await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
      }
    } catch {
      // The first visible render can upload any remaining resources.
    } finally {
      this.stagingGroups.delete(group);
    }
  }

  private startGroupShaderWarmup(group: THREE.Group, signal?: AbortSignal): Promise<void> {
    const warm = this.warmGroupShaders(group, signal);
    const index = this.prewarmTargetByGroup.get(group);
    if (index !== undefined) {
      this.prewarmTargetByGroup.delete(group);
      void warm
        .then(() => {
          if (signal?.aborted) return;
          if (this.pendingIndex === index && !this.earlyShaderWarms.has(group))
            return this.stageIncoming(index, group);
          if (this.landmarkCache.get(index)?.group === group) this.stageCachedGroup(index, group);
        })
        .finally(() => this.prewarmInFlight.delete(index));
    }
    return warm;
  }

  /**
   * Resolve once the active hero landmark's shader programs are ready to draw.
   * Boot waits on this behind the splash so the first frame does not freeze.
   */
  private initialShaderWarmPromise: Promise<void> | null = null;
  private initialShaderWarmComplete = false;

  private firstSubmissionPending = false;
  private finishFirstFrame: (() => void) | null = null;
  private readonly firstFrame = new Promise<void>((resolve) => {
    this.finishFirstFrame = resolve;
  });

  waitForFirstLandmarkFrame(): Promise<void> {
    // A paused gallery or a failed builder has no hero draw to wait for.
    return this.paused || !this.currentGroup ? Promise.resolve() : this.firstFrame;
  }

  async waitForActiveShaders(): Promise<void> {
    if (this.initialShaderWarmPromise) return this.initialShaderWarmPromise;
    this.initialShaderWarmPromise = (async () => {
      const groupWarm = this.currentGroup
        ? this.startGroupShaderWarmup(this.currentGroup)
        : new Promise<void>((resolve) => {
            const started = performance.now();
            const check = (): void => {
              if (this.disposed || performance.now() - started > SHADER_READY_TIMEOUT_MS) {
                resolve();
                return;
              }
              if (this.currentGroup) {
                this.startGroupShaderWarmup(this.currentGroup).then(resolve, resolve);
                return;
              }
              window.setTimeout(check, 32);
            };
            check();
          });
      // The first hero frame also draws shared scene objects (sky, weather,
      // markers, particles): compile their programs in parallel with the
      // active landmark's programs, then wait for both batches together.
      const sceneWarm = this.warmSceneShaders();
      const fadeWarm =
        this.rendererBackend === 'webgl' && !this.isSoftwareGl
          ? this.handoff.warm((scene) => this.warmRootsShaders([scene], scene, null))
          : undefined;
      const shadowWarm = this.warmShadowCaster();
      await Promise.all([groupWarm, sceneWarm, fadeWarm, shadowWarm]);
      if (!this.disposed && this.currentGroup && this.renderer.prepareFirstPass) {
        try {
          await Promise.all([
            this.renderer.prepareFirstPass(this.scene, this.camera),
            this.gpuParticles?.ambientReady,
          ]);
        } catch {
          // Drivers without async compilation can still compile at draw time.
        }
      }
      this.initialShaderWarmComplete = true;
    })();
    return this.initialShaderWarmPromise;
  }

  private getMaxLandmarkCacheSize(): number {
    const nav =
      typeof navigator !== 'undefined'
        ? (navigator as Navigator & { deviceMemory?: number })
        : null;
    return computeMaxLandmarkCacheSize({
      qualityIndex: this.qualityIndex,
      isSoftwareGl: this.isSoftwareGl,
      isCompactViewport: isCompactViewport(window.innerWidth, window.innerHeight),
      deviceMemoryGb: nav?.deviceMemory,
      hardwareConcurrency: nav?.hardwareConcurrency,
    });
  }

  private memoryLimitedAt = -1;
  private readonly residentBytes = new WeakMap<THREE.Group, number>();
  private trimLandmarkCache(maxKeep: number): void {
    const pinned = new Set<THREE.Object3D>();
    if (this.currentGroup) pinned.add(this.currentGroup);
    if (this.outgoingGroup) pinned.add(this.outgoingGroup);
    const pendingGroup =
      this.pendingIndex === null ? undefined : this.landmarkCache.get(this.pendingIndex)?.group;
    if (pendingGroup) pinned.add(pendingGroup);

    let evictedAny = false;
    // Keep the most recent entry even if a single large landmark exceeds its share.
    const limit =
      (this.mobileProfile.isMobileGpu || this.getMaxLandmarkCacheSize() <= 1 ? 32 : 128) *
      1024 *
      1024;
    let total = 0;
    for (const { group } of this.landmarkCache.values()) {
      const bytes = this.residentBytes.get(group) ?? estimateResidentBytes(group);
      this.residentBytes.set(group, bytes);
      total += bytes;
    }
    if (total > limit) this.memoryLimitedAt = this.activeIndex;
    while (this.landmarkCache.size > maxKeep || (total > limit && this.landmarkCache.size > 1)) {
      let oldestKey: number | undefined;
      for (const [key, entry] of this.landmarkCache) {
        if (!pinned.has(entry.group)) {
          oldestKey = key;
          break;
        }
      }
      if (oldestKey === undefined) break;
      const evicted = this.landmarkCache.get(oldestKey);
      this.landmarkCache.delete(oldestKey);
      if (evicted) {
        this.deferredBakeJobs.delete(evicted.group);
        total -= this.residentBytes.get(evicted.group) ?? 0;
        const prewarmIndex = this.prewarmTargetByGroup.get(evicted.group);
        if (prewarmIndex !== undefined) {
          this.prewarmTargetByGroup.delete(evicted.group);
          this.prewarmInFlight.delete(prewarmIndex);
        }
        this.disposeTransientResources(evicted.group);
        evictedAny = true;
      }
    }
    if (evictedAny) {
      this.renderer.releaseRenderLists?.();
    }
  }

  /**
   * Drive deferred prewarm bakes in small slices. Each slice drains one job for a
   * few milliseconds of wall time then yields to the event loop, so the bake
   * never becomes a long task. Timer-scheduled (not requestIdleCallback): idle
   * callbacks starve while the render loop keeps the thread busy, which stalled
   * the job to a few dozen milliseconds of progress per 25 s.
   */
  private scheduleBakeSlice(delay = 1): void {
    if (this.bakeSliceIdleId !== null || this.disposed || this.deferredBakeJobs.size === 0) {
      return;
    }
    const tick = () => {
      this.bakeSliceIdleId = null;
      if (this.disposed) return;
      const incoming =
        this.pendingIndex === null ? undefined : this.landmarkCache.get(this.pendingIndex)?.group;
      const group =
        this.currentGroup && this.deferredBakeJobs.has(this.currentGroup)
          ? this.currentGroup
          : incoming && this.deferredBakeJobs.has(incoming)
            ? incoming
            : this.deferredBakeJobs.keys().next().value;
      if (!group) return;
      const job = this.deferredBakeJobs.get(group);
      if (!job) return;
      const target = this.prewarmTargetByGroup.get(group);
      if (this.readingLandmarks.has(group)) {
        this.scheduleBakeSlice(4);
        return;
      }
      if (group !== this.currentGroup && this.deferSpeculation(target)) {
        this.scheduleBakeSlice(50);
        return;
      }
      const background =
        group !== this.currentGroup &&
        group !== incoming &&
        this.prewarmTargetByGroup.get(group) !== this.intentIndex;
      if (background && (this.paused || document.hidden || this.backgroundBudget.remaining <= 0)) {
        this.scheduleBakeSlice(this.paused || document.hidden ? 200 : 12);
        return;
      }
      const start = performance.now();
      const finished = job.step(
        background
          ? Math.min(BUILD_BAKE_SLICE_MS, this.backgroundBudget.remaining)
          : BUILD_BAKE_SLICE_MS
      );
      if (background) this.backgroundBudget.charge(start, performance.now());
      if (finished) {
        this.finalizeLandmarkGroupBake(group);
        this.cutaway.clipGroup(group);
        void this.startGroupShaderWarmup(group);
      } else if (
        job.waiting &&
        this.prewarmTargetByGroup.has(group) &&
        !this.earlyShaderWarms.has(group)
      ) {
        // The worker is shading the final vertex-colour materials. Link their
        // programs now, then compile any additional batched variants at the end.
        this.cutaway.clipGroup(group);
        const index = this.prewarmTargetByGroup.get(group)!;
        const linked = this.warmObjectShaders(group);
        // Vehicles are excluded from static merging. Prime their live buffers
        // while the worker finishes. The bake flags color attributes for
        // re-upload. Never mark the entire group resident from this subset.
        this.earlyShaderWarms.set(
          group,
          linked.then(() => this.stageIncoming(index, group, true))
        );
      }
      this.scheduleBakeSlice(job.waiting ? 8 : 1);
    };
    if (delay === 1 && this.pendingIndex !== null) {
      this.bakeSliceIdleId = -1;
      this.resumeBuild(tick);
    } else this.bakeSliceIdleId = window.setTimeout(tick, delay);
  }

  private disposeBeaconMesh(): void {
    if (!this.beaconMesh) return;
    this.heroRoot.remove(this.beaconMesh);
    if (!this.beaconMesh.geometry.userData?.sharedResource) {
      this.beaconMesh.geometry.dispose();
    }
    const mats = Array.isArray(this.beaconMesh.material)
      ? this.beaconMesh.material
      : [this.beaconMesh.material];
    for (let i = 0; i < mats.length; i++) {
      if (mats[i] && !mats[i].userData?.sharedResource) mats[i].dispose();
    }
    // Frees InstancedMesh instanceMatrix GPU buffer (separate from geometry).
    this.beaconMesh.dispose();
    this.beaconMesh = null;
  }

  private prewarmNextLandmark(): void {
    // Once the modules are fetched, avoid polling device and viewport
    // capabilities on every frame while the renderer has no spare budget.
    if (this.prefetchedNeighborsFor === this.activeIndex && !this.backgroundBudget.canStageNeighbor)
      return;
    const next = (this.activeIndex + 1) % LANDMARKS.length;
    const prev = (this.activeIndex - 1 + LANDMARKS.length) % LANDMARKS.length;
    const nextKey = LANDMARKS[next].k;
    const prevKey = LANDMARKS[prev].k;
    const nextLm = LANDMARKS[next];
    const prevLm = LANDMARKS[prev];
    const warmNeighbors = () => {
      prefetchAdjacentLandmarks([nextKey, prevKey]);
      void preloadProceduralTextures(this.qualityIndex >= 2).catch(() => {});
      prefetchCachedOsmPlace({ lat: nextLm.coords[0], lon: nextLm.coords[1] });
      prefetchCachedOsmPlace({ lat: prevLm.coords[0], lon: prevLm.coords[1] });
    };
    const maxCache = this.getMaxLandmarkCacheSize();
    if (maxCache === 0) {
      // Zero GPU LRU budget (e.g. <=2GB mobile): still warm the tiny JS chunk,
      // procedural textures, and cached OSM payloads during idle time.
      if (
        !this.isSoftwareGl &&
        this.prefetchedNeighborsFor !== this.activeIndex &&
        shouldPrefetchBuilders()
      ) {
        const source = this.activeIndex;
        this.prefetchedNeighborsFor = source;
        const win = window as Window & {
          requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
        };
        const prefetchOnly = () => {
          if (this.disposed || this.dissolvePhase > 0 || this.activeIndex !== source) return;
          warmNeighbors();
        };
        if (typeof win.requestIdleCallback === 'function') {
          win.requestIdleCallback(prefetchOnly, { timeout: 900 });
        } else {
          window.setTimeout(prefetchOnly, 120);
        }
      }
      return;
    }
    // Protect recently visited groups and prioritize explicit preparation.
    // With slow frames, warm the adjacent modules but leave construction
    // to explicit intent. Avoid forcing a full scene through a busy GPU.
    if (!this.backgroundBudget.canStageNeighbor) {
      if (this.prefetchedNeighborsFor !== this.activeIndex && shouldPrefetchBuilders()) {
        this.prefetchedNeighborsFor = this.activeIndex;
        warmNeighbors();
      }
      return;
    }
    if (
      this.memoryLimitedAt === this.activeIndex ||
      this.landmarkCache.size >= maxCache ||
      this.prewarmInFlight.size ||
      this.prewarmIdleQueuedFor >= 0
    )
      return;
    const forward = this.switchDir === 1 ? next : prev;
    const back = this.switchDir === 1 ? prev : next;
    const candidate = choosePrewarmTarget(maxCache, forward, back, this.landmarkCache);
    if (candidate < 0) return;
    const source = this.activeIndex;
    this.prewarmIdleQueuedFor = candidate;
    const run = () => {
      this.prewarmIdleId = null;
      const target = this.prewarmIdleQueuedFor;
      this.prewarmIdleQueuedFor = -1;
      if (
        this.disposed ||
        this.deferSpeculation() ||
        target < 0 ||
        source !== this.activeIndex ||
        this.prewarmInFlight.size ||
        this.landmarkCache.size >= maxCache
      )
        return;
      if (!this.backgroundBudget.canStageNeighbor) return;
      if (this.predictedIndex < 0) this.predictedIndex = target;
      if (maxCache > 2 && shouldPrefetchBuilders()) {
        const ahead = (source + 2 * this.switchDir + LANDMARKS.length) % LANDMARKS.length;
        prefetchLandmarkBuilder(LANDMARKS[ahead].k);
      }
      warmNeighbors();
      this.prewarmLandmarkIndex(target);
    };
    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
    };
    if (typeof win.requestIdleCallback === 'function') {
      this.prewarmIdleId = win.requestIdleCallback(run, { timeout: 600 });
    } else {
      this.prewarmIdleId = window.setTimeout(run, 60);
    }
  }

  /**
   * Return a hidden landmark to the adaptive LRU pool. Lower-end mobile devices
   * evict immediately (cap 0–1) while high-tier desktop keeps up to 4.
   */
  private recycleLandmark(
    index: number,
    group: THREE.Group,
    dynamic: {
      glow: THREE.MeshStandardMaterial[];
      sway: SwayItem[];
      wet: WetMaterialEntry[];
      nightEmissives: NightEmissiveSet;
      hoverMeshes: THREE.Object3D[];
      hoverSphere: THREE.Sphere;
    } | null
  ): void {
    const maxCache = this.getMaxLandmarkCacheSize();
    if (!dynamic || maxCache === 0 || this.landmarkCache.has(index)) {
      this.disposeTransientResources(group);
      this.renderer.releaseRenderLists?.();
      return;
    }
    this.landmarkCache.set(index, {
      group,
      glow: dynamic.glow,
      sway: dynamic.sway,
      wet: dynamic.wet,
      nightEmissives: dynamic.nightEmissives,
      hoverMeshes: dynamic.hoverMeshes,
      hoverSphere: dynamic.hoverSphere,
    });
    this.trimLandmarkCache(maxCache);
  }

  private disposeTransientResources(root: THREE.Object3D): void {
    this.deferredBakeJobs.delete(root as THREE.Group);
    const trimGeo = root.userData.plinthTrimGeo as THREE.BufferGeometry | undefined;
    if (trimGeo && this.plinthRing.geometry === trimGeo) {
      this.plinthRing.geometry = this.defaultPlinthRingGeo;
    }
    const activeRoots: THREE.Object3D[] = [];
    if (this.currentGroup && this.currentGroup !== root) activeRoots.push(this.currentGroup);
    if (this.outgoingGroup && this.outgoingGroup !== root) activeRoots.push(this.outgoingGroup);
    for (const entry of this.landmarkCache.values()) {
      if (entry.group !== root) activeRoots.push(entry.group);
    }
    const protectedResources = collectProtectedResources(activeRoots);
    disposeObjectResources(root, { protectedResources });
  }

  private updateLods(cam: THREE.Camera, force = false): void {
    if (!this.currentGroup || this.activeLods.length === 0) return;
    if (
      !force &&
      this.qualityIndex === this.lastLodQuality &&
      cam.position.distanceToSquared(this.lastLodCamPos) < 0.0025
    ) {
      return;
    }
    this.lastLodCamPos.copy(cam.position);
    this.lastLodQuality = this.qualityIndex;
    const lodBias =
      (this.qualityIndex >= 2 ? 1.45 : this.qualityIndex === 1 ? 1.18 : 1.0) *
      lodShortViewportBias(this.viewportHeight);
    if (lodBias === 1) {
      for (let i = 0; i < this.activeLods.length; i++) {
        this.activeLods[i].update(cam);
      }
      return;
    }
    this.lodCamProxy.copy(cam as THREE.PerspectiveCamera);
    this.lodCamProxy.position.copy(cam.position).multiplyScalar(lodBias);
    this.lodCamProxy.updateMatrixWorld(true);
    for (let i = 0; i < this.activeLods.length; i++) {
      this.activeLods[i].update(this.lodCamProxy);
    }
  }

  private forceLodLevel0(root: THREE.Object3D): void {
    root.traverse((obj) => {
      if (obj instanceof THREE.LOD) {
        for (let i = 0; i < obj.levels.length; i++) {
          obj.levels[i].object.visible = i === 0;
        }
      }
    });
  }

  /** Drop an armed hero dissolve and restore the stage to a fully solid state. */
  private cancelHeroDissolve(): void {
    this.handoff.cancel();
    if (this.dissolvePhase === 0 && this.pendingIndex === null) return;
    this.dissolvePhase = 0;
    this.dissolveT = 0;
    this.pendingIndex = null;
    this.switchYawOffset = 0;
    this.switchScale = 1;
    this.ringTransitionBoost = 0;
    WU.dy.value = 100;
    this.dust.hide();
    this.gpuParticles?.setTransitionState(false, 2, 1, this.dissolveInColor, 0);
    if (this.currentGroup) setContactShadowFade(this.currentGroup, 1);
  }

  private sampleSiteTransitionColor(index: number, out: THREE.Color): THREE.Color {
    const meta = LANDMARKS[index];
    const visual = getSiteVisualProfile(meta.k, meta.biome);
    out.set(this.theme === 'daylight' ? visual.plinthRingDay : visual.plinthRingNight);
    // Warm slightly toward luminous gold/cream so the dissolve seam reads crisply in daylight.
    out.lerp(this.dissolveWarmGold, this.theme === 'daylight' ? 0.52 : 0.28);
    return out;
  }

  /**
   * Advance the shared model-switch dissolve. This runs once per frame in every
   * camera mode, so a dissolve armed behind a full-screen stage can never be
   * left stranded (which used to blank the diorama when the stage closed).
   */
  private stepSwitchDissolve(dt: number): void {
    if (this.dissolvePhase === 0) return;
    if (this.places.isOpen || this.globe.isOpen) {
      this.handoff.cancel();
      const cut = WU.dy.value;
      const pending = this.pendingIndex;
      this.dissolvePhase = 0;
      this.dissolveT = 0;
      this.pendingIndex = null;
      this.switchYawOffset = 0;
      this.switchScale = 1;
      this.ringTransitionBoost = 0;
      this.dust.hide();
      this.gpuParticles?.setTransitionState(false, 2, 1, this.dissolveInColor, 0);
      if (pending !== null) this.showLandmarkImmediate(pending);
      WU.dy.value = cut;
      if (this.currentGroup) setContactShadowFade(this.currentGroup, 1);
      return;
    }

    const bg = this.scene.background as THREE.Color;
    // Blend sky tint lightly toward warm mist in daylight so particles remain crisp against blue sky.
    this.dissolveMistCol
      .copy(bg)
      .lerp(this.dissolveWarmGold, this.theme === 'daylight' ? 0.36 : 0.16);
    const fogObj = this.scene.fog instanceof THREE.FogExp2 ? this.scene.fog : null;
    if (this.handoff.active) {
      if (this.handoff.ready && this.pendingIndex !== null) {
        const index = this.pendingIndex;
        if (!this.landmarkCache.get(index)?.group.userData.shadersReady) {
          this.handoff.cancel();
          return;
        }
        this.pendingIndex = null;
        this.handoff.begin();
        // The snapshot already contains the outgoing sweep. Its cut plane,
        // particles and rotation must not clip the incoming landmark.
        WU.dy.value = 100;
        this.switchYawOffset = 0;
        this.switchScale = 1;
        this.ringTransitionBoost = 0;
        this.dust.hide();
        this.gpuParticles?.setTransitionState(false, 2, 1, this.dissolveInColor, 0);
        this.showLandmarkImmediate(index, { smoothCamera: true, preserveTransition: true });
        this.dissolvePhase = 2;
        if (this.currentGroup) setContactShadowFade(this.currentGroup, 1);
      }
      return;
    }

    if (this.dissolvePhase === 1) {
      const incoming = this.pendingIndex;
      const waiting =
        incoming !== null &&
        (this.prewarmInFlight.has(incoming) ||
          (!this.landmarkCache.has(incoming) && !isLandmarkBuilderLoaded(LANDMARKS[incoming].k)));
      if (
        !this.handoffAttempted &&
        incoming !== null &&
        !waiting &&
        this.dissolveT <= 0.31 &&
        this.canBlendGroup(incoming)
      ) {
        // A cold build just became resident. Capture this frame and hand
        // off on the next draw instead of finishing two serial sweeps.
        this.handoffAttempted = true;
        this.handoff.arm();
        return;
      }
      this.dissolveT = advanceSweep(
        this.dissolveT,
        dt / Math.max(0.18, this.dissolveOutDuration),
        waiting,
        performance.now() - this.lastSwitchWallAt
      );
      const sample = sampleDissolveOut(
        this.dissolveT,
        this.dissolveTopY,
        this.dissolveBottomY,
        this.switchDir
      );
      const atmoBlend = computeAtmosphereTransitionBlend(1, this.dissolveT);
      const handoff = computeOverlapHandoffProgress(this.dissolveT, 0.76);
      WU.dy.value = sample.cutY;
      WU.dissolveColor.value
        .copy(this.dissolveOutColor)
        .lerp(this.dissolveInColor, Math.max(sample.eased * 0.45, handoff));
      const handoffLerp = 1 - Math.exp(-dt * 12);
      const fogLerp = 1 - Math.exp(-dt * 10);
      this.ringMat.color.lerp(this.dissolveInColor, handoff * handoffLerp);
      this.ringMat.emissive.lerp(this.dissolveInColor, handoff * handoffLerp);
      if (fogObj && atmoBlend.fogLift > 0.01) {
        this.dissolveFogLiftTmp
          .copy(fogObj.color)
          .lerp(this.dissolveMistCol, atmoBlend.fogLift * fogLerp);
        fogObj.color.copy(this.dissolveFogLiftTmp);
      }
      this.switchYawOffset = sample.yawOffset;
      this.switchScale = sample.scale;
      this.ringTransitionBoost = Math.max(sample.ringPulse, atmoBlend.ringGlow);
      setContactShadowFade(this.currentGroup, sample.shadowFade);
      this.dust.show(this.dissolveMistCol, sample.dustOpacity, this.elapsed, sample.cutY, {
        accentColor: WU.dissolveColor.value,
        direction: -1,
        spread: 1.0,
      });
      this.gpuParticles?.setTransitionState(
        true,
        sample.cutY,
        -1,
        WU.dissolveColor.value,
        atmoBlend.dustSurge
      );
      if (this.dissolveT >= 1) {
        if (this.pendingIndex !== null) {
          const nextIdx = this.pendingIndex;
          const nextKey = LANDMARKS[nextIdx].k;
          if (!this.landmarkCache.has(nextIdx) && !isLandmarkBuilderLoaded(nextKey)) {
            this.dissolveT = 1;
            if (!this.prewarmInFlight.has(nextIdx)) {
              prefetchLandmarkBuilder(nextKey);
              if (!this.isSoftwareGl) this.prewarmLandmarkIndex(nextIdx);
            }
            return;
          }
          const cachedNext = this.landmarkCache.get(nextIdx);
          if (
            cachedNext &&
            !this.isSoftwareGl &&
            this.rendererBackend === 'webgl' &&
            !cachedNext.group.userData.shadersReady
          ) {
            this.dissolveT = 1;
            if (this.deferredBakeJobs.has(cachedNext.group)) {
              this.scheduleBakeSlice();
            } else {
              void this.startGroupShaderWarmup(
                cachedNext.group,
                this.switchAbortController?.signal
              );
            }
            return;
          }
          this.pendingIndex = null;
          this.showLandmarkImmediate(nextIdx, {
            smoothCamera: true,
            preserveTransition: true,
          });
          if (this.currentGroup && !this.lastMountedBounds.isEmpty()) {
            const sweep = computeDissolveSweepBounds(
              this.lastMountedBounds.min.y,
              this.lastMountedBounds.max.y
            );
            this.dissolveBottomY = sweep.bottomY;
            this.dissolveTopY = sweep.topY;
            this.dissolveInDuration = sweep.inDuration;
          }
          this.dissolvePhase = 2;
          this.dissolveT = 0;
          this.switchSettle = 0;
          this.switchYawOffset = this.switchDir * 0.095;
          this.switchScale = 0.964;
          WU.dy.value = this.dissolveBottomY;
          WU.dissolveColor.value.copy(this.dissolveInColor);
          setContactShadowFade(this.currentGroup, 0);
        } else {
          this.cancelHeroDissolve();
        }
      }
    } else if (this.dissolvePhase === 2) {
      this.dissolveT += dt / Math.max(0.24, this.dissolveInDuration);
      const sample = sampleDissolveIn(
        this.dissolveT,
        this.dissolveBottomY,
        this.dissolveTopY,
        this.switchDir
      );
      const atmoBlend = computeAtmosphereTransitionBlend(2, this.dissolveT);
      WU.dy.value = sample.cutY;
      WU.dissolveColor.value.copy(this.dissolveInColor);
      if (fogObj && atmoBlend.fogLift > 0.01) {
        const fogInLerp = 1 - Math.exp(-dt * 8);
        this.dissolveFogLiftTmp
          .copy(fogObj.color)
          .lerp(this.dissolveMistCol, atmoBlend.fogLift * fogInLerp);
        fogObj.color.copy(this.dissolveFogLiftTmp);
      }
      this.switchYawOffset = sample.yawOffset;
      this.switchScale = sample.scale;
      this.ringTransitionBoost = Math.max(sample.ringPulse, atmoBlend.ringGlow);
      setContactShadowFade(this.currentGroup, sample.shadowFade);
      this.dust.show(this.dissolveMistCol, sample.dustOpacity, this.elapsed, sample.cutY, {
        accentColor: this.dissolveInColor,
        direction: 1,
        spread: 1.04,
      });
      this.gpuParticles?.setTransitionState(
        true,
        sample.cutY,
        1,
        this.dissolveInColor,
        atmoBlend.dustSurge
      );
      if (this.dissolveT >= 1) {
        this.dissolvePhase = 0;
        this.dissolveT = 0;
        this.switchYawOffset = 0;
        this.switchScale = 1;
        this.switchSettle = 0;
        this.ringTransitionBoost = 0;
        WU.dy.value = 100;
        setContactShadowFade(this.currentGroup, 1);
        this.dust.hide();
        this.gpuParticles?.setTransitionState(false, 2, 1, this.dissolveInColor, 0);
      }
    }
  }

  private resetCutawayOffsets(): void {
    this.cutawayAmount = 0;
    this.cutaway.reset();
  }

  private computeCutawayEntries(group: THREE.Group): void {
    this.cutawayAmount = 0;
    this.cutaway.prepare(group, this.computeDioramaBounds(group));
  }

  private applyCutawayAmount(amount: number): void {
    this.cutaway.applyAmount(
      amount,
      this.heroRoot.visible && !this.globe.isOpen && !this.places.isOpen
    );
    const baseBounce = this.theme === 'dark' ? 1.02 : 0.74;
    this.bounceLight.intensity = baseBounce + amount * 0.42;
  }

  showLandmarkImmediate(
    index: number,
    options?: { smoothCamera?: boolean; preserveTransition?: boolean }
  ): void {
    const smoothCamera = options?.smoothCamera === true;
    const preserveTransition = options?.preserveTransition === true;
    if (!preserveTransition) {
      this.resetSwitchAbort();
      this.handoff.cancel();
    }
    // Restart the render loop if it was stopped by an earlier unhandled error.
    if (!this.paused && !this.disposed && !this.contextLost && this.rafId === 0) {
      this.lastTick = performance.now();
      this.scheduleNextFrame();
    }
    const prevIndex = this.currentGroupIndex;
    const prevGroup = this.currentGroup;
    const prevDynamic = this.currentDynamic;
    const wasEmpty = !prevGroup;
    const cached = this.landmarkCache.get(index);
    if (!cached && !isLandmarkBuilderLoaded(LANDMARKS[index].k)) {
      const requestedName = LANDMARKS[index].k;
      // Keep the current landmark visible instead of flashing an empty plinth
      // while the lazy JS chunk downloads; hydrate IndexedDB in parallel without
      // delaying first paint of the builder.
      this.activeIndex = index;
      this.lastSwitchWallAt = performance.now();
      void preloadLandmark(landmarkKey(requestedName, false)).catch(() => {});
      void loadLandmarkBuilder(requestedName)
        .then(() => {
          if (this.disposed || this.activeIndex !== index) return;
          this.showLandmarkImmediate(index, options);
        })
        .catch((err) => {
          console.error('[citylit] lazy builder load failed for', requestedName, err);
        });
      return;
    }
    this.activeIndex = index;
    this.currentGroupIndex = index;
    this.lastSwitchWallAt = performance.now();
    this.resetCutawayOffsets();
    ambientAudio.setSpatialFocusBoost(0);
    // Reserve the incoming entry before recycling the old one. With a full
    // LRU the incoming group itself may otherwise be evicted and disposed.
    if (cached) this.landmarkCache.delete(index);
    if (prevGroup) {
      this.heroRoot.remove(prevGroup);
      this.recycleLandmark(prevIndex, prevGroup, prevDynamic);
    }
    if (this.outgoingGroup) {
      const out = this.outgoingGroup;
      this.heroRoot.remove(out);
      this.disposeTransientResources(out);
      this.outgoingGroup = null;
      this.outgoingNightEmissives = null;
    }
    resetSceneDynamicLists(this.ringMat);
    if (cached) {
      this.currentGroup = cached.group;
      // A landmark shown before its idle bake finished keeps draining in
      // slices during a transition; shader warmup waits for the bake's final
      // material clones (see scheduleBakeSlice). Otherwise drain it now.
      if (preserveTransition && !this.isSoftwareGl) {
        this.scheduleBakeSlice();
      }
      if (!this.deferredBakeJobs.has(cached.group)) {
        this.finalizeLandmarkGroupBake(cached.group);
      }
      for (const m of cached.glow) glowMaterials.push(m);
      for (const s of cached.sway) swayItems.push(s);
      for (const w of cached.wet) wetMaterials.push(w);
    } else {
      try {
        this.currentGroup = this.buildLandmarkGroup(index);
      } catch (err) {
        console.error('[citylit] builder error for index', index, err);
        this.currentGroup = new THREE.Group();
      }
    }
    const nightEmissives =
      cached?.nightEmissives ?? collectNightEmissives(this.currentGroup, this.ringMat);
    const hoverData = cached
      ? { meshes: cached.hoverMeshes, sphere: cached.hoverSphere }
      : this.collectHoverTargetData(this.currentGroup);
    this.currentNightEmissives = nightEmissives;
    this.activeHoverMeshes = hoverData.meshes;
    this.hoverBoundsSphere.copy(hoverData.sphere);
    this.currentDynamic = cached
      ? {
          glow: cached.glow.slice(),
          sway: cached.sway.slice(),
          wet: cached.wet.slice(),
          nightEmissives,
          hoverMeshes: hoverData.meshes,
          hoverSphere: hoverData.sphere,
        }
      : {
          glow: glowMaterials.filter((m) => m !== this.ringMat),
          sway: swayItems.slice(),
          wet: wetMaterials.slice(),
          nightEmissives,
          hoverMeshes: hoverData.meshes,
          hoverSphere: hoverData.sphere,
        };
    this.streetLampTint.set(lampTintForBiome(LANDMARKS[index].biome));
    this.nightPalette = nightPaletteForBiome(LANDMARKS[index].biome);
    this.pollutionTintCol.set(this.nightPalette.pollution);
    this.paletteCounterCol.set(this.nightPalette.counter);
    const denseAnchors = collectStreetLampAnchors(this.currentGroup);
    const wanted = Math.min(this.streetLampPool.length, denseAnchors.length);
    this.streetLampAnchors.length = 0;
    for (let i = 0; i < wanted; i++) {
      this.streetLampAnchors.push(
        denseAnchors[Math.floor(((i + 0.5) * denseAnchors.length) / wanted)]
      );
    }
    this.spawnVehicleNightLights(this.currentGroup);
    this.animateVehicleNightLights(0, true);
    this.updateNighttimeEmissives(0, true);
    this.collectCoastalWaterSurfaces(this.currentGroup);
    this.updateCoastalTide(0, true);
    const customTrimGeo = this.currentGroup.userData.plinthTrimGeo as
      | THREE.BufferGeometry
      | undefined;
    const customTrimY = this.currentGroup.userData.plinthTrimY as number | undefined;
    this.plinthRing.geometry = customTrimGeo ?? this.defaultPlinthRingGeo;
    this.plinthRing.position.y = typeof customTrimY === 'number' ? customTrimY : 0;
    const birdPerches = collectBirdPerchPoints(this.currentGroup);
    this.daylightBirds.setSite(LANDMARKS[index].biome, birdPerches, true);
    this.updateDaylightBirds(0, true);
    this.updateFoliageWindSway(0, true);

    this.disposeBeaconMesh();
    this.beaconMesh = createBeaconMesh(collectBeacons(this.currentGroup));
    if (this.beaconMesh) {
      this.heroRoot.add(this.beaconMesh);
      // Daytime beacon fragments are all discarded. Warm the night program
      // while hidden so it is ready when lighting changes.
      this.beaconMesh.visible = WU.lit.value > 0.1;
      if (!this.beaconMesh.visible && !this.isSoftwareGl && this.rendererBackend === 'webgl') {
        void this.warmObjectShaders(this.beaconMesh);
      }
    }

    const lods: THREE.LOD[] = [];
    const animalLods: THREE.Object3D[] = [];
    this.currentGroup.traverse((obj) => {
      if (obj instanceof THREE.LOD) lods.push(obj);
      if (typeof obj.userData.updateAnimalLod === 'function') animalLods.push(obj);
    });
    this.activeLods = lods;
    this.activeAnimalLods = animalLods;
    this.hasAnimatedShadowScene = Boolean(this.currentGroup.userData.hasAnimatedShadowMeshes);
    this.hasDayBloomEmitters =
      this.isCoastalLandmark(this.currentGroup) ||
      this.currentDynamic.glow.some((m) => ((m.userData.i as number | undefined) ?? 0) >= 1.05);
    this.idleSimDtAccum = 0;
    this.hoveredMarkerIndex = -1;
    this.lastHoveredMarkerIndex = -2;
    this.animalLodFrameCounter = 0;
    this.lastAudioMode = '';
    this.hoveredHero = false;
    this.lastLodCamPos.set(Infinity, Infinity, Infinity);
    this.lastShadowKeyPos.set(Infinity, Infinity, Infinity);
    this.lastGlowLit = -1;
    const lmMeta = LANDMARKS[index];
    const visual = getSiteVisualProfile(lmMeta.k, lmMeta.biome);
    this.activeSiteVisual = visual;
    const isInitialSwap = wasEmpty;

    if (!preserveTransition) {
      setContactShadowFade(this.currentGroup, 1);
      if (!isInitialSwap) {
        triggerDioramaArrival(this.arrivalSpring, this.motionScale === 0);
        this.currentGroup.position.y = this.arrivalSpring.offsetY;
      } else {
        this.currentGroup.position.y = 0;
      }
    } else {
      // During dissolve-in, let the upward sculptural reveal carry the entrance cleanly.
      this.arrivalSpring.offsetY = 0;
      this.arrivalSpring.velocityY = 0;
      this.currentGroup.position.y = 0;
      setContactShadowFade(this.currentGroup, 0);
    }
    ambientAudio.setSiteProfile(
      (this.currentGroup.userData.audioProfile as AmbientSiteProfile | undefined) ?? null
    );
    this.atmosphere.setSite({ key: lmMeta.k, biome: lmMeta.biome });
    this.windParticles.setBiome(lmMeta.biome, lmMeta.k);
    this.gpuParticles?.setBiome(lmMeta.biome, lmMeta.k);
    this.horizon.setBiome(lmMeta.biome);
    this.horizon.setSiteTint(visual.skyHorizonTint);
    this.weather.setSiteSkyTint(visual.skyTopTint, visual.skyHorizonTint, isInitialSwap);
    this.weather.setSiteLatitude(lmMeta.coords[0], isInitialSwap);
    setBounceLightBiome(
      this.bounceLight,
      (this.currentGroup.userData.biome as string | undefined) ?? lmMeta.biome
    );
    if (!this.isStudio()) {
      this.n8aoPass?.configuration.color.set(visual.aoShadowColor);
      this.targetRingCol.set(
        this.theme === 'daylight' ? visual.plinthRingDay : visual.plinthRingNight
      );
      if (isInitialSwap) {
        this.ringMat.color.copy(this.targetRingCol);
        this.ringMat.emissive.copy(this.targetRingCol);
      }
    }
    const pLight = visual.nightLights.primary;
    this.nightPrimaryPos.set(pLight.pos[0], pLight.pos[1], pLight.pos[2]);
    this.nightPrimaryCol.set(pLight.color);
    this.nightPrimaryIntensity = pLight.intensity;
    this.nightPrimaryDistance = pLight.distance;
    const sLight = visual.nightLights.secondary;
    if (sLight) {
      this.nightSecondaryPos.set(sLight.pos[0], sLight.pos[1], sLight.pos[2]);
      this.nightSecondaryCol.set(sLight.color).lerp(this.paletteCounterCol, 0.28);
      this.nightSecondaryIntensity = sLight.intensity;
      this.nightSecondaryDistance = sLight.distance;
    } else {
      this.nightSecondaryIntensity = 0;
    }
    this.applyPostGrade();

    this.fitGroupToPlinth(this.currentGroup);
    const shouldStageHidden =
      !this.isSoftwareGl &&
      this.rendererBackend === 'webgl' &&
      !this.currentGroup.userData.shadersReady;
    this.currentGroup.visible = !shouldStageHidden;
    this.heroRoot.add(this.currentGroup);
    // Cutaway sets material.clippingPlanes, which is part of the shader program
    // key: attach the clip plane before warm-up so it compiles the clipped
    // variants the first draw uses.
    this.computeCutawayEntries(this.currentGroup);
    if (this.cutawayActive) {
      this.cutawayAmount = this.motionScale === 0 ? 1 : 0;
      this.applyCutawayAmount(this.cutawayAmount);
    }
    const mountedGroup = this.currentGroup;
    const switchSignal = this.switchAbortController?.signal;
    if (!this.deferredBakeJobs.has(mountedGroup)) {
      const warmPromise = this.startGroupShaderWarmup(mountedGroup, switchSignal);
      if (shouldStageHidden) {
        void warmPromise.then(() => {
          if (this.disposed || switchSignal?.aborted || this.currentGroup !== mountedGroup) return;
          mountedGroup.visible = true;
          this.lastRenderAt = 0;
        });
      }
    } else if (shouldStageHidden) {
      mountedGroup.visible = true;
    }
    this.refreshPropScaleTargets();
    this.rebuildDebugBounds();
    const initTick = this.currentGroup.userData.tick as
      | ((t: number, dt: number) => void)
      | undefined;
    if (initTick) initTick(this.elapsed * this.motionScale, 0);
    this.dioramaPhysics.mount(this.currentGroup, STAND_HALF - STAND_MARGIN);
    this.dioramaPhysics.step(0);
    this.animateVehicleNightLights(0, true);
    this.stopCinematicSweep();
    this.callbacks.onLandmarkMounted?.(index);
    if (!preserveTransition) {
      this.heroRoot.rotation.y = 0;
      this.heroRoot.scale.setScalar(1);
    }
    this.switchSettle = 0;
    this.rebuildMarkers(index);
    if (!preserveTransition) {
      this.dissolvePhase = 0;
      this.switchYawOffset = 0;
      this.switchScale = 1;
      this.ringTransitionBoost = 0;
      WU.dy.value = 100;
      this.dust.hide();
    }
    if (!smoothCamera) {
      this.camGoal = null;
      this.targetGoalActive = false;
    }
    this.hasCustomFocus = false;
    this.rackFocusBlend = 0;
    this.cursorStrengthTarget = 0;
    this.lastInteractAt = this.elapsed;
    // Compute bounds once and reuse for hover sphere, shadow fitting, and dissolve sweep.
    const mountedBounds = this.computeDioramaBounds(this.currentGroup, false, false);
    this.lastMountedBounds.copy(mountedBounds);
    mountedBounds.getBoundingSphere(this.hoverBoundsSphere);
    this.hoverBoundsSphere.radius = Math.max(2.5, this.hoverBoundsSphere.radius + 0.6);
    this.frameCurrentLandmark(smoothCamera);
    if (!this.isSoftwareGl && !this.isStudio()) {
      fitDioramaShadowBounds(this.keyLight, mountedBounds, {
        horizon: WU.sunHor.value,
        cameraDistance: this.camera.position.distanceTo(this.controls.target),
      });
    }
    this.updateLods(this.camera, true);
    if (!this.isSoftwareGl) {
      this.renderer.shadowMap.needsUpdate = true;
    }
  }

  /** Speculate only on sustained selection intent, without starting the sweep. */
  prepareLandmark(index: number): void {
    if (
      this.disposed ||
      !Number.isInteger(index) ||
      !LANDMARKS[index] ||
      index === this.activeIndex ||
      this.deferSpeculation() ||
      !shouldPrefetchBuilders() ||
      this.getMaxLandmarkCacheSize() === 0
    )
      return;
    this.predictedIndex = index;
    this.intentIndex = index;
    const cached = this.landmarkCache.get(index);
    if (cached) {
      this.landmarkCache.delete(index);
      this.landmarkCache.set(index, cached);
      if (cached.group.userData.shadersReady) this.stageCachedGroup(index, cached.group);
      return;
    }
    if (this.prewarmInFlight.size < 3) this.prewarmLandmarkIndex(index);
  }

  private canBlendGroup(index: number, vehicleProgramsLinked = false): boolean {
    return (
      this.rendererBackend === 'webgl' &&
      !this.isSoftwareGl &&
      !this.globe.isOpen &&
      !this.places.isOpen &&
      !this.cutawayActive &&
      this.visualReview.mode === 'none' &&
      (vehicleProgramsLinked || Boolean(this.landmarkCache.get(index)?.group.userData.shadersReady))
    );
  }

  transitionToLandmark(index: number): void {
    this.resetSwitchAbort();
    this.predictedIndex = -1;
    this.intentIndex = -1;
    this.handoff.cancel();
    // Restart the render loop if it was stopped by an earlier unhandled error.
    if (!this.paused && !this.disposed && !this.contextLost && this.rafId === 0) {
      this.lastTick = performance.now();
      this.scheduleNextFrame();
    }
    if (!this.currentGroup) {
      this.showLandmarkImmediate(index);
      return;
    }
    const prevIdx = this.activeIndex;
    const count = LANDMARKS.length;
    let dir: 1 | -1 = index >= prevIdx ? 1 : -1;
    if (prevIdx === count - 1 && index === 0) dir = 1;
    else if (prevIdx === 0 && index === count - 1) dir = -1;
    this.switchDir = dir;
    this.memoryLimitedAt = -1;

    this.activeIndex = index;
    if (this.outgoingGroup) {
      const out = this.outgoingGroup;
      this.heroRoot.remove(out);
      this.disposeTransientResources(out);
      this.outgoingGroup = null;
    }
    if (this.motionScale === 0) {
      this.showLandmarkImmediate(index);
      return;
    }
    this.sampleSiteTransitionColor(prevIdx, this.dissolveOutColor);
    this.sampleSiteTransitionColor(index, this.dissolveInColor);
    const prevPhase = this.dissolvePhase;
    this.handoffAttempted = prevPhase === 0 && this.canBlendGroup(index);
    if (this.handoffAttempted) this.handoff.arm();
    const outBox = this.computeDioramaBounds(this.currentGroup, false, false);
    if (!outBox.isEmpty()) {
      const sweep = computeDissolveSweepBounds(outBox.min.y, outBox.max.y);
      this.dissolveBottomY = sweep.bottomY;
      this.dissolveTopY =
        prevPhase > 0 && WU.dy.value < 90
          ? Math.max(sweep.bottomY + 0.6, Math.min(sweep.topY, WU.dy.value))
          : sweep.topY;
      this.dissolveOutDuration = sweep.outDuration;
    } else {
      this.dissolveBottomY = -0.35;
      this.dissolveTopY = 6.5;
      this.dissolveOutDuration = 0.44;
    }
    this.pendingIndex = index;
    this.dissolvePhase = 1;
    this.dissolveT = 0;
    WU.dissolveColor.value.copy(this.dissolveOutColor);
    this.lastSwitchWallAt = performance.now();
    const lm = LANDMARKS[index];

    prefetchLandmarkBuilder(lm.k);
    // Start after the input event. Don't wait a whole display interval
    // before overlapping construction with the outgoing sweep and disk read.
    if (!this.isSoftwareGl && !this.landmarkCache.has(index)) {
      this.resumeBuild(() => {
        if (!this.disposed && this.pendingIndex === index) this.prewarmLandmarkIndex(index);
      });
    }
    ambientAudio.playSfx('whoosh');
    ambientAudio.vibrateForLandmark(lm.biome, lm.c);
  }

  /** First load: reuse a recent measurement, otherwise measure before committing. */
  private initialiseQuality(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cached = readCachedBenchmark(this.rendererBackend, dpr);
    if (cached) {
      this.qualityTierResolved = true;
      this.setQualityIndex(cached.tier);
      return;
    }
    if (this.qualitySetting === 'auto') this.startQualityBenchmark();
  }

  private startQualityBenchmark(): void {
    this.qualityTierResolved = false;
    if (this.isSoftwareGl) {
      this.setQualityIndex(2);
      this.qualityTierResolved = true;
      return;
    }
    // Balanced is the neutral starting point: the old code assumed high on
    // every hardware renderer, which over-loaded mid-range devices.
    this.qualityBenchmark = new FrameTimeBenchmark();
    this.setQualityIndex(1);
  }

  private cancelQualityBenchmark(): void {
    this.qualityBenchmark = null;
    this.qualityTierResolved = true;
  }

  private sampleQualityBenchmark(frameMs: number, renderMs: number, gpuMs: number | null): void {
    const bench = this.qualityBenchmark;
    if (!bench || this.qualitySetting !== 'auto') return;
    bench.addFrame(frameMs, renderMs, gpuMs);
    if (!bench.done) return;
    const stats = bench.stats();
    const tier = pickQualityTier(stats, this.isSoftwareGl);
    writeCachedBenchmark({
      backend: this.rendererBackend,
      dpr: Math.min(window.devicePixelRatio || 1, 2),
      tier,
      medianMs: stats.medianMs,
      p95Ms: stats.p95Ms,
    });
    this.qualityBenchmark = null;
    this.qualityTierResolved = true;
    this.setQualityIndex(tier);
  }

  /** Optional continuous frame-rate ceiling; the stricter idle caps still win. */
  setFpsCap(cap: FpsCapSetting): void {
    this.fpsCapMs = cap === '30' ? 1000 / 30 : cap === '60' ? 1000 / 60 : 0;
  }

  applyQuality(setting: QualitySetting): void {
    this.qualitySetting = setting;
    this.renderScale = 1;
    this.autoScaleState = createAutoScaleState(1);
    this.autoScaleTimer = 0;
    this.autoScaleAcc = 0;
    this.autoScaleRenderAcc = 0;
    this.autoScaleGpuAcc = 0;
    this.autoScaleGpuSamples = 0;
    this.autoScaleSamples = 0;
    if (setting === 'auto') {
      // The benchmark owns the tier; never clobber it with a device guess.
      if (!this.qualityBenchmark && !this.qualityTierResolved) this.startQualityBenchmark();
      return;
    }
    this.cancelQualityBenchmark();
    const idx: QualityIndex =
      setting === 'performance' ? 3 : setting === 'low' ? 2 : setting === 'balanced' ? 1 : 0;
    this.lastInteractAt = this.elapsed;
    this.setQualityIndex(idx);
  }

  private setShadowMapSize(size: number): void {
    if (this.keyLight.shadow.mapSize.x !== size) {
      this.keyLight.shadow.mapSize.set(size, size);
      this.keyLight.shadow.map?.dispose();
      this.keyLight.shadow.map = null;
    }
    applyShadowMapTuning(this.keyLight, size);
  }

  /** Exposure lift for Dark so shaded albedo still reads as a lit miniature. */
  private themeExposure(): number {
    const base = this.cinematic && !this.isSoftwareGl ? 1.16 : 1.08;
    return base * (this.theme === 'dark' ? 1.06 : 1);
  }

  /** AO is relaxed by theme; Studio keeps its original catalogue-grade value. */
  private n8aoThemeIntensity(): number {
    const base = this.cinematic && !this.isSoftwareGl ? 2.2 : 1.85;
    if (this.theme === 'dark') return base * 0.7;
    if (this.theme === 'daylight') return base * 0.85;
    return base;
  }

  /**
   * Analytical exposure convergence driven by theme, solar clock, and weather.
   * Replaces GPU-to-CPU pixel readbacks and WebGPU's extra 64x8 scene render
   * so mobile TBDR GPUs never stall the render pipeline.
   */
  private updateAutoExposure(dt: number): void {
    if (this.isSoftwareGl || this.visualReview.overdrawActive) return;
    const desired = computeDeterministicExposure({
      theme: this.theme,
      timeOfDay: this.weather.current.timeOfDay,
      cloudCover: this.weather.current.cover,
      rain: this.weather.current.rain,
      cinematic: this.cinematic && !this.isSoftwareGl,
    });
    if (Math.abs(desired - this.autoExposureValue) <= 0.001) return;
    const k = 1 - Math.exp(-Math.max(dt, 0.016) * AUTO_EXPOSURE_ADAPT_RATE);
    this.autoExposureValue += (desired - this.autoExposureValue) * k;
    this.renderer.toneMappingExposure = this.autoExposureValue;
    this.miniaturePass.setExposure(this.autoExposureValue);
  }

  /** Apply the per-theme + per-landmark miniature grade (DoF band, vignette, AO and exposure). */
  private applyPostGrade(): void {
    const g = this.activeSiteVisual.grade;
    if (this.theme === 'studio') {
      // Preserved verbatim from the original Studio preset.
      this.baseAperture = 0.7;
      this.miniaturePass.applyTuning({
        blur: 0.7,
        vignette: 0.05,
        aperture: 0.7,
        focusRange: 0.34,
        focusY: 0.5,
      });
      this.miniaturePass.setGrade({
        contrast: 1.04,
        saturation: 1.06,
        shadowLift: 0,
        shadowTint: [0.95, 0.97, 1.06],
        highlightTint: [1.05, 1.01, 0.94],
        clarity: 0.16,
        nightFactor: 0,
      });
      this.n8aoPass?.configuration.color.set('#141820');
    } else if (this.theme === 'daylight') {
      // Clean, crisp AAA tabletop: calibrated micro-clarity & per-site split tone.
      this.baseAperture = 0.78;
      this.miniaturePass.applyTuning({
        blur: 1.02,
        vignette: 0.09,
        aperture: 0.78,
        focusRange: 0.31,
        focusY: 0.5,
      });
      this.miniaturePass.setGrade({
        contrast: Math.min(1.14, g.contrast + 0.02),
        saturation: g.saturation,
        shadowLift: 0.004,
        shadowTint: g.shadowTint,
        highlightTint: g.highlightTint,
        clarity: Math.min(0.28, g.clarity + 0.02),
      });
      this.n8aoPass?.configuration.color.set(this.activeSiteVisual.aoShadowColor);
    } else {
      // Dark: wider focus band, gentle vignette, and chromatic shadow relief keep architecture vivid.
      this.baseAperture = 0.82;
      this.miniaturePass.applyTuning({
        blur: 1.15,
        vignette: 0.05,
        aperture: 0.82,
        focusRange: 0.29,
        focusY: 0.5,
      });
      this.miniaturePass.setGrade({
        contrast: Math.min(1.16, g.contrast + 0.03),
        saturation: g.saturation + 0.02,
        shadowLift: g.shadowLift,
        shadowTint: g.shadowTint,
        highlightTint: g.highlightTint,
        clarity: g.clarity * 0.92,
      });
      this.n8aoPass?.configuration.color.set(this.activeSiteVisual.aoShadowColor);
    }
    this.renderer.setPostFXGrade(
      {
        contrast:
          this.theme === 'studio'
            ? 1
            : this.theme === 'dark'
              ? Math.min(1.16, g.contrast + 0.03)
              : g.contrast,
        saturation:
          this.theme === 'studio'
            ? 1.05
            : this.theme === 'dark'
              ? g.saturation + 0.02
              : g.saturation,
        shadowLift: this.theme === 'studio' ? 0 : this.theme === 'dark' ? g.shadowLift : 0.004,
        shadowTint: this.theme === 'studio' ? [1, 1, 1] : g.shadowTint,
        highlightTint: this.theme === 'studio' ? [1, 1, 1] : g.highlightTint,
      },
      this.theme === 'studio' ? 0.03 : this.theme === 'daylight' ? 0.09 : 0.05
    );
    this.lastPostNightFactor = -1;
    // Shadow-casting lights stay at their weather-driven night levels; the
    // non-shadowing bounce adds separation to the miniature's shaded faces.
    this.bounceLight.intensity = this.theme === 'dark' ? 1.02 : 0.74;
    if (this.n8aoPass) {
      this.n8aoPass.configuration.intensity = this.n8aoThemeIntensity();
    }
    this.renderer.toneMappingExposure = this.themeExposure();
    this.miniaturePass.setExposure(this.renderer.toneMappingExposure);
    // Remember the authored split tone so the per-frame time-of-day shift can
    // start from it rather than accumulating on top of itself.
    this.gradeShadowBase.copy(this.miniaturePass.uniforms.uShadowTint.value as THREE.Vector3);
    this.gradeHighlightBase.copy(this.miniaturePass.uniforms.uHighlightTint.value as THREE.Vector3);
    this.lastGradeHour = -Infinity;
  }

  private ensureN8aoLoaded(): void {
    if (
      this.rendererBackend !== 'webgl' ||
      this.n8aoPass ||
      this.n8aoLoading ||
      this.isSoftwareGl ||
      this.mobileProfile.disableRealtimeAo ||
      this.disposed
    ) {
      return;
    }
    this.n8aoLoading = import('n8ao')
      .then(({ N8AOPass }) => {
        if (this.disposed || this.n8aoPass) return;
        const pass = new N8AOPass(this.scene, this.camera, window.innerWidth, window.innerHeight);
        installTransparencyMasks(pass);
        pass.configuration.gammaCorrection = false;
        pass.configuration.halfRes = true;
        pass.configuration.aoRadius = 0.58;
        pass.configuration.distanceFalloff = 1.05;
        pass.configuration.intensity = this.n8aoThemeIntensity();
        pass.configuration.color.set(
          this.theme === 'studio' ? '#141820' : this.activeSiteVisual.aoShadowColor
        );
        pass.setQualityMode('Performance');
        pass.enabled = false;
        const insertAt = this.composer.passes.indexOf(this.renderPass);
        this.composer.passes.splice(insertAt >= 0 ? insertAt + 1 : 1, 0, pass);
        pass.setSize(window.innerWidth, window.innerHeight);
        this.n8aoPass = pass;
        this.setQualityIndex(this.qualityIndex);
      })
      .catch(() => {
        // Leave RenderPass active if the optional AO chunk fails to load.
      })
      .finally(() => {
        this.n8aoLoading = null;
      });
  }

  private ensureBloomLoaded(): void {
    if (
      this.rendererBackend !== 'webgl' ||
      this.bloomPass ||
      this.bloomLoading ||
      this.isSoftwareGl ||
      this.mobileProfile.preferMobileBloom ||
      this.disposed
    ) {
      return;
    }
    this.bloomLoading = import('three/examples/jsm/postprocessing/UnrealBloomPass.js')
      .then(({ UnrealBloomPass }) => {
        if (this.disposed || this.bloomPass) return;
        const pass = new UnrealBloomPass(
          new THREE.Vector2(
            Math.max(1, Math.floor(window.innerWidth * 0.5)),
            Math.max(1, Math.floor(window.innerHeight * 0.5))
          ),
          this.targetBloomStrength,
          0.62,
          this.targetBloomThreshold
        );
        const baseBloomSetSize = pass.setSize.bind(pass);
        pass.setSize = (width: number, height: number) => {
          baseBloomSetSize(
            Math.max(1, Math.floor(width * 0.5)),
            Math.max(1, Math.floor(height * 0.5))
          );
        };
        pass.enabled = false;
        const insertAt = this.composer.passes.indexOf(this.miniaturePass);
        this.composer.passes.splice(
          insertAt >= 0 ? insertAt : this.composer.passes.length,
          0,
          pass
        );
        pass.setSize(window.innerWidth, window.innerHeight);
        this.bloomPass = pass;
        // A daylight start can leave bloom unused until the first coastal
        // landmark. Link its fullscreen programs against an unlit scene just
        // like FullScreenQuad, before the first frame that needs the glow.
        if (this.rendererBackend === 'webgl') {
          const scene = new THREE.Scene();
          const geometry = new THREE.PlaneGeometry(2, 2);
          // FullScreenQuad has position and UV only. A normal attribute changes
          // the WebGL program key even for shaders that never read normals.
          geometry.deleteAttribute('normal');
          const materials = [
            pass.materialHighPassFilter,
            ...pass.separableBlurMaterials,
            pass.compositeMaterial,
            pass.blendMaterial,
          ];
          for (const material of materials) scene.add(new THREE.Mesh(geometry, material));
          void this.warmRootsShaders([scene], scene).finally(() => geometry.dispose());
        }
        this.setQualityIndex(this.qualityIndex);
      })
      .catch(() => {
        // Inline bloom or unbloomed HDR stays active if the optional bloom chunk fails.
      })
      .finally(() => {
        this.bloomLoading = null;
      });
  }

  private ensureSmaaLoaded(): void {
    if (
      this.rendererBackend !== 'webgl' ||
      this.smaaPass ||
      this.smaaLoading ||
      this.isSoftwareGl ||
      (this.mobileProfile.preferInlineFxaa && !this.cinematic) ||
      this.disposed
    ) {
      return;
    }
    this.smaaLoading = import('three/examples/jsm/postprocessing/SMAAPass.js')
      .then(({ SMAAPass }) => {
        if (this.disposed || this.smaaPass) return;
        const pass = new SMAAPass();
        configureSmaaTargets(pass);
        this.smaaHasDither = injectDitherIntoSmaaPass(pass);
        pass.enabled = false;
        this.composer.addPass(pass);
        pass.setSize(window.innerWidth, window.innerHeight);
        this.smaaPass = pass;
        this.setQualityIndex(this.qualityIndex);
      })
      .catch(() => {
        // Inline FXAA + dither stays active if the optional SMAA chunk fails.
      })
      .finally(() => {
        this.smaaLoading = null;
      });
  }

  private getRoomEnvTex(): THREE.Texture {
    if (!this.roomEnvTex) {
      this.roomEnvTex = this.pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    }
    return this.roomEnvTex;
  }

  private getGoldenEnvTex(): THREE.Texture {
    if (!this.goldenEnvTex) {
      this.goldenEnvTex = this.createProceduralSkyEnv(
        '#465f92',
        '#f39f5e',
        '#ffd280',
        '#453129',
        [14, 4, 8],
        1.35
      );
    }
    return this.goldenEnvTex;
  }

  private getNightEnvTex(): THREE.Texture {
    if (!this.nightEnvTex) {
      this.nightEnvTex = this.createProceduralSkyEnv(
        '#0d1830',
        '#253c66',
        '#98b9e8',
        '#101724',
        [-9, 10, -8],
        0.95
      );
    }
    return this.nightEnvTex;
  }

  private currentQualityPolicy(idx: QualityIndex) {
    return resolveQualityPassPolicy({
      qualityIndex: idx,
      qualitySetting: this.qualitySetting,
      isSoftwareGl: this.isSoftwareGl,
      cinematic: this.cinematic,
      studioWeight: this.studioWeight,
      mobileProfile: this.mobileProfile,
      devicePixelRatio: window.devicePixelRatio || 1,
      motionActive: this.isUserOrbiting || this.timeLapsePlaying,
      hasAoPass: this.n8aoPass !== null,
    });
  }

  private updateDynamicAoState(): void {
    if (this.renderer.isWebGPU || this.isSoftwareGl || this.qualityIndex !== 0) return;
    const policy = this.currentQualityPolicy(this.qualityIndex);
    if (policy.wantsRealtimeAo && !this.n8aoPass) {
      this.ensureN8aoLoaded();
    }
    if (this.n8aoPass) {
      this.n8aoPass.enabled = policy.aoEnabled;
    }
    this.renderPass.enabled = policy.renderPassEnabled;
  }

  setTimeLapsePlaying(active: boolean): void {
    if (this.timeLapsePlaying === active) return;
    this.timeLapsePlaying = active;
    this.updateDynamicAoState();
  }

  setCardDragParallax(deltaX: number): void {
    if (this.motionScale === 0) {
      this.cardParallaxTarget = 0;
      return;
    }
    this.cardParallaxTarget = THREE.MathUtils.clamp(deltaX / 240, -1, 1) * 0.11;
  }

  refreshFraming(): void {
    this.applyLensShift();
    if (this.globe.isOpen || this.places.isOpen || this.isStudio()) return;
    this.computeResponsiveFraming();
    if (!this.hasCustomFocus && this.currentGroup) {
      const box = this.computeDioramaBounds(this.currentGroup);
      if (!box.isEmpty()) {
        box.getCenter(this.fitCenterTmp);
        const targetY = THREE.MathUtils.clamp(
          this.fitCenterTmp.y + (this.baseTargetY - 1.5),
          0.6,
          2.8
        );
        this.heroFitCenter.set(
          this.fitCenterTmp.x + this.baseTargetX,
          targetY,
          this.fitCenterTmp.z
        );
        this.hasHeroFit = true;
      }
    }
  }

  private setQualityIndex(idx: QualityIndex): void {
    this.qualityIndex = idx;
    this.trimLandmarkCache(this.getMaxLandmarkCacheSize());
    this.renderer.setPostFXQuality(idx);
    this.globe.setQuality(idx);
    setMicroDetailQuality(idx);
    setSurfaceBakeQuality(idx);
    this.appliedRenderScale = -1;
    this.applyRenderScale();
    const policy = this.currentQualityPolicy(idx);
    // Regenerate normal maps at half resolution on low-end devices (tier 2).
    // The call is idempotent once textures are cached, so it's safe to repeat.
    configureTextureQuality(
      Math.min(this.renderer.capabilities.getMaxAnisotropy(), policy.maxAnisotropyCap),
      !this.isSoftwareGl,
      /* halfResNormals */ idx >= 2
    );

    if (policy.wantsRealtimeAo && !this.n8aoPass) {
      this.ensureN8aoLoaded();
    }
    if (this.n8aoPass) {
      this.n8aoPass.enabled = policy.aoEnabled;
    }
    this.renderPass.enabled = policy.renderPassEnabled;

    if (policy.legacyBloomEnabled && !this.bloomPass) {
      this.ensureBloomLoaded();
    }
    if (this.bloomPass) {
      this.bloomPass.enabled = policy.legacyBloomEnabled;
    }
    this.miniaturePass.setInlineBloom(
      policy.useInlineBloom ? this.targetBloomStrength : 0,
      this.targetBloomThreshold
    );

    this.dofEnabled = policy.postFx;
    this.miniaturePass.enabled = policy.postFx && !this.resizeTransient;

    if (policy.smaaEnabled && !this.smaaPass) {
      this.ensureSmaaLoaded();
    }
    if (this.smaaPass) {
      this.smaaPass.enabled = policy.smaaEnabled;
    }
    this.miniaturePass.setFxaaEnabled(
      policy.useInlineFxaa || (policy.smaaEnabled && !this.smaaPass)
    );
    this.miniaturePass.setInlineDither(
      policy.useInlineFxaa || !policy.smaaEnabled || !this.smaaHasDither
    );
    this.miniaturePass.setMobileFast(policy.mobileFast);
    setGlobalIlluminationVolumeEnabled(!policy.mobileFast);

    this.renderer.shadowMap.enabled = policy.shadowsOn;
    if (policy.shadowsOn) {
      this.setShadowMapSize(policy.shadowMapSize);
      this.renderer.shadowMap.needsUpdate = true;
    }

    this.renderer.toneMappingExposure = this.themeExposure();
    if (this.n8aoPass) {
      if (policy.cinematicDesktop) {
        this.n8aoPass.configuration.halfRes = false;
        this.n8aoPass.configuration.aoRadius = 0.72;
        this.n8aoPass.configuration.intensity = this.n8aoThemeIntensity();
        this.n8aoPass.configuration.distanceFalloff = 1.25;
        this.n8aoPass.setQualityMode('High');
      } else {
        this.n8aoPass.configuration.halfRes = true;
        this.n8aoPass.configuration.aoRadius = 0.58;
        this.n8aoPass.configuration.intensity = this.n8aoThemeIntensity();
        this.n8aoPass.configuration.distanceFalloff = 1.05;
        this.n8aoPass.setQualityMode('Performance');
      }
    }
  }

  setCinematic(enabled: boolean): void {
    if (this.cinematic === enabled) return;
    this.cinematic = enabled;
    this.setQualityIndex(this.qualityIndex);
  }

  /** Apply the current quality tier's pixel ratio scaled by the 60fps target. */
  private applyRenderScale(): void {
    if (this.isSoftwareGl) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (w < 1 || h < 1) return;
    const base = this.currentQualityPolicy(this.qualityIndex).basePixelRatio;
    const pr = Math.max(0.6, base * this.renderScale * (this.resizeTransient ? 0.7 : 1));
    if (Math.abs(this.appliedRenderScale - pr) < 0.001) return;
    this.appliedRenderScale = pr;
    this.renderer.setPixelRatio(pr);
    this.composer.setPixelRatio(pr);
    this.composer.setSize(w, h);
  }

  /**
   * Drops to a cheaper picture while the viewport is in motion.
   *
   * Orientation changes and window drags re-allocate every render target, so
   * the stage renders at a lower resolution and skips the depth-of-field
   * pass until things settle again.
   */
  private setResizeTransient(active: boolean): void {
    if (this.resizeTransient === active) return;
    this.resizeTransient = active;
    this.applyRenderScale();
    this.miniaturePass.enabled = this.dofEnabled && !active;
  }

  private createSkyDomeMaterial(
    zenithHex: string,
    horizonHex: string,
    sunGlowHex: string,
    groundHex: string,
    sunPos: [number, number, number],
    sunStrength: number
  ): THREE.ShaderMaterial {
    const sunDir = new THREE.Vector3(sunPos[0], sunPos[1], sunPos[2]).normalize();
    return new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: {
        uZenith: { value: new THREE.Color(zenithHex) },
        uHorizon: { value: new THREE.Color(horizonHex) },
        uSunGlow: { value: new THREE.Color(sunGlowHex) },
        uGround: { value: new THREE.Color(groundHex) },
        uSunDir: { value: sunDir },
        uSunStrength: { value: sunStrength },
      },
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uZenith, uHorizon, uSunGlow, uGround, uSunDir;
        uniform float uSunStrength;
        varying vec3 vDir;
        float skyHash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }
        float skyNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(skyHash(i), skyHash(i + vec2(1.0, 0.0)), f.x),
            mix(skyHash(i + vec2(0.0, 1.0)), skyHash(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }
        float skyFbm(vec2 p) {
          float s = 0.0;
          float a = 0.5;
          for (int i = 0; i < 3; i++) {
            s += a * skyNoise(p);
            p = p * 2.04 + vec2(7.3, 4.1);
            a *= 0.5;
          }
          return s;
        }
        void main() {
          vec3 d = normalize(vDir);
          float up = d.y;
          float mu = max(0.0, dot(d, uSunDir));
          vec3 skyCol = mix(uHorizon, uZenith, pow(clamp(up, 0.0, 1.0), 0.54));
          // Atmospheric horizon scatter + soft procedural cloud wisps baked into PMREM
          float horBelt = exp(-abs(up) * 7.5);
          skyCol += mix(uHorizon, uSunGlow, 0.42 + 0.58 * mu) * horBelt * 0.22 * uSunStrength;
          if (up > 0.03) {
            vec2 cp = d.xz / (up + 0.22);
            float wisps = smoothstep(0.42, 0.82, skyFbm(cp * 0.88 + vec2(1.4, -0.7)));
            vec3 cloudCol = mix(uHorizon * 1.18, uSunGlow * 1.12, 0.35 + 0.45 * pow(mu, 2.0));
            skyCol = mix(skyCol, cloudCol, wisps * smoothstep(0.03, 0.24, up) * 0.34);
          }
          // Ground hemisphere carries warmer bounce facing sun azimuth vs cooler shadow opposite
          float groundSunBias = 0.5 + 0.5 * dot(normalize(d.xz + vec2(1e-4)), normalize(uSunDir.xz + vec2(1e-4)));
          vec3 bounceGround = mix(uGround * 0.82, uGround * 1.24 + uSunGlow * 0.10, groundSunBias * 0.65);
          vec3 col = up >= 0.0
            ? skyCol
            : mix(uHorizon, bounceGround, pow(clamp(-up, 0.0, 1.0), 0.46));
          col += uSunGlow * (pow(mu, 420.0) * 3.4 + pow(mu, 100.0) * 2.25 + pow(mu, 16.0) * 1.05 + pow(mu, 4.0) * 0.22) * uSunStrength;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
  }

  private createProceduralSkyEnv(
    zenithHex: string,
    horizonHex: string,
    sunGlowHex: string,
    groundHex: string,
    sunPos: [number, number, number],
    sunStrength: number,
    domeMaterial?: THREE.ShaderMaterial
  ): THREE.Texture {
    const tmpScene = new THREE.Scene();
    const domeGeo = new THREE.SphereGeometry(12, 24, 16);
    const domeMat =
      domeMaterial ??
      this.createSkyDomeMaterial(zenithHex, horizonHex, sunGlowHex, groundHex, sunPos, sunStrength);
    const dome = new THREE.Mesh(domeGeo, domeMat);
    tmpScene.add(dome);
    // WebGPU cannot compile this GLSL dome; the compat adapter replaces it
    // with an equivalent node material before PMREM bakes the sky.
    this.renderer.adaptScene(tmpScene);
    const tex = this.pmrem.fromScene(tmpScene, 0.035).texture;
    domeGeo.dispose();
    domeMat.dispose();
    return tex;
  }

  private isStudio(): boolean {
    return this.theme === 'studio';
  }

  private updatePlinthVisibility(): void {
    const hidden = this.globe.isOpen || this.places.isOpen;
    this.plinthGroup.visible = !hidden && !this.isStudio();
    this.studioShadow.visible = !hidden && this.isStudio();
  }

  setTheme(theme: ThemeSetting, immediate = false): void {
    const resolvedTheme = resolveTheme(theme);
    const wasStudio = this.isStudio();
    const themeChanged = this.theme !== resolvedTheme;
    this.theme = resolvedTheme;
    this.lastInteractAt = this.elapsed;
    this.weather.setTheme(resolvedTheme, immediate);
    this.updatePlinthVisibility();
    this.applyPostGrade();

    if (resolvedTheme === 'studio') {
      this.stopCinematicSweep();
      this.scene.environment = this.getRoomEnvTex();
      this.targetBloomThreshold = 1.15;
      this.targetBloomStrength = 0.14;
      if (immediate) {
        this.studioWeight = 1;
        if (this.bloomPass) {
          this.bloomPass.threshold = this.targetBloomThreshold;
          this.bloomPass.strength = this.targetBloomStrength;
        }
        if (this.mobileProfile.preferMobileBloom || this.qualityIndex === 1) {
          this.miniaturePass.setInlineBloom(this.targetBloomStrength, this.targetBloomThreshold);
        }
        (this.scene.background as THREE.Color).set('#f7f7f4');
      }
      // A narrow FOV from far away reads as orthographic without changing any camera paths.
      this.camera.fov = 14;
      this.camera.updateProjectionMatrix();
      this.controls.autoRotate = false;
      if (!wasStudio && !immediate) this.frameCurrentLandmark();
      this.updateCoastalTide(0, immediate);
      this.updateDaylightBirds(0, immediate);
      this.updateFoliageWindSway(0, immediate);
      return;
    }

    if (wasStudio) {
      this.scene.environment = this.envTex;
      this.camera.fov = 42;
      this.camera.updateProjectionMatrix();
      this.controls.minDistance = 6;
      this.controls.maxDistance = 30;
      if (!immediate) this.resetCamera(window.innerWidth <= window.innerHeight);
    } else if (themeChanged && !immediate) {
      // Dark <-> Daylight: refit once, never on the per-frame path.
      this.frameCurrentLandmark();
    }

    if (resolvedTheme === 'daylight') {
      this.targetRingCol.set(this.activeSiteVisual.plinthRingDay);
      this.targetRingEmissive = 0.02;
      this.targetBloomThreshold = 0.98;
      this.targetBloomStrength = 0.16;
    } else {
      this.targetRingCol.set(this.activeSiteVisual.plinthRingNight);
      this.targetRingEmissive = 0.07;
      this.targetBloomThreshold = 0.78;
      this.targetBloomStrength = 0.25;
    }

    if (immediate) {
      this.studioWeight = 0;
      this.ringMat.color.copy(this.targetRingCol);
      this.ringMat.emissive.copy(this.targetRingCol);
      this.ringMat.emissiveIntensity = this.targetRingEmissive;
      if (this.bloomPass) {
        this.bloomPass.threshold = this.targetBloomThreshold;
        this.bloomPass.strength = this.targetBloomStrength;
      }
      if (this.mobileProfile.preferMobileBloom || this.qualityIndex === 1) {
        this.miniaturePass.setInlineBloom(this.targetBloomStrength, this.targetBloomThreshold);
      }
    }
    this.animateVehicleNightLights(0, immediate);
    this.updateNighttimeEmissives(0, immediate);
    this.updateCoastalTide(0, immediate);
    this.updateDaylightBirds(0, immediate);
    this.updateFoliageWindSway(0, immediate);
  }

  setMotionPreferences(reduced: boolean): void {
    this.motionScale = reduced ? 0 : 1;
    if (reduced) {
      this.wakeStrengthTarget = 0;
      WU.wakeStrength.value = 0;
    }
    this.autoRotateSpeed = reduced || this.isSoftwareGl ? 0 : 0.3;
    this.controls.autoRotate =
      !reduced &&
      !this.isSoftwareGl &&
      !this.globe.isOpen &&
      !this.places.isOpen &&
      !this.isStudio() &&
      !this.cinematicCamera.isActive();
    this.controls.autoRotateSpeed = this.autoRotateSpeed;
  }

  setTiltEnabled(enabled: boolean): void {
    this.tiltEnabled = enabled;
    if (!enabled) {
      this.tiltOffsetX = 0;
      this.tiltOffsetY = 0;
    }
  }

  setOverdrawDebug(enabled: boolean): void {
    if (this.visualReview.setOverdrawDebug(enabled)) {
      this.lastInteractAt = this.elapsed;
    }
  }

  setVisualReviewMode(mode: VisualReviewMode): void {
    if (this.visualReview.setMode(mode)) {
      this.lastInteractAt = this.elapsed;
    }
  }

  async requestTiltPermission(): Promise<boolean> {
    const devOri = window.DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    if (devOri && typeof devOri.requestPermission === 'function') {
      try {
        const res = await devOri.requestPermission();
        return res === 'granted';
      } catch {
        return false;
      }
    }
    return true;
  }

  setWeather(condition: WeatherConditionKey, night: boolean, timeOfDay?: number): void {
    this.lastInteractAt = this.elapsed;
    this.weather.applyCondition(condition, night, timeOfDay);
  }

  /** Apply a real observation: cloud, rain, fog, wind and storm flow into the scene. */
  setLiveWeather(sample: LiveWeatherSample, timeOfDay: number): void {
    this.lastInteractAt = this.elapsed;
    this.weather.applyLiveSample(sample, timeOfDay);
  }

  /** Show the dated sky-calendar event (meteor shower, eclipse or comet). */
  setSkyEvent(event: SkyEvent | null): void {
    this.lastInteractAt = this.elapsed;
    this.weather.setSkyEvent(event);
  }

  /** Sync astronomical lunar phase, marine moon radiance, and spring/neap tidal range. */
  setLunarDate(year: number, month: number, day: number): void {
    this.lunarPhaseInfo = computeLunarPhase(year, month, day);
    this.weather.setLunarDate(year, month, day);
    this.updateCoastalTide(0, true);
  }

  /** Amplify the scene for a real-condition weather moment at this landmark. */
  setWeatherMoment(moment: WeatherMoment | null): void {
    this.lastInteractAt = this.elapsed;
    this.weather.setWeatherMoment(moment);
  }

  setSeasonMonth(month: number, immediate = false): void {
    this.lastInteractAt = this.elapsed;
    setAnimalSeasonMonth(month);
    setFoliageSeasonMonth(month);
    this.weather.setSeasonMonth(month, immediate);
    ambientAudio.setSeasonMonth(month, immediate);
  }

  setSunAltitudeFromSlider(val: number): void {
    this.lastInteractAt = this.elapsed;
    this.weather.target.timeOfDay = val;
    this.weather.target.night = val < 6 || val >= 19 ? 1 : 0;
  }

  setSunAltitudeImmediate(val: number): void {
    this.lastInteractAt = this.elapsed;
    const isNight = val < 6 || val >= 19 ? 1 : 0;
    this.weather.target.timeOfDay = val;
    this.weather.target.night = isNight;
    this.weather.current.timeOfDay = val;
    this.weather.current.night = isNight;
    this.weather.update(12, this.elapsed, {
      qualityIndex: this.qualityIndex,
      motionScale: Math.max(0.01, this.motionScale),
      lowDetail: this.isSoftwareGl,
      keyLight: this.keyLight,
      fillLight: this.fillLight,
      hemiLight: this.hemiLight,
      scene: this.scene,
      renderer: this.renderer,
      camera: this.camera,
    });
    this.updateNighttimeEmissives(0, true);
    this.animateVehicleNightLights(0, true);
    this.updateCoastalTide(0, true);
    this.updateDaylightBirds(0, true);
    this.updateFoliageWindSway(0, true);
  }

  toggleRainRainbow(): void {
    this.lastInteractAt = this.elapsed;
    if (this.weather.target.rain > 0) {
      this.weather.target.rain = 0;
      this.weather.target.cover = 0.25;
      this.weather.triggerRainbow(12);
    }
  }

  openGlobe(visited: Set<number>): void {
    this.idleSimDtAccum = 0;
    this.stopCinematicSweep();
    this.weather.setSkyCloudsEnabled(true);
    this.cursorStrengthTarget = 0;
    WU.cursorStrength.value = 0;
    this.wakeStrengthTarget = 0;
    WU.wakeStrength.value = 0;
    this.lastInteractAt = this.elapsed;
    if (this.places.isOpen) {
      this.places.close();
      this.weather.rainLines.position.set(0, 0, 0);
      this.weather.rainLines.visible = this.weather.current.rain > 0.03;
      this.weather.stormCurtain.visible = true;
      this.weather.stormCurtain.scale.setScalar(1);
      this.atmosphere.root.position.set(0, 0, 0);
    }
    this.cancelHeroDissolve();
    this.heroRoot.visible = false;
    this.heroRoot.rotation.y = 0;
    this.heroRoot.scale.setScalar(1);
    this.cutaway.capMesh.visible = false;
    // Park the streetlamps and vehicle lights; the hero frame loop pauses in globe mode.
    this.syncStreetLamps(0, true);
    this.animateVehicleNightLights(0, true);
    this.daylightBirds.setHidden(true);
    this.plinthGroup.visible = false;
    this.markerGroup.visible = false;
    this.dust.hide();
    this.weather.setHidden(true);
    this.windParticles.setHidden(true);
    this.gpuParticles?.setHidden(true);
    this.horizon.setHidden(true);
    this.atmosphere.setHidden(true);
    ambientAudio.setSpatialActive(false);
    this.controls.enabled = false;
    this.controls.autoRotate = false;
    this.renderer.domElement.style.cursor = 'grab';
    this.globe.open(visited);
    ambientAudio.playSfx('open');
  }

  closeGlobe(): void {
    this.idleSimDtAccum = 0;
    this.globe.close();
    this.weather.setSkyCloudsEnabled(true);
    this.heroRoot.visible = true;
    if (this.cutawayActive) this.applyCutawayAmount(this.cutawayAmount);
    this.updatePlinthVisibility();
    this.markerGroup.visible = true;
    this.weather.setHidden(false);
    if (!this.gpuParticles) this.windParticles.setHidden(false);
    this.gpuParticles?.setHidden(false);
    this.horizon.setHidden(false);
    this.atmosphere.setHidden(false);
    this.daylightBirds.setHidden(false);
    this.updateDaylightBirds(0, true);
    ambientAudio.setSpatialActive(true);
    this.controls.enabled = true;
    this.controls.autoRotate = this.motionScale > 0 && !this.isSoftwareGl && !this.isStudio();
    this.renderer.domElement.style.cursor = 'default';
    if (!this.isSoftwareGl) {
      this.renderer.shadowMap.needsUpdate = true;
    }
  }

  openPlaces(
    visited: Set<number>,
    province = 'All',
    activeLandmarkIndex?: number
  ): PlacesSelectionInfo {
    this.idleSimDtAccum = 0;
    for (const segments of [64, 48]) {
      const microStep = ((SLICE_HALF * 2) / segments) * 2.6;
      const microOrigin = -SLICE_HALF * 2.6;
      prefetchFbm2Grid(segments + 1, segments + 1, microOrigin, microOrigin, microStep, microStep);
    }
    this.stopCinematicSweep();
    this.cursorStrengthTarget = 0;
    WU.cursorStrength.value = 0;
    this.wakeStrengthTarget = 0;
    WU.wakeStrength.value = 0;
    this.lastInteractAt = this.elapsed;
    this.weather.setSkyCloudsEnabled(false);
    if (this.globe.isOpen) {
      this.globe.close();
    }
    this.cancelHeroDissolve();
    this.heroRoot.visible = false;
    this.heroRoot.rotation.y = 0;
    this.heroRoot.scale.setScalar(1);
    this.cutaway.capMesh.visible = false;
    // Park the streetlamps and vehicle lights; the hero frame loop pauses in Places mode.
    this.syncStreetLamps(0, true);
    this.animateVehicleNightLights(0, true);
    this.daylightBirds.setHidden(true);
    this.plinthGroup.visible = false;
    this.markerGroup.visible = false;
    this.dust.hide();
    this.weather.setHidden(false);
    this.weather.groundShadow.visible = false;
    this.weather.clouds.visible = false;
    this.weather.rainLines.visible = false;
    this.weather.stormCurtain.visible = false;
    this.windParticles.setHidden(true);
    this.gpuParticles?.setHidden(true);
    this.horizon.setHidden(false);
    this.atmosphere.setHidden(false);
    this.atmosphere.root.scale.setScalar(0.55);
    this.atmosphere.root.position.set(0, -0.1, 0);
    ambientAudio.setSpatialActive(true);
    this.controls.enabled = false;
    this.controls.autoRotate = false;
    this.places.open(visited, province, activeLandmarkIndex ?? this.activeIndex);
    const info = this.places.getSelectedInfo();
    this.lastPlaceSliceIndex = info.sliceIndex;
    const lm = LANDMARKS[info.landmarkIndex] ?? LANDMARKS[this.activeIndex] ?? LANDMARKS[0];
    ambientAudio.setSiteProfile(
      (this.currentGroup?.userData.audioProfile as AmbientSiteProfile | undefined) ?? null
    );
    if (lm) {
      const visual = getSiteVisualProfile(lm.k, lm.biome);
      this.atmosphere.setSite({ key: lm.k, biome: lm.biome });
      this.horizon.setBiome(lm.biome);
      this.horizon.setSiteTint(visual.skyHorizonTint);
      this.weather.setSiteSkyTint(visual.skyTopTint, visual.skyHorizonTint);
    }
    ambientAudio.playSfx('open');
    if (!this.isSoftwareGl) {
      this.renderer.shadowMap.needsUpdate = true;
    }
    this.lastRenderAt = 0;
    return info;
  }

  /** Show an on-demand OSM coordinate slice in the Places stage. */
  openOsmPlace(data: OsmPlaceData): PlacesSelectionInfo {
    this.openPlaces(new Set(), 'All');
    const info = this.places.addOsmSlice(data);
    this.lastPlaceSliceIndex = info.sliceIndex;
    this.lastRenderAt = 0;
    return info;
  }

  closePlaces(): void {
    this.idleSimDtAccum = 0;
    this.places.close();
    this.weather.setSkyCloudsEnabled(true);
    this.weather.rainLines.position.set(0, 0, 0);
    this.weather.rainLines.visible = this.weather.current.rain > 0.03;
    this.weather.stormCurtain.position.set(0, 14, 0);
    this.weather.stormCurtain.scale.setScalar(1);
    this.weather.stormCurtain.visible = true;
    this.weather.clouds.visible = true;
    this.weather.groundShadow.visible = true;
    this.atmosphere.root.scale.setScalar(1);
    this.atmosphere.root.position.set(0, 0, 0);
    this.horizon.root.position.y = 0;
    this.heroRoot.visible = true;
    if (this.cutawayActive) this.applyCutawayAmount(this.cutawayAmount);
    this.updatePlinthVisibility();
    this.markerGroup.visible = true;
    this.weather.setHidden(false);
    if (!this.gpuParticles) this.windParticles.setHidden(false);
    this.gpuParticles?.setHidden(false);
    this.horizon.setHidden(false);
    this.atmosphere.setHidden(false);
    this.daylightBirds.setHidden(false);
    this.updateDaylightBirds(0, true);
    const lm = LANDMARKS[this.activeIndex];
    const visual = getSiteVisualProfile(lm.k, lm.biome);
    this.atmosphere.setSite({ key: lm.k, biome: lm.biome });
    this.horizon.setBiome(lm.biome);
    this.horizon.setSiteTint(visual.skyHorizonTint);
    this.weather.setSiteSkyTint(visual.skyTopTint, visual.skyHorizonTint);
    ambientAudio.setSiteProfile(
      (this.currentGroup?.userData.audioProfile as AmbientSiteProfile | undefined) ?? null
    );
    ambientAudio.setSpatialActive(true);
    this.controls.enabled = true;
    this.controls.autoRotate = this.motionScale > 0 && !this.isSoftwareGl && !this.isStudio();
    this.renderer.domElement.style.cursor = 'default';
    if (!this.isSoftwareGl) {
      this.renderer.shadowMap.needsUpdate = true;
    }
  }

  focusPlaceSiteAudio(landmarkIndex: number): void {
    const lm = LANDMARKS[landmarkIndex];
    if (!lm) return;
    this.atmosphere.setSite({ key: lm.k, biome: lm.biome });
    ambientAudio.vibrateForLandmark(lm.biome, lm.c);
  }

  /**
   * Fire discrete animal voices from the same site/time state the diorama
   * ticks use. Calls are synthesised in ambientAudio, which owns mute, volume
   * and stereo pan. The whale blow follows the 11-second breach cycle from the
   * Hermanus builder tick; reduced motion freezes that visual, so it is skipped.
   */
  private updateAnimalAudio(dt: number): void {
    if (!ambientAudio.isEnabled() || this.isStudio()) return;
    const key = LANDMARKS[this.activeIndex]?.k;
    if (!key) return;
    const hour = this.weather.current.timeOfDay;

    this.elephantAudioTimer -= dt;
    if (this.elephantAudioTimer <= 0) {
      if (key === 'Kruger National Park') ambientAudio.playAnimalEvent('elephant-rumble', 0.85);
      this.elephantAudioTimer = 8 + Math.random() * 6;
    }
    this.penguinAudioTimer -= dt;
    if (this.penguinAudioTimer <= 0) {
      if (key === 'Boulders Beach') ambientAudio.playAnimalEvent('penguin-bray', 0.8);
      this.penguinAudioTimer = 3.5 + Math.random() * 3;
    }
    this.hippoAudioTimer -= dt;
    if (this.hippoAudioTimer <= 0) {
      if (key === 'iSimangaliso Wetland Park') ambientAudio.playAnimalEvent('hippo-grunt', 0.8);
      this.hippoAudioTimer = 7 + Math.random() * 5;
    }
    if (key === 'Hermanus Whale Watching' && this.motionScale > 0) {
      const u = ((this.elapsed * this.motionScale) % 11) / 11;
      if (u >= 0.28 && (this.whaleBreachPrevU < 0.28 || u < this.whaleBreachPrevU)) {
        ambientAudio.playAnimalEvent('whale-blow', 0.9);
      }
      this.whaleBreachPrevU = u;
    }
    this.hadedaAudioTimer -= dt;
    if (this.hadedaAudioTimer <= 0) {
      if (hour >= 4.8 && hour <= 7.6) ambientAudio.playAnimalEvent('hadeda-alarm', 0.75);
      this.hadedaAudioTimer = 9 + Math.random() * 9;
    }
  }

  /**
   * Start a preset from progress 0 with the velocity the camera already has.
   * A drag in progress uses the live orbit rate; a just-released flick uses the
   * rate captured at `end`. Idle/autorotate cameras start from rest.
   */
  private seedCameraSpring(): void {
    this.camGoalT = 0;
    this.camSpringV = 0;
    if (this.motionScale === 0) return;
    const fromFlick = this.isUserOrbiting || this.elapsed - this.camHandoffAt < 0.35;
    if (!fromFlick) return;

    const vx = this.isUserOrbiting ? this.camOrbitVelX : this.camHandoffVelX;
    const vy = this.isUserOrbiting ? this.camOrbitVelY : this.camHandoffVelY;
    const vz = this.isUserOrbiting ? this.camOrbitVelZ : this.camHandoffVelZ;
    if (this.camGoalOrbital) {
      const denom = Math.abs(this.camGoalAzDelta);
      const azVel = this.isUserOrbiting ? this.camOrbitAzVel : this.camHandoffAzVel;
      if (denom > 1e-3) {
        this.camSpringV = THREE.MathUtils.clamp(azVel / denom, 0, 2.5);
      }
      return;
    }
    const dx = this.camTargetPos.x - this.camera.position.x;
    const dy = this.camTargetPos.y - this.camera.position.y;
    const dz = this.camTargetPos.z - this.camera.position.z;
    const lenSq = dx * dx + dy * dy + dz * dz;
    if (lenSq < 1e-4) return;
    // (v . direction) / path length -> normalised progress units per second.
    this.camSpringV = THREE.MathUtils.clamp((vx * dx + vy * dy + vz * dz) / lenSq, 0, 2.5);
  }

  /** Sample orbit velocity only while the user is actively dragging. */
  private trackOrbitVelocity(dt: number): void {
    const cam = this.camera;
    const az = Math.atan2(
      -(cam.position.x - this.controls.target.x),
      cam.position.z - this.controls.target.z
    );
    if (this.isUserOrbiting && dt > 1e-4) {
      const inv = 1 / dt;
      const vx = (cam.position.x - this.lastCamX) * inv;
      const vy = (cam.position.y - this.lastCamY) * inv;
      const vz = (cam.position.z - this.lastCamZ) * inv;
      // Ignore teleports (landmark switch, reset) rather than seeding a huge flick.
      if (Math.abs(vx) < 30 && Math.abs(vy) < 30 && Math.abs(vz) < 30) {
        this.camOrbitVelX += (vx - this.camOrbitVelX) * 0.45;
        this.camOrbitVelY += (vy - this.camOrbitVelY) * 0.45;
        this.camOrbitVelZ += (vz - this.camOrbitVelZ) * 0.45;
        let dAz = az - this.lastCamAzimuth;
        if (dAz > Math.PI) dAz -= 2 * Math.PI;
        else if (dAz < -Math.PI) dAz += 2 * Math.PI;
        this.camOrbitAzVel += (dAz * inv - this.camOrbitAzVel) * 0.45;
      }
    }
    this.lastCamX = cam.position.x;
    this.lastCamY = cam.position.y;
    this.lastCamZ = cam.position.z;
    this.lastCamAzimuth = az;
  }

  startCinematicSweep(): void {
    if (this.globe.isOpen || this.places.isOpen || this.isStudio()) return;
    if (this.currentGroup && this.cinematicCamera.getDebugState().waypointCount === 0) {
      this.fitHeroCamera();
    }
    this.lastInteractAt = this.elapsed;
    this.camGoal = null;
    this.camGoalOrbital = false;
    this.targetGoalActive = false;
    this.hasCustomFocus = false;
    this.controls.autoRotate = false;
    this.cinematicCamera.start(this.camera.position, this.controls.target);
    ambientAudio.setSpatialFocusBoost(0.25);
  }

  stopCinematicSweep(): void {
    if (!this.cinematicCamera.isActive()) return;
    this.cinematicCamera.stop();
    this.controls.autoRotate =
      this.motionScale > 0 &&
      !this.isSoftwareGl &&
      !this.globe.isOpen &&
      !this.places.isOpen &&
      !this.isStudio();
    ambientAudio.setSpatialFocusBoost(0);
  }

  isCinematicCameraActive(): boolean {
    return this.cinematicCamera.isActive();
  }

  getCinematicCameraState(): CinematicCameraDebugState {
    return this.cinematicCamera.getDebugState();
  }

  getPhysicsStats(): PhysicsStats {
    return this.dioramaPhysics.getStats();
  }

  flyCameraPreset(pos: [number, number, number]): void {
    this.stopCinematicSweep();
    this.lastInteractAt = this.elapsed;
    this.camGoalOrbital = false;
    this.camStart.copy(this.camera.position);
    this.camTargetPos.set(pos[0], pos[1], pos[2]);
    this.camGoal = this.camTargetPos;
    this.seedCameraSpring();
    this.targetGoalActive = false;
    this.hasCustomFocus = false;
  }

  applyCameraPreset(preset: CameraPreset): void {
    if (this.globe.isOpen || this.places.isOpen) return;
    this.lastInteractAt = this.elapsed;
    this.streetPresetActive = preset === 'street';
    if (preset === 'cinematic') {
      if (this.isStudio()) {
        this.frameStudioLandmark();
        return;
      }
      this.startCinematicSweep();
      return;
    }
    this.stopCinematicSweep();
    if (preset === 'default') {
      this.resetToDefaultOrientation();
      return;
    }
    if (this.isStudio()) {
      this.frameStudioLandmark();
      return;
    }
    const anchor = this.hasHeroFit
      ? this.heroFitCenter
      : this.fitCenterTmp.set(this.baseTargetX, this.baseTargetY, 0);
    this.camGoalOrbital = false;
    this.targetStart.copy(this.controls.target);
    this.targetEnd.copy(anchor);
    if (preset === 'aerial') {
      this.camTargetPos.set(anchor.x + 0.6, anchor.y + 15.6, anchor.z + 4.4);
      this.hasCustomFocus = false;
    } else if (preset === 'low') {
      this.camTargetPos.set(anchor.x + 10.6, Math.max(1.35, anchor.y + 0.4), anchor.z + 9.2);
      this.hasCustomFocus = false;
    } else if (preset === 'street') {
      const lm = LANDMARKS[this.activeIndex] ?? LANDMARKS[0];
      const box = this.currentGroup ? this.computeDioramaBounds(this.currentGroup) : undefined;
      const framing = computeTrailCameraFraming(
        lm.k,
        lm.biome,
        {
          x: this.baseTargetX,
          y: 0,
          z: 0,
        },
        box
      );
      this.camTargetPos.set(framing.position[0], framing.position[1], framing.position[2]);
      this.targetEnd.set(framing.target[0], framing.target[1], framing.target[2]);
      this.hasCustomFocus = true;
    } else {
      // 'detail' macro close-up
      this.camTargetPos.set(anchor.x + 5.8, anchor.y + 2.4, anchor.z + 6.4);
      this.hasCustomFocus = true;
    }
    this.camStart.copy(this.camera.position);
    this.camGoal = this.camTargetPos;
    this.seedCameraSpring();
    this.targetGoalActive = true;
    ambientAudio.setSpatialFocusBoost(preset === 'detail' || preset === 'street' ? 0.72 : 0);
  }

  getCompassState(): CompassState {
    if (this.globe.isOpen) {
      const m = this.globe.camera.matrixWorld.elements;
      const fx = -m[8];
      const fy = -m[9];
      const fz = -m[10];
      const rx = m[0];
      const ry = m[1];
      const rz = m[2];
      const ux = m[4];
      const uy = m[5];
      const uz = m[6];
      const alongF = fy;
      const nx = -fx * alongF;
      const ny = 1 - fy * alongF;
      const nz = -fz * alongF;
      let needleDeg = 0;
      if (nx * nx + ny * ny + nz * nz > 1e-6) {
        needleDeg =
          (Math.atan2(nx * rx + ny * ry + nz * rz, nx * ux + ny * uy + nz * uz) * 180) / Math.PI;
      }
      const bearingDeg = ((-needleDeg % 360) + 360) % 360;
      return {
        bearingDeg,
        needleDeg,
        tiltDeg: Math.round(
          Math.abs(Math.asin(THREE.MathUtils.clamp(-fy, -1, 1)) * (180 / Math.PI))
        ),
        mode: 'globe',
        nextBearingDeg: null,
      };
    }

    const cam = this.places.isOpen ? this.places.camera : this.camera;
    const target = this.places.isOpen ? this.places.controls.target : this.controls.target;
    compassDir.copy(target).sub(cam.position);
    const len = compassDir.length();
    const tiltDeg =
      len > 1e-5
        ? Math.round(
            Math.max(
              0,
              Math.asin(THREE.MathUtils.clamp(-compassDir.y / len, -1, 1)) * (180 / Math.PI)
            )
          )
        : 0;
    const bearingDeg = ((Math.atan2(compassDir.x, -compassDir.z) * 180) / Math.PI + 360) % 360;
    const needleDeg = -bearingDeg;

    let nextBearingDeg: number | null = null;
    if (!this.places.isOpen) {
      const from = LANDMARKS[this.activeIndex];
      const to = LANDMARKS[(this.activeIndex + 1) % LANDMARKS.length];
      if (from && to) {
        const avgLatRad = ((from.coords[0] + to.coords[0]) * 0.5 * Math.PI) / 180;
        const dNorth = to.coords[0] - from.coords[0];
        const dEast = (to.coords[1] - from.coords[1]) * Math.cos(avgLatRad);
        nextBearingDeg = ((Math.atan2(dEast, dNorth) * 180) / Math.PI + 360) % 360;
      }
    }

    return {
      bearingDeg,
      needleDeg,
      tiltDeg,
      mode: this.places.isOpen ? 'places' : 'diorama',
      nextBearingDeg,
    };
  }

  snapCompassHeading(headingDeg: number): void {
    this.stopCinematicSweep();
    this.lastInteractAt = this.elapsed;
    if (this.globe.isOpen) {
      this.globe.resetView();
      return;
    }
    const targetRad = THREE.MathUtils.degToRad(headingDeg);
    if (this.places.isOpen) {
      const cam = this.places.camera;
      const target = this.places.controls.target;
      compassOffset.copy(cam.position).sub(target);
      const horiz = Math.max(0.5, Math.hypot(compassOffset.x, compassOffset.z));
      cam.position.set(
        target.x - Math.sin(targetRad) * horiz,
        cam.position.y,
        target.z + Math.cos(targetRad) * horiz
      );
      this.places.controls.update();
      return;
    }

    compassOffset.copy(this.camera.position).sub(this.controls.target);
    const horiz = Math.max(0.5, Math.hypot(compassOffset.x, compassOffset.z));
    const currentHeadingRad = Math.atan2(-compassOffset.x, compassOffset.z);
    const delta = Math.atan2(
      Math.sin(targetRad - currentHeadingRad),
      Math.cos(targetRad - currentHeadingRad)
    );
    this.camStartAzimuth = currentHeadingRad;
    this.camTargetAzimuth = currentHeadingRad + delta;
    this.camGoalAzDelta = delta;
    this.camGoalHorizDist = horiz;
    this.camGoalHeightOffset = compassOffset.y;
    this.camGoalOrbital = true;
    this.camStart.copy(this.camera.position);
    this.camTargetPos.set(
      this.controls.target.x - Math.sin(targetRad) * horiz,
      this.controls.target.y + compassOffset.y,
      this.controls.target.z + Math.cos(targetRad) * horiz
    );
    this.camGoal = this.camTargetPos;
    this.seedCameraSpring();
    this.targetGoalActive = false;
  }

  rotateCameraAzimuth(deltaRad: number): void {
    this.stopCinematicSweep();
    this.lastInteractAt = this.elapsed;
    this.camGoal = null;
    this.camGoalOrbital = false;
    this.targetGoalActive = false;

    const cam = this.globe.isOpen
      ? this.globe.camera
      : this.places.isOpen
        ? this.places.camera
        : this.camera;
    const ctrl = this.globe.isOpen
      ? this.globe.controls
      : this.places.isOpen
        ? this.places.controls
        : this.controls;

    compassOffset.copy(cam.position).sub(ctrl.target);
    const cos = Math.cos(deltaRad);
    const sin = Math.sin(deltaRad);
    const nextX = compassOffset.x * cos - compassOffset.z * sin;
    const nextZ = compassOffset.x * sin + compassOffset.z * cos;
    cam.position.set(ctrl.target.x + nextX, ctrl.target.y + compassOffset.y, ctrl.target.z + nextZ);
    ctrl.update();
  }

  /**
   * Toggle the 3D directional trail pointing along the geographic bearing
   * from `fromIndex` toward the next landmark in the curated tour order.
   */
  setDirectionGuide(active: boolean, fromIndex: number): void {
    const nextIdx = (fromIndex + 1) % LANDMARKS.length;
    const from = LANDMARKS[fromIndex];
    const to = LANDMARKS[nextIdx];
    if (from && to) {
      const [lat1, lon1] = from.coords;
      const [lat2, lon2] = to.coords;
      const avgLatRad = ((lat1 + lat2) * 0.5 * Math.PI) / 180;
      const dNorth = lat2 - lat1;
      const dEast = (lon2 - lon1) * Math.cos(avgLatRad);
      let dx = dEast;
      let dz = -dNorth;
      const len = Math.hypot(dx, dz);
      if (len > 1e-6) {
        dx /= len;
        dz /= len;
      } else {
        dx = 1;
        dz = 0;
      }
      const nextYaw = Math.atan2(-dz, dx);
      if (!this.directionActive && active) {
        this.directionCurrentYaw = nextYaw;
      }
      this.directionTargetYaw = nextYaw;
    }
    if (this.directionActive !== active) {
      this.directionActive = active;
      this.lastInteractAt = this.elapsed;
    }
  }

  /** Smoothly glide both camera and orbit target toward an inspected fact pin. */
  private focusOnFactPoint(pt: THREE.Vector3): void {
    if (this.isStudio() || this.globe.isOpen || this.places.isOpen) return;
    this.stopCinematicSweep();
    this.lastInteractAt = this.elapsed;
    this.camGoalOrbital = false;
    this.targetStart.copy(this.controls.target);
    const anchor = this.hasHeroFit
      ? this.heroFitCenter
      : this.factFocusDir.set(this.baseTargetX, this.baseTargetY, 0);
    this.targetEnd.copy(anchor).lerp(pt, 0.46);
    const dir = this.factFocusDir.copy(this.camera.position).sub(this.controls.target);
    const curDist = Math.max(6.2, dir.length());
    dir.normalize();
    const zoomDist = THREE.MathUtils.clamp(curDist * 0.84, 7.2, 16.5);
    this.camStart.copy(this.camera.position);
    this.camTargetPos.copy(this.targetEnd).addScaledVector(dir, zoomDist);
    this.camGoal = this.camTargetPos;
    this.seedCameraSpring();
    this.targetGoalActive = true;
    this.hasCustomFocus = true;
    ambientAudio.setSpatialFocusBoost(0.95);
  }

  /**
   * Publishes the current HUD coverage and reframes the diorama around it.
   *
   * The app shell measures the floating HUD surfaces (drawers, cards) and
   * reports them here; the stage then composes the diorama inside whatever
   * space is left instead of behind a panel.
   */
  setUiInsets(insets: UiInsets): void {
    const next: UiInsets = {
      top: Math.max(0, Math.round(insets.top)),
      right: Math.max(0, Math.round(insets.right)),
      bottom: Math.max(0, Math.round(insets.bottom)),
      left: Math.max(0, Math.round(insets.left)),
    };
    if (
      next.top === this.uiInsets.top &&
      next.right === this.uiInsets.right &&
      next.bottom === this.uiInsets.bottom &&
      next.left === this.uiInsets.left
    ) {
      return;
    }
    this.uiInsets = next;
    this.refreshFraming();
  }

  /**
   * Applies the off-axis lens shift that composes the diorama in the free
   * area.
   *
   * The shift lives in the projection matrix, not in the camera transform:
   * the field of view and the viewing angle stay untouched, so the scene
   * slides inside the frame instead of swinging around it. Picking and
   * `unproject` stay exact because they read the same projection matrix, and
   * the composition recomposes for free whenever the viewport resizes.
   *
   * The globe, places and studio modes own their own framing, so the offset
   * is cleared while they are open.
   */
  private applyLensShift(): void {
    const w = window.innerWidth;
    const h = Math.max(1, window.innerHeight);
    const heroMode = this.lensModeKey() === 'hero';
    const plan = heroMode ? planFraming(this.uiInsets, w, h) : null;
    const args = plan ? viewOffsetForShift(plan.shiftX, plan.shiftY, w, h) : null;
    if (args) {
      this.camera.setViewOffset(
        args.fullWidth,
        args.fullHeight,
        args.offsetX,
        args.offsetY,
        args.width,
        args.height
      );
      return;
    }
    const view = this.camera.view;
    if (view && view.enabled) this.camera.clearViewOffset();
  }

  /** Which stage owns the framing right now; only the hero stage is composed. */
  private lensModeKey(): string {
    if (this.globe.isOpen) return 'globe';
    if (this.places.isOpen) return 'places';
    if (this.isStudio()) return 'studio';
    return 'hero';
  }

  private computeResponsiveFraming(): void {
    const w = window.innerWidth;
    const h = Math.max(1, window.innerHeight);
    const mode = layoutModeFor(w, h);
    const rawCardH = parseFloat(
      getComputedStyle(document.documentElement).getPropertyValue('--cl-card-h') || '0'
    );
    const cardRatio = rawCardH > 0 ? THREE.MathUtils.clamp(rawCardH / h, 0.14, 0.44) : 0.25;
    if (mode === 'portrait') {
      // Portrait mobile: lift diorama cleanly above the bottom card based on live card height.
      this.baseTargetX = 0;
      this.baseTargetY = 0.72 + (0.3 - Math.min(0.3, cardRatio)) * 0.8;
    } else if (mode === 'short-landscape') {
      // Short landscape mobile: shift diorama right of the compact bottom-left card.
      this.baseTargetX = -1.08;
      this.baseTargetY = 1.38;
    } else if (mode === 'square') {
      // Near-square viewports (unfolded foldables, small tablets): the card
      // still sits bottom-left, so nudge the diorama right and a little up.
      this.baseTargetX = -0.55;
      this.baseTargetY = 1.22;
    } else {
      this.baseTargetX = 0;
      this.baseTargetY = 1.5;
    }
  }

  /** Smoothly animate camera and orbit target back to the default landmark orientation. */
  resetToDefaultOrientation(): void {
    this.stopCinematicSweep();
    this.lastInteractAt = this.elapsed;
    ambientAudio.setSpatialFocusBoost(0);
    if (this.globe.isOpen) {
      this.globe.resetView();
      return;
    }
    if (this.places.isOpen) {
      this.places.resetOverview();
      return;
    }
    const group = this.currentGroup;
    if (!group) return;
    if (this.isStudio()) {
      this.frameStudioLandmark();
      return;
    }

    this.computeResponsiveFraming();
    const box = this.computeDioramaBounds(group);
    if (box.isEmpty()) return;
    if (!this.isSoftwareGl) {
      fitDioramaShadowBounds(this.keyLight, box, {
        horizon: WU.sunHor.value,
        cameraDistance: this.camera.position.distanceTo(this.controls.target),
      });
    }

    const size = box.getSize(this.fitSizeTmp);
    const center = box.getCenter(this.fitCenterTmp);
    const radius = size.length() * 0.5;
    const vFov = THREE.MathUtils.degToRad(this.camera.fov);
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * this.camera.aspect);
    const fit = Math.max(radius / Math.tan(vFov / 2), radius / Math.tan(hFov / 2));
    const compactScreen = window.innerHeight < 680 || this.camera.aspect < 0.72;
    const distance = THREE.MathUtils.clamp(
      fit * (compactScreen ? 1.18 : 1.11),
      this.controls.minDistance + 0.2,
      this.controls.maxDistance - 0.2
    );

    const isPortrait = window.innerHeight > window.innerWidth;
    const defaultPosX = isPortrait ? 13.4 : 11.5;
    const defaultPosY = isPortrait ? 6.4 : 6.2;
    const defaultPosZ = isPortrait ? 14.8 : 13;

    this.heroFitDirection
      .set(defaultPosX - this.baseTargetX, defaultPosY - this.baseTargetY, defaultPosZ)
      .normalize();

    const targetY = THREE.MathUtils.clamp(center.y + (this.baseTargetY - 1.5), 0.6, 2.8);
    this.heroFitCenter.set(center.x + this.baseTargetX, targetY, center.z);
    this.hasHeroFit = true;

    this.camGoalOrbital = false;
    this.targetStart.copy(this.controls.target);
    this.targetEnd.copy(this.heroFitCenter);
    this.camStart.copy(this.camera.position);
    this.camTargetPos.copy(this.heroFitCenter).addScaledVector(this.heroFitDirection, distance);
    this.camGoal = this.camTargetPos;
    this.seedCameraSpring();
    this.targetGoalActive = true;
    this.hasCustomFocus = false;
    this.streetPresetActive = false;
    this.miniaturePass.setFocus(distance);
  }

  resetCamera(isPortrait: boolean): void {
    this.lastInteractAt = this.elapsed;
    this.computeResponsiveFraming();
    // Re-establish the default view direction; the fitter derives distance and
    // aim from the landmark instead of reusing the old fixed camera distance.
    this.controls.target.set(this.baseTargetX, this.baseTargetY, 0);
    this.camera.position.set(
      isPortrait ? 13.4 : 11.5,
      isPortrait ? 6.4 : 6.2,
      isPortrait ? 14.8 : 13
    );
    this.fitHeroCamera();
  }

  /** Reframe the active landmark for the current theme/shot, never per frame. */
  frameCurrentLandmark(smooth = false): void {
    if (this.globe.isOpen || this.places.isOpen) return;
    this.lastInteractAt = this.elapsed;
    if (this.isStudio()) {
      this.frameStudioLandmark();
    } else {
      this.fitHeroCamera(smooth);
    }
  }

  /** Original fixed isometric, near-orthographic Studio shot (unchanged). */
  private frameStudioLandmark(): void {
    const group = this.currentGroup;
    if (!group || this.globe.isOpen || this.places.isOpen) return;
    const box = new THREE.Box3().setFromObject(group);
    if (box.isEmpty()) return;
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const radius = Math.max(size.x, size.y, size.z) * 0.5;
    const vFov = THREE.MathUtils.degToRad(this.camera.fov);
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * this.camera.aspect);
    const distance = Math.max(radius / Math.tan(hFov / 2), radius / Math.tan(vFov / 2)) * 0.72;

    this.controls.target.set(center.x, center.y * 0.55, center.z);
    const azimuth = Math.PI / 4;
    const elevation = THREE.MathUtils.degToRad(33);
    this.camera.position.set(
      this.controls.target.x + distance * Math.cos(elevation) * Math.sin(azimuth),
      this.controls.target.y + distance * Math.sin(elevation),
      this.controls.target.z + distance * Math.cos(elevation) * Math.cos(azimuth)
    );
    this.camera.near = Math.max(0.1, distance - radius * 2);
    this.camera.far = distance + radius * 4;
    this.camera.updateProjectionMatrix();
    this.controls.minDistance = Math.min(6, distance * 0.2);
    this.controls.maxDistance = Math.max(30, distance * 1.6);
    this.camGoal = null;
    this.targetGoalActive = false;
    this.hasCustomFocus = false;
    this.controls.autoRotate = false;
    this.controls.update();

    this.studioShadow.position.set(center.x, box.min.y - 0.03, center.z);
    const span = Math.max(size.x, size.z) * 1.35;
    this.studioShadow.scale.set(span / 9, span / 9, 1);
  }

  /**
   * Solid geometry only: floating FX clouds, birds, sprites and invisible
   * helpers would otherwise inflate the box and make every site look tiny.
   */
  private computeDioramaBounds(
    group: THREE.Group,
    includeHiddenLods = false,
    excludeStand = false
  ): THREE.Box3 {
    const box = new THREE.Box3();
    const objBox = new THREE.Box3();
    group.updateWorldMatrix(true, true);
    group.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      // Content that opts into the fit is measured even when it casts no
      // shadow (sea plates, edge waterfalls), so it cannot drift outside the
      // stand while the rest of the diorama is centred.
      const counted = obj.userData.fitToStand === true;
      if (
        (obj.userData.noShadow && !counted) ||
        obj.userData.cannotReceiveAO ||
        obj.userData.noDissolve
      ) {
        return;
      }
      let node: THREE.Object3D | null = obj;
      let insideLod = false;
      while (node) {
        if (node instanceof THREE.LOD) insideLod = true;
        // The stand is the container, not the content: measuring it as content
        // would shrink the cut block along with whatever it holds.
        if (excludeStand && node.userData.standGeometry) return;
        // Fit-to-stand must see the union of every LOD level: a level that is
        // hidden now can become visible on zoom and overflow the plinth.
        if (!node.visible && !(includeHiddenLods && insideLod)) return;
        node = node.parent;
      }
      objBox.setFromObject(obj);
      if (!objBox.isEmpty()) box.union(objBox);
    });
    if (box.isEmpty()) box.setFromObject(group);
    return box;
  }

  /**
   * Fit the active diorama into the live FOV/aspect with safe viewport margin, along
   * the camera's current view direction so the user's orbit is preserved.
   */
  private fitHeroCamera(smooth = false): void {
    const group = this.currentGroup;
    if (!group || this.globe.isOpen || this.places.isOpen || this.isStudio()) return;
    this.computeResponsiveFraming();
    const box = this.computeDioramaBounds(group);
    if (box.isEmpty()) return;
    if (!this.isSoftwareGl) {
      fitDioramaShadowBounds(this.keyLight, box, {
        horizon: WU.sunHor.value,
        cameraDistance: this.camera.position.distanceTo(this.controls.target),
      });
    }

    const size = box.getSize(this.fitSizeTmp);
    const center = box.getCenter(this.fitCenterTmp);
    const radius = size.length() * 0.5;
    const vFov = THREE.MathUtils.degToRad(this.camera.fov);
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * this.camera.aspect);
    const fit = Math.max(radius / Math.tan(vFov / 2), radius / Math.tan(hFov / 2));
    const compactScreen = isCompactViewport(window.innerWidth, window.innerHeight);
    let distance = THREE.MathUtils.clamp(
      fit * (compactScreen ? 1.18 : 1.11),
      this.controls.minDistance + 0.2,
      this.controls.maxDistance - 0.2
    );

    // Keep the subject inside the free area when a HUD panel squeezes the
    // viewport: back the camera off just enough for it to clear the panel.
    const free = planFraming(this.uiInsets, window.innerWidth, window.innerHeight).free;
    const subjectRadiusPx = (radius * (window.innerHeight * 0.5)) / (distance * Math.tan(vFov / 2));
    const fitFactor = freeFitFactor(subjectRadiusPx, free);
    if (fitFactor > 1) {
      distance = THREE.MathUtils.clamp(
        distance * fitFactor,
        this.controls.minDistance + 0.2,
        this.controls.maxDistance - 0.2
      );
    }

    this.heroFitDirection.copy(this.camera.position).sub(this.controls.target);
    if (this.heroFitDirection.lengthSq() < 1e-6) this.heroFitDirection.set(11.5, 4.7, 13);
    this.heroFitDirection.normalize();

    // Clamp the aim height so an unusually tall/short model doesn't tilt the shot.
    const targetY = THREE.MathUtils.clamp(center.y + (this.baseTargetY - 1.5), 0.6, 2.8);
    this.heroFitCenter.set(center.x + this.baseTargetX, targetY, center.z);
    this.hasHeroFit = true;

    this.cinematicCamera.configure(
      box,
      this.heroFitCenter,
      distance,
      this.camera.aspect,
      compactScreen,
      group,
      this.controls.minDistance,
      this.controls.maxDistance
    );
    if (smooth && this.motionScale > 0) {
      this.targetEnd.copy(this.heroFitCenter);
      this.camTargetPos.copy(this.heroFitCenter).addScaledVector(this.heroFitDirection, distance);
      this.camGoalOrbital = false;
      this.camGoal = this.camTargetPos;
      this.targetGoalActive = true;
      this.hasCustomFocus = false;
      this.seedCameraSpring();
    } else {
      this.controls.target.copy(this.heroFitCenter);
      this.camera.position
        .copy(this.heroFitCenter)
        .addScaledVector(this.heroFitDirection, distance);
      this.miniaturePass.setFocus(this.camera.position.distanceTo(this.heroFitCenter));
      this.camGoal = null;
      this.targetGoalActive = false;
      this.hasCustomFocus = false;
      this.controls.update();
    }
  }

  /**
   * Non-blocking progressive thumbnail generator rendering into a small offscreen
   * render target across idle slices so initial boot never freezes the UI.
   */
  private captureHost(): CaptureHost {
    const thumbnailBakes = new WeakMap<THREE.Group, SurfaceBakeJob>();
    const warmed = new WeakSet<THREE.Group>();
    return {
      renderer: this.renderer,
      scene: this.scene,
      camera: this.camera,
      controls: this.controls,
      composer: this.composer,
      renderPass: this.renderPass,
      n8aoPass: this.n8aoPass,
      isSoftwareGl: this.isSoftwareGl,
      heroRoot: this.heroRoot,
      plinthGroup: this.plinthGroup,
      markerGroup: this.markerGroup,
      directionGroup: this.directionGroup,
      daylightBirdsGroup: this.daylightBirds.flockGroup,
      globeGroup: this.globe.group,
      placesGroup: this.places.group,
      getDisposed: () => this.disposed,
      getContextLost: () => this.contextLost,
      getDissolvePhase: () => this.dissolvePhase,
      getTheme: () => this.theme,
      getQualityIndex: () => this.qualityIndex,
      setQualityIndex: (index) => this.setQualityIndex(index),
      getActiveIndex: () => this.activeIndex,
      getCurrentGroup: () => this.currentGroup,
      getEnvironmentHidden: () => ({
        weather: !this.weather.root.visible,
        wind: this.gpuParticles
          ? !this.gpuParticles.ambientPoints.visible
          : !this.windParticles.points.visible,
        horizon: !this.horizon.root.visible,
        atmosphere: !this.atmosphere.root.visible,
      }),
      setEnvironmentHidden: (flags) => {
        this.weather.setHidden(flags.weather);
        this.windParticles.setHidden(this.gpuParticles ? true : flags.wind);
        this.gpuParticles?.setHidden(flags.wind);
        this.horizon.setHidden(flags.horizon);
        this.atmosphere.setHidden(flags.atmosphere);
      },
      buildLandmarkGroup: (idx) => this.buildLandmarkGroup(idx),
      buildLandmarkGroupDeferred: (idx) => {
        // Keep thumbnail bakes out of the live scene's clipping/compile queue.
        const group = drainSteps(this.landmarkBuildSteps(idx, true, true));
        const job = this.deferredBakeJobs.get(group);
        if (job) {
          this.deferredBakeJobs.delete(group);
          thumbnailBakes.set(group, job);
        }
        return group;
      },
      stepDeferredBake: (group, budgetMs) => {
        const job = thumbnailBakes.get(group);
        if (!job) return true;
        if (job.step(budgetMs)) {
          thumbnailBakes.delete(group);
          group.userData.surfaceBake = job.finish();
          return true;
        }
        return false;
      },
      isLandmarkBuilderReady: (idx) => isLandmarkBuilderLoaded(LANDMARKS[idx].k),
      ensureLandmarkBuilder: async (idx) => {
        await loadLandmarkBuilder(LANDMARKS[idx].k);
      },
      disposeTransientResources: (root) => this.disposeTransientResources(root),
      forceLodLevel0: (root) => this.forceLodLevel0(root),
      syncMiniatureDepth: (cam, target) => this.syncMiniatureDepth(cam, target),
      setPostcardDof: (apertureScale, target) => {
        const focusTarget = target ?? this.controls.target;
        const dist = this.camera.position.distanceTo(focusTarget);
        const depthRange = THREE.MathUtils.clamp(
          dist * (0.24 / Math.max(0.35, apertureScale)),
          0.45,
          4.2
        );
        this.miniaturePass.applyTuning({
          ...this.miniatureTuning,
          aperture: apertureScale,
          blur: this.miniatureTuning.blur * Math.max(0.3, apertureScale),
        });
        this.miniaturePass.setFocus(dist, depthRange, this.baseAperture * apertureScale);
        return () => {
          this.miniaturePass.applyTuning(this.miniatureTuning);
          this.syncMiniatureDepth(this.camera, this.controls.target);
        };
      },
      showLandmarkImmediate: (idx) => this.showLandmarkImmediate(idx),
      setShadowMapSize: (size) => this.setShadowMapSize(size),
      renderCurrentPass: () => this.renderCurrentPass(),
      canRunBackgroundWork: () =>
        !document.hidden &&
        !this.isUserOrbiting &&
        this.dissolvePhase === 0 &&
        this.backgroundBudget.canCaptureThumbnail(
          this.renderer.isWebGPU,
          this.paused,
          this.elapsed - this.lastInteractAt
        ) &&
        this.pendingShaderPrograms.size === 0 &&
        this.deferredBakeJobs.size === 0,
      warmGroupShaders: (group, target) => {
        if (warmed.has(group)) return Promise.resolve();
        warmed.add(group);
        // Warm with the same fog and output space as the thumbnail. compile()
        // submits synchronously, only link polling continues after this returns.
        const fog = this.scene.fog;
        this.scene.fog = null;
        try {
          return this.warmRootsShaders([group], this.scene, target);
        } finally {
          this.scene.fog = fog;
        }
      },
    };
  }

  generateThumbnailsAsync(
    onBatch: (batch: Record<number, string>) => void,
    onDone?: () => void,
    opts?: { background?: boolean }
  ): () => void {
    return runThumbnailsAsync(this.captureHost(), onBatch, onDone, opts);
  }

  generateThumbnails(): Record<number, string> {
    return generateThumbnailsSync(this.captureHost());
  }

  captureGalleryShots(index: number): MediaItem[] {
    return runGalleryCapture(this.captureHost(), index);
  }

  capturePostcard(
    index: number,
    weatherText: string,
    opts?: { noteText?: string; framing?: PostcardFramingId; apertureScale?: number }
  ): string {
    return capturePostcardImage(this.captureHost(), index, weatherText, opts);
  }

  private syncMiniatureDepth(camera: THREE.PerspectiveCamera, target: THREE.Vector3): void {
    const dist = camera.position.distanceTo(target);
    const wideFocus = this.places.isOpen || this.isStudio();
    const aperture = wideFocus
      ? 0.7
      : this.streetPresetActive
        ? 0.42
        : this.baseAperture + this.rackFocusBlend * 0.28;
    this.renderer.setPostFXFocus(dist);
    this.renderer.setPostFXAperture(aperture);
    if (wideFocus) {
      this.miniaturePass.setFocus(dist);
    } else if (this.streetPresetActive) {
      const trailRange = THREE.MathUtils.clamp(dist * 0.65, 2.2, 8.5);
      this.miniaturePass.setFocus(dist, trailRange, aperture);
    } else {
      const baseRange = THREE.MathUtils.clamp(dist * 0.24, 0.8, 3.4);
      const macroRange = THREE.MathUtils.clamp(dist * 0.14, 0.55, 1.8);
      const depthRange = THREE.MathUtils.lerp(baseRange, macroRange, this.rackFocusBlend);
      this.miniaturePass.setFocus(dist, depthRange, aperture);
    }
    this.miniaturePass.setExposure(this.renderer.toneMappingExposure);
    const depth = this.n8aoPass?.enabled
      ? this.n8aoPass.beautyRenderTarget.depthTexture
      : this.composer.readBuffer.depthTexture;
    this.miniaturePass.setDepth(depth ?? null, camera.near, camera.far);
  }

  private syncSpatialAudio(
    mode: 'hero' | 'places',
    camera: THREE.Camera,
    target: THREE.Vector3
  ): void {
    if (!ambientAudio.isEnabled()) return;
    const poseChanged =
      this.lastAudioMode !== mode ||
      camera.position.distanceToSquared(this.lastAudioCamPos) > 1e-6 ||
      Math.abs(camera.quaternion.dot(this.lastAudioCamQuat)) < 0.999999 ||
      target.distanceToSquared(this.lastAudioTarget) > 1e-6;
    if (!poseChanged) return;
    this.lastAudioMode = mode;
    this.lastAudioCamPos.copy(camera.position);
    this.lastAudioCamQuat.copy(camera.quaternion);
    this.lastAudioTarget.copy(target);
    camera.updateMatrixWorld();
    audioRight.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
    audioForward.setFromMatrixColumn(camera.matrixWorld, 2).normalize().negate();
    ambientAudio.setCameraYaw(
      Math.atan2(camera.position.x - target.x, camera.position.z - target.z)
    );
    setSpatialListener(camera, audioRight, audioForward, mode === 'hero' ? target : undefined);
  }

  private renderComposedScene(): void {
    if (
      !this.n8aoPass?.enabled ||
      !this.n8aoPass.configuration.transparencyAware ||
      !this.scene.matrixWorldAutoUpdate
    ) {
      this.composer.render();
      return;
    }
    // N8AO draws beauty and both transparent layers from the same transforms.
    // Update the hierarchy once instead of visiting every node three times.
    this.scene.updateMatrixWorld();
    this.scene.matrixWorldAutoUpdate = false;
    try {
      this.composer.render();
    } finally {
      this.scene.matrixWorldAutoUpdate = true;
    }
  }

  private renderCurrentPass(): void {
    if (this.renderer.domElement.width < 1 || this.renderer.domElement.height < 1) return;
    if (this.visualReview.mode !== 'none') {
      if (this.visualReview.mode !== 'neutral') {
        this.visualReview.isolateScene();
      }
      this.renderer.setRenderTarget(null);
      this.renderer.render(this.scene, this.camera, false);
      return;
    }
    if (this.visualReview.overdrawActive) {
      const cam = this.globe.isOpen
        ? this.globe.camera
        : this.places.isOpen
          ? this.places.camera
          : this.camera;
      this.renderer.setRenderTarget(null);
      this.renderer.render(this.scene, cam, false);
      return;
    }
    // EffectComposer/N8AO/ShaderPass are GLSL-only: the WebGPU path renders
    // the scene directly with node materials until those passes are ported.
    const useComposer =
      this.rendererBackend === 'webgl' && !this.isSoftwareGl && this.qualityIndex < 3;
    if (this.renderer.isWebGPU && !this.globe.isOpen) {
      const cam = this.places.isOpen ? this.places.camera : this.camera;
      const target = this.places.isOpen ? this.places.controls.target : this.controls.target;
      this.syncMiniatureDepth(cam, target);
    }

    if (this.globe.isOpen) {
      this.renderer.render(this.globe.group, this.globe.camera);
    } else if (this.places.isOpen) {
      this.renderPass.camera = this.places.camera;
      if (this.n8aoPass) this.n8aoPass.camera = this.places.camera;
      if (useComposer) {
        this.syncMiniatureDepth(this.places.camera, this.places.controls.target);
        this.renderComposedScene();
      } else {
        this.renderer.render(this.scene, this.places.camera, this.renderer.isWebGPU);
      }
    } else {
      this.renderPass.camera = this.camera;
      if (this.n8aoPass) this.n8aoPass.camera = this.camera;
      if (useComposer) {
        this.syncMiniatureDepth(this.camera, this.controls.target);
        this.renderComposedScene();
      } else {
        this.gpuParticles?.dispatch();
        this.renderer.render(this.scene, this.camera, this.renderer.isWebGPU);
      }
    }
  }

  private bindEvents(canvas: HTMLCanvasElement): void {
    const onResize = () => {
      this.lastInteractAt = this.elapsed;
      const w = window.innerWidth;
      const h = window.innerHeight;
      if (w < 1 || h < 1) return;
      this.viewportHeight = h;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.globe.setAspect(w / h);
      this.places.setAspect(w / h);
      this.renderer.setSize(w, h);
      this.computeResponsiveFraming();
      this.applyLensShift();
      this.frameCurrentLandmark();
      // The viewport is in motion: render cheap until it settles.
      // Only resize the composer once instead of twice on the transient edge.
      this.resizeSettleUntil = performance.now() + 320;
      if (this.resizeTransient || this.isSoftwareGl) {
        this.composer.setSize(w, h);
        if (!this.resizeTransient) this.setResizeTransient(true);
      } else {
        this.setResizeTransient(true);
      }
    };

    const onControlStart = () => {
      this.isUserOrbiting = true;
      this.stopCinematicSweep();
      this.hoveredHero = false;
      this.lastInteractAt = this.elapsed;
      this.updateDynamicAoState();
    };

    const onControlEnd = () => {
      this.isUserOrbiting = false;
      this.refreshAfterOrbit = true;
      // Snapshot the flick velocity so a preset applied right after release
      // continues the gesture instead of starting from a dead stop.
      this.camHandoffVelX = this.camOrbitVelX;
      this.camHandoffVelY = this.camOrbitVelY;
      this.camHandoffVelZ = this.camOrbitVelZ;
      this.camHandoffAzVel = this.camOrbitAzVel;
      this.camHandoffAt = this.elapsed;
      this.lastInteractAt = this.elapsed;
      this.updateDynamicAoState();
    };

    this.controls.addEventListener('start', onControlStart);
    this.controls.addEventListener('end', onControlEnd);

    const raycaster = new THREE.Raycaster();
    const onPointerDown = (e: PointerEvent) => {
      this.camGoal = null;
      this.targetGoalActive = false;
      this.lastInteractAt = this.elapsed;
      this.globe.cancelFly();
      this.tapDown = { x: e.clientX, y: e.clientY, t: performance.now() };
      this.callbacks.onFirstInteract?.();
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const now = performance.now();
      if (now - this.lastHoverCheck < 24) return;
      this.lastHoverCheck = now;
      this.lastInteractAt = this.elapsed;
      const ndcX = (e.clientX / window.innerWidth) * 2 - 1;
      const ndcY = -(e.clientY / window.innerHeight) * 2 + 1;

      if (this.globe.isOpen) {
        this.cursorStrengthTarget = 0;
        this.wakeStrengthTarget = 0;
        this.hoveredHero = false;
        const hoveredPin = this.globe.hoverPin(ndcX, ndcY, 14);
        canvas.style.cursor = hoveredPin !== null ? 'pointer' : 'grab';
        this.callbacks.onGlobePinHover?.(hoveredPin, e.clientX, e.clientY);
        return;
      }

      if (this.places.isOpen) {
        this.cursorStrengthTarget = 0;
        this.hoveredHero = false;
        // Feed a world-space ripple into the water shader; reduced motion
        // keeps the surface still even while the pointer moves.
        this.wakeStrengthTarget =
          this.motionScale > 0 && this.places.updatePointerWake(ndcX, ndcY) ? 1 : 0;
        const hovered = this.places.hoverAt(ndcX, ndcY);
        canvas.style.cursor = hovered !== null ? 'pointer' : 'grab';
        return;
      }

      if (this.isUserOrbiting || this.dissolvePhase > 0 || !this.currentGroup) {
        this.hoveredMarkerIndex = -1;
        this.hoveredHero = false;
        this.cursorStrengthTarget = 0;
        this.wakeStrengthTarget = 0;
        canvas.style.cursor = this.isUserOrbiting ? 'grabbing' : 'default';
        return;
      }

      this.hoverNdc.set(ndcX, ndcY);
      this.hoverRaycaster.setFromCamera(this.hoverNdc, this.camera);

      // Gently part grass blades & foliage where the cursor sweeps across the diorama.
      if (this.hoverRaycaster.ray.intersectPlane(this.groundPlane, this.cursorWorld)) {
        const distSq =
          this.cursorWorld.x * this.cursorWorld.x + this.cursorWorld.z * this.cursorWorld.z;
        if (distSq < 56) {
          WU.cursor.value.copy(this.cursorWorld);
          this.cursorStrengthTarget = 1;
        } else {
          this.cursorStrengthTarget = 0;
        }
      } else {
        this.cursorStrengthTarget = 0;
      }

      // Shared pick list: fact/note pins plus wildlife and hidden details.
      const hovered = this.pickInteractive(e.clientX, e.clientY, false);
      this.hoveredMarkerIndex =
        hovered && (hovered.kind === 'fact' || hovered.kind === 'note')
          ? this.markerSprites.indexOf(hovered.object as THREE.Sprite)
          : -1;
      if (hovered) {
        this.hoveredHero = false;
      } else if (now - this.lastHeroHoverCheck >= 48) {
        this.lastHeroHoverCheck = now;
        if (this.hoverRaycaster.ray.intersectsSphere(this.hoverBoundsSphere)) {
          this.hoverHits.length = 0;
          this.hoverRaycaster.intersectObjects(this.activeHoverMeshes, false, this.hoverHits);
          this.hoveredHero = this.hoverHits.length > 0;
        } else {
          this.hoveredHero = false;
        }
      }
      canvas.style.cursor = this.pinDropMode
        ? 'crosshair'
        : hovered?.kind === 'egg'
          ? 'help'
          : hovered
            ? 'pointer'
            : 'default';
    };

    const onPointerLeave = () => {
      this.hoveredMarkerIndex = -1;
      this.hoveredHero = false;
      this.cursorStrengthTarget = 0;
      this.wakeStrengthTarget = 0;
      this.globe.clearHover();
      this.callbacks.onGlobePinHover?.(null);
      if (!this.globe.isOpen && !this.places.isOpen) {
        canvas.style.cursor = this.pinDropMode ? 'crosshair' : 'default';
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      const dx = e.clientX - this.tapDown.x;
      const dy = e.clientY - this.tapDown.y;
      const dt = performance.now() - this.tapDown.t;
      if (dt < 280 && Math.hypot(dx, dy) < 9) {
        const ndcX = (e.clientX / window.innerWidth) * 2 - 1;
        const ndcY = -(e.clientY / window.innerHeight) * 2 + 1;
        if (this.globe.isOpen) {
          const picked = this.globe.pickPin(ndcX, ndcY, e.pointerType === 'touch' ? 28 : 14);
          if (picked !== null) {
            ambientAudio.vibrate(10);
            this.callbacks.onSelectLandmarkFromGlobe?.(picked);
          } else {
            // Double-tap empty globe space resets to the overview.
            const now = performance.now();
            if (now - this.lastGlobeTap < 420) {
              this.globe.resetView();
              this.callbacks.onGlobeReset?.();
              this.lastGlobeTap = 0;
            } else {
              this.lastGlobeTap = now;
            }
          }
          return;
        }
        if (this.places.isOpen) {
          const picked = this.places.pickAt(ndcX, ndcY);
          if (picked && picked.highlightIndex !== undefined) {
            // Editorial marker: focus the camera on its field note rather than
            // treating the tap as a slice selection / double-tap entry.
            ambientAudio.playSfx('ping');
            this.places.focusHighlight(picked.highlightIndex);
            this.callbacks.onSelectPlaceSlice?.(picked);
            return;
          }
          if (picked) {
            const now = performance.now();
            const isDoubleTap =
              this.lastPlaceTap.sliceIndex === picked.sliceIndex && now - this.lastPlaceTap.t < 480;
            this.lastPlaceTap = { sliceIndex: picked.sliceIndex, t: now };
            if (isDoubleTap) {
              if (picked.landmarkIndex < 0) return;
              ambientAudio.vibrate(12);
              this.callbacks.onOpenLandmarkFromPlaces?.(picked.landmarkIndex);
            } else {
              ambientAudio.playSfx('ping');
              ambientAudio.vibrate(10);
              if (picked.landmarkIndex >= 0) this.focusPlaceSiteAudio(picked.landmarkIndex);
              this.callbacks.onSelectPlaceSlice?.(picked);
            }
          }
          return;
        }
        this.hoverNdc.set(ndcX, ndcY);
        raycaster.setFromCamera(this.hoverNdc, this.camera);

        if (this.pinDropMode && this.currentGroup) {
          this.hoverHits.length = 0;
          raycaster.intersectObject(this.currentGroup, true, this.hoverHits);
          const surfaceHit = this.hoverHits.find((h) => {
            const o = h.object;
            return (
              o instanceof THREE.Mesh &&
              o.visible &&
              !o.userData.noShadow &&
              !o.userData.cannotReceiveAO &&
              !o.userData.noDissolve
            );
          });
          if (surfaceHit) {
            this.dropWorldTmp.copy(surfaceHit.point);
            if (surfaceHit.face) {
              this.dropNormalTmp
                .copy(surfaceHit.face.normal)
                .transformDirection(surfaceHit.object.matrixWorld);
              this.dropWorldTmp.addScaledVector(this.dropNormalTmp, 0.24);
            }
            this.dropWorldTmp.y += 0.16;
            this.heroRoot.worldToLocal(this.dropLocalTmp.copy(this.dropWorldTmp));
            this.pinDropMode = false;
            canvas.style.cursor = 'default';
            ambientAudio.playSfx('ping');
            ambientAudio.vibrate(12);
            this.callbacks.onPinDropPosition?.([
              Number(this.dropLocalTmp.x.toFixed(2)),
              Number(this.dropLocalTmp.y.toFixed(2)),
              Number(this.dropLocalTmp.z.toFixed(2)),
            ]);
          } else {
            this.callbacks.onPinDropPosition?.(null);
          }
          return;
        }

        const target = this.pickInteractive(e.clientX, e.clientY, e.pointerType === 'touch');
        if (!target) return;
        if (target.kind === 'fact' || target.kind === 'note') {
          const idx = this.markerSprites.indexOf(target.object as THREE.Sprite);
          if (idx >= 0) this.activePinCursor = idx;
        }
        ambientAudio.playSfx('ping');
        ambientAudio.vibrate(10);
        if (target.kind === 'note' && target.noteId) {
          this.userPinPopTimers.set(target.noteId, 0.85);
          this.focusOnFactPoint(target.object.position);
          this.callbacks.onUserNotePin?.(target.noteId);
        } else if (target.kind === 'fact' && target.text) {
          this.focusOnFactPoint(target.object.position);
          this.callbacks.onFactDot?.(target.text);
        } else if (target.kind === 'wildlife' && target.id && target.text) {
          this.focusOnFactPoint(target.object.position);
          const spot = WILDLIFE.find((w) => w.id === target.id);
          if (spot) {
            if (spot.species === 'elephant') ambientAudio.playAnimalEvent('elephant-rumble', 0.9);
            else if (spot.species === 'penguin') ambientAudio.playAnimalEvent('penguin-bray', 0.85);
            else if (spot.species === 'whale') ambientAudio.playAnimalEvent('whale-blow', 0.92);
            else if (spot.species === 'hippo') ambientAudio.playAnimalEvent('hippo-grunt', 0.85);
            else if (
              spot.species === 'bird' ||
              spot.species === 'seabird' ||
              spot.species === 'sugarbird'
            ) {
              ambientAudio.playAnimalEvent('hadeda-alarm', 0.78);
            }
          }
          this.callbacks.onWildlifeTap?.(target.id, target.text);
        } else if (target.kind === 'egg' && target.id && target.text) {
          this.foundEggIds = new Set([...this.foundEggIds, target.id]);
          this.applyLayerVisibility();
          const label = (target.object.userData.eggLabel as string | undefined) ?? target.id;
          this.callbacks.onHiddenDetailFound?.(target.id, label, target.text);
        }
      }
    };

    const onWheel = (e: WheelEvent) => {
      this.lastInteractAt = this.elapsed;
      if (!this.globe.isOpen) return;
      e.preventDefault();
      this.globe.zoomBy(1 + Math.sign(e.deltaY) * 0.12);
    };

    const onTouchStart = (e: TouchEvent) => {
      if (this.globe.isOpen && e.touches.length === 2) {
        this.pinchDist = Math.hypot(
          e.touches[0].pageX - e.touches[1].pageX,
          e.touches[0].pageY - e.touches[1].pageY
        );
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (this.globe.isOpen && e.touches.length === 2 && this.pinchDist > 0) {
        const d = Math.hypot(
          e.touches[0].pageX - e.touches[1].pageX,
          e.touches[0].pageY - e.touches[1].pageY
        );
        this.globe.zoomBy(this.pinchDist / d);
        this.pinchDist = d;
      }
    };

    const onOrientation = (e: DeviceOrientationEvent) => {
      if (!this.tiltEnabled || e.beta == null || e.gamma == null) return;
      this.tiltOffsetX = Math.max(-1, Math.min(1, e.gamma / 35)) * 0.55;
      this.tiltOffsetY = Math.max(-1, Math.min(1, (e.beta - 45) / 35)) * 0.35;
    };

    const onContextLost = (e: Event) => {
      e.preventDefault();
      this.contextLost = true;
    };

    const onContextRestored = () => {
      this.contextLost = false;
      this.lastTick = performance.now();
      this.scheduleNextFrame();
    };

    window.addEventListener('resize', onResize);
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerleave', onPointerLeave);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('touchstart', onTouchStart, { passive: true });
    canvas.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('deviceorientation', onOrientation);
    canvas.addEventListener('webglcontextlost', onContextLost);
    canvas.addEventListener('webglcontextrestored', onContextRestored);

    this.unbindListeners = () => {
      this.controls.removeEventListener('start', onControlStart);
      this.controls.removeEventListener('end', onControlEnd);
      window.removeEventListener('resize', onResize);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('touchstart', onTouchStart);
      canvas.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('deviceorientation', onOrientation);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);
    };
  }

  private unbindListeners: () => void = () => {};

  setPaused(paused: boolean): void {
    if (this.paused === paused) return;
    this.paused = paused;
    if (paused) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
      window.clearTimeout(this.afterDrawTimer);
      if (this.getMaxLandmarkCacheSize() <= 1) {
        this.trimLandmarkCache(0);
      }
    } else if (!this.disposed && !this.contextLost) {
      this.lastTick = performance.now();
      this.scheduleNextFrame();
    }
  }

  /** Snapshot of current renderer counters for device profiling. */
  getPerformanceStats(): {
    backend: 'webgpu' | 'webgl';
    qualityIndex: QualityIndex;
    renderScale: number;
    pixelRatio: number;
    drawCalls: number;
    triangles: number;
    geometries: number;
    textures: number;
    programs: number;
  } {
    const raw = this.renderer.raw as unknown as {
      info?: {
        render?: { calls?: number; triangles?: number; drawCalls?: number };
        memory?: { geometries?: number; textures?: number };
        programs?: unknown[] | null;
      };
    };
    const info = raw.info;
    const render = info?.render;
    return {
      backend: this.renderer.backend,
      qualityIndex: this.qualityIndex,
      renderScale: this.renderScale,
      pixelRatio: this.renderer.getPixelRatio(),
      drawCalls: render?.calls ?? render?.drawCalls ?? 0,
      triangles: render?.triangles ?? 0,
      geometries: info?.memory?.geometries ?? 0,
      textures: info?.memory?.textures ?? 0,
      programs: Array.isArray(info?.programs) ? info.programs.length : 0,
    };
  }

  /** Pre-compile common custom shader variants to avoid landmark switch stutters. */
  prewarmShaders(): void {
    if (this.warmupDone || this.disposed || this.isSoftwareGl) return;
    this.warmupDone = true;
    if (!this.mobileProfile.isMobileGpu) warmBakeWorkers();
    // Detached WebGL proxies do not match WebGPU's multisampled scene
    // and normal pipelines. Only compile real scene materials there.
    if (this.rendererBackend !== 'webgl') return;

    const geo = new THREE.BoxGeometry(0.1, 0.1, 0.1);

    const treeWarmMat = windy(
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0.02 }),
      'wind_tree_vc',
      {
        heightScale: 1.75,
        swayScale: 1.05,
        flutterScale: 1.15,
        trunkBase: 0.26,
        wakeScale: 0.16,
        foliageSss: true,
      }
    );
    const grassWarmMat = grassWindy(
      new THREE.MeshStandardMaterial({
        color: '#ffffff',
        vertexColors: true,
        roughness: 0.84,
        metalness: 0.02,
      })
    );
    // A clipping plane, map presence, vertex colours and instancing are all
    // program-key inputs. Never patch the shared builder materials themselves.
    const owned = (source: THREE.Material) => {
      const copy = source.clone();
      copy.onBeforeCompile = source.onBeforeCompile;
      copy.customProgramCacheKey = source.customProgramCacheKey;
      return copy;
    };
    const templates: THREE.Material[] = [
      owned(MCascade('#d9f4ff', 0.88)),
      owned(Mc('#4f9146')),
      treeWarmMat,
      grassWarmMat,
      owned(MWater('#1a7598', 0.1, 0.25)),
      owned(G('#ffe1a0', 0.85)),
    ];
    const meshes: THREE.Mesh[] = [];
    const add = (mat: THREE.Material, instances = false, tinted = true) => {
      this.retainedWarmMaterials.push(mat);
      if (instances) {
        const mesh = new THREE.InstancedMesh(geo, mat, 1);
        if (tinted) mesh.setColorAt(0, new THREE.Color());
        meshes.push(mesh);
      } else meshes.push(new THREE.Mesh(geo, mat));
    };
    if (this.rendererBackend === 'webgl' && !this.mobileProfile.isMobileGpu) {
      // Compile-only placeholders select the mapped building, glazed facade
      // and emissive sign permutations. They never enter a draw or upload.
      const map = new THREE.Texture();
      const relief = { bumpMap: map, normalMap: map, roughnessMap: map };
      const detail = (m: THREE.MeshStandardMaterial, instanced = false) => {
        applyMicroDetail(m);
        add(m, instanced);
      };
      // Buildings, signs, traffic and vegetation share these permutations.
      // The absence of instanceColor changes the linked program, even when
      // the source material and textures are identical.
      add(new THREE.MeshStandardMaterial(), true, false);
      add(new THREE.MeshStandardMaterial(relief), true, false);
      add(
        new THREE.MeshPhysicalMaterial({ normalMap: map, roughnessMap: map, anisotropy: 1 }),
        true,
        false
      );
      detail(new THREE.MeshStandardMaterial());
      detail(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide }));
      add(createMegaPbrMaterial(new THREE.MeshStandardMaterial(), false, undefined));
      add(
        new THREE.MeshStandardMaterial({
          transparent: true,
          side: THREE.DoubleSide,
          vertexColors: true,
        })
      );
      add(new THREE.MeshStandardMaterial());
      detail(new THREE.MeshPhysicalMaterial({ clearcoat: 1 }));
      const fleet = new THREE.MeshPhysicalMaterial({ clearcoat: 1 });
      applyMicroDetail(fleet);
      add(fleet, true, false);
      add(new THREE.MeshPhysicalMaterial({ clearcoat: 1 }), true);
      detail(new THREE.MeshPhysicalMaterial({ ...relief, map, clearcoat: 1, vertexColors: true }));
      detail(new THREE.MeshStandardMaterial({ vertexColors: true }), true);
      detail(new THREE.MeshStandardMaterial(relief), true);
      detail(
        new THREE.MeshStandardMaterial({
          map,
          emissiveMap: map,
          vertexColors: true,
          side: THREE.DoubleSide,
        })
      );
      detail(
        new THREE.MeshStandardMaterial({
          ...relief,
          map,
          emissiveMap: map,
          vertexColors: true,
          side: THREE.DoubleSide,
        })
      );
      detail(new THREE.MeshPhysicalMaterial({ clearcoat: 1, vertexColors: true }));
      detail(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide }));
      add(new THREE.MeshStandardMaterial({ transparent: true }));
      add(new THREE.MeshBasicMaterial({ transparent: true, side: THREE.DoubleSide }));
    }
    for (const mat of templates) add(mat);
    add(owned(treeWarmMat), true);
    add(owned(templates[1]), true);

    const scheduleStagePrewarm = () => {
      if (this.secondaryStagesPrewarmed || this.disposed || this.isSoftwareGl) return;
      this.secondaryStagesPrewarmed = true;
      // Keep Globe and Places truly lazy: avoid constructing their full 3D scenes
      // at startup (lazyControllers loads & builds them on demand when opened).
    };

    // Keep the driver queue short while the user explores the first scene.
    // The detached group avoids drawing warmup proxies in the live scene.
    let index = 0;
    const compileNext = () => {
      if (this.disposed) return;
      if (index >= meshes.length) {
        geo.dispose();
        scheduleStagePrewarm();
        this.prewarmHiddenSceneShaders();
        return;
      }
      const batch = new THREE.Group();
      batch.add(...meshes.slice(index, index + 2));
      index += 2;
      this.cutaway.clipGroup(batch);
      // Limit speculative driver work to one outstanding batch.
      void this.warmRootsShaders([batch]).then(() => this.scheduleWarmupSlice(compileNext));
    };

    this.scheduleWarmupSlice(compileNext);
  }

  /**
   * Warm scene objects that were hidden at boot one proxy per timer slice,
   * after the first frame is on screen. This keeps the boot batch small while
   * still linking the weather, night and atmosphere variants before the user
   * can make them visible.
   */
  private prewarmHiddenSceneShaders(): void {
    if (this.hiddenSceneWarmStarted || this.disposed) return;
    if (this.rendererBackend !== 'webgl' || this.isSoftwareGl) return;
    this.hiddenSceneWarmStarted = true;
    const group = new THREE.Group();
    for (const root of this.sceneWarmRoots()) {
      this.collectCompileProxies(root, group, false);
    }
    if (!group.children.length) return;
    const proxies = [...group.children];
    let index = 0;
    const compileNext = () => {
      if (this.disposed || index >= proxies.length) return;
      const proxy = proxies[index++];
      const done = () => this.scheduleWarmupSlice(compileNext);
      const pending = this.compileObjectForComposer(proxy, true);
      if (pending) {
        void pending.then(done, () => {
          this.compileObjectForComposer(proxy, false);
          done();
        });
      } else {
        done();
      }
    };
    this.scheduleWarmupSlice(compileNext);
  }

  /**
   * Compile one object against the composer's linear buffer, matching the
   * target the hero frame draws to. Returns the compile promise when async
   * compilation is available, or null after a synchronous compile.
   */
  private compileObjectForComposer(root: THREE.Object3D, async: boolean): Promise<void> | null {
    const raw = this.renderer.raw as THREE.WebGLRenderer;
    const previous = raw.getRenderTarget();
    const target = this.composer?.readBuffer ?? null;
    const switched = Boolean(target && previous !== target);
    if (switched && target) raw.setRenderTarget(target);
    try {
      if (async && typeof this.renderer.compileAsync === 'function') {
        return this.renderer.compileAsync(root, this.camera, this.scene);
      }
      this.renderer.compile(root, this.camera, this.scene);
      return null;
    } catch {
      return null;
    } finally {
      if (switched) raw.setRenderTarget(previous);
    }
  }

  /**
   * Drive the shader warmup (and any other prewarm compile) from idle/timer
   * slices so boot never blocks the frame loop for seconds at a time.
   */
  private scheduleWarmupSlice(run: () => void): void {
    if (this.disposed) return;
    const busy = () =>
      this.paused || this.deferSpeculation() || !this.backgroundBudget.canWarmShaders;
    this.warmupSliceId = window.setTimeout(
      () => {
        this.warmupSliceId = null;
        if (busy()) this.scheduleWarmupSlice(run);
        else run();
      },
      busy() ? 250 : 16
    );
  }

  private scheduleNextFrame(): void {
    if (this.disposed || this.paused || this.firstSubmissionPending) return;
    this.rafId = requestAnimationFrame(this.frame);
  }

  private afterDraw(cb: () => void): void {
    if (!this.isSoftwareGl || !this.renderer.supportsReadback) {
      cb();
      return;
    }
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl.fenceSync) {
      this.afterDrawTimer = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!sync) {
      this.afterDrawTimer = window.setTimeout(cb, 80);
      return;
    }
    gl.flush();
    const start = performance.now();
    const poll = () => {
      if (this.disposed) {
        gl.deleteSync(sync);
        return;
      }
      const status = gl.clientWaitSync(sync, 0, 0);
      if (
        status === gl.ALREADY_SIGNALED ||
        status === gl.CONDITION_SATISFIED ||
        status === gl.WAIT_FAILED ||
        performance.now() - start > 100
      ) {
        gl.deleteSync(sync);
        this.afterDrawTimer = window.setTimeout(cb, 80);
      } else {
        this.afterDrawTimer = window.setTimeout(poll, 8);
      }
    };
    this.afterDrawTimer = window.setTimeout(poll, 8);
  }

  /**
   * Pacing for the currently active stage. `reducedExtraQuiet` carries the
   * hero's additional cursor-glow gate; the other stages pass the default.
   */
  private stageThrottle(
    active: boolean,
    reducedExtraQuiet = true,
    reducedThresholdSeconds = 2
  ): number {
    const idleSeconds = this.elapsed - this.lastInteractAt;
    const quiet = stageQuiet({ active, idleSeconds });
    const reducedQuiet = stageQuiet({
      active,
      idleSeconds,
      thresholdSeconds: reducedThresholdSeconds,
    });
    return frameThrottleMs({
      fpsCapMs: this.fpsCapMs,
      reducedStaticIdle: this.motionScale === 0 && reducedQuiet && reducedExtraQuiet,
      batterySoftIdle: (this.isSoftwareGl || this.mobileProfile.isMobileGpu) && quiet,
      quietIdle: quiet,
      desktop60:
        this.fpsCapMs === 1000 / 60 && !this.isSoftwareGl && !this.mobileProfile.isMobileGpu,
    });
  }

  private fillWeatherOpts(): WeatherUpdateOptions {
    const o = this.weatherOpts;
    o.qualityIndex = this.qualityIndex;
    o.motionScale = this.motionScale;
    o.lowDetail = this.isSoftwareGl;
    o.keyLight = this.keyLight;
    o.fillLight = this.fillLight;
    o.hemiLight = this.hemiLight;
    o.scene = this.scene;
    o.renderer = this.renderer;
    o.camera = this.camera;
    o.pixelRatio = this.renderer.getPixelRatio();
    o.viewportHeight = this.renderer.domElement.clientHeight || window.innerHeight;
    o.onThunder = this.onThunder;
    return o;
  }

  private fillAtmosphereOpts(
    fogColor: THREE.Color,
    studioWeight: number,
    transitionPulse = 0
  ): AtmosphereUpdateOptions {
    const o = this.atmosphereOpts;
    o.qualityIndex = this.qualityIndex;
    o.motionScale = this.motionScale;
    o.night = this.weather.current.night;
    o.rain = this.weather.current.rain;
    o.fog = this.weather.current.fog;
    o.cover = this.weather.current.cover;
    o.wind = this.weather.current.wind;
    o.fogColor = fogColor;
    o.studioWeight = studioWeight;
    o.transitionPulse = transitionPulse;
    return o;
  }

  private fillHorizonOpts(
    fogColor: THREE.Color,
    studioWeight: number,
    placesMode: boolean
  ): HorizonUpdateOptions {
    const o = this.horizonOpts;
    o.fogColor = fogColor;
    o.skyColor = this.weather.skyTopColor;
    o.sunGlow = this.weather.sunGlowColor;
    o.pollutionTint = this.pollutionTintCol;
    o.hor = WU.sunHor.value;
    o.night = this.weather.current.night;
    o.rain = this.weather.current.rain;
    o.studioWeight = studioWeight;
    o.placesMode = placesMode;
    o.sunDir = this.keyLight.position;
    return o;
  }

  private fillWindOpts(): WindParticlesUpdateOptions {
    const o = this.windOpts;
    o.qualityIndex = this.qualityIndex;
    o.motionScale = this.motionScale;
    o.wind = this.weather.current.wind;
    o.rain = this.weather.current.rain;
    o.fog = this.weather.current.fog;
    o.storm = this.weather.current.storm;
    o.cover = this.weather.current.cover;
    o.night = this.weather.current.night;
    o.season = WU.season.value;
    o.windDir = WU.windDir.value;
    return o;
  }

  private fillGpuAmbientOpts(): Mutable<ComputeAmbientOptions> {
    const o = this.gpuAmbientOpts;
    o.qualityIndex = this.qualityIndex;
    o.motionScale = this.motionScale;
    o.wind = this.weather.current.wind;
    o.rain = this.weather.current.rain;
    o.fog = this.weather.current.fog;
    o.storm = this.weather.current.storm;
    o.night = this.weather.current.night;
    o.season = WU.season.value;
    o.windDir = WU.windDir.value;
    o.studioWeight = this.studioWeight;
    return o;
  }

  private fillGpuSnowOpts(opacity: number): Mutable<ComputeSnowOptions> {
    const o = this.gpuSnowOpts;
    o.motionScale = this.motionScale;
    o.opacity = opacity;
    o.wind = this.weather.current.wind;
    o.windDir = WU.windDir.value;
    o.isStudio = this.isStudio();
    o.pointScale = Math.min(260, Math.max(95, window.innerHeight * 0.22));
    return o;
  }

  private readonly frame = (now: number): void => {
    if (this.disposed || this.contextLost || this.paused) return;
    try {
      const rawFrameMs = now - this.lastTick;
      this.backgroundBudget.begin(rawFrameMs, this.elapsed - this.lastInteractAt > 2);
      const dt = Math.max(0, Math.min(0.05, rawFrameMs / 1000));
      this.lastTick = Math.max(this.lastTick, now);
      this.elapsed += dt;
      this.idleSimDtAccum += dt;
      // Accumulate scaled time instead of multiplying wall time by the scale, so toggling
      // reduced motion eases into the new rate rather than jumping the shader phase.
      this.shaderTime += dt * this.motionScale;
      WU.t.value = this.shaderTime;
      // Switching between the hero stage, globe, places and studio changes who
      // owns the framing, so the off-axis composition is recomposed once.
      const lensMode = this.lensModeKey();
      if (lensMode !== this.lensMode) {
        this.lensMode = lensMode;
        this.applyLensShift();
      }
      // Restore full resolution once the viewport stopped moving.
      if (this.resizeTransient && now >= this.resizeSettleUntil) {
        this.resizeSettleUntil = 0;
        this.setResizeTransient(false);
      }
      this.cursorStrengthTarget = Math.max(0, this.cursorStrengthTarget - dt * 1.4);
      WU.cursorStrength.value +=
        (this.cursorStrengthTarget - WU.cursorStrength.value) * Math.min(1, dt * 8);
      this.wakeStrengthTarget = Math.max(0, this.wakeStrengthTarget - dt * 1.4);
      WU.wakeStrength.value +=
        (this.wakeStrengthTarget - WU.wakeStrength.value) * Math.min(1, dt * 8);

      // Skip hero frames until the active landmark's shader programs are linked.
      // WebGL needs linked uniforms, WebGPU needs the actual scene pipelines
      // ready before the first draw can submit without a synchronous compile.
      const waitForHeroShaders =
        ((this.rendererBackend === 'webgl' && !this.isSoftwareGl) ||
          (this.renderer.isWebGPU && !this.initialShaderWarmComplete)) &&
        !this.globe.isOpen &&
        !this.places.isOpen;
      // A lazy builder can still be importing when boot requests shader warmup.
      // A draw without the landmark would compile a second pipeline layout and
      // consume the first-submission fence before the scene is ready.
      if (
        waitForHeroShaders &&
        this.renderer.isWebGPU &&
        !this.currentGroup &&
        this.initialShaderWarmPromise
      ) {
        this.lastTick = now;
        this.scheduleNextFrame();
        return;
      }
      if (
        waitForHeroShaders &&
        this.currentGroup &&
        (!this.initialShaderWarmComplete || !this.currentGroup.userData.shadersReady)
      ) {
        if (!this.initialShaderWarmComplete) {
          void this.waitForActiveShaders();
        } else if (!this.deferredBakeJobs.has(this.currentGroup)) {
          void this.warmGroupShaders(this.currentGroup);
        }
        this.lastTick = now;
        this.scheduleNextFrame();
        return;
      }

      // One dissolve driver for every camera mode: a landmark switch armed while
      // another stage is open still completes instead of stranding the cut plane.
      const beforeSwitch = this.currentGroup;
      this.stepSwitchDissolve(dt);
      // The sweep can mount a different group after the readiness check above.
      // Never force its pending shader links to finish synchronously on this draw.
      if (
        waitForHeroShaders &&
        this.currentGroup !== beforeSwitch &&
        this.currentGroup &&
        !this.currentGroup.userData.shadersReady
      ) {
        this.scheduleNextFrame();
        return;
      }
      // Prop-family calibration eases in every stage so a slider drag is never
      // stranded when the user switches between hero, globe and places.
      this.updatePropScaleCalibration(dt);

      // Auto quality monitor: uses GPU timestamps (when available) and CPU
      // render time with hysteresis so transient hitches don't trap 60Hz users
      // at blurry resolution or force a permanent tier downgrade.
      if (this.qualitySetting === 'auto' && !this.isSoftwareGl && !this.qualityBenchmark) {
        const throttled = this.fpsCapMs > 0 || this.elapsed - this.lastInteractAt >= 2;
        const transient =
          this.dissolvePhase > 0 || this.resizeTransient || this.globe.isOpen || this.places.isOpen;
        this.autoScaleTimer += dt;
        if (!throttled && !transient) {
          this.autoScaleAcc += dt;
          this.autoScaleRenderAcc += this.lastRenderMs;
          this.autoScaleSamples++;
        }
        if (this.autoScaleTimer >= 1) {
          const decision = evaluateAutoScale(this.autoScaleState, {
            windowSeconds: this.autoScaleTimer,
            samples: this.autoScaleSamples,
            avgFrameMs:
              this.autoScaleSamples > 0 ? (this.autoScaleAcc / this.autoScaleSamples) * 1000 : 0,
            avgGpuMs:
              this.autoScaleGpuSamples > 0 ? this.autoScaleGpuAcc / this.autoScaleGpuSamples : null,
            avgRenderMs:
              this.autoScaleSamples > 0 ? this.autoScaleRenderAcc / this.autoScaleSamples : 0,
            qualityIndex: this.qualityIndex,
            floorScale: renderScaleFloor(devicePixelRatio || 1),
            throttled,
            transient,
          });
          this.autoScaleState = decision.state;
          if (decision.downgradeToBalanced && this.qualityIndex === 0) {
            this.setQualityIndex(1);
          } else if (decision.changed && decision.nextRenderScale !== this.renderScale) {
            this.renderScale = decision.nextRenderScale;
            this.applyRenderScale();
          }
          this.autoScaleTimer = 0;
          this.autoScaleAcc = 0;
          this.autoScaleRenderAcc = 0;
          this.autoScaleGpuAcc = 0;
          this.autoScaleGpuSamples = 0;
          this.autoScaleSamples = 0;
        }
      }

      if (this.globe.isOpen) {
        // Auto-rotation and fly-to moves the globe camera; only a settled view
        // drops to the shared idle cadence, skipping redundant updates on skipped frames.
        const globeCamMoving =
          this.globe.camera.position.distanceToSquared(this.prevGlobeCamPos) > 1e-6;
        this.prevGlobeCamPos.copy(this.globe.camera.position);
        const throttleMs = this.stageThrottle(globeCamMoving || this.globe.isTransitioning());
        const stamp = nextFrameStamp(now, this.lastRenderAt, throttleMs);
        if (stamp !== null) {
          const simDt = Math.min(0.1, this.idleSimDtAccum);
          this.idleSimDtAccum = 0;
          this.globe.update(
            simDt,
            this.elapsed,
            this.motionScale,
            this.keyLight,
            this.weather.current.night
          );
          if (this.renderer.domElement.width >= 1 && this.renderer.domElement.height >= 1) {
            this.renderer.render(this.globe.group, this.globe.camera);
          }
          this.lastRenderAt = stamp;
          this.updateAutoExposure(simDt);
        }
      } else if (this.places.isOpen) {
        const sel = this.places.getSelectedInfo();
        const sliceChanged = sel.sliceIndex !== this.lastPlaceSliceIndex;
        if (sliceChanged) {
          this.lastPlaceSliceIndex = sel.sliceIndex;
        }
        const placesCamMoving =
          this.places.camera.position.distanceToSquared(this.prevPlacesCamPos) > 1e-6 ||
          this.places.controls.target.distanceToSquared(this.prevPlacesTarget) > 1e-6;
        this.prevPlacesCamPos.copy(this.places.camera.position);
        this.prevPlacesTarget.copy(this.places.controls.target);
        const throttleMs = this.stageThrottle(
          placesCamMoving || sliceChanged || this.places.isTransitioning()
        );
        const stamp = nextFrameStamp(now, this.lastRenderAt, throttleMs);
        if (stamp !== null) {
          const simDt = Math.min(0.1, this.idleSimDtAccum);
          this.idleSimDtAccum = 0;

          updateWindowLights(
            this.weather.current.timeOfDay,
            simDt * this.motionScale,
            this.weather.current.cover
          );
          const occupancyPollution =
            windowLitFraction() * THREE.MathUtils.smoothstep(this.weather.current.night, 0.1, 0.75);
          WU.pollution.value +=
            (occupancyPollution - WU.pollution.value) *
            (this.motionScale === 0 ? 1 : Math.min(1, simDt * 1.5));

          this.weather.update(simDt, this.elapsed, this.fillWeatherOpts());
          updateRimLight(
            this.rimLight,
            this.weather.current.night,
            WU.sun.value,
            WU.sunHor.value,
            simDt,
            this.motionScale,
            0
          );
          this.updateFoliageWindSway(simDt);
          this.weather.clouds.visible = false;
          this.weather.groundShadow.visible = false;
          this.weather.rainLines.visible = false;
          this.weather.stormCurtain.visible = false;
          const placesEnvLerp = this.motionScale === 0 ? 1 : 1 - Math.exp(-simDt * 2.8);
          if (this.isStudio()) {
            const roomEnv = this.getRoomEnvTex();
            if (this.scene.environment !== roomEnv) {
              this.scene.environment = roomEnv;
            }
            this.scene.environmentIntensity +=
              (0.55 - this.scene.environmentIntensity) * placesEnvLerp;
          } else {
            const isNightProbe = this.weather.current.night > 0.55;
            const desiredPlacesProbe = isNightProbe
              ? this.getNightEnvTex()
              : WU.sunHor.value > 0.35
                ? this.getGoldenEnvTex()
                : this.dayEnvTex;
            this.envTex = desiredPlacesProbe;
            if (this.scene.environment !== desiredPlacesProbe) {
              this.scene.environment = desiredPlacesProbe;
            }
            const envCeiling =
              this.usingSkyHdr && desiredPlacesProbe === this.dayEnvTex ? 0.38 : 0.62;
            const envFloor = isNightProbe ? 0.28 : this.usingSkyHdr ? 0.14 : 0.24;
            const placesRainBoost = 1 + this.weather.current.rain * 0.24;
            const targetPlacesEnv =
              (envFloor +
                (envCeiling - envFloor) *
                  (1 - this.weather.current.night * 0.85) *
                  (1 - this.weather.current.cover * 0.35)) *
              placesRainBoost;
            this.scene.environmentIntensity +=
              (targetPlacesEnv - this.scene.environmentIntensity) * placesEnvLerp;
          }
          updateWetSurfaces(
            Math.max(this.weather.current.rain, this.places.getWeatherMode() === 'rain' ? 0.85 : 0)
          );

          this.places.update(
            simDt,
            this.elapsed,
            this.motionScale,
            this.keyLight,
            this.scene.fog,
            this.weather.current,
            this.renderer.getPixelRatio()
          );

          // Explorer slices have no landmark index; keep the ambient bed of the
          // current diorama so the Places stage never crashes on a missing entry.
          const lm = LANDMARKS[sel.landmarkIndex] ?? LANDMARKS[this.activeIndex] ?? LANDMARKS[0];
          if (sliceChanged && lm) {
            const visual = getSiteVisualProfile(lm.k, lm.biome);
            this.atmosphere.setSite({ key: lm.k, biome: lm.biome });
            this.horizon.setBiome(lm.biome);
            this.horizon.setSiteTint(visual.skyHorizonTint);
            this.weather.setSiteSkyTint(visual.skyTopTint, visual.skyHorizonTint);
          }

          const placesFog = this.scene.fog;
          const placesFogColor =
            placesFog instanceof THREE.FogExp2
              ? placesFog.color
              : (this.scene.background as THREE.Color);
          const placesStudio = this.isStudio() ? 1 : 0;
          this.atmosphere.update(
            simDt,
            this.elapsed,
            this.fillAtmosphereOpts(placesFogColor, placesStudio)
          );
          this.horizon.update(
            simDt,
            this.motionScale,
            this.fillHorizonOpts(placesFogColor, placesStudio, true)
          );

          this.syncSpatialAudio('places', this.places.camera, this.places.controls.target);
          ambientAudio.update(
            simDt,
            this.elapsed,
            lm.ambient,
            lm.biome,
            this.weather.current.wind,
            this.weather.current.rain,
            this.weather.current.night,
            this.weather.current.storm,
            this.weather.current.fog,
            this.weather.current.timeOfDay
          );

          const hasAnimatedSlice = Boolean(this.places.slices[0]?.tick);
          if (!this.isSoftwareGl && this.qualityIndex < 2) {
            const forcePlaceShadow = sliceChanged || this.places.isTransitioning();
            if (
              forcePlaceShadow ||
              (hasAnimatedSlice && this.motionScale > 0 && this.shadowFrameCounter++ % 6 === 0)
            ) {
              this.renderer.shadowMap.needsUpdate = true;
            }
          }
          this.renderCurrentPass();
          this.lastRenderAt = stamp;
          this.updateAutoExposure(simDt);
        }
      } else {
        // Sample drag velocity before the preset overwrites the camera position.
        this.trackOrbitVelocity(dt);

        // Camera fly preset, compass heading sweep & fact-pin focus interpolation.
        if (this.camGoal) {
          if (this.motionScale === 0) {
            this.camGoalT = 1;
            this.camSpringV = 0;
          } else if (this.camGoalT < 1) {
            const x0 = this.camGoalT - 1;
            const b = this.camSpringV + CAMERA_SPRING_OMEGA * x0;
            const decay = Math.exp(-CAMERA_SPRING_OMEGA * dt);
            this.camGoalT = 1 + (x0 + b * dt) * decay;
            this.camSpringV = (this.camSpringV - CAMERA_SPRING_OMEGA * b * dt) * decay;
            if (this.camGoalT >= 1) {
              this.camGoalT = 1;
              this.camSpringV = 0;
            }
          }
          const s = THREE.MathUtils.clamp(this.camGoalT, 0, 1);
          if (this.camGoalOrbital) {
            const az = THREE.MathUtils.lerp(this.camStartAzimuth, this.camTargetAzimuth, s);
            this.camera.position.set(
              this.controls.target.x - Math.sin(az) * this.camGoalHorizDist,
              this.controls.target.y + this.camGoalHeightOffset,
              this.controls.target.z + Math.cos(az) * this.camGoalHorizDist
            );
          } else {
            this.camera.position.lerpVectors(this.camStart, this.camTargetPos, s);
          }
          if (this.targetGoalActive) {
            this.controls.target.lerpVectors(this.targetStart, this.targetEnd, s);
          }
          if (this.camGoalT >= 1) {
            this.camGoal = null;
            this.camGoalOrbital = false;
            this.targetGoalActive = false;
          }
        }

        if (this.cinematicCamera.isActive() && !this.isStudio() && this.camGoal === null) {
          this.cinematicCamera.update(dt, this.motionScale, this.camera, this.controls.target);
          this.miniaturePass.setFocus(this.camera.position.distanceTo(this.controls.target));
        }

        // Smooth choreographed switch settle + card drag swipe parallax
        const paraLerp = this.motionScale === 0 ? 1 : Math.min(1, dt * 10);
        this.cardParallaxCurrent += (this.cardParallaxTarget - this.cardParallaxCurrent) * paraLerp;
        if (this.dissolvePhase > 0 && this.motionScale > 0) {
          this.heroRoot.rotation.y = this.cardParallaxCurrent + this.switchYawOffset;
          this.heroRoot.scale.setScalar(this.switchScale);
        } else {
          if (this.switchSettle > 0.001) {
            this.switchSettle = Math.max(0, this.switchSettle - dt * 2.1);
          }
          const settleEase = this.motionScale > 0 ? this.switchSettle * this.switchSettle : 0;
          this.heroRoot.rotation.y = this.cardParallaxCurrent + this.switchDir * 0.06 * settleEase;
          this.heroRoot.scale.setScalar(1 - 0.025 * settleEase);
        }

        // Warm upcoming & previous landmarks in the LRU pool between transitions.
        // Gated on wall time, not `elapsed`: see lastSwitchWallAt.
        if (
          !this.isSoftwareGl &&
          this.dissolvePhase === 0 &&
          !this.isUserOrbiting &&
          performance.now() - this.lastSwitchWallAt > 2500
        ) {
          this.prewarmNextLandmark();
        }

        // Gentle gyro tilt offset + responsive viewport framing. When inspecting a fact pin,
        // preserve the custom focus center until reset/reframe.
        if (!this.isStudio() && !this.targetGoalActive && !this.cinematicCamera.isActive()) {
          if (this.hasCustomFocus) {
            this.controls.target.set(
              this.targetEnd.x + this.tiltOffsetX,
              this.targetEnd.y + this.tiltOffsetY,
              this.targetEnd.z
            );
          } else if (this.hasHeroFit) {
            this.controls.target.set(
              this.heroFitCenter.x + this.tiltOffsetX,
              this.heroFitCenter.y + this.tiltOffsetY,
              this.heroFitCenter.z
            );
          } else {
            this.controls.target.set(
              this.baseTargetX + this.tiltOffsetX,
              this.baseTargetY + this.tiltOffsetY,
              0
            );
          }
        }
        this.controls.update(dt);

        // Adaptive idle frame pacing: skip heavy CPU/GPU ticks on throttled frames,
        // folding elapsed dt into `idleSimDtAccum` for continuity.
        const camDeltaSq = this.camera.position.distanceToSquared(this.prevFrameCamPos);
        this.prevFrameCamPos.copy(this.camera.position);
        const heroActive =
          this.isUserOrbiting ||
          this.dissolvePhase > 0 ||
          this.camGoal !== null ||
          this.cinematicCamera.isActive() ||
          this.timeLapsePlaying ||
          camDeltaSq >= 1e-6;
        const throttleMs = this.stageThrottle(heroActive, WU.cursorStrength.value < 0.01, 1.5);

        const stamp = nextFrameStamp(now, this.lastRenderAt, throttleMs);
        if (stamp !== null) {
          const simDt = Math.min(0.1, this.idleSimDtAccum);
          this.idleSimDtAccum = 0;

          updateWindowLights(
            this.weather.current.timeOfDay,
            simDt * this.motionScale,
            this.weather.current.cover
          );
          const occupancyPollution =
            windowLitFraction() * THREE.MathUtils.smoothstep(this.weather.current.night, 0.1, 0.75);
          WU.pollution.value +=
            (occupancyPollution - WU.pollution.value) *
            (this.motionScale === 0 ? 1 : Math.min(1, simDt * 1.5));

          publishCreatureEnvironment(
            this.weather.current.timeOfDay,
            this.weather.current.night,
            this.weather.current.rain,
            this.weather.current.wind,
            this.weather.current.storm,
            getSeasonMonth() ?? 1,
            this.motionScale,
            tierFromQualityIndex(this.qualityIndex, this.isSoftwareGl),
            this.isSoftwareGl,
            this.camera.position.distanceTo(this.heroRoot.position)
          );

          const tickFn = this.currentGroup?.userData.tick as
            | ((t: number, dt: number) => void)
            | undefined;
          const physDt = simDt * this.motionScale;
          if (tickFn) {
            tickFn(this.elapsed * this.motionScale, physDt);
          }
          if (physDt > 0.025) {
            const halfStep = physDt * 0.5;
            this.dioramaPhysics.step(halfStep);
            this.dioramaPhysics.step(halfStep);
          } else {
            this.dioramaPhysics.step(physDt);
          }

          if (
            this.activeAnimalLods.length > 0 &&
            (camDeltaSq >= 1e-6 || this.animalLodFrameCounter++ % 3 === 0)
          ) {
            for (let i = 0; i < this.activeAnimalLods.length; i++) {
              const target = this.activeAnimalLods[i];
              const setLod = target.userData.updateAnimalLod as (distance: number) => void;
              target.getWorldPosition(this.tmpAnimalLodPos);
              setLod(this.camera.position.distanceTo(this.tmpAnimalLodPos));
            }
          }
          const litStrength = WU.lit.value;
          this.updateNighttimeEmissives(simDt);
          this.animateVehicleNightLights(simDt);
          this.updateCoastalTide(simDt);
          this.updateDaylightBirds(simDt);
          this.updateAnimalAudio(simDt);

          // Fact pin & private User Pin sprite pulse + float + pop-in + hover boost
          if (
            this.markerSprites.length > 0 &&
            (this.motionScale > 0 ||
              this.userPinPopTimers.size > 0 ||
              this.hoveredMarkerIndex !== this.lastHoveredMarkerIndex)
          ) {
            this.lastHoveredMarkerIndex = this.hoveredMarkerIndex;
            for (let i = 0; i < this.markerSprites.length; i++) {
              const sp = this.markerSprites[i];
              const isUserNote = sp.userData.pinKind === 'note';
              if (isUserNote) {
                const baseY = (sp.userData.baseY as number | undefined) ?? sp.position.y;
                sp.position.y =
                  baseY + Math.sin(this.elapsed * 2.1 * this.motionScale + i * 1.3) * 0.05;
                let popMul = 1;
                const noteId = sp.userData.noteId as string | undefined;
                if (noteId) {
                  const pop = this.userPinPopTimers.get(noteId);
                  if (pop !== undefined) {
                    const nextPop = Math.max(0, pop - simDt * 2.2);
                    if (nextPop <= 0) this.userPinPopTimers.delete(noteId);
                    else this.userPinPopTimers.set(noteId, nextPop);
                    popMul = 1 + Math.sin(nextPop * Math.PI) * 0.42;
                  }
                }
                const base = 0.66 + 0.065 * Math.sin(this.elapsed * 2.6 * this.motionScale + i);
                sp.scale.setScalar((i === this.hoveredMarkerIndex ? base * 1.28 : base) * popMul);
              } else {
                const base = 0.56 + 0.08 * Math.sin(this.elapsed * 3 * this.motionScale + i);
                sp.scale.setScalar(i === this.hoveredMarkerIndex ? base * 1.24 : base);
              }
            }
          }

          // Next-landmark soft directional trail & ground pulse (GPU vertex animation)
          const dirGoal = this.directionActive && !this.globe.isOpen && !this.places.isOpen ? 1 : 0;
          const dirRate =
            this.motionScale === 0 ? Math.min(1, simDt * 10) : Math.min(1, simDt * 5.5);
          this.directionStrength += (dirGoal - this.directionStrength) * dirRate;
          if (this.directionStrength > 0.005) {
            this.directionGroup.visible = true;
            const yawDiff = Math.atan2(
              Math.sin(this.directionTargetYaw - this.directionCurrentYaw),
              Math.cos(this.directionTargetYaw - this.directionCurrentYaw)
            );
            this.directionCurrentYaw += yawDiff * Math.min(1, simDt * 7);
            this.directionGroup.rotation.y = this.directionCurrentYaw;

            const dayWarmth = this.theme === 'daylight' || this.isStudio() ? 0.88 : 1.0;
            this.directionPointsMat.uniforms.uAnimTime.value =
              this.elapsed * (this.motionScale > 0 ? 0.52 : 0);
            this.directionPointsMat.uniforms.uDayWarmth.value = dayWarmth;
            this.directionPointsMat.uniforms.uOpacity.value = 0.92 * this.directionStrength;
            this.directionPointsMat.uniforms.uPointScale.value = Math.min(
              260,
              Math.max(100, this.viewportHeight * 0.22)
            );

            const pulsePhase = this.motionScale > 0 ? (this.elapsed * 0.72) % 1 : 0.35;
            this.directionChevronMat.opacity =
              (0.68 + 0.22 * Math.sin(this.elapsed * 2.6 * this.motionScale)) *
              this.directionStrength;
            this.directionChevron.scale.setScalar(
              1 + 0.06 * Math.sin(this.elapsed * 2.6 * this.motionScale)
            );
            this.directionPulse.scale.setScalar(0.85 + pulsePhase * 1.65);
            this.directionPulseMat.opacity = (1 - pulsePhase) * 0.55 * this.directionStrength;
          } else {
            this.directionGroup.visible = false;
          }

          // Architectural cutaway: sweep a section plane through the diorama
          const cutawayGoal = this.cutawayActive && this.dissolvePhase === 0 ? 1 : 0;
          const cutawayPrev = this.cutawayAmount;
          if (this.cutaway.ready) {
            const sliceMoved = this.cutaway.stepSlice(simDt, this.motionScale);
            if (sliceMoved && !this.isSoftwareGl) {
              this.renderer.shadowMap.needsUpdate = true;
            }
          }
          if (Math.abs(cutawayGoal - this.cutawayAmount) > 0.0005 && this.cutaway.ready) {
            this.cutawayAmount =
              this.motionScale === 0
                ? cutawayGoal
                : THREE.MathUtils.damp(this.cutawayAmount, cutawayGoal, 7, simDt);
            this.applyCutawayAmount(this.cutawayAmount);
            if (!this.isSoftwareGl && Math.abs(this.cutawayAmount - cutawayPrev) > 0.01) {
              this.renderer.shadowMap.needsUpdate = true;
            }
          }

          // Weather simulation
          this.weather.update(simDt, this.elapsed, this.fillWeatherOpts());
          this.updateFoliageWindSway(simDt);
          const hoverLerp = this.motionScale === 0 ? 1 : Math.min(1, simDt * 7);
          this.hoverRimBoost += ((this.hoveredHero ? 1 : 0) - this.hoverRimBoost) * hoverLerp;
          this.rackFocusBlend +=
            ((this.hasCustomFocus ? 1 : 0) - this.rackFocusBlend) * Math.min(1, simDt * 5);
          const nightVal = this.weather.current.night;
          const visual = this.activeSiteVisual;
          updateShadowMood(
            this.keyLight,
            nightVal,
            WU.sunHor.value,
            this.studioWeight,
            simDt,
            this.motionScale
          );
          updateRimLight(
            this.rimLight,
            nightVal,
            WU.sun.value,
            WU.sunHor.value,
            simDt,
            this.motionScale,
            this.hoverRimBoost * 0.32 + (this.theme === 'dark' ? 0.22 : 0),
            this.studioWeight < 0.5 ? visual.rimColor : undefined,
            this.studioWeight < 0.5 ? visual.rimBoost : 1
          );
          updateBounceLightMood(
            this.bounceLight,
            visual.bounceDay,
            visual.bounceNight,
            nightVal,
            this.studioWeight,
            simDt,
            this.motionScale
          );

          // Sky-blue fill: peaks at solar noon (low horizon ramp), fades with cloud cover and vanishes at night.
          {
            const skyFillGoal = Math.max(
              0,
              (1 - WU.sunHor.value * 1.4) *
                (1 - this.weather.current.cover * 0.7) *
                (1 - nightVal) *
                (1 - this.studioWeight) *
                0.18
            );
            const sfLerp = this.motionScale === 0 ? 1 : Math.min(1, simDt * 2.0);
            this.skyFillLight.intensity += (skyFillGoal - this.skyFillLight.intensity) * sfLerp;
          }

          // Pooled dual non-shadowing night point lights
          const nightGlowMix =
            !this.isStudio() && nightVal > 0.15
              ? THREE.MathUtils.smoothstep(nightVal, 0.15, 0.8) *
                (0.45 + litStrength * 0.55) *
                (1 - this.studioWeight)
              : 0;
          const ptLerp = this.motionScale === 0 ? 1 : Math.min(1, simDt * 3.5);
          this.nightApronLight.position.lerp(this.nightPrimaryPos, ptLerp);
          this.nightApronLight.color.lerp(this.nightPrimaryCol, ptLerp);
          this.nightApronLight.distance +=
            (this.nightPrimaryDistance - this.nightApronLight.distance) * ptLerp;
          const primaryGoal = nightGlowMix * this.nightPrimaryIntensity;
          this.nightApronLight.intensity += (primaryGoal - this.nightApronLight.intensity) * ptLerp;

          this.nightAccentLight.position.lerp(this.nightSecondaryPos, ptLerp);
          this.nightAccentLight.color.lerp(this.nightSecondaryCol, ptLerp);
          this.nightAccentLight.distance +=
            (this.nightSecondaryDistance - this.nightAccentLight.distance) * ptLerp;
          const secondaryGoal = nightGlowMix * this.nightSecondaryIntensity;
          this.nightAccentLight.intensity +=
            (secondaryGoal - this.nightAccentLight.intensity) * ptLerp;

          // Moonlight scaled dynamically by astronomical lunar phase radiance
          const moonOpacity = (this.weather.moonDisc.material as { opacity: number }).opacity;
          const moonRad = WU.moonRadiance.value;
          const moonGoal =
            moonOpacity * nightVal * (0.16 + 0.56 * moonRad) * (1 - this.studioWeight);
          this.moonLight.intensity += (moonGoal - this.moonLight.intensity) * ptLerp;
          if (this.weather.moonDisc.position.lengthSq() > 0.001) {
            this.moonLight.position
              .copy(this.weather.moonDisc.position)
              .normalize()
              .multiplyScalar(26);
            this.moonLight.target.position.set(0, 0.8, 0);
          }

          const targetPostNight = this.isStudio()
            ? 0
            : Math.min(1, Math.max(0, (1 - WU.sun.value) * visual.grade.nightLift * 3.2));
          if (Math.abs(targetPostNight - this.lastPostNightFactor) > 0.01) {
            this.lastPostNightFactor = targetPostNight;
            this.miniaturePass.setGrade({ nightFactor: targetPostNight });
          }

          const themeLerp = this.motionScale === 0 ? 1 : 1 - Math.exp(-simDt * 4.5);
          const envLerp = this.motionScale === 0 ? 1 : 1 - Math.exp(-simDt * 2.8);
          this.studioWeight += ((this.isStudio() ? 1 : 0) - this.studioWeight) * themeLerp;
          this.ringMat.color.lerp(this.targetRingCol, themeLerp);
          this.ringMat.emissive.lerp(this.targetRingCol, themeLerp);
          this.ringMat.emissiveIntensity +=
            (this.targetRingEmissive +
              this.hoverRimBoost * 0.08 +
              this.ringTransitionBoost * 0.22 -
              this.ringMat.emissiveIntensity) *
            themeLerp;
          const nightBloomMix = THREE.MathUtils.smoothstep(nightVal, 0.15, 0.8);
          const horVal = WU.sunHor.value;

          const useInlineBloom = this.mobileProfile.preferMobileBloom || this.qualityIndex === 1;
          const bloomActive =
            !this.isSoftwareGl &&
            this.qualityIndex < 3 &&
            this.studioWeight < 0.99 &&
            (nightBloomMix > 0.02 ||
              horVal > 0.06 ||
              litStrength > 0.08 ||
              this.hasDayBloomEmitters);
          if (!this.isSoftwareGl && this.qualityIndex < 3) {
            const wantLegacyBloom = bloomActive && !useInlineBloom;
            if (wantLegacyBloom && !this.bloomPass) {
              this.ensureBloomLoaded();
            }
            if (this.bloomPass) {
              this.bloomPass.enabled = wantLegacyBloom;
            }
            if (!bloomActive && useInlineBloom) {
              this.miniaturePass.setInlineBloom(0, this.targetBloomThreshold);
            }
          }

          if (
            !this.isSoftwareGl &&
            !this.mobileProfile.mobileFastGrade &&
            this.qualityIndex === 0 &&
            GOD_RAYS_ENABLED &&
            this.studioWeight < 0.5 &&
            horVal > 0.01 &&
            nightVal < 0.99
          ) {
            const disc = this.weather.sunDisc;
            this.sunScreenTmp.copy(disc.position).project(this.camera);
            const onScreen =
              disc.visible &&
              this.sunScreenTmp.z < 1 &&
              Math.abs(this.sunScreenTmp.x) < 1.2 &&
              Math.abs(this.sunScreenTmp.y) < 1.2;
            const glow = onScreen ? (disc.material as THREE.MeshBasicMaterial).opacity : 0;
            this.sunGlowZero = false;
            this.miniaturePass.setSunGlow(
              this.sunScreenTmp.x * 0.5 + 0.5,
              this.sunScreenTmp.y * 0.5 + 0.5,
              glow,
              GOD_RAY_STRENGTH * horVal * (1 - nightVal)
            );
          } else if (!this.sunGlowZero) {
            this.sunGlowZero = true;
            this.miniaturePass.setSunGlow(0.5, 0.85, 0, 0);
          }

          const gradeKey = nightVal * 2 + horVal;
          if (TIME_OF_DAY_GRADE_SHIFT > 0 && Math.abs(gradeKey - this.lastGradeHour) > 0.02) {
            this.lastGradeHour = gradeKey;
            const k = TIME_OF_DAY_GRADE_SHIFT;
            const dusk = horVal * (1 - nightVal) * k;
            this.gradeShadowNow.copy(this.gradeShadowBase).lerp(this.duskShadowTint, dusk);
            this.gradeShadowNow.lerp(this.nightShadowTint, nightVal * k);
            this.gradeHighlightNow.copy(this.gradeHighlightBase).lerp(this.duskHighlightTint, dusk);
            this.gradeHighlightNow.lerp(this.nightHighlightTint, nightVal * k);
            (this.miniaturePass.uniforms.uShadowTint.value as THREE.Vector3).copy(
              this.gradeShadowNow
            );
            (this.miniaturePass.uniforms.uHighlightTint.value as THREE.Vector3).copy(
              this.gradeHighlightNow
            );
          }

          if (bloomActive) {
            const bloomGoalThreshold = this.isStudio()
              ? 1.15
              : THREE.MathUtils.lerp(1.22, 0.8, nightBloomMix) - horVal * 0.06;
            const bloomGoalStrength = this.isStudio()
              ? 0.14
              : THREE.MathUtils.lerp(0.16, 0.26, nightBloomMix) + horVal * 0.04;
            if (useInlineBloom) {
              const curThr = this.miniaturePass.uniforms.uBloomThreshold.value as number;
              const curStr = this.miniaturePass.uniforms.uBloomStrength.value as number;
              this.miniaturePass.setInlineBloom(
                curStr + (bloomGoalStrength - curStr) * themeLerp,
                curThr + (bloomGoalThreshold - curThr) * themeLerp
              );
            } else if (this.bloomPass?.enabled) {
              this.bloomPass.threshold +=
                (bloomGoalThreshold - this.bloomPass.threshold) * themeLerp;
              this.bloomPass.strength += (bloomGoalStrength - this.bloomPass.strength) * themeLerp;
            }
          }

          const isNightProbe = nightVal > 0.55;
          const desiredSkyProbe = isNightProbe
            ? this.getNightEnvTex()
            : horVal > 0.35
              ? this.getGoldenEnvTex()
              : this.dayEnvTex;
          this.envTex = desiredSkyProbe;
          const desiredEnv = this.studioWeight > 0.5 ? this.getRoomEnvTex() : desiredSkyProbe;
          if (this.scene.environment !== desiredEnv) {
            this.scene.environment = desiredEnv;
          }

          const envCeiling = this.usingSkyHdr && desiredSkyProbe === this.dayEnvTex ? 0.44 : 0.68;
          const envFloor = isNightProbe ? 0.36 : this.usingSkyHdr ? 0.22 : 0.32;
          const surfaceWetness = stepPostRainWetness(
            this.postRainWetness,
            this.weather.current.rain,
            simDt
          );
          const rainSpecularBoost = 1 + wetnessEnvBoost(surfaceWetness) * 2;
          const skyEnvIntensity =
            (envFloor +
              (envCeiling - envFloor) *
                (1 - this.weather.current.night * 0.85) *
                (1 - this.weather.current.cover * 0.32)) *
            rainSpecularBoost;
          const targetEnvIntensity = skyEnvIntensity + (0.55 - skyEnvIntensity) * this.studioWeight;
          this.scene.environmentIntensity +=
            (targetEnvIntensity - this.scene.environmentIntensity) * envLerp;
          updateWetSurfaces(surfaceWetness);
          if (this.currentGroup) {
            const arrivalY = stepDioramaArrival(this.arrivalSpring, simDt, this.motionScale === 0);
            this.currentGroup.position.y = arrivalY;
          }

          const fog = this.scene.fog;
          const fogColor =
            fog instanceof THREE.FogExp2 ? fog.color : (this.scene.background as THREE.Color);
          this.atmosphere.update(
            simDt,
            this.elapsed,
            this.fillAtmosphereOpts(fogColor, this.studioWeight, this.ringTransitionBoost)
          );

          if (this.gpuParticles) {
            this.gpuParticles.updateAmbient(simDt, this.elapsed, this.fillGpuAmbientOpts());
            const snowOp = this.weather.getSnowOpacity();
            this.gpuParticles.updateSnow(simDt, this.fillGpuSnowOpts(snowOp));
            // Hand snowfall rendering off to WebGPU compute on supported adapters.
            this.weather.snowPoints.visible = false;
          } else {
            this.windParticles.update(simDt, this.elapsed, this.fillWindOpts());
            if (this.studioWeight >= 0.96) {
              this.windParticles.points.visible = false;
            }
          }
          this.horizon.update(
            simDt,
            this.motionScale,
            this.fillHorizonOpts(fogColor, this.studioWeight, false)
          );

          this.updateLods(this.camera);

          const lm = LANDMARKS[this.activeIndex] ?? LANDMARKS[0];
          this.syncSpatialAudio('hero', this.camera, this.controls.target);
          ambientAudio.update(
            simDt,
            this.elapsed,
            lm.ambient,
            lm.biome,
            this.weather.current.wind,
            this.weather.current.rain,
            this.weather.current.night,
            this.weather.current.storm,
            this.weather.current.fog,
            this.weather.current.timeOfDay
          );

          if (!this.isSoftwareGl && this.qualityIndex < 2) {
            const shadowStride = resolveAdaptiveShadowStride({
              isMobileGpu: this.mobileProfile.isMobileGpu,
              isUserOrbiting: this.isUserOrbiting,
              idleSeconds: Math.max(0, this.elapsed - this.lastInteractAt),
              hasActiveTransition: this.dissolvePhase > 0,
            });
            const keyMoveSq = shadowKeyMoveThresholdSq(
              this.mobileProfile.isMobileGpu,
              this.isUserOrbiting
            );
            const keyMoved =
              this.keyLight.position.distanceToSquared(this.lastShadowKeyPos) > keyMoveSq;
            // A moving camera doesn't change the light-space depth map. On slow
            // frames defer animated refreshes, then refresh on release.
            const forceShadow = this.dissolvePhase > 0 || keyMoved || this.refreshAfterOrbit;
            this.refreshAfterOrbit = false;
            const stride = this.isUserOrbiting && rawFrameMs > 33 ? shadowStride * 2 : shadowStride;
            const animateShadows =
              !forceShadow &&
              this.hasAnimatedShadowScene &&
              this.motionScale > 0 &&
              this.shadowFrameCounter++ % stride === 0;
            if (forceShadow || animateShadows) {
              if (forceShadow && !this.lastMountedBounds.isEmpty() && !this.isStudio()) {
                fitDioramaShadowBounds(this.keyLight, this.lastMountedBounds, {
                  horizon: WU.sunHor.value,
                  cameraDistance: this.camera.position.distanceTo(this.controls.target),
                });
              }
              this.renderer.shadowMap.needsUpdate = true;
              this.lastShadowKeyPos.copy(this.keyLight.position);
            }
          }
          const renderStart =
            this.qualityBenchmark || (this.qualitySetting === 'auto' && !this.isSoftwareGl)
              ? performance.now()
              : 0;
          if (this.beaconMesh) this.beaconMesh.visible = WU.lit.value > 0.1;
          if (renderStart > 0) this.renderer.startGpuTiming();
          try {
            this.renderCurrentPass();
            if (
              this.finishFirstFrame &&
              this.currentGroup &&
              this.renderer.domElement.width &&
              this.renderer.domElement.height
            ) {
              this.finishFirstFrame();
              this.finishFirstFrame = null;
              const submitted = this.renderer.firstSubmissionDone?.();
              if (submitted) {
                this.firstSubmissionPending = true;
                void submitted.then(() => {
                  this.firstSubmissionPending = false;
                  this.scheduleNextFrame();
                });
              }
            }
            if (this.handoff.active) {
              this.handoff.present(this.renderer.raw as THREE.WebGLRenderer, performance.now());
              if (!this.handoff.active && this.dissolvePhase === 2) this.cancelHeroDissolve();
            }
          } finally {
            if (renderStart > 0) this.renderer.endGpuTiming();
          }
          this.backgroundBudget.rendered(performance.now(), heroActive);
          const renderMs = renderStart > 0 ? performance.now() - renderStart : 0;
          this.lastRenderMs = renderMs;
          const gpuMs =
            this.qualityBenchmark || (this.qualitySetting === 'auto' && !this.isSoftwareGl)
              ? this.renderer.takeGpuMs()
              : null;
          if (this.qualityBenchmark) {
            this.sampleQualityBenchmark(rawFrameMs, renderMs, gpuMs);
          } else if (gpuMs !== null) {
            this.autoScaleGpuAcc += gpuMs;
            this.autoScaleGpuSamples++;
          }
          if (this.gpuParticles?.budget.architecture === 'unknown') {
            this.gpuParticles.recordFrameTime(rawFrameMs);
          }
          this.lastRenderAt = stamp;
          this.updateAutoExposure(simDt);
        }
      }

      this.afterDraw(() => this.scheduleNextFrame());
    } catch (err) {
      // An unhandled exception inside a rAF callback silently kills the loop.
      // Log the error and always reschedule the next frame so the render loop
      // is self-healing — a single bad frame does not freeze the scene forever.
      // Also reset the dissolve state so a failed builder swap doesn't leave the
      // scene invisible (WU.dy stuck below 0).
      console.error('[citylit] frame error', err);
      this.finishFirstFrame?.();
      this.finishFirstFrame = null;
      if (this.dissolvePhase !== 0) {
        this.dissolvePhase = 0;
        this.dissolveT = 0;
        this.pendingIndex = null;
        WU.dy.value = 100;
        this.dust.hide();
        if (this.currentGroup) setContactShadowFade(this.currentGroup, 1);
      }
      this.afterDraw(() => this.scheduleNextFrame());
    }
  };

  dispose(): void {
    this.disposed = true;
    this.finishFirstFrame?.();
    this.finishFirstFrame = null;
    this.switchAbortController?.abort();
    this.switchAbortController = null;
    stopBakeWorker();
    this.handoff.dispose();
    this.residentScene.dispose();
    for (const material of this.retainedWarmMaterials) material.dispose();
    this.retainedWarmMaterials.length = 0;
    this.visualReview.dispose();
    this.debugBoundsLayer?.dispose();
    this.debugBoundsLayer = null;
    cancelAnimationFrame(this.rafId);
    window.clearTimeout(this.afterDrawTimer);
    if (this.prewarmIdleId !== null) {
      const win = window as Window & { cancelIdleCallback?: (id: number) => void };
      if (typeof win.cancelIdleCallback === 'function') {
        win.cancelIdleCallback(this.prewarmIdleId);
      } else {
        window.clearTimeout(this.prewarmIdleId);
      }
      this.prewarmIdleId = null;
    }
    if (this.bakeSliceIdleId !== null) {
      if (this.bakeSliceIdleId !== -1) window.clearTimeout(this.bakeSliceIdleId);
      this.bakeSliceIdleId = null;
    }
    if (this.warmupSliceId !== null) {
      window.clearTimeout(this.warmupSliceId);
      this.warmupSliceId = null;
    }
    this.deferredBakeJobs.clear();
    this.unbindListeners();
    this.cutaway.dispose();
    if (this.currentGroup) {
      this.disposeTransientResources(this.currentGroup);
      this.currentGroup = null;
    }
    if (this.outgoingGroup) {
      this.disposeTransientResources(this.outgoingGroup);
      this.outgoingGroup = null;
    }
    this.pendingIndex = null;
    this.disposeBeaconMesh();
    this.trimLandmarkCache(0);
    this.activeVehiclesClear();
    this.markerSprites.forEach((s) => {
      this.markerGroup.remove(s);
    });
    this.markerSprites = [];
    this.interactives = [];
    for (const material of this.pinMaterials.values()) material.dispose();
    this.pinMaterials.clear();
    this.markerTexture?.dispose();
    this.markerTexture = null;
    for (const tex of Object.values(this.userPinTextures)) {
      tex?.dispose();
    }
    this.userPinTextures = {};
    this.directionGeo.dispose();
    this.directionPointsMat.dispose();
    this.directionChevron.geometry.dispose();
    this.directionChevronMat.dispose();
    this.directionPulse.geometry.dispose();
    this.directionPulseMat.dispose();
    this.dust.dispose();
    this.vehicleLights.dispose();
    this.studioShadow.geometry.dispose();
    (this.studioShadow.material as THREE.Material).dispose();
    this.defaultPlinthRingGeo.dispose();
    this.ringMat.dispose();
    disposeWindowFacades();
    this.controls.dispose();
    this.globe.dispose();
    this.places.dispose();
    this.daylightBirds.dispose();
    this.windParticles.dispose();
    this.gpuParticles?.dispose();
    this.dioramaPhysics.dispose();
    this.horizon.dispose();
    this.atmosphere.dispose();
    this.pmrem.dispose();
    this.dayEnvTex.dispose();
    this.goldenEnvTex?.dispose();
    this.nightEnvTex?.dispose();
    this.roomEnvTex?.dispose();
    this.n8aoPass?.dispose();
    this.bloomPass?.dispose();
    this.miniaturePass.dispose();
    this.smaaPass?.dispose();
    this.composer.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }

  private activeVehiclesClear(): void {
    this.activeHoverMeshes.length = 0;
    this.streetLampAnchors.length = 0;
    this.coastalWaterMeshes.length = 0;
    this.coastalTideIndicator = null;
    this.coastalSurfSpray = null;
    this.currentNightEmissives = null;
    this.outgoingNightEmissives = null;
    this.currentDynamic = null;
  }
}
