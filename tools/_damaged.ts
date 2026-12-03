import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { N8AOPass } from 'n8ao';
import { ambientAudio, type SpatialListener } from '../audio/ambientAudio';
import { LANDMARKS } from '../data/landmarks';
import { frameThrottleMs, stageQuiet } from '../lib/framePacing';
import type { OsmPlaceData } from '../services/osmService';
import type {
  AmbientSiteProfile,
  CameraPreset,
  CompassState,
  FpsCapSetting,
  LandmarkNote,
  LiveWeatherSample,
  MediaItem,
  NoteCategory,
  QualityIndex,
  QualitySetting,
  ResolvedTheme,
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
import { getSeasonMonth, setSeasonMonth as setFoliageSeasonMonth } from '../lib/season';
import { computeCoastalTideOffset } from '../lib/tide';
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
import { LANDMARK_BUILDERS } from './builders/landmarksB';
import { publishCreatureEnvironment } from './creatures/env';
import {
  glowMaterials,
  G,
  Mc,
  MCascade,
  MWater,
  resetSceneDynamicLists,
  setContactShadowFade,
  settleVehicles,
  SwayItem,
  swayItems,
  updateWetSurfaces,
  WetMaterialEntry,
  wetMaterials,
} from './builders/primitives';
import { createGlobeScene, type GlobeController } from './globeScene';
import { createPlacesScene, type PlacesController, type PlacesSelectionInfo } from './placesScene';
import {
  createDitherPass,
  createMiniaturePass,
  type MiniaturePass,
  type MiniatureTuning,
} from './postfx';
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
  configureDioramaShadow,
  GOD_RAYS_ENABLED,
  GOD_RAY_STRENGTH,
  TIME_OF_DAY_GRADE_SHIFT,
  createBounceLight,
  createRimLight,
  fitDioramaShadowBounds,
  setBounceLightBiome,
  updateBounceLightMood,
  updateRimLight,
  updateShadowMood,
} from './lightingRig';
import { getSiteVisualProfile, type SiteVisualProfile } from './siteVisuals';
import { createHorizonScenery, type HorizonSceneryController } from './horizonScenery';
import { createAtmosphereScene, type AtmosphereSceneController } from './siteAtmosphere';
import { createWeatherScene, type WeatherSceneController } from './weatherScene';
import { createWindParticles, type WindParticlesController } from './windParticles';
import { attachEquirect, installGI } from './globalIllumination';
import {
  collectStreetLampAnchors,
  createStreetLampPool,
  lampTintForBiome,
  streetLampNightFactor,
  sunAltitudeDeg,
  type StreetLampAnchor,
} from './streetLights';
import { updateWindowLights, windowLitFraction } from './windowLights';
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
import { createWebGLRendererSelection, selectRenderer } from './renderer/createRenderer';
import { createSceneRenderer } from './renderer/SceneRenderer';
import { setMicroDetailEnabled } from './detailPass';
import { bakeGroupSurfaces } from './surfaceBakePass';
import { auditOpenShells } from '../lib/openShellAudit';
import { auditGrounding, settleOffset, type GroundAnchor, type GroundProbe, type GroundSample, type GroundingReport } from '../lib/groundAudit';
import type {
  PMREMGeneratorLike,
  RendererBackend,
  RendererSelection,
  SceneRenderer,
} from './renderer/types';

export type InteractiveKind = 'fact' | 'note' | 'wildlife' | 'egg';

/**
 * One tappable object in the diorama. Pins, wildlife herds and hidden details
 * all share the same hover/tap pipeline; `touchRadius` is 0 for eggs so they
 * can only be found by an exact hit.
 */
export interface InteractiveTarget {
  object: THREE.Object3D;
  kind: InteractiveKind;
  /** Stable id used by wildlife and hidden-detail bookkeeping. */
  id?: string;
  text?: string;
  noteId?: string;
  /** CSS-pixel screen-space tolerance; 0 disables the fallback entirely. */
  touchRadius: number;
  /** Hides a target while its animal is out of season or its layer is off. */
  isEnabled?: () => boolean;
}

export interface EngineCallbacks {
  onSelectLandmarkFromGlobe?: (index: number) => void;
  onLandmarkMounted?: (index: number) => void;
  onGlobePinHover?: (index: number | null, clientX?: number, clientY?: number) => void;
  onGlobeReset?: () => void;
  onSelectPlaceSlice?: (info: PlacesSelectionInfo) => void;
  onOpenLandmarkFromPlaces?: (index: number) => void;
  onFactDot?: (text: string) => void;
  onUserNotePin?: (noteId: string) => void;
  onWildlifeTap?: (id: string, fact: string) => void;
  onHiddenDetailFound?: (id: string, label: string, fact: string) => void;
  onPinDropPosition?: (pos: [number, number, number] | null) => void;
  onFirstInteract?: () => void;
  onThunder?: () => void;
  onSwipeLandmark?: (dir: 1 | -1) => void;
}

const audioRight = new THREE.Vector3();
const audioForward = new THREE.Vector3();
const compassOffset = new THREE.Vector3();
const compassDir = new THREE.Vector3();

// Reused every frame: ambientAudio retains the listener object, so mutate one
// instance instead of allocating position/right/forward tuples on each tick.
const spatialPosition: [number, number, number] = [0, 0, 0];
const spatialRight: [number, number, number] = [0, 0, 0];
const spatialForward: [number, number, number] = [0, 0, 0];
const spatialListener: SpatialListener = {
  position: spatialPosition,
  right: spatialRight,
  forward: spatialForward,
};
function setSpatialListener(
  camera: THREE.Camera,
  right: THREE.Vector3,
  forward: THREE.Vector3
): void {
  spatialPosition[0] = camera.position.x;
  spatialPosition[1] = camera.position.y;
  spatialPosition[2] = camera.position.z;
  spatialRight[0] = right.x;
  spatialRight[1] = right.y;
  spatialRight[2] = right.z;
  spatialForward[0] = forward.x;
  spatialForward[1] = forward.y;
  spatialForward[2] = forward.z;
  ambientAudio.updateSpatialListener(spatialListener);
}

/**
 * Camera preset spring — a local equivalent of
 * `noBounce(springFromResponse(0.46, 1))` from `src/lib/motion.ts`. Keeping the
 * maths here avoids pulling the React `motion` package into the dynamically
 * imported engine chunk. response = 0.46 s gives stiffness ≈ 186.6 and a
 * critically damped rate omega ≈ 13.66 /s (no overshoot, velocity handoff).
 */
const CAMERA_SPRING_RESPONSE = 0.46;
// springFromResponse -> stiffness (2*pi/response)^2 ~= 186.6, mass 1;
// noBounce -> damping 2*sqrt(stiffness) ~= 27.3, i.e. omega ~= 13.66 /s.
const CAMERA_SPRING_OMEGA = (2 * Math.PI) / CAMERA_SPRING_RESPONSE;

/** Duration of the archetype-flavoured lamp ignition envelope (seconds). */
const LAMP_IGNITE_FLICKER_SECONDS = 0.1;

/** Default night sky. Shared by the background, fog and particles so they stay in sync. */
const SKY_COLOR = new THREE.Color('#0e0f13');

type VisualReviewMode = 'none' | 'neutral' | 'silhouette' | 'normals' | 'wireframe';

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
  readonly globe: GlobeController;
  readonly places: PlacesController;
  readonly atmosphere: AtmosphereSceneController;

  readonly miniatureTuning: MiniatureTuning = {
    focusY: 0.49,
    focusRange: 0.24,
    blur: 2.0,
    vignette: 0.22,
    aperture: 1.0,
  };

  private readonly pmrem: PMREMGeneratorLike;
  private envTex: THREE.Texture;
  private dayEnvTex: THREE.Texture;
  private readonly goldenEnvTex: THREE.Texture;
  private readonly nightEnvTex: THREE.Texture;
  private readonly composer: EffectComposer;
  private readonly renderPass: RenderPass;
  private readonly n8aoPass: N8AOPass;
  private autoExposureValue = 1.08;
  private exposureBuf: Uint16Array | null = null;
  private readonly bloomPass: UnrealBloomPass;
  private readonly miniaturePass: MiniaturePass;
  private readonly smaaPass: SMAAPass;
  private readonly ditherPass: ReturnType<typeof createDitherPass>;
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
  /** Fixed pool of small moving vehicle point lights active during night mode. */
  private static readonly VEHICLE_LIGHT_POOL_SIZE = 4;
  private vehicleLightPool: THREE.PointLight[] = [];
  private activeVehicles: THREE.Object3D[] = [];
  private vehicleLightMix = 0;
  private readonly vehicleBulbGeo: THREE.BufferGeometry;
  private readonly vehicleHaloGeo: THREE.BufferGeometry;
  private readonly vehicleHeadBulbMat: THREE.MeshStandardMaterial;
  private readonly vehicleTailBulbMat: THREE.MeshStandardMaterial;
  private readonly vehicleHeadHaloMat: THREE.ShaderMaterial;
  private readonly tmpVehicleLocal = new THREE.Vector3();
  private readonly visitedNightEmissiveMats = new Set<THREE.Material>();
  private coastalWaterMeshes: Array<{ mesh: THREE.Object3D; baseY: number }> = [];
  private coastalTideOffset = 0;
  private readonly daylightBirds: DaylightBirdsController;
  /** Per-biome lamp colour temperature, refreshed on each landmark switch. */
  private readonly streetLampTint = new THREE.Color('#ffd280');
  /** Dynamic material lists of the showing landmark, kept for cache recycling. */
  private currentDynamic: {
    glow: THREE.MeshStandardMaterial[];
    sway: SwayItem[];
    wet: WetMaterialEntry[];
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
  /** Kept alive so Studio mode can switch away from the sky HDRI without breaking it. */
  private readonly roomEnvTex: THREE.Texture;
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
  private readonly dustPoints: THREE.Points;
  private readonly dustGeo: THREE.BufferGeometry;
  private readonly dustMat: THREE.ShaderMaterial;

  private currentGroup: THREE.Group | null = null;
  /** Landmark currently mounted in currentGroup; activeIndex may lead during a dissolve. */
  private currentGroupIndex = 0;
  private outgoingGroup: THREE.Group | null = null;
  private markerSprites: THREE.Sprite[] = [];
  private interactives: InteractiveTarget[] = [];
  private foundEggIds: ReadonlySet<string> = new Set<string>();
  private scaleReference: ScaleReferenceKind | null = null;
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
  private pendingIndex: number | null = null;
  private lastTick = 0;
  private elapsed = 0;
  /** Accumulated, motion-scaled time for shader animations. Continuous when motion toggles. */
  private shaderTime = 0;
  private rafId = 0;
  private disposed = false;
  private paused = false;
  private warmupDone = false;
  private afterDrawTimer = 0;

  private qualitySetting: QualitySetting = 'auto';
  private qualityIndex: QualityIndex = 0;
  /** Active first-load measurement; null once a tier has been committed. */
  private qualityBenchmark: FrameTimeBenchmark | null = null;
  private qualityTierResolved = false;
  /** Continuous frame interval from the user cap; 0 keeps adaptive pacing. */
  private fpsCapMs = 0;
  /** Dev-only additive overdraw heatmap (toggle with ?overdraw=1 or the console). */
  private overdrawActive = false;
  private overdrawMaterial: THREE.MeshBasicMaterial | null = null;
  private overdrawPrevBackground: THREE.Scene['background'] = null;
  private overdrawPrevShadows = false;
  /** Temporary internal review modes, used by the visual capture harness. */
  private visualReviewMode: VisualReviewMode = 'none';
  private visualReviewReturnTheme: ResolvedTheme | null = null;
  private visualReviewReturnBackground: THREE.Scene['background'] = null;
  private visualReviewReturnFog: THREE.Scene['fog'] = null;
  private visualReviewReturnOverride: THREE.Material | null = null;
  private visualReviewReturnShadows = false;
  private visualReviewPrevBackground: THREE.Scene['background'] = null;
  private visualReviewPrevFog: THREE.Scene['fog'] = null;
  private readonly visualReviewBackground = new THREE.Color('#f7f7f4');
  private visualReviewPrevOverride: THREE.Material | null = null;
  private visualReviewPrevShadows = false;
  private visualReviewPrevVisibility: Array<[THREE.Object3D, boolean]> = [];
  private visualReviewPrevMaterials: Array<[THREE.Mesh, THREE.Material | THREE.Material[]]> = [];
  private visualReviewCameraPosition: THREE.Vector3 | null = null;
  private visualReviewCameraTarget: THREE.Vector3 | null = null;
  private visualReviewControlsEnabled: boolean | null = null;
  private visualReviewDamping: boolean | null = null;
  private visualReviewDampingFactor: number | null = null;
  private visualReviewMinDistance: number | null = null;
  private visualReviewMaxDistance: number | null = null;
  private visualReviewMinPolarAngle: number | null = null;
  private visualReviewMaxPolarAngle: number | null = null;
  private visualReviewMinAzimuthAngle: number | null = null;
  private visualReviewMaxAzimuthAngle: number | null = null;
  private visualReviewRotateSpeed: number | null = null;
  private visualReviewZoomSpeed: number | null = null;
  private visualReviewCameraFov: number | null = null;
  private visualReviewCameraNear: number | null = null;
  private visualReviewCameraFar: number | null = null;
  private visualReviewAutoRotate: boolean | null = null;
  private silhouetteReviewMaterial: THREE.MeshBasicMaterial | null = null;
  private normalReviewMaterial: THREE.MeshNormalMaterial | null = null;
  private wireframeReviewMaterial: THREE.MeshBasicMaterial | null = null;
  private exposureSampleRT: THREE.WebGLRenderTarget | null = null;
  private exposureReadPending = false;
  private exposureReadCounter = 0;
  /** Frame dt accumulated between sampled WebGL exposure readbacks. */
  private exposureDtAccum = 0;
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
  private hasAnimatedShadowScene = false;
  private lastGlowLit = -1;
  private hoveredMarkerIndex = -1;
  private hoveredHero = false;
  private hoverRimBoost = 0;
  private readonly hoverRaycaster = new THREE.Raycaster();
  private readonly hoverNdc = new THREE.Vector2();
  private readonly hoverHits: THREE.Intersection[] = [];
  private autoScaleTimer = 0;
  private autoScaleSamples = 0;
  private autoScaleAcc = 0;
  /** Dynamic resolution scale used in auto mode to hold the 60fps target. */
  private renderScale = 1;
  private appliedRenderScale = -1;
  private bootPrewarmDone = false;
  private readonly landmarkCache = new Map<
    number,
    {
      group: THREE.Group;
      glow: THREE.MeshStandardMaterial[];
      sway: SwayItem[];
      wet: WetMaterialEntry[];
    }
  >();
  private readonly prewarmInFlight = new Set<number>();
  private lastSwitchAt = -10;
  private isUserOrbiting = false;
  private timeLapsePlaying = false;
  private baseAperture = 0.78;
  private rackFocusBlend = 0;
  private switchDir: 1 | -1 = 1;
  private switchSettle = 0;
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
  private readonly tmpCasterSize = new THREE.Vector3();
  private readonly tmpAnimalLodPos = new THREE.Vector3();
  private readonly fitSizeTmp = new THREE.Vector3();
  private readonly fitCenterTmp = new THREE.Vector3();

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
  /**
   * Phase 2 cross-section reveal. A single reusable world-space plane sweeps in
   * from just beyond the diorama's front face to its middle, cutting away the
   * camera-facing half so the existing strata/rock geometry reads as a geological
   * section. Materials are clipped locally (never globally) so markers, stars,
   * weather and the studio plinth are untouched.
   */
  private readonly cutawayPlane = new THREE.Plane(new THREE.Vector3(0, 0, -1), 1e4);
  private readonly cutawayClippedMaterials = new Set<THREE.Material>();
  private readonly cutawayCapMat: THREE.ShaderMaterial;
  private readonly cutawayCap: THREE.Mesh;
  private cutawayReady = false;
  private cutawayFrontZ = 1e4;
  private cutawaySectionZ = 0;
  private activePinCursor = -1;
  private readonly prevFrameCamPos = new THREE.Vector3();
  private readonly dropLocalTmp = new THREE.Vector3();
  private readonly dropWorldTmp = new THREE.Vector3();
  private readonly dropNormalTmp = new THREE.Vector3();
  private readonly dropCenterTmp = new THREE.Vector3();
  private readonly dropSizeTmp = new THREE.Vector3();

  private callbacks: EngineCallbacks;

  /**
   * Async factory: WebGPU needs `await renderer.init()`. Existing synchronous
   * callers (contact-sheet tooling) keep the WebGL constructor default.
   */
  static async create(
    container: HTMLElement,
    callbacks: EngineCallbacks = {}
  ): Promise<CitylitEngine> {
    const softwareGl = detectSoftwareGlBackend();
    const selection = await selectRenderer(softwareGl);
    if (import.meta.env.DEV)
      console.info('[citylit] renderer:', selection.backend, selection.reason);
    // Restore cached procedural maps before any builder asks for a surface.
    await preloadProceduralTextures();
    const instance = new CitylitEngine(container, callbacks, selection);
    if (new URLSearchParams(window.location.search).get('overdraw') === '1') {
      instance.setOverdrawDebug(true);
    }
    return instance;
  }

  constructor(
    container: HTMLElement,
    callbacks: EngineCallbacks = {},
    selection?: RendererSelection
  ) {
    this.container = container;
    this.callbacks = callbacks;
    installDissolveShader();
    installGI();
    // Handle for browser evals and perf measurements.
    (window as { citylitEngine?: CitylitEngine }).citylitEngine = this;

    this.isSoftwareGl = CitylitEngine.detectSoftwareGl();
    const resolved =
      selection ?? createWebGLRendererSelection(this.isSoftwareGl, 'default WebGL renderer');
    this.renderer = createSceneRenderer(resolved);
    this.rendererBackend = resolved.backend;
    // GLSL material patches only run on the WebGL2 backend; keep WebGPU on the
    // unpatched materials rather than risking a broken program.
    setMicroDetailEnabled(resolved.backend === 'webgl');
    // three's shader diagnostics call getProgramInfoLog on first link, which
    // synchronously stalls the frame that first draws a landmark. Keep them in
    // development, drop them in production (all shaders are exercised in dev).
    if (import.meta.env.PROD) this.renderer.debug.checkShaderErrors = false;
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.isSoftwareGl ? 1 : 2));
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
    configureTextureQuality(
      this.renderer.capabilities.getMaxAnisotropy(),
      !this.isSoftwareGl,
      false
    );

    const canvas = this.renderer.domElement;
    canvas.className = 'block fixed inset-0 w-full h-full touch-none';
    this.container.appendChild(canvas);

    this.scene = new THREE.Scene();
    this.scene.background = SKY_COLOR.clone();
    this.scene.fog = new THREE.FogExp2(SKY_COLOR.clone(), 0.01);

    this.camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.2, 200);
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
    this.roomEnvTex = this.pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.dayEnvTex = this.createProceduralSkyEnv(
      '#5c95d6',
      '#cce2f2',
      '#fff3d6',
      '#545044',
      [10, 14, 8],
      1.15
    );
    this.goldenEnvTex = this.createProceduralSkyEnv(
      '#465f92',
      '#f39f5e',
      '#ffd280',
      '#453129',
      [14, 4, 8],
      1.35
    );
    this.nightEnvTex = this.createProceduralSkyEnv(
      '#0d1830',
      '#253c66',
      '#98b9e8',
      '#101724',
      [-9, 10, -8],
      0.95
    );
    this.envTex = this.dayEnvTex;
    this.scene.environment = this.envTex;
    this.scene.environmentIntensity = 0.6;

    new HDRLoader().load(
      '/assets/env/sky.hdr',
      (hdrTex) => {
        if (this.disposed) {
          hdrTex.dispose();
          return;
        }
        // Physical sky HDRIs contain extreme >60k-nit sun spikes that clip diffuse PBR albedo under PMREM.
        // Compress luminance > 2.0 with a smooth log knee so specular reflections stay crisp while diffuse fill stays natural.
        attachEquirect(hdrTex);
        const raw = hdrTex.image?.data as unknown as Uint16Array | Float32Array | undefined;
        if (raw) {
          const isFloat32 = raw instanceof Float32Array;
          for (let i = 0; i < raw.length; i += 4) {
            const r = isFloat32 ? raw[i] : THREE.DataUtils.fromHalfFloat(raw[i]);
            const g = isFloat32 ? raw[i + 1] : THREE.DataUtils.fromHalfFloat(raw[i + 1]);
            const b = isFloat32 ? raw[i + 2] : THREE.DataUtils.fromHalfFloat(raw[i + 2]);
            const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
            if (lum > 2.0) {
              const s = (2.0 + Math.log1p(lum - 2.0) * 0.8) / lum;
              if (isFloat32) {
                raw[i] = r * s;
                raw[i + 1] = g * s;
                raw[i + 2] = b * s;
              } else {
                raw[i] = THREE.DataUtils.toHalfFloat(r * s);
                raw[i + 1] = THREE.DataUtils.toHalfFloat(g * s);
                raw[i + 2] = THREE.DataUtils.toHalfFloat(b * s);
              }
            }
          }
          hdrTex.needsUpdate = true;
        }
        const prevDay = this.dayEnvTex;
        const pmremOut = this.pmrem.fromEquirectangular(hdrTex);
        hdrTex.dispose();
        this.dayEnvTex = pmremOut.texture;
        this.usingSkyHdr = true;
        if (this.envTex === prevDay) {
          this.envTex = this.dayEnvTex;
          if (!this.isStudio()) this.scene.environment = this.envTex;
        }
        if (prevDay && prevDay !== this.dayEnvTex && prevDay !== this.roomEnvTex) {
          prevDay.dispose();
        }
      },
      undefined,
      () => {
        // Keep procedural sky PMREM fallback when offline or unavailable
      }
    );

    this.hemiLight = new THREE.HemisphereLight('#d9e7ff', '#3a2d20', 0.7);
    this.scene.add(this.hemiLight);

    // Faint pure blue-sky overhead bounce. Near-zero ground colour so it only
    // affects upward-facing surfaces (eaves, table tops, rock overhangs), adding
    // the characteristic sky-blue reflection visible on South African midday surfaces.
    this.skyFillLight = new THREE.HemisphereLight('#c8d8f8', '#000000', 0.0);
    this.scene.add(this.skyFillLight);

    this.keyLight = new THREE.DirectionalLight('#fff5dd', 3.1);
    this.keyLight.position.set(12, 18, 10);
    if (!this.isSoftwareGl) {
      this.keyLight.castShadow = true;
      configureDioramaShadow(this.keyLight);
    }
    this.scene.add(this.keyLight);

    this.fillLight = new THREE.DirectionalLight('#7298c8', 0.95);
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
    const composerTarget = new THREE.WebGLRenderTarget(window.innerWidth, window.innerHeight, {
      type: THREE.HalfFloatType,
      samples: 0,
      depthTexture: new THREE.DepthTexture(window.innerWidth, window.innerHeight),
    });
    this.composer = new EffectComposer(this.renderer.raw as THREE.WebGLRenderer, composerTarget);
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(window.innerWidth, window.innerHeight);

    this.renderPass = new RenderPass(this.scene, this.camera);
    this.n8aoPass = new N8AOPass(this.scene, this.camera, window.innerWidth, window.innerHeight);
    this.n8aoPass.configuration.gammaCorrection = false;
    this.n8aoPass.configuration.halfRes = true;
    this.n8aoPass.configuration.aoRadius = 0.58;
    this.n8aoPass.configuration.distanceFalloff = 1.05;
    this.n8aoPass.configuration.intensity = 2.4;
    this.n8aoPass.configuration.color.set('#0c1528');
    this.n8aoPass.setQualityMode('Performance');
    // Depth-aware AO is the backstop for every landmark interior; hardware
    // gets the much sharper pass. Software GL stays cheap for the main view.
    if (!this.isSoftwareGl) this.n8aoPass.setQualityMode('High');

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(
        Math.max(1, Math.floor(window.innerWidth * 0.5)),
        Math.max(1, Math.floor(window.innerHeight * 0.5))
      ),
      0.18,
      0.62,
      0.9
    );
    const baseBloomSetSize = this.bloomPass.setSize.bind(this.bloomPass);
    this.bloomPass.setSize = (width: number, height: number) => {
      baseBloomSetSize(Math.max(1, Math.floor(width * 0.5)), Math.max(1, Math.floor(height * 0.5)));
    };
    this.miniaturePass = createMiniaturePass(this.miniatureTuning);
    this.smaaPass = new SMAAPass();

    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.n8aoPass);
    this.composer.addPass(this.bloomPass);
    // Tone mapping, grading and depth-of-field live in the miniature pass, so
    // SMAA goes last: its edge detection expects final sRGB pixels, not the
    // linear HDR buffer that the earlier passes operate on.
    this.composer.addPass(this.miniaturePass);
    this.composer.addPass(this.smaaPass);
    this.ditherPass = createDitherPass();
    this.composer.addPass(this.ditherPass);

    // Plinth & glowing ring
    this.plinthGroup = new THREE.Group();
    this.scene.add(this.plinthGroup);

    // No display slab: every landmark already grows its own carved strata
    // block, exactly like the Places dioramas. A wide plinth under it only hid
    // that block behind a pale apron.

    this.ringMat = new THREE.MeshStandardMaterial({
      color: '#e8b04a',
      emissive: '#e8b04a',
      emissiveIntensity: 0.04,
      roughness: 0.78,
      // A solid stand, never a see-through outline.
      transparent: false,
      opacity: 1,
      side: THREE.DoubleSide,
    });
    this.ringMat.userData.i = 0.6;
    // The stand's trim: a thin glowing line around the cut block's top edge.
    // The block itself carries the painted terrain lip, so the stand must not
    // cover it with a flat plate.
    const trimOuter = STAND_BLOCK_HALF;
    const trimInner = STAND_BLOCK_HALF - 0.07;
    const trimY = 0.002;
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

    // Cutaway section face. One quad, one shader, no textures: soft horizontal
    // strata banding that reads as a sliced rock face. It is world-fixed (added
    // to the scene, not heroRoot) so orbiting does not spin the cut plane.
    this.cutawayCapMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uAmount: { value: 0 },
        uTop: { value: new THREE.Color('#6c6355') },
        uBottom: { value: new THREE.Color('#241f1a') },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        uniform float uAmount;
        uniform vec3 uTop, uBottom;
        void main() {
          // Gently warped horizontal bands with thin lighter seams: a stylised
          // sedimentary cross-section, deliberately low contrast.
          float warp = sin(vUv.x * 9.0) * 0.018 + sin(vUv.x * 23.0 + 1.7) * 0.007;
          float y = vUv.y + warp;
          float bands = sin(y * 44.0) * 0.5 + 0.5;
          float seam = smoothstep(0.46, 0.5, bands) - smoothstep(0.5, 0.54, bands);
          vec3 col = mix(uBottom, uTop, clamp(y * 0.75 + bands * 0.25, 0.0, 1.0));
          col += vec3(0.10, 0.085, 0.07) * seam * 0.55;
          float edge = smoothstep(0.0, 0.06, vUv.x) * smoothstep(1.0, 0.94, vUv.x)
                     * smoothstep(0.0, 0.04, vUv.y) * smoothstep(1.0, 0.96, vUv.y);
          // Faint overall so the surviving back half stays readable; stronger
          // toward the rock base where the section face matters most.
          float vertical = smoothstep(1.0, 0.3, vUv.y);
          gl_FragColor = vec4(col, uAmount * (0.10 + 0.26 * vertical) * edge);
        }
      `,
    });
    this.cutawayCapMat.userData.noDissolve = true;
    this.cutawayCap = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.cutawayCapMat);
    this.cutawayCap.visible = false;
    this.cutawayCap.renderOrder = 3;
    this.cutawayCap.frustumCulled = false;
    this.cutawayCap.userData.noShadow = true;
    this.cutawayCap.userData.cannotReceiveAO = true;
    this.scene.add(this.cutawayCap);

    // Local clipping is opt-in per material; global clipping would also slice
    // markers, star points and weather, which must stay whole.
    this.renderer.localClippingEnabled = true;

    // One fixed-size pool of streetlamp lights for the whole session. It lives
    // in the scene at all times (dark when unused) so the renderer's point-light
    // count never changes between landmarks: a change would recompile every
    // material on the frame a lamp-heavy diorama swaps in or out.
    this.streetLampPool = createStreetLampPool(this.scene);

    // Fixed-size pool + shared micro emitter resources for night-mode vehicle lights.
    this.vehicleBulbGeo = new THREE.SphereGeometry(0.044, 8, 6);
    this.vehicleBulbGeo.userData.sharedResource = true;
    this.vehicleHaloGeo = new THREE.PlaneGeometry(0.36, 0.36).rotateY(Math.PI / 2);
    this.vehicleHaloGeo.userData.sharedResource = true;
    this.vehicleHeadBulbMat = new THREE.MeshStandardMaterial({
      color: '#fff6d8',
      emissive: '#ffe7a6',
      emissiveIntensity: 0,
      roughness: 0.2,
      metalness: 0.1,
    });
    this.vehicleHeadBulbMat.userData.sharedResource = true;
    this.vehicleTailBulbMat = new THREE.MeshStandardMaterial({
      color: '#ff4242',
      emissive: '#ff2222',
      emissiveIntensity: 0,
      roughness: 0.25,
      metalness: 0.1,
    });
    this.vehicleTailBulbMat.userData.sharedResource = true;
    this.vehicleHeadHaloMat = new THREE.ShaderMaterial({
      uniforms: {
        uNightMix: { value: 0 },
        uTime: WU.t,
        uDY: WU.dy,
      },
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vWorldPos;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uNightMix, uTime, uDY;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        void main() {
          if (uDY < 90.0 && vWorldPos.y > uDY && vWorldPos.y < 14.0) discard;
          if (uNightMix <= 0.005) discard;
          float r = length((vUv - 0.5) * 2.0);
          if (r >= 1.0) discard;
          float shimmer = 0.9 + 0.1 * sin(uTime * 4.5 + vWorldPos.x * 2.3 + vWorldPos.z * 1.9);
          float glow = exp(-r * r * 4.8) * smoothstep(1.0, 0.12, r);
          float alpha = glow * uNightMix * shimmer * 0.42;
          gl_FragColor = vec4(vec3(1.0, 0.91, 0.66) * alpha * 1.6, alpha);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    this.vehicleHeadHaloMat.userData.sharedResource = true;
    this.vehicleHeadHaloMat.userData.noDissolve = true;
    for (let i = 0; i < CitylitEngine.VEHICLE_LIGHT_POOL_SIZE; i++) {
      const vl = new THREE.PointLight('#ffe8b6', 0, 2.5, 2);
      vl.castShadow = false;
      vl.userData.vehicleNightLight = true;
      this.scene.add(vl);
      this.vehicleLightPool.push(vl);
    }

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

    // Dissolve dust particles (100% GPU shader animation)
    const DN = 160;
    const dustData = new Float32Array(DN * 3);
    for (let i = 0; i < DN; i++) {
      dustData[i * 3] = i;
      dustData[i * 3 + 1] = 1 + (i % 7) * 0.9;
      dustData[i * 3 + 2] = ((i % 9) - 4) * 0.16;
    }
    this.dustGeo = new THREE.BufferGeometry()
      .setAttribute('position', new THREE.BufferAttribute(new Float32Array(DN * 3), 3))
      .setAttribute('aDust', new THREE.BufferAttribute(dustData, 3));
    this.dustMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      uniforms: {
        uMap: { value: getSoftTexture() },
        uColor: { value: SKY_COLOR.clone() },
        uOpacity: { value: 0 },
        uElapsed: { value: 0 },
        uCutY: { value: 100 },
        uPointScale: { value: 180 },
      },
      vertexShader: /* glsl */ `
        attribute vec3 aDust;
        uniform float uElapsed;
        uniform float uCutY;
        uniform float uPointScale;
        void main() {
          float i = aDust.x;
          float r = aDust.y;
          vec3 wp = vec3(
            cos(i * 2.1 + uElapsed * 3.0) * r,
            uCutY + aDust.z,
            sin(i * 1.7 + uElapsed * 2.0) * r
          );
          vec4 mvPosition = modelViewMatrix * vec4(wp, 1.0);
          gl_PointSize = clamp((0.28 * uPointScale) / max(1.0, -mvPosition.z), 3.0, 20.0);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        uniform vec3 uColor;
        uniform float uOpacity;
        void main() {
          vec4 tex = texture2D(uMap, gl_PointCoord);
          if (tex.a < 0.02) discard;
          gl_FragColor = vec4(uColor, tex.a * uOpacity);
        }
      `,
    });
    this.dustMat.userData.noDissolve = true;
    this.dustPoints = new THREE.Points(this.dustGeo, this.dustMat);
    this.dustPoints.frustumCulled = false;
    this.dustPoints.visible = false;
    this.dustPoints.userData.noShadow = true;
    this.dustPoints.userData.cannotReceiveAO = true;
    this.scene.add(this.dustPoints);

    // Weather, Wind Particles, Horizon Scenery & Globe sub-controllers
    this.weather = createWeatherScene(this.scene);
    this.windParticles = createWindParticles(this.scene);
    this.horizon = createHorizonScenery(this.scene);
    this.atmosphere = createAtmosphereScene(this.scene);
    this.globe = createGlobeScene(
      canvas,
      window.innerWidth / window.innerHeight,
      this.isSoftwareGl,
      this.isSoftwareGl ? 2 : 0
    );
    this.scene.add(this.globe.group);
    this.places = createPlacesScene(
      canvas,
      window.innerWidth / window.innerHeight,
      this.isSoftwareGl
    );
    this.scene.add(this.places.group);

    this.initialiseQuality();
    this.bindEvents(canvas);
    this.lastTick = performance.now();
    this.scheduleNextFrame();
  }

  private static detectSoftwareGl(): boolean {
    return detectSoftwareGlBackend();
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

  private rebuildMarkers(index: number): void {
    this.markerSprites.forEach((s) => {
      this.markerGroup.remove(s);
      s.material.dispose();
    });
    this.markerSprites = [];
    this.activePinCursor = -1;
    if (!this.markerTexture) {
      this.markerTexture = this.createMarkerTexture();
    }
    const dots = LANDMARKS[index].dots;
    dots.forEach(([x, y, z, text]) => {
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.markerTexture!,
          depthTest: false,
          depthWrite: false,
          transparent: true,
        })
      );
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
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.getUserPinTexture(category),
          depthTest: false,
          depthWrite: false,
          transparent: true,
        })
      );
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
    const isCurrent = root === this.currentGroup;
    if (isCurrent) this.activeVehicles = [];
    if (!root) return;

    const nightMode = this.isNightModeActive();
    root.traverse((obj) => {
      if (obj.userData.isVehicle !== true) return;
      if (isCurrent) this.activeVehicles.push(obj);

      let rig = obj.getObjectByName('engine-vehicle-night-lights') as THREE.Group | undefined;
      if (nightMode && !rig) {
        rig = new THREE.Group();
        rig.name = 'engine-vehicle-night-lights';
        for (const z of [-0.13, 0.13]) {
          const headBulb = new THREE.Mesh(this.vehicleBulbGeo, this.vehicleHeadBulbMat);
          headBulb.position.set(0.525, 0.13, z);
          headBulb.castShadow = false;
          headBulb.receiveShadow = false;
          headBulb.userData.noShadow = true;
          headBulb.userData.cannotReceiveAO = true;
          headBulb.userData.noDissolve = true;
          rig.add(headBulb);

          const halo = new THREE.Mesh(this.vehicleHaloGeo, this.vehicleHeadHaloMat);
          halo.position.set(0.57, 0.13, z);
          halo.castShadow = false;
          halo.receiveShadow = false;
          halo.renderOrder = 4;
          halo.userData.noShadow = true;
          halo.userData.cannotReceiveAO = true;
          halo.userData.noDissolve = true;
          rig.add(halo);

          const tailBulb = new THREE.Mesh(this.vehicleBulbGeo, this.vehicleTailBulbMat);
          tailBulb.position.set(-0.525, 0.15, z);
          tailBulb.scale.setScalar(0.85);
          tailBulb.castShadow = false;
          tailBulb.receiveShadow = false;
          tailBulb.userData.noShadow = true;
          tailBulb.userData.cannotReceiveAO = true;
          tailBulb.userData.noDissolve = true;
          rig.add(tailBulb);
        }
        obj.add(rig);
      }
      if (rig) {
        rig.visible = nightMode;
        // Cache the reference: the per-frame animation loop otherwise walks
        // every active car's subtree with getObjectByName() at 60 fps.
        obj.userData.nightLightRig = rig;
      }
    });
  }

  /**
   * Animate spawned vehicle headlight/taillight intensities and bind the fixed
   * vehicle PointLight pool to active cars as they travel in night mode.
   */
  animateVehicleNightLights(dt: number, immediate = false): void {
    const heroActive = this.heroRoot.visible && !this.globe.isOpen && !this.places.isOpen;
    const nightMode = this.isNightModeActive();
    const targetMix = nightMode ? 1 : 0;
    const rate = immediate || this.motionScale === 0 ? 1 : Math.min(1, dt * 5.2);
    this.vehicleLightMix += (targetMix - this.vehicleLightMix) * rate;

    if (nightMode && heroActive && this.currentGroup) {
      let needsSync = false;
      for (let i = 0; i < this.activeVehicles.length; i++) {
        const rig = this.activeVehicles[i].userData.nightLightRig as THREE.Group | undefined;
        if (!rig || !rig.visible) {
          needsSync = true;
          break;
        }
      }
      if (needsSync || this.activeVehicles.length === 0) {
        this.spawnVehicleNightLights(this.currentGroup);
      }
    } else if (!nightMode && this.activeVehicles.length > 0) {
      for (let i = 0; i < this.activeVehicles.length; i++) {
        const rig = this.activeVehicles[i].userData.nightLightRig as THREE.Group | undefined;
        if (rig && rig.visible) rig.visible = false;
      }
    }

    const overcastBoost = this.isStudio() ? 0 : this.weather.current.cover * 0.3;
    WU.vehicleNightLit.value = Math.min(1, Math.max(this.vehicleLightMix, overcastBoost));

    const shimmer = 0.92 + 0.08 * Math.sin(this.shaderTime * 4.8);
    const brakePulse = 0.85 + 0.15 * Math.sin(this.shaderTime * 2.1);
    this.vehicleHeadBulbMat.emissiveIntensity = this.vehicleLightMix * 2.1 * shimmer;
    this.vehicleTailBulbMat.emissiveIntensity = this.vehicleLightMix * 1.85 * brakePulse;
    this.vehicleHeadHaloMat.uniforms.uNightMix.value = this.vehicleLightMix;

    if (heroActive && nightMode && this.activeVehicles.length > 0) {
      this.heroRoot.updateWorldMatrix(true, true);
    }
    const activeLightLimit =
      this.isSoftwareGl || this.qualityIndex >= 2
        ? Math.min(2, this.vehicleLightPool.length)
        : this.vehicleLightPool.length;

    for (let i = 0; i < this.vehicleLightPool.length; i++) {
      const vl = this.vehicleLightPool[i];
      const vehicle =
        heroActive && nightMode && i < activeLightLimit && i < this.activeVehicles.length
          ? this.activeVehicles[i]
          : undefined;
      if (vehicle && this.vehicleLightMix > 0.01) {
        this.tmpVehicleLocal.set(0.88, 0.24, 0).applyMatrix4(vehicle.matrixWorld);
        vl.position.copy(this.tmpVehicleLocal);
        const carPulse = 0.86 + 0.14 * Math.sin(this.shaderTime * (3.4 + i * 0.75) + i * 1.9);
        const goal = this.vehicleLightMix * 0.45 * carPulse;
        vl.intensity = immediate ? goal : vl.intensity + (goal - vl.intensity) * rate;
      } else {
        vl.intensity = immediate ? 0 : vl.intensity + (0 - vl.intensity) * rate;
      }
    }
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

      const applyMat = (mat: THREE.Material, forceStreetLamp = false) => {
        if (visited.has(mat)) return;
        visited.add(mat);
        if (mat === this.ringMat) return;
        if (mat instanceof THREE.MeshStandardMaterial) {
          const baseI = (mat.userData.i as number | undefined) ?? 1;
          if (mat.userData.windowLit) {
            mat.emissiveIntensity = nightHours
              ? baseI * (0.06 + windowGlow * 1.55) * windowHaze
              : 0;
          } else if (mat.userData.streetLampEmissive || forceStreetLamp) {
            mat.emissiveIntensity = nightHours ? baseI * (0.35 + lampGlow * 1.35) : 0;
          } else if (glowMaterials.includes(mat)) {
            mat.emissiveIntensity = baseI * (0.15 + litStrength * 1.45);
          }
        }
      };

      const scanGroup = (group: THREE.Object3D | null | undefined) => {
        if (!group) return;
        group.traverse((obj) => {
          const anyObj = obj as THREE.Object3D & { material?: THREE.Material | THREE.Material[] };
          if (!anyObj.material) return;
          const isLampObj = Boolean(obj.userData.isStreetLamp);
          const mats = Array.isArray(anyObj.material) ? anyObj.material : [anyObj.material];
          for (let i = 0; i < mats.length; i++) {
            const mat = mats[i];
            if (!mat) continue;
            if (isLampObj || mat.userData.windowLit || mat.userData.streetLampEmissive) {
              applyMat(mat, isLampObj);
            }
          }
        });
      };

      scanGroup(this.currentGroup);
      scanGroup(this.outgoingGroup);
      for (const cached of this.landmarkCache.values()) {
        scanGroup(cached.group);
        for (let i = 0; i < cached.glow.length; i++) {
          applyMat(cached.glow[i]);
        }
      }
      for (let i = 0; i < glowMaterials.length; i++) {
        applyMat(glowMaterials[i]);
      }
    }

    this.syncStreetLamps(dt, immediate);
    return nightHours;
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
    if (!group || !this.isCoastalLandmark(group)) return;
    group.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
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
    });
  }

  /**
   * Subtly oscillate water surface meshes on coastal landmarks across the
   * 24-hour cycle to simulate semidiurnal tides and gentle ocean breathing.
   */
  updateCoastalTide(dt = 0, immediate = false): void {
    if (this.coastalWaterMeshes.length === 0) {
      this.coastalTideOffset = 0;
      WU.coastalTide.value = 0;
      return;
    }
    const target = this.isStudio()
      ? 0
      : computeCoastalTideOffset(this.weather.current.timeOfDay, this.shaderTime, this.motionScale);
    const rate = immediate || this.motionScale === 0 ? 1 : Math.min(1, dt * 4.5);
    this.coastalTideOffset = immediate
      ? target
      : this.coastalTideOffset + (target - this.coastalTideOffset) * rate;
    WU.coastalTide.value = this.coastalTideOffset;
    for (let i = 0; i < this.coastalWaterMeshes.length; i++) {
      const entry = this.coastalWaterMeshes[i];
      if (entry.mesh.userData.shaderHandlesTide) continue;
      entry.mesh.position.y = entry.baseY + this.coastalTideOffset;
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
  * Dev-only: prove every prop that declared contact points touches the
  * surface under it. Runs after the settle stage, so anything it reports is a
  * real authoring error rather than the snap doing its job.
  */
 groundAuditEnabled = new URLSearchParams(location.search).has('ground');

  /** Dev-only: the last containment audit for the mounted landmark. */
  get standAudit(): StandAudit | undefined {
    return this.currentGroup?.userData.standAudit as StandAudit | undefined;
  }

  /**
  * Dev-only grounding audit.
  *
  * Every prop that declared contact points is sampled at those points and
  * compared with the surface directly beneath them; a prop with no anchor
  * falls back to its origin so old builders still get checked. The report is
  * the same shape the settle stage uses, so "settled" and "grounded" can
  * never disagree.
  */
 private auditLandmarkGrounding(group: THREE.Group): GroundingReport {
 group.updateMatrixWorld(true);
 const anchored: THREE.Object3D[] = [];
 const samples: GroundSample[] = [];
 const world = new THREE.Vector3();
 // First collect every prop that stands on something: the anchored ones and,
 // for older builders that never declared contacts, the vehicles.
 group.traverse((object) => {
  if (object.userData.groundAnchor || object.userData.isVehicle) anchored.push(object);
 });
 if (!anchored.length) return auditGrounding(samples, () => null);
 const probe = this.createGroundProbe(group, anchored);
 for (const object of anchored) {
  const anchor = object.userData.groundAnchor as GroundAnchor | undefined;
  if (!anchor) {
   object.getWorldPosition(world);
   samples.push({ label: object.name || `vehicle#${object.id}`, x: world.x, y: world.y, z: world.z });
   continue;
  }
  // Sample the contact points, not the origin: a figure's origin is the middle
  // of its stride, so an origin test reports a person as hovering even when
  // their soles are exactly on the plaza.
  const label = object.name || anchor.label;
  for (const point of anchor.points) {
   world.set(point.x, point.y, point.z).applyMatrix4(object.matrixWorld);
   samples.push({ label, x: world.x, y: world.y, z: world.z });
  }
 }
 return auditGrounding(samples, probe);
}

