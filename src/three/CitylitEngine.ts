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
import { clampPropScale, PROP_SCALE_GROUP_IDS } from '../data/scaleFacts';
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
  type GroundProbe,
  type GroundSample,
  type GroundingReport,
} from '../lib/groundAudit';
import { CinematicCamera, type CinematicCameraDebugState } from './cinematic/CinematicCamera';
import { DioramaPhysicsController, type PhysicsStats } from './dioramaPhysicsSystem';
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

/**
 * A downward surface probe for anything standing in the group.
 *
 * The caller supplies the contact points it cares about; the probe answers
 * what is under a point. Every prop in `ignore` is excluded from the ray, so
 * the answer is always terrain or deck and never another prop's roof.
 */
function hasNoGroundHit(object: THREE.Object3D, root: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = object;
  while (cur) {
    if (cur.userData?.noGroundHit) return true;
    if (cur === root) break;
    cur = cur.parent;
  }
  return false;
}

function makeGroundProbe(group: THREE.Object3D, ignore: Iterable<THREE.Object3D>): GroundProbe {
  const ignored = new Set<THREE.Object3D>(ignore);
  const targets: THREE.Object3D[] = [];
  group.traverse((object) => {
    if (!(object as THREE.Mesh).isMesh) return;
    if (ignored.has(object) || hasNoGroundHit(object, group)) return;
    targets.push(object);
  });
  const raycaster = new THREE.Raycaster();
  raycaster.far = 12;
  const down = new THREE.Vector3(0, -1, 0);
  const origin = new THREE.Vector3();
  return (x: number, z: number, fromY: number): number | null => {
    // The cast starts at the prop, not above it: starting high lets a hairpin
    // deck or a tunnel roof swallow the ray and report a surface the prop is
    // not standing on, which is the false "buried" reading this replaces.
    origin.set(x, fromY + 0.4, z);
    raycaster.set(origin, down);
    const hits = raycaster.intersectObjects(targets, false);
    return hits.length > 0 ? hits[0].point.y : null;
  };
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
  private readonly dioramaPhysics = new DioramaPhysicsController();
  private readonly cinematicCamera = new CinematicCamera();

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
          float edge = smoothstep(0.0, 0.06, vUv.x) * (1.0 - smoothstep(0.94, 1.0, vUv.x))
                     * smoothstep(0.0, 0.04, vUv.y) * (1.0 - smoothstep(0.96, 1.0, vUv.y));
          // Faint overall so the surviving back half stays readable; stronger
          // toward the rock base where the section face matters most.
          float vertical = (1.0 - smoothstep(0.3, 1.0, vUv.y));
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
          float glow = exp(-r * r * 4.8) * (1.0 - smoothstep(0.12, 1.0, r));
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
    const world = new THREE.Vector3();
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
      const label = object.name || anchor.label;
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
  private settleGroundedProps(group: THREE.Object3D, maxSnap = 2): number {
    const anchored: THREE.Object3D[] = [];
    group.traverse((object) => {
      if (object.userData.groundAnchor) anchored.push(object);
    });
    if (!anchored.length) return 0;
    group.updateMatrixWorld(true);
    // Exclude the props themselves, not every object: excluding the whole group
    // leaves the probe with no targets and nothing would ever be measured.
    const probe = makeGroundProbe(group, anchored);
    const deltas: number[] = [];
    const world = new THREE.Vector3();
    const scale = new THREE.Vector3();
    const pending: { object: THREE.Object3D; delta: number }[] = [];
    for (const object of anchored) {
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
      parent.updateMatrixWorld(true);
      scale.setFromMatrixScale(parent.matrixWorld);
      const sy = scale.y > 1e-6 ? scale.y : 1;
      pending.push({ object, delta: delta / sy });
    }
    for (const { object, delta } of pending) object.position.y += delta;
    if (pending.length) group.updateMatrixWorld(true);
    return pending.length;
  }
  private buildLandmarkGroup(index: number): THREE.Group {
    const meta = LANDMARKS[index];
    const builder = LANDMARK_BUILDERS[meta.k];
    const group = builder ? builder() : new THREE.Group();
    // Contact first, then everything else. A tyre, a foot or a bench leg that
    // floats is dropped onto the surface under it before the audit and the
    // light bake read the layout: settlement is a build gate, not an afterthought.
    group.userData.groundedProps = this.settleGroundedProps(group);
    // Vehicles that never declared contact points still get the wider sweep,
    // so no hand-typed Y can leave a car standing in the air.
    settleVehicles(group);
    // Depth cue: bake pocket occlusion + sky exposure into the vertex colours.
    group.userData.surfaceBake = bakeGroupSurfaces(group);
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

  /**
   * Build and compile a single upcoming/previous landmark while idle and hold up
   * to 4 entries in an LRU pool so switches cost neither a rebuild nor a shader link.
   */
  private prewarmLandmarkIndex(targetIndex: number): void {
    if (
      this.disposed ||
      this.isSoftwareGl ||
      this.globe.isOpen ||
      this.places.isOpen ||
      targetIndex === this.activeIndex ||
      this.landmarkCache.has(targetIndex) ||
      this.prewarmInFlight.has(targetIndex)
    ) {
      return;
    }

    const savedGlow = glowMaterials.slice();
    const savedSway = swayItems.slice();
    const savedWet = wetMaterials.slice();
    const group = this.buildLandmarkGroup(targetIndex);
    const entry = {
      group,
      glow: glowMaterials.slice(savedGlow.length),
      sway: swayItems.slice(savedSway.length),
      wet: wetMaterials.slice(savedWet.length),
    };
    glowMaterials.length = 0;
    for (const m of savedGlow) glowMaterials.push(m);
    swayItems.length = 0;
    for (const s of savedSway) swayItems.push(s);
    wetMaterials.length = 0;
    for (const w of savedWet) wetMaterials.push(w);

    while (this.landmarkCache.size >= 4) {
      const oldestKey = this.landmarkCache.keys().next().value;
      if (oldestKey === undefined) break;
      const evicted = this.landmarkCache.get(oldestKey);
      this.landmarkCache.delete(oldestKey);
      if (evicted) this.disposeTransientResources(evicted.group);
    }
    this.landmarkCache.set(targetIndex, entry);
    this.lastGlowLit = -1;

    if (!this.bootPrewarmDone) {
      this.bootPrewarmDone = true;
      try {
        this.renderer.compile(group, this.camera, this.scene);
        if (this.rendererBackend === 'webgl') {
          const rt = new THREE.WebGLRenderTarget(1, 1);
          const prevTarget = this.renderer.getRenderTarget();
          const prevHero = this.heroRoot.visible;
          this.heroRoot.visible = false;
          this.scene.add(group);
          try {
            this.renderer.setRenderTarget(rt);
            this.renderer.render(this.scene, this.camera);
          } finally {
            this.renderer.setRenderTarget(prevTarget);
            this.scene.remove(group);
            this.heroRoot.visible = prevHero;
            rt.dispose();
          }
        }
      } catch {
        // Fall back to first-use compilation if the driver rejects the warm-up.
      }
      return;
    }

    if (typeof this.renderer.compileAsync === 'function') {
      this.prewarmInFlight.add(targetIndex);
      void this.renderer
        .compileAsync(group, this.camera, this.scene)
        .catch(() => {})
        .finally(() => {
          this.prewarmInFlight.delete(targetIndex);
        });
    }
  }

  private prewarmNextLandmark(): void {
    const next = (this.activeIndex + 1) % LANDMARKS.length;
    if (!this.landmarkCache.has(next)) {
      this.prewarmLandmarkIndex(next);
      return;
    }
    const prev = (this.activeIndex - 1 + LANDMARKS.length) % LANDMARKS.length;
    if (!this.landmarkCache.has(prev)) {
      this.prewarmLandmarkIndex(prev);
    }
  }

  /**
   * Return a hidden landmark to the LRU pool. Only cache eviction frees its
   * geometry and materials, so revisits stay cheap.
   */
  private recycleLandmark(
    index: number,
    group: THREE.Group,
    dynamic: {
      glow: THREE.MeshStandardMaterial[];
      sway: SwayItem[];
      wet: WetMaterialEntry[];
    } | null
  ): void {
    if (!dynamic || this.landmarkCache.has(index)) {
      this.disposeTransientResources(group);
      return;
    }
    this.landmarkCache.set(index, {
      group,
      glow: dynamic.glow,
      sway: dynamic.sway,
      wet: dynamic.wet,
    });
    while (this.landmarkCache.size > 4) {
      const oldestKey = this.landmarkCache.keys().next().value;
      if (oldestKey === undefined) break;
      const evicted = this.landmarkCache.get(oldestKey);
      this.landmarkCache.delete(oldestKey);
      if (evicted) this.disposeTransientResources(evicted.group);
    }
  }

  private disposeTransientResources(root: THREE.Object3D): void {
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Points || obj instanceof THREE.Line) {
        const geo = obj.geometry;
        if (geo && !geo.userData?.sharedResource) {
          geo.dispose();
        }
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (let i = 0; i < mats.length; i++) {
          const mat = mats[i];
          if (mat && !mat.userData?.sharedResource) {
            mat.dispose();
          }
        }
      }
    });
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
      (this.qualityIndex === 2 ? 1.45 : this.qualityIndex === 1 ? 1.18 : 1.0) *
      lodShortViewportBias(window.innerHeight);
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
    if (this.dissolvePhase === 0 && this.pendingIndex === null) return;
    this.dissolvePhase = 0;
    this.dissolveT = 0;
    this.pendingIndex = null;
    WU.dy.value = 100;
    this.dustPoints.visible = false;
    if (this.currentGroup) setContactShadowFade(this.currentGroup, 1);
  }

  /**
   * Advance the shared model-switch dissolve. This runs once per frame in every
   * camera mode, so a dissolve armed behind a full-screen stage can never be
   * left stranded (which used to blank the diorama when the stage closed).
   */
  private stepSwitchDissolve(dt: number): void {
    if (this.dissolvePhase === 0) return;
    // The hero is hidden behind the Places/Globe stage. Still perform the
    // pending swap, but skip the visual cut so we don't wipe the active stage.
    if (this.places.isOpen || this.globe.isOpen) {
      const cut = WU.dy.value;
      const pending = this.pendingIndex;
      this.dissolvePhase = 0;
      this.dissolveT = 0;
      this.pendingIndex = null;
      this.dustPoints.visible = false;
      if (pending !== null) this.showLandmarkImmediate(pending);
      WU.dy.value = cut;
      if (this.currentGroup) setContactShadowFade(this.currentGroup, 1);
      return;
    }
    // Dust-dissolve landmark switch + choreographed orbital settle (GPU uniforms)
    if (this.dissolvePhase === 1) {
      this.dissolveT += dt * 2.2;
      const cutY = Math.max(-0.5, 9 * (1 - this.dissolveT));
      WU.dy.value = cutY;
      setContactShadowFade(this.currentGroup, Math.max(0, 1 - Math.min(1, this.dissolveT)));
      this.dustPoints.visible = true;
      this.dustMat.uniforms.uColor.value.copy(this.scene.background as THREE.Color);
      this.dustMat.uniforms.uOpacity.value = Math.sin(Math.min(1, this.dissolveT) * Math.PI) * 0.9;
      this.dustMat.uniforms.uElapsed.value = this.elapsed;
      this.dustMat.uniforms.uCutY.value = cutY;
      this.dustMat.uniforms.uPointScale.value = Math.min(
        260,
        Math.max(100, window.innerHeight * 0.22)
      );
      if (this.dissolveT >= 1) {
        if (this.pendingIndex !== null) {
          this.showLandmarkImmediate(this.pendingIndex);
          this.pendingIndex = null;
          this.dissolvePhase = 2;
          this.dissolveT = 0;
          this.switchSettle = 1;
          WU.dy.value = -0.5;
          setContactShadowFade(this.currentGroup, 0);
        } else {
          this.dissolvePhase = 0;
          WU.dy.value = 100;
          this.dustPoints.visible = false;
        }
      }
    } else if (this.dissolvePhase === 2) {
      this.dissolveT += dt * 2.1;
      const progress = Math.min(1, this.dissolveT);
      const cutY = -0.5 + 9.5 * progress;
      WU.dy.value = cutY;
      setContactShadowFade(this.currentGroup, progress);
      this.dustPoints.visible = true;
      this.dustMat.uniforms.uColor.value.copy(this.scene.background as THREE.Color);
      this.dustMat.uniforms.uOpacity.value = Math.sin(progress * Math.PI) * 0.85;
      this.dustMat.uniforms.uElapsed.value = this.elapsed;
      this.dustMat.uniforms.uCutY.value = cutY;
      this.dustMat.uniforms.uPointScale.value = Math.min(
        260,
        Math.max(100, window.innerHeight * 0.22)
      );
      if (this.dissolveT >= 1) {
        this.dissolvePhase = 0;
        WU.dy.value = 100;
        setContactShadowFade(this.currentGroup, 1);
        this.dustPoints.visible = false;
      }
    }
  }

  private resetCutawayOffsets(): void {
    this.cutawayReady = false;
    this.cutawayAmount = 0;
    this.cutawayCap.visible = false;
    this.cutawayCapMat.uniforms.uAmount.value = 0;
    // Park the plane just beyond any diorama so a disabled cutaway clips nothing.
    this.cutawayPlane.constant = 1e4;
  }

  /**
   * Rebuild the section geometry for the newly shown landmark. Instead of
   * lifting upper meshes apart, we attach one reusable clipping plane to the
   * landmark's own materials (shared materials are tracked once for the whole
   * session) and size a procedural cut-face to the hero bounds. No new assets,
   * no per-frame allocation, and sky/horizon/markers keep their own materials.
   */
  private computeCutawayEntries(group: THREE.Group): void {
    this.cutawayReady = false;
    this.cutawayAmount = 0;
    this.cutawayCap.visible = false;
    this.cutawayCapMat.uniforms.uAmount.value = 0;
    const heroBox = this.computeDioramaBounds(group);
    if (heroBox.isEmpty()) return;

    heroBox.getSize(this.dropSizeTmp);
    heroBox.getCenter(this.dropCenterTmp);
    const sizeX = Math.max(1, this.dropSizeTmp.x);
    const sizeY = Math.max(0.8, this.dropSizeTmp.y);

    // Sweep from just in front of the hero to a little past its middle, so the
    // front half is removed and the sliced strata face is exposed.
    this.cutawayFrontZ = heroBox.max.z + Math.max(1, sizeX * 0.12);
    this.cutawaySectionZ = heroBox.min.z + this.dropSizeTmp.z * 0.52;
    this.cutawayPlane.constant = this.cutawayFrontZ;

    // Size and place the cut face. Scale-only changes reuse one PlaneGeometry.
    this.cutawayCap.scale.set(sizeX * 1.04, sizeY * 1.06, 1);
    this.cutawayCap.position.set(this.dropCenterTmp.x, this.dropCenterTmp.y, this.cutawaySectionZ);

    // Collect every material used by the hero group and clip it locally. Cached
    // materials persist across landmarks, so each is only ever tagged once.
    group.traverse((node) => {
      const anyNode = node as THREE.Object3D & {
        isMesh?: boolean;
        isPoints?: boolean;
        isLine?: boolean;
        material?: THREE.Material | THREE.Material[];
      };
      if (!anyNode.isMesh && !anyNode.isPoints && !anyNode.isLine) return;
      const mat = anyNode.material;
      if (!mat) return;
      const list = Array.isArray(mat) ? mat : [mat];
      for (let i = 0; i < list.length; i++) {
        const m = list[i];
        if (this.cutawayClippedMaterials.has(m)) continue;
        this.cutawayClippedMaterials.add(m);
        m.clippingPlanes = [this.cutawayPlane];
        m.needsUpdate = true;
      }
    });
    this.cutawayReady = true;
  }

  /** Drive the sweep plane + cut face from the single eased cutaway amount. */
  private applyCutawayAmount(amount: number): void {
    this.cutawayPlane.constant = THREE.MathUtils.lerp(
      this.cutawayFrontZ,
      this.cutawaySectionZ,
      amount
    );
    this.cutawayCap.position.z = this.cutawayPlane.constant;
    this.cutawayCapMat.uniforms.uAmount.value = amount;
    this.cutawayCap.visible =
      amount > 0.01 && this.heroRoot.visible && !this.globe.isOpen && !this.places.isOpen;
  }

  showLandmarkImmediate(index: number): void {
    // Restart the render loop if it was stopped by an earlier unhandled error.
    if (!this.paused && !this.disposed && !this.contextLost && this.rafId === 0) {
      this.lastTick = performance.now();
      this.scheduleNextFrame();
    }
    // The departing diorama returns to the LRU pool instead of being disposed,
    // so revisiting a landmark is a cache hit rather than a rebuild: no new
    // materials, no shader recompiles, no multi-hundred-millisecond swap frame.
    const prevIndex = this.currentGroupIndex;
    const prevGroup = this.currentGroup;
    const prevDynamic = this.currentDynamic;
    this.activeIndex = index;
    this.currentGroupIndex = index;
    this.lastSwitchAt = this.elapsed;
    this.resetCutawayOffsets();
    ambientAudio.setSpatialFocusBoost(0);
    if (prevGroup) {
      this.heroRoot.remove(prevGroup);
      this.recycleLandmark(prevIndex, prevGroup, prevDynamic);
    }
    if (this.outgoingGroup) {
      const out = this.outgoingGroup;
      this.heroRoot.remove(out);
      this.disposeTransientResources(out);
      this.outgoingGroup = null;
    }
    resetSceneDynamicLists(this.ringMat);
    const cached = this.landmarkCache.get(index);
    if (cached) {
      this.landmarkCache.delete(index);
      this.currentGroup = cached.group;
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
    // Fit-to-stand is finalised after the group's visibility/contact-shadow
    // state is settled (see below), just before it is mounted.
    this.currentDynamic = cached
      ? { glow: cached.glow.slice(), sway: cached.sway.slice(), wet: cached.wet.slice() }
      : {
          glow: glowMaterials.filter((m) => m !== this.ringMat),
          sway: swayItems.slice(),
          wet: wetMaterials.slice(),
        };
    // Re-anchor the fixed streetlamp pool to this landmark's fixtures. Because
    // the light count is constant, swapping between a lamp-heavy and a lamp-free
    // diorama cannot recompile a single material.
    this.streetLampTint.set(lampTintForBiome(LANDMARKS[index].biome));
    this.nightPalette = nightPaletteForBiome(LANDMARKS[index].biome);
    this.pollutionTintCol.set(this.nightPalette.pollution);
    this.paletteCounterCol.set(this.nightPalette.counter);
    const denseAnchors = collectStreetLampAnchors(this.currentGroup);
    const wanted = Math.min(this.streetLampPool.length, denseAnchors.length);
    // Spread the pool across the whole diorama instead of lighting only the
    // first lamp set a builder happened to add.
    this.streetLampAnchors = Array.from(
      { length: wanted },
      (_, i) => denseAnchors[Math.floor(((i + 0.5) * denseAnchors.length) / wanted)]
    );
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
    // A pilot plinth lights its own silhouette edge; every other site uses the
    // glow around the cut block.
    this.plinthRing.position.y = typeof customTrimY === 'number' ? customTrimY : 0;
    const birdPerches = collectBirdPerchPoints(this.currentGroup);
    this.daylightBirds.setSite(LANDMARKS[index].biome, birdPerches, true);
    this.updateDaylightBirds(0, true);
    this.updateFoliageWindSway(0, true);

    // Obstruction beacons for this skyline, drawn as one instanced mesh that the
    // beacon shader blinks on a shared clock with per-structure phase.
    if (this.beaconMesh) {
      this.heroRoot.remove(this.beaconMesh);
      (this.beaconMesh.material as THREE.Material).dispose();
      this.beaconMesh.dispose();
      this.beaconMesh = null;
    }
    this.beaconMesh = createBeaconMesh(collectBeacons(this.currentGroup));
    if (this.beaconMesh) this.heroRoot.add(this.beaconMesh);

    const lods: THREE.LOD[] = [];
    const animalLods: THREE.Object3D[] = [];
    this.currentGroup.traverse((obj) => {
      if (obj instanceof THREE.LOD) {
        lods.push(obj);
      }
      if (typeof obj.userData.updateAnimalLod === 'function') {
        animalLods.push(obj);
      }
    });
    this.activeLods = lods;
    this.activeAnimalLods = animalLods;
    this.hasAnimatedShadowScene = Boolean(this.currentGroup.userData.hasAnimatedShadowMeshes);
    this.hoveredMarkerIndex = -1;
    this.hoveredHero = false;
    this.lastLodCamPos.set(Infinity, Infinity, Infinity);
    this.lastShadowKeyPos.set(Infinity, Infinity, Infinity);
    this.lastGlowLit = -1;
    const lmMeta = LANDMARKS[index];
    const visual = getSiteVisualProfile(lmMeta.k, lmMeta.biome);
    this.activeSiteVisual = visual;
    const isInitialSwap = !this.currentGroup;

    setContactShadowFade(this.currentGroup, 1);
    ambientAudio.setSiteProfile(
      (this.currentGroup.userData.audioProfile as AmbientSiteProfile | undefined) ?? null
    );
    this.atmosphere.setSite({
      key: lmMeta.k,
      biome: lmMeta.biome,
    });
    this.windParticles.setBiome(lmMeta.biome, lmMeta.k);
    this.horizon.setBiome(lmMeta.biome);
    this.horizon.setSiteTint(visual.skyHorizonTint);
    this.weather.setSiteSkyTint(visual.skyTopTint, visual.skyHorizonTint, isInitialSwap);
    this.weather.setSiteLatitude(lmMeta.coords[0], isInitialSwap);
    // Re-tint the soft bounce fill, chromatic N8AO shadow ink, plinth trim & dual night point lights.
    setBounceLightBiome(
      this.bounceLight,
      (this.currentGroup.userData.biome as string | undefined) ?? lmMeta.biome
    );
    if (!this.isStudio()) {
      this.n8aoPass.configuration.color.set(visual.aoShadowColor);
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

    // Some builders reveal large geometry only once contact shadows are armed,
    // so the build-time fit is confirmed/corrected here with final visibility.
    this.fitGroupToPlinth(this.currentGroup);
    this.heroRoot.add(this.currentGroup);
    // Re-collect the calibration targets on every mount: cached groups come
    // back with their authored scales, so the user's factors re-apply cleanly.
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
    this.heroRoot.rotation.y = 0;
    this.heroRoot.scale.setScalar(1);
    this.computeCutawayEntries(this.currentGroup);
    if (this.cutawayActive) {
      this.cutawayAmount = this.motionScale === 0 ? 1 : 0;
      this.applyCutawayAmount(this.cutawayAmount);
    }
    this.switchSettle = 0;
    this.rebuildMarkers(index);
    this.dissolvePhase = 0;
    this.camGoal = null;
    this.targetGoalActive = false;
    this.hasCustomFocus = false;
    this.rackFocusBlend = 0;
    this.cursorStrengthTarget = 0;
    this.lastInteractAt = this.elapsed;
    WU.dy.value = 100;
    this.dustPoints.visible = false;
    // Reframes for the active theme (Studio keeps its fixed isometric shot).
    this.frameCurrentLandmark();
    if (!this.isSoftwareGl && !this.isStudio()) {
      const box = this.computeDioramaBounds(this.currentGroup);
      fitDioramaShadowBounds(this.keyLight, box);
    }
    this.updateLods(this.camera, true);
    if (!this.isSoftwareGl) {
      this.renderer.shadowMap.needsUpdate = true;
    }
  }

  transitionToLandmark(index: number): void {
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
    this.pendingIndex = index;
    this.dissolvePhase = 1;
    this.dissolveT = 0;
    this.lastSwitchAt = this.elapsed;
    const lm = LANDMARKS[index];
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
    if (setting === 'auto') {
      // The benchmark owns the tier; never clobber it with a device guess.
      if (!this.qualityBenchmark && !this.qualityTierResolved) this.startQualityBenchmark();
      return;
    }
    this.cancelQualityBenchmark();
    const idx: QualityIndex = setting === 'low' ? 2 : setting === 'balanced' ? 1 : 0;
    this.lastInteractAt = this.elapsed;
    this.setQualityIndex(idx);
  }

  private setShadowMapSize(size: number): void {
    if (this.keyLight.shadow.mapSize.x !== size) {
      this.keyLight.shadow.mapSize.set(size, size);
      this.keyLight.shadow.map?.dispose();
      this.keyLight.shadow.map = null;
    }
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
   * Adaptive auto exposure: measures the average luminance of the final beauty
   * buffer and nudges `toneMappingExposure` toward a mid-gray target. The
   * composer target is HalfFloatType, so pixels must be decoded as half floats
   * (reading them as bytes yields zeros and silently disables adaptation).
   * Four full-width rows sample both the bright sky and the darker miniature.
   */
  private updateAutoExposure(dt: number): void {
    if (this.isSoftwareGl || this.qualityIndex >= 2 || this.overdrawActive) return;
    if (!this.renderer.supportsReadback) {
      if (!this.renderer.supportsAsyncReadback || this.exposureReadPending) return;
      if (this.exposureReadCounter++ % 30 !== 0) return;
      this.exposureReadPending = true;
      const W = 64;
      const H = 8;
      if (!this.exposureSampleRT) {
        this.exposureSampleRT = new THREE.WebGLRenderTarget(W, H, {
          type: THREE.UnsignedByteType,
          colorSpace: THREE.SRGBColorSpace,
        });
      }
      const sample = this.exposureSampleRT;
      const prevTarget = this.renderer.getRenderTarget();
      try {
        this.renderer.setRenderTarget(sample);
        this.renderer.render(this.scene, this.camera);
      } finally {
        this.renderer.setRenderTarget(prevTarget);
      }
      void this.renderer
        .readRenderTargetPixelsAsync(sample, 0, 0, W, H)
        .then((data) => {
          this.exposureReadPending = false;
          const bytes = data as Uint8Array;
          let sum = 0;
          let n = 0;
          for (let i = 0; i < bytes.length; i += 4) {
            const r = bytes[i] / 255;
            const g = bytes[i + 1] / 255;
            const b = bytes[i + 2] / 255;
            if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
              sum += 0.2126 * r + 0.7152 * g + 0.0722 * b;
              n++;
            }
          }
          const avg = n ? sum / n : 0;
          if (!(avg > 0.02) || !Number.isFinite(avg)) return;
          const desired = this.autoExposureValue * (0.58 / avg);
          const k = 1 - Math.exp(-0.9);
          this.autoExposureValue += (desired - this.autoExposureValue) * k;
          const darkTheme = this.theme === 'dark';
          this.autoExposureValue = Math.min(
            darkTheme ? 1.28 : 1.9,
            Math.max(darkTheme ? 0.8 : 0.7, this.autoExposureValue)
          );
          this.renderer.toneMappingExposure = this.autoExposureValue;
        })
        .catch(() => {
          this.exposureReadPending = false;
        });
      return;
    }
    if (!this.composer) return;
    // A synchronous half-float readback stalls the WebGL pipeline on every
    // rendered frame. Sample one row every 12th frame instead and let three's
    // PBO path resolve it off the main thread; accumulate dt so the exposure
    // lerp still advances by the same total elapsed time.
    if (this.exposureReadPending || this.contextLost) return;
    this.exposureDtAccum += Math.max(dt, 0);
    if (this.exposureReadCounter++ % 12 !== 0) return;
    const rt = this.composer.readBuffer;
    const W = Math.floor(rt.width);
    const H = Math.floor(rt.height);
    if (W < 1 || H < 1) return;
    // One mid-height row through the miniature, trimmed to the central band.
    // Sampling edge-to-edge let a black night sky dominate the average, which
    // drove exposure up and bleached the pale stone and cream strata.
    const sampleX = Math.floor(W * 0.22);
    const sampleW = Math.max(1, Math.floor(W * 0.56));
    if (!this.exposureBuf || this.exposureBuf.length < sampleW * 4) {
      this.exposureBuf = new Uint16Array(sampleW * 4);
    }
    const buf = this.exposureBuf;
    const gl = this.renderer.getContext();
    if (!gl || gl.isContextLost()) return;
    const elapsed = this.exposureDtAccum;
    const rowY = Math.floor(H * 0.52);
    this.exposureDtAccum = 0;
    this.exposureReadPending = true;
    void (this.renderer.raw as THREE.WebGLRenderer)
      .readRenderTargetPixelsAsync(rt as THREE.WebGLRenderTarget, sampleX, rowY, sampleW, 1, buf)
      .then((data) => {
        this.exposureReadPending = false;
        if (this.disposed || this.contextLost || gl.isContextLost()) return;
        const pixels = data as Uint16Array;
        let sum = 0;
        let n = 0;
        for (let i = 0; i < sampleW; i++) {
          const r = THREE.DataUtils.fromHalfFloat(pixels[i * 4]);
          const g = THREE.DataUtils.fromHalfFloat(pixels[i * 4 + 1]);
          const b = THREE.DataUtils.fromHalfFloat(pixels[i * 4 + 2]);
          if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
            sum += 0.2126 * r + 0.7152 * g + 0.0722 * b;
            n++;
          }
        }
        const avg = n ? sum / n : 0;
        if (!(avg > 0.02) || !Number.isFinite(avg)) return;
        const k = 1 - Math.exp(-Math.max(elapsed, 0) * AUTO_EXPOSURE_ADAPT_RATE);
        const desired = this.autoExposureValue * (0.58 / avg);
        this.autoExposureValue += (desired - this.autoExposureValue) * k;
        // A black night sky drags the sampled average down and used to drive
        // this to 4x, blowing pale stone and cream strata to flat white (the
        // landmark "white, high-contrast" look). Keep the range moonlit
        // instead, and keep the dark theme visibly darker than daylight.
        const darkTheme = this.theme === 'dark';
        const ceiling = darkTheme ? 1.28 : 1.9;
        const floor = darkTheme ? 0.8 : 0.7;
        this.autoExposureValue = Math.min(ceiling, Math.max(floor, this.autoExposureValue));
        this.renderer.toneMappingExposure = this.autoExposureValue;
        this.miniaturePass.setExposure(this.autoExposureValue);
      })
      .catch(() => {
        this.exposureReadPending = false;
      });
  }

  /** Apply the per-theme + per-landmark miniature grade (DoF band, vignette, AO and exposure). */
  private applyPostGrade(): void {
    const g = this.activeSiteVisual.grade;
    if (this.theme === 'studio') {
      // Preserved verbatim from the original Studio preset.
      this.baseAperture = 0.7;
      this.miniaturePass.applyTuning({
        blur: 0.7,
        vignette: 0.03,
        aperture: 0.7,
        focusRange: 0.34,
        focusY: 0.5,
      });
      this.miniaturePass.setGrade({
        contrast: 1.0,
        saturation: 1.05,
        shadowLift: 0,
        shadowTint: [1, 1, 1],
        highlightTint: [1, 1, 1],
        clarity: 0.14,
        nightFactor: 0,
      });
      this.n8aoPass.configuration.color.set('#141820');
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
        contrast: g.contrast,
        saturation: g.saturation,
        shadowLift: 0.004,
        shadowTint: g.shadowTint,
        highlightTint: g.highlightTint,
        clarity: g.clarity,
      });
      this.n8aoPass.configuration.color.set(this.activeSiteVisual.aoShadowColor);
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
      this.n8aoPass.configuration.color.set(this.activeSiteVisual.aoShadowColor);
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
    this.n8aoPass.configuration.intensity = this.n8aoThemeIntensity();
    this.renderer.toneMappingExposure = this.themeExposure();
    this.miniaturePass.setExposure(this.renderer.toneMappingExposure);
    // Remember the authored split tone so the per-frame time-of-day shift can
    // start from it rather than accumulating on top of itself.
    this.gradeShadowBase.copy(this.miniaturePass.uniforms.uShadowTint.value as THREE.Vector3);
    this.gradeHighlightBase.copy(this.miniaturePass.uniforms.uHighlightTint.value as THREE.Vector3);
    this.lastGradeHour = -Infinity;
  }

  private updateDynamicAoState(): void {
    if (this.isSoftwareGl || this.qualityIndex !== 0) return;
    if (this.cinematic) {
      this.n8aoPass.enabled = true;
      this.renderPass.enabled = false;
      return;
    }
    const suspendAo =
      (this.isUserOrbiting || this.timeLapsePlaying) &&
      this.qualitySetting === 'auto' &&
      (window.devicePixelRatio || 1) > 1.5;
    this.n8aoPass.enabled = !suspendAo;
    this.renderPass.enabled = suspendAo;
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
    this.renderer.setPostFXQuality(idx);
    this.globe.setQuality(idx);
    this.appliedRenderScale = -1;
    this.applyRenderScale();
    // Regenerate normal maps at half resolution on low-end devices (tier 2).
    // The call is idempotent once textures are cached, so it's safe to repeat.
    configureTextureQuality(
      this.renderer.capabilities.getMaxAnisotropy(),
      !this.isSoftwareGl,
      /* halfResNormals */ idx >= 2
    );

    const highFx = !this.isSoftwareGl && idx === 0;
    const midFx = !this.isSoftwareGl && idx === 1;
    const postFx = highFx || midFx;
    const suspendAoForMotion =
      (this.isUserOrbiting || this.timeLapsePlaying) &&
      this.qualitySetting === 'auto' &&
      (window.devicePixelRatio || 1) > 1.5;
    this.n8aoPass.enabled = highFx && !suspendAoForMotion;
    this.renderPass.enabled = midFx || (highFx && suspendAoForMotion);
    this.bloomPass.enabled = postFx && this.studioWeight < 0.99;
    this.dofEnabled = postFx;
    this.miniaturePass.enabled = postFx && !this.resizeTransient;
    this.smaaPass.enabled = postFx;

    const shadowsOn = !this.isSoftwareGl && idx < 2;
    this.renderer.shadowMap.enabled = shadowsOn;
    if (shadowsOn) {
      this.setShadowMapSize(idx === 0 ? 2048 : 1024);
      this.renderer.shadowMap.needsUpdate = true;
    }

    if (this.cinematic && !this.isSoftwareGl) {
      // Best-effort WebGL stand-in for a native path tracer: crisp 4096 shadow
      // maps, full-res AO, warm cinema exposure.
      this.setShadowMapSize(4096);
      this.renderer.shadowMap.needsUpdate = true;
      this.renderer.toneMappingExposure = this.themeExposure();
      this.n8aoPass.configuration.halfRes = false;
      this.n8aoPass.configuration.aoRadius = 0.72;
      this.n8aoPass.configuration.intensity = this.n8aoThemeIntensity();
      this.n8aoPass.configuration.distanceFalloff = 1.25;
      this.n8aoPass.setQualityMode('High');
      this.n8aoPass.enabled = idx < 2;
    } else {
      this.renderer.toneMappingExposure = this.themeExposure();
      this.n8aoPass.configuration.halfRes = true;
      this.n8aoPass.configuration.aoRadius = 0.58;
      this.n8aoPass.configuration.intensity = this.n8aoThemeIntensity();
      this.n8aoPass.configuration.distanceFalloff = 1.05;
      this.n8aoPass.setQualityMode('Performance');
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
    // HiDPI already resolves fine detail; shading 4x CSS pixels (and higher
    // tiers above) is pure cost. The auto-quality monitor still fine-tunes
    // `renderScale` from here down to 0.75 when a device needs less.
    const base = [Math.min(devicePixelRatio || 1, 1.5), Math.min(devicePixelRatio || 1, 1.25), 1][
      this.qualityIndex
    ];
    const pr = Math.max(0.6, base * this.renderScale * (this.resizeTransient ? 0.7 : 1));
    if (Math.abs(this.appliedRenderScale - pr) < 0.001) return;
    this.appliedRenderScale = pr;
    this.renderer.setPixelRatio(pr);
    this.composer.setPixelRatio(pr);
    this.composer.setSize(window.innerWidth, window.innerHeight);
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

  private createProceduralSkyEnv(
    zenithHex: string,
    horizonHex: string,
    sunGlowHex: string,
    groundHex: string,
    sunPos: [number, number, number],
    sunStrength: number
  ): THREE.Texture {
    const tmpScene = new THREE.Scene();
    const domeGeo = new THREE.SphereGeometry(12, 24, 16);
    const sunDir = new THREE.Vector3(sunPos[0], sunPos[1], sunPos[2]).normalize();
    const domeMat = new THREE.ShaderMaterial({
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
        void main() {
          vec3 d = normalize(vDir);
          float up = d.y;
          vec3 col = up >= 0.0
            ? mix(uHorizon, uZenith, pow(clamp(up, 0.0, 1.0), 0.58))
            : mix(uHorizon, uGround, pow(clamp(-up, 0.0, 1.0), 0.5));
          float mu = max(0.0, dot(d, uSunDir));
          col += uSunGlow * (pow(mu, 18.0) * 1.15 + (mu * mu) * (mu * mu) * 0.24) * uSunStrength;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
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
      this.scene.environment = this.roomEnvTex;
      this.targetBloomThreshold = 1.15;
      this.targetBloomStrength = 0.14;
      if (immediate) {
        this.studioWeight = 1;
        this.bloomPass.threshold = this.targetBloomThreshold;
        this.bloomPass.strength = this.targetBloomStrength;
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
      this.targetRingEmissive = 0.04;
      this.targetBloomThreshold = 0.98;
      this.targetBloomStrength = 0.16;
    } else {
      this.targetRingCol.set(this.activeSiteVisual.plinthRingNight);
      this.targetRingEmissive = 0.16;
      this.targetBloomThreshold = 0.78;
      this.targetBloomStrength = 0.25;
    }

    if (immediate) {
      this.studioWeight = 0;
      this.ringMat.color.copy(this.targetRingCol);
      this.ringMat.emissive.copy(this.targetRingCol);
      this.ringMat.emissiveIntensity = this.targetRingEmissive;
      this.bloomPass.threshold = this.targetBloomThreshold;
      this.bloomPass.strength = this.targetBloomStrength;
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

  /**
   * Dev-only overdraw heatmap. Every surface is drawn as a translucent additive
   * white layer with depth testing off, so bright areas are where fragments are
   * shaded repeatedly. Post-processing is bypassed to keep the reading honest.
   */
  setOverdrawDebug(enabled: boolean): void {
    if (enabled && this.visualReviewMode !== 'none') return;
    if (this.overdrawActive === enabled) return;
    this.overdrawActive = enabled;
    if (enabled) {
      if (!this.overdrawMaterial) {
        this.overdrawMaterial = new THREE.MeshBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.16,
          blending: THREE.AdditiveBlending,
          depthTest: false,
          depthWrite: false,
          side: THREE.DoubleSide,
          fog: false,
          toneMapped: false,
        });
      }
      this.overdrawPrevBackground = this.scene.background;
      this.overdrawPrevShadows = this.renderer.shadowMap.enabled;
      this.scene.background = null;
      this.renderer.shadowMap.enabled = false;
      this.scene.overrideMaterial = this.overdrawMaterial;
    } else {
      this.scene.background = this.overdrawPrevBackground;
      this.renderer.shadowMap.enabled = this.overdrawPrevShadows;
      this.scene.overrideMaterial = null;
    }
    this.lastInteractAt = this.elapsed;
  }

  /**
   * Switch the live hero scene into a temporary visual-review state. These
   * modes are intentionally engine-only: they support reproducible internal
   * QA without adding technical controls to the visitor experience.
   */
  setVisualReviewMode(mode: VisualReviewMode): void {
    if (mode === this.visualReviewMode) return;
    if (this.overdrawActive) this.setOverdrawDebug(false);

    const savedReviewState =
      this.visualReviewMode === 'none'
        ? null
        : {
            theme: this.visualReviewReturnTheme,
            background: this.visualReviewReturnBackground,
            fog: this.visualReviewReturnFog,
            override: this.visualReviewReturnOverride,
            shadows: this.visualReviewReturnShadows,
            cameraPosition: this.visualReviewCameraPosition,
            cameraTarget: this.visualReviewCameraTarget,
            cameraFov: this.visualReviewCameraFov,
            cameraNear: this.visualReviewCameraNear,
            cameraFar: this.visualReviewCameraFar,
            autoRotate: this.visualReviewAutoRotate,
            controlsEnabled: this.visualReviewControlsEnabled,
            damping: this.visualReviewDamping,
            dampingFactor: this.visualReviewDampingFactor,
            minDistance: this.visualReviewMinDistance,
            maxDistance: this.visualReviewMaxDistance,
            minPolarAngle: this.visualReviewMinPolarAngle,
            maxPolarAngle: this.visualReviewMaxPolarAngle,
            minAzimuthAngle: this.visualReviewMinAzimuthAngle,
            maxAzimuthAngle: this.visualReviewMaxAzimuthAngle,
            rotateSpeed: this.visualReviewRotateSpeed,
            zoomSpeed: this.visualReviewZoomSpeed,
          };
    if (this.visualReviewMode !== 'none') {
      if (this.visualReviewMode !== 'neutral') {
        this.scene.background =
          this.visualReviewPrevBackground instanceof THREE.Color
            ? this.visualReviewPrevBackground.clone()
            : this.visualReviewPrevBackground;
        this.scene.fog = this.visualReviewPrevFog?.clone() ?? null;
        this.scene.overrideMaterial = this.visualReviewPrevOverride;
        this.renderer.shadowMap.enabled = this.visualReviewPrevShadows;
      }
      for (const [mesh, material] of this.visualReviewPrevMaterials) {
        mesh.material = material;
        delete mesh.userData.citylitReviewOriginal;
      }
      this.visualReviewPrevMaterials = [];
      for (const [object, visible] of this.visualReviewPrevVisibility) object.visible = visible;
      this.visualReviewPrevVisibility = [];
      if (this.visualReviewMode === 'neutral' && this.visualReviewReturnTheme) {
        this.setTheme(this.visualReviewReturnTheme, true);
      }
      this.scene.background =
        savedReviewState?.background instanceof THREE.Color
          ? savedReviewState.background.clone()
          : (savedReviewState?.background ?? this.scene.background);
      this.scene.fog = savedReviewState?.fog?.clone() ?? null;
      this.scene.overrideMaterial = savedReviewState?.override ?? null;
      this.renderer.shadowMap.enabled =
        savedReviewState?.shadows ?? this.renderer.shadowMap.enabled;
      if (this.visualReviewCameraPosition && this.visualReviewCameraTarget) {
        this.camera.position.copy(this.visualReviewCameraPosition);
        this.controls.target.copy(this.visualReviewCameraTarget);
        if (this.visualReviewCameraFov !== null) this.camera.fov = this.visualReviewCameraFov;
        if (this.visualReviewCameraNear !== null) this.camera.near = this.visualReviewCameraNear;
        if (this.visualReviewCameraFar !== null) this.camera.far = this.visualReviewCameraFar;
        this.camera.updateProjectionMatrix();
        this.controls.autoRotate = this.visualReviewAutoRotate ?? this.controls.autoRotate;
        this.controls.enabled = this.visualReviewControlsEnabled ?? this.controls.enabled;
        this.controls.enableDamping = this.visualReviewDamping ?? this.controls.enableDamping;
        this.controls.dampingFactor = this.visualReviewDampingFactor ?? this.controls.dampingFactor;
        this.controls.minDistance = this.visualReviewMinDistance ?? this.controls.minDistance;
        this.controls.maxDistance = this.visualReviewMaxDistance ?? this.controls.maxDistance;
        this.controls.minPolarAngle = this.visualReviewMinPolarAngle ?? this.controls.minPolarAngle;
        this.controls.maxPolarAngle = this.visualReviewMaxPolarAngle ?? this.controls.maxPolarAngle;
        this.controls.minAzimuthAngle =
          this.visualReviewMinAzimuthAngle ?? this.controls.minAzimuthAngle;
        this.controls.maxAzimuthAngle =
          this.visualReviewMaxAzimuthAngle ?? this.controls.maxAzimuthAngle;
        this.controls.rotateSpeed = this.visualReviewRotateSpeed ?? this.controls.rotateSpeed;
        this.controls.zoomSpeed = this.visualReviewZoomSpeed ?? this.controls.zoomSpeed;
        this.controls.update();
      }
      this.visualReviewCameraPosition = null;
      this.visualReviewCameraTarget = null;
      this.visualReviewCameraFov = null;
      this.visualReviewCameraNear = null;
      this.visualReviewCameraFar = null;
      this.visualReviewAutoRotate = null;
      this.visualReviewControlsEnabled = null;
      this.visualReviewDamping = null;
      this.visualReviewDampingFactor = null;
      this.visualReviewMinDistance = null;
      this.visualReviewMaxDistance = null;
      this.visualReviewMinPolarAngle = null;
      this.visualReviewMaxPolarAngle = null;
      this.visualReviewMinAzimuthAngle = null;
      this.visualReviewMaxAzimuthAngle = null;
      this.visualReviewRotateSpeed = null;
      this.visualReviewZoomSpeed = null;
      this.visualReviewMode = 'none';
    }
    if (mode === 'none') return;

    this.visualReviewReturnTheme = savedReviewState?.theme ?? this.theme;
    this.visualReviewReturnBackground =
      savedReviewState?.background ??
      (this.scene.background instanceof THREE.Color
        ? this.scene.background.clone()
        : this.scene.background);
    this.visualReviewReturnFog = savedReviewState?.fog ?? this.scene.fog?.clone() ?? null;
    this.visualReviewReturnOverride = savedReviewState?.override ?? this.scene.overrideMaterial;
    this.visualReviewReturnShadows = savedReviewState?.shadows ?? this.renderer.shadowMap.enabled;
    this.visualReviewCameraPosition =
      savedReviewState?.cameraPosition ?? this.camera.position.clone();
    this.visualReviewCameraTarget = savedReviewState?.cameraTarget ?? this.controls.target.clone();
    this.visualReviewCameraFov = savedReviewState?.cameraFov ?? this.camera.fov;
    this.visualReviewCameraNear = savedReviewState?.cameraNear ?? this.camera.near;
    this.visualReviewCameraFar = savedReviewState?.cameraFar ?? this.camera.far;
    this.visualReviewAutoRotate = savedReviewState?.autoRotate ?? this.controls.autoRotate;
    this.visualReviewControlsEnabled = savedReviewState?.controlsEnabled ?? this.controls.enabled;
    this.visualReviewDamping = savedReviewState?.damping ?? this.controls.enableDamping;
    this.visualReviewDampingFactor = savedReviewState?.dampingFactor ?? this.controls.dampingFactor;
    this.visualReviewMinDistance = savedReviewState?.minDistance ?? this.controls.minDistance;
    this.visualReviewMaxDistance = savedReviewState?.maxDistance ?? this.controls.maxDistance;
    this.visualReviewMinPolarAngle = savedReviewState?.minPolarAngle ?? this.controls.minPolarAngle;
    this.visualReviewMaxPolarAngle = savedReviewState?.maxPolarAngle ?? this.controls.maxPolarAngle;
    this.visualReviewMinAzimuthAngle =
      savedReviewState?.minAzimuthAngle ?? this.controls.minAzimuthAngle;
    this.visualReviewMaxAzimuthAngle =
      savedReviewState?.maxAzimuthAngle ?? this.controls.maxAzimuthAngle;
    this.visualReviewRotateSpeed = savedReviewState?.rotateSpeed ?? this.controls.rotateSpeed;
    this.visualReviewZoomSpeed = savedReviewState?.zoomSpeed ?? this.controls.zoomSpeed;
    // A pending preset spring would otherwise keep moving the camera during
    // captures and make sequential review states drift from one another.
    this.camGoal = null;
    this.camGoalT = 1;
    this.camSpringV = 0;
    this.camGoalOrbital = false;
    this.targetGoalActive = false;
    this.visualReviewMode = mode;
    this.lastInteractAt = this.elapsed;
    if (mode === 'neutral') {
      this.setTheme('studio', true);
      this.camera.fov = this.visualReviewCameraFov;
      this.camera.updateProjectionMatrix();
    }

    this.visualReviewPrevVisibility = this.scene.children.map((child) => [child, child.visible]);
    for (const child of this.heroRoot.children) {
      this.visualReviewPrevVisibility.push([child, child.visible]);
    }
    for (const child of this.scene.children) {
      if (
        child !== this.heroRoot &&
        child !== this.studioShadow &&
        !(child as THREE.Light).isLight
      ) {
        child.visible = false;
      }
    }
    for (const child of this.heroRoot.children) {
      if (child !== this.currentGroup) child.visible = false;
    }
    if (mode === 'neutral') return;

    this.visualReviewPrevBackground =
      this.scene.background instanceof THREE.Color
        ? this.scene.background.clone()
        : this.scene.background;
    this.visualReviewPrevFog = this.scene.fog?.clone() ?? null;
    this.visualReviewPrevOverride = this.scene.overrideMaterial;
    this.visualReviewPrevShadows = this.renderer.shadowMap.enabled;
    this.scene.background = this.visualReviewBackground.clone();
    this.scene.fog = null;
    this.renderer.shadowMap.enabled = false;
    this.controls.autoRotate = false;
    this.controls.enableDamping = false;

    const reviewMaterial =
      mode === 'silhouette'
        ? (this.silhouetteReviewMaterial ??= new THREE.MeshBasicMaterial({
            color: '#141820',
            side: THREE.DoubleSide,
            toneMapped: false,
          }))
        : mode === 'normals'
          ? (this.normalReviewMaterial ??= new THREE.MeshNormalMaterial({
              side: THREE.DoubleSide,
              toneMapped: false,
            }))
          : (this.wireframeReviewMaterial ??= new THREE.MeshBasicMaterial({
              color: '#333333',
              wireframe: true,
              side: THREE.DoubleSide,
              toneMapped: false,
            }));

    // Replace only the active landmark's mesh materials. Scene.overrideMaterial
    // is inconsistent for node-converted WebGPU materials and can leave the
    // model in its dark live grade. Keep the authored stand out of the form test.
    this.currentGroup?.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh || !mesh.material) return;
      this.visualReviewPrevMaterials.push([mesh, mesh.material]);
      if (mesh.userData.standGeometry) {
        this.visualReviewPrevVisibility.push([mesh, mesh.visible]);
        mesh.visible = false;
      } else {
        mesh.userData.citylitReviewOriginal = true;
        mesh.material = reviewMaterial;
      }
    });

    // Frame actual landmark geometry (not its oversized stand), using a sane
    // clip range even when the previous theme was Studio's distant narrow lens.
    const bounds = this.currentGroup
      ? this.computeDioramaBounds(this.currentGroup, false, true)
      : new THREE.Box3();
    if (!bounds.isEmpty()) {
      const size = bounds.getSize(this.fitSizeTmp);
      const center = bounds.getCenter(this.fitCenterTmp);
      const radius = Math.max(size.length() * 0.5, 0.1);
      const direction = this.camera.position.clone().sub(this.controls.target);
      if (direction.lengthSq() < 1e-6) direction.set(11.5, 5, 13);
      direction.normalize();
      this.camera.fov =
        this.visualReviewCameraFov && this.visualReviewCameraFov > 14
          ? this.visualReviewCameraFov
          : 42;
      const vFov = THREE.MathUtils.degToRad(this.camera.fov);
      const hFov = 2 * Math.atan(Math.tan(vFov / 2) * this.camera.aspect);
      const distance = Math.max(radius / Math.tan(vFov / 2), radius / Math.tan(hFov / 2)) * 1.18;
      this.camera.near = 0.1;
      this.camera.far = Math.max(200, distance + radius * 4);
      this.camera.position.copy(center).addScaledVector(direction, distance);
      this.controls.target.copy(center);
      this.camera.updateProjectionMatrix();
      this.controls.update();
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
    this.cutawayCap.visible = false;
    // Park the streetlamps and vehicle lights; the hero frame loop pauses in globe mode.
    this.syncStreetLamps(0, true);
    this.animateVehicleNightLights(0, true);
    this.daylightBirds.setHidden(true);
    this.plinthGroup.visible = false;
    this.markerGroup.visible = false;
    this.dustPoints.visible = false;
    this.weather.setHidden(true);
    this.windParticles.setHidden(true);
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
    this.globe.close();
    this.weather.setSkyCloudsEnabled(true);
    this.heroRoot.visible = true;
    if (this.cutawayActive) this.applyCutawayAmount(this.cutawayAmount);
    this.updatePlinthVisibility();
    this.markerGroup.visible = true;
    this.weather.setHidden(false);
    this.windParticles.setHidden(false);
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
    this.cutawayCap.visible = false;
    // Park the streetlamps and vehicle lights; the hero frame loop pauses in Places mode.
    this.syncStreetLamps(0, true);
    this.animateVehicleNightLights(0, true);
    this.daylightBirds.setHidden(true);
    this.plinthGroup.visible = false;
    this.markerGroup.visible = false;
    this.dustPoints.visible = false;
    this.weather.setHidden(false);
    this.weather.groundShadow.visible = false;
    this.weather.clouds.visible = false;
    this.weather.rainLines.visible = false;
    this.weather.stormCurtain.visible = false;
    this.windParticles.setHidden(true);
    this.horizon.setHidden(true);
    this.atmosphere.setHidden(true);
    ambientAudio.setSpatialActive(true);
    this.controls.enabled = false;
    this.controls.autoRotate = false;
    this.places.open(visited, province, activeLandmarkIndex ?? this.activeIndex);
    const info = this.places.getSelectedInfo();
    this.lastPlaceSliceIndex = info.sliceIndex;
    const lm = LANDMARKS[info.landmarkIndex];
    ambientAudio.setSiteProfile(
      (this.currentGroup?.userData.audioProfile as AmbientSiteProfile | undefined) ?? null
    );
    if (lm) this.atmosphere.setSite({ key: lm.k, biome: lm.biome });
    ambientAudio.playSfx('open');
    if (!this.isSoftwareGl) {
      this.renderer.shadowMap.needsUpdate = true;
    }
    return info;
  }

  /** Show an on-demand OSM coordinate slice in the Places stage. */
  openOsmPlace(data: OsmPlaceData): PlacesSelectionInfo {
    this.openPlaces(new Set(), 'All');
    const info = this.places.addOsmSlice(data);
    this.lastPlaceSliceIndex = info.sliceIndex;
    return info;
  }

  closePlaces(): void {
    this.places.close();
    this.weather.setSkyCloudsEnabled(true);
    this.weather.rainLines.position.set(0, 0, 0);
    this.weather.rainLines.visible = this.weather.current.rain > 0.03;
    this.weather.stormCurtain.position.set(0, 14, 0);
    this.weather.stormCurtain.scale.setScalar(1);
    this.weather.stormCurtain.visible = true;
    this.weather.clouds.visible = true;
    this.weather.groundShadow.visible = true;
    this.atmosphere.root.position.set(0, 0, 0);
    this.heroRoot.visible = true;
    if (this.cutawayActive) this.applyCutawayAmount(this.cutawayAmount);
    this.updatePlinthVisibility();
    this.markerGroup.visible = true;
    this.weather.setHidden(false);
    this.windParticles.setHidden(false);
    this.horizon.setHidden(false);
    this.atmosphere.setHidden(false);
    this.daylightBirds.setHidden(false);
    this.updateDaylightBirds(0, true);
    const lm = LANDMARKS[this.activeIndex];
    this.atmosphere.setSite({ key: lm.k, biome: lm.biome });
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
    } else {
      // 'detail' macro close-up
      this.camTargetPos.set(anchor.x + 5.8, anchor.y + 2.4, anchor.z + 6.4);
      this.hasCustomFocus = true;
    }
    this.camStart.copy(this.camera.position);
    this.camGoal = this.camTargetPos;
    this.seedCameraSpring();
    this.targetGoalActive = true;
    ambientAudio.setSpatialFocusBoost(preset === 'detail' ? 0.8 : 0);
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
    if (!this.isSoftwareGl) fitDioramaShadowBounds(this.keyLight, box);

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
  frameCurrentLandmark(): void {
    if (this.globe.isOpen || this.places.isOpen) return;
    this.lastInteractAt = this.elapsed;
    if (this.isStudio()) {
      this.frameStudioLandmark();
    } else {
      this.fitHeroCamera();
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
  private fitHeroCamera(): void {
    const group = this.currentGroup;
    if (!group || this.globe.isOpen || this.places.isOpen || this.isStudio()) return;
    this.computeResponsiveFraming();
    const box = this.computeDioramaBounds(group);
    if (box.isEmpty()) return;
    if (!this.isSoftwareGl) fitDioramaShadowBounds(this.keyLight, box);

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

    this.controls.target.copy(this.heroFitCenter);
    this.camera.position.copy(this.heroFitCenter).addScaledVector(this.heroFitDirection, distance);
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
    this.miniaturePass.setFocus(this.camera.position.distanceTo(this.heroFitCenter));
    this.camGoal = null;
    this.targetGoalActive = false;
    this.hasCustomFocus = false;
    this.controls.update();
  }

  /**
   * Non-blocking progressive thumbnail generator rendering into a small offscreen
   * render target across idle slices so initial boot never freezes the UI.
   */
  generateThumbnailsAsync(
    onBatch: (batch: Record<number, string>) => void,
    onDone?: () => void
  ): () => void {
    if (
      this.isSoftwareGl ||
      (!this.renderer.supportsReadback && !this.renderer.supportsAsyncReadback)
    ) {
      onDone?.();
      return () => {};
    }
    const useAsyncReadback = !this.renderer.supportsReadback;
    const W = 210;
    const H = 140;
    const thumbCam = new THREE.PerspectiveCamera(36, W / H, 0.5, 60);
    thumbCam.position.set(10.5, 5.8, 11.8);
    thumbCam.lookAt(0, 1.4, 0);

    const rt = new THREE.WebGLRenderTarget(W, H, {
      type: THREE.UnsignedByteType,
      colorSpace: THREE.SRGBColorSpace,
    });
    const pixels = new Uint8Array(W * H * 4);
    const scratchCanvas = document.createElement('canvas');
    scratchCanvas.width = W;
    scratchCanvas.height = H;
    const scratchCtx = scratchCanvas.getContext('2d');
    const imgData = scratchCtx ? scratchCtx.createImageData(W, H) : null;

    let cancelled = false;
    let cursor = 0;
    let handle = 0;
    let usingIdle = false;
    let readbackPending = false;
    let targetDisposed = false;

    const disposeTarget = () => {
      if (targetDisposed || readbackPending) return;
      targetDisposed = true;
      rt.dispose();
    };

    const cleanup = () => {
      if (cancelled) return;
      cancelled = true;
      if (handle) {
        if (usingIdle && typeof window.cancelIdleCallback === 'function') {
          window.cancelIdleCallback(handle);
        } else {
          window.clearTimeout(handle);
        }
      }
      disposeTarget();
    };

    const schedule = (fn: () => void) => {
      if (cancelled || this.disposed) return;
      if (typeof window.requestIdleCallback === 'function') {
        usingIdle = true;
        handle = window.requestIdleCallback(fn, { timeout: 120 });
      } else {
        usingIdle = false;
        handle = window.setTimeout(fn, 24);
      }
    };

    const step = async () => {
      if (cancelled || this.disposed) {
        cleanup();
        return;
      }
      if (this.contextLost || this.dissolvePhase > 0) {
        schedule(step);
        return;
      }

      const prevBg = (this.scene.background as THREE.Color).clone();
      const prevFog = this.scene.fog;
      const prevShowPlinth = this.plinthGroup.visible;
      const prevShowMarkers = this.markerGroup.visible;
      const prevShowHero = this.heroRoot.visible;
      const prevWeatherVisible = this.weather.root.visible;
      const prevWindVisible = this.windParticles.points.visible;
      const prevHorizonVisible = this.horizon.root.visible;
      const prevAtmosphereVisible = this.atmosphere.root.visible;
      const prevBirdsVisible = this.daylightBirds.flockGroup.visible;
      const prevGlobeVisible = this.globe.group.visible;
      const prevPlacesVisible = this.places.group.visible;
      const prevDissolveY = WU.dy.value;

      const savedGroup = this.currentGroup;
      if (savedGroup) this.heroRoot.remove(savedGroup);

      this.scene.fog = null;
      this.weather.setHidden(true);
      this.windParticles.setHidden(true);
      this.horizon.setHidden(true);
      this.atmosphere.setHidden(true);
      this.daylightBirds.flockGroup.visible = false;
      this.plinthGroup.visible = true;
      this.markerGroup.visible = false;
      this.heroRoot.visible = true;
      this.globe.group.visible = false;
      this.places.group.visible = false;
      WU.dy.value = 100;
      (this.scene.background as THREE.Color).set(
        this.theme === 'studio' ? '#f7f7f4' : this.theme === 'daylight' ? '#a8d8ec' : '#141721'
      );

      const batch: Record<number, string> = {};
      const batchEnd = Math.min(LANDMARKS.length, cursor + (useAsyncReadback ? 1 : 2));
      const prevTarget = this.renderer.getRenderTarget();
      let captureGroup: THREE.Group | null = null;
      let readback: Promise<ArrayBufferView> | null = null;
      let readbackIndex = cursor;

      try {
        this.renderer.setRenderTarget(rt);
        for (; cursor < batchEnd; cursor++) {
          const grp = this.buildLandmarkGroup(cursor);
          captureGroup = grp;
          this.forceLodLevel0(grp);
          this.heroRoot.add(grp);
          this.renderer.render(this.scene, thumbCam);
          if (useAsyncReadback) {
            // Queue the copy while the thumbnail is rendered, but do not yield
            // with the live scene or renderer target in thumbnail state.
            readbackIndex = cursor;
            readback = this.renderer.readRenderTargetPixelsAsync(rt, 0, 0, W, H);
            readbackPending = true;
            this.heroRoot.remove(grp);
            break;
          }

          this.renderer.readRenderTargetPixels(rt, 0, 0, W, H, pixels);
          if (scratchCtx && imgData) {
            const dst = imgData.data;
            for (let row = 0; row < H; row++) {
              const srcOff = (H - 1 - row) * W * 4;
              const dstOff = row * W * 4;
              dst.set(pixels.subarray(srcOff, srcOff + W * 4), dstOff);
            }
            scratchCtx.putImageData(imgData, 0, 0);
            batch[cursor] = scratchCanvas.toDataURL('image/webp', 0.72);
          }
          this.heroRoot.remove(grp);
          this.disposeTransientResources(grp);
          captureGroup = null;
        }
      } finally {
        this.renderer.setRenderTarget(prevTarget);
        if (savedGroup) this.heroRoot.add(savedGroup);
        this.scene.fog = prevFog;
        (this.scene.background as THREE.Color).copy(prevBg);
        this.plinthGroup.visible = prevShowPlinth;
        this.markerGroup.visible = prevShowMarkers;
        this.heroRoot.visible = prevShowHero;
        this.weather.setHidden(!prevWeatherVisible);
        this.windParticles.setHidden(!prevWindVisible);
        this.horizon.setHidden(!prevHorizonVisible);
        this.atmosphere.setHidden(!prevAtmosphereVisible);
        this.daylightBirds.flockGroup.visible = prevBirdsVisible;
        this.globe.group.visible = prevGlobeVisible;
        this.places.group.visible = prevPlacesVisible;
        WU.dy.value = prevDissolveY;
        if (!readbackPending && captureGroup) {
          this.heroRoot.remove(captureGroup);
          this.disposeTransientResources(captureGroup);
          captureGroup = null;
        }
      }

      if (readback) {
        try {
          const pixelData = (await readback) as Uint8Array;
          if (!cancelled && !this.disposed && scratchCtx && imgData) {
            const dst = imgData.data;
            for (let row = 0; row < H; row++) {
              const srcOff = (H - 1 - row) * W * 4;
              const dstOff = row * W * 4;
              dst.set(pixelData.subarray(srcOff, srcOff + W * 4), dstOff);
            }
            scratchCtx.putImageData(imgData, 0, 0);
            batch[readbackIndex] = scratchCanvas.toDataURL('image/webp', 0.72);
          }
        } catch {
          // A failed readback only drops this optional thumbnail.
        } finally {
          cursor = readbackIndex + 1;
          readbackPending = false;
          if (captureGroup) {
            this.heroRoot.remove(captureGroup);
            this.disposeTransientResources(captureGroup);
            captureGroup = null;
          }
          if (cancelled) disposeTarget();
        }
      }

      if (cancelled || this.disposed) return;
      if (Object.keys(batch).length > 0) {
        onBatch(batch);
      }

      if (cursor < LANDMARKS.length) {
        schedule(step);
      } else {
        cleanup();
        onDone?.();
      }
    };

    schedule(step);
    return cleanup;
  }

  generateThumbnails(): Record<number, string> {
    if (!this.renderer.supportsReadback) return {};
    const out: Record<number, string> = {};
    const thumbCam = new THREE.PerspectiveCamera(36, 1.5, 0.5, 60);
    thumbCam.position.set(10.5, 5.8, 11.8);
    thumbCam.lookAt(0, 1.4, 0);

    const prevBg = (this.scene.background as THREE.Color).clone();
    const prevFog = this.scene.fog;
    const prevQualityIndex = this.qualityIndex;
    const prevShowPlinth = this.plinthGroup.visible;
    const prevShowMarkers = this.markerGroup.visible;
    const prevShowHero = this.heroRoot.visible;
    const prevWeatherVisible = this.weather.root.visible;
    const prevWindVisible = this.windParticles.points.visible;
    const prevHorizonVisible = this.horizon.root.visible;
    const prevAtmosphereVisible = this.atmosphere.root.visible;
    const prevBirdsVisible = this.daylightBirds.flockGroup.visible;

    this.scene.fog = null;
    this.weather.setHidden(true);
    this.windParticles.setHidden(true);
    this.horizon.setHidden(true);
    this.atmosphere.setHidden(true);
    this.daylightBirds.flockGroup.visible = false;
    this.plinthGroup.visible = true;
    this.markerGroup.visible = false;
    this.heroRoot.visible = true;
    (this.scene.background as THREE.Color).set(
      this.theme === 'studio' ? '#f7f7f4' : this.theme === 'daylight' ? '#a8d8ec' : '#141721'
    );

    if (!this.isSoftwareGl && prevQualityIndex !== 0) {
      this.setQualityIndex(0);
    }
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(210, 140, false);
    if (!this.isSoftwareGl) {
      this.composer.setPixelRatio(1);
      this.composer.setSize(210, 140);
      this.renderPass.camera = thumbCam;
      this.n8aoPass.camera = thumbCam;
      this.syncMiniatureDepth(thumbCam, new THREE.Vector3(0, 1.4, 0));
    }

    const savedGroup = this.currentGroup;
    if (savedGroup) this.heroRoot.remove(savedGroup);

    LANDMARKS.forEach((_, idx) => {
      const grp = this.buildLandmarkGroup(idx);
      this.forceLodLevel0(grp);
      this.heroRoot.add(grp);
      if (this.isSoftwareGl) {
        this.renderer.render(this.scene, thumbCam);
      } else {
        this.renderer.shadowMap.needsUpdate = true;
        this.composer.render();
      }
      out[idx] = this.renderer.domElement.toDataURL('image/webp', 0.72);
      this.heroRoot.remove(grp);
      this.disposeTransientResources(grp);
    });

    if (savedGroup) this.heroRoot.add(savedGroup);

    this.renderPass.camera = this.camera;
    this.n8aoPass.camera = this.camera;
    this.setQualityIndex(prevQualityIndex);
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.scene.fog = prevFog;
    (this.scene.background as THREE.Color).copy(prevBg);
    this.plinthGroup.visible = prevShowPlinth;
    this.markerGroup.visible = prevShowMarkers;
    this.heroRoot.visible = prevShowHero;
    this.weather.setHidden(!prevWeatherVisible);
    this.windParticles.setHidden(!prevWindVisible);
    this.horizon.setHidden(!prevHorizonVisible);
    this.atmosphere.setHidden(!prevAtmosphereVisible);
    this.daylightBirds.flockGroup.visible = prevBirdsVisible;
    this.showLandmarkImmediate(this.activeIndex);
    return out;
  }

  captureGalleryShots(index: number): MediaItem[] {
    if (!this.renderer.supportsReadback) return [];
    const lm = LANDMARKS[index];
    const shots: Array<{ pos: [number, number, number]; label: string }> = [
      { pos: [11.5, 6.2, 13], label: '3D view' },
      { pos: [-12, 8.5, 8], label: '3D oblique' },
      { pos: [0, 15, 3], label: '3D aerial' },
      { pos: [12, 2.2, -5], label: '3D low angle' },
    ];
    const savedPos = this.camera.position.clone();
    const savedTarget = this.controls.target.clone();
    const savedMarkers = this.markerGroup.visible;
    const savedDir = this.directionGroup.visible;
    const prevQualityIndex = this.qualityIndex;
    this.markerGroup.visible = false;
    this.directionGroup.visible = false;
    if (!this.isSoftwareGl) {
      if (prevQualityIndex !== 0) this.setQualityIndex(0);
      this.setShadowMapSize(4096);
    }

    const results: MediaItem[] = shots.map((sh) => {
      this.camera.position.set(sh.pos[0], sh.pos[1], sh.pos[2]);
      this.camera.lookAt(0, 1.5, 0);
      if (!this.isSoftwareGl) this.renderer.shadowMap.needsUpdate = true;
      this.renderCurrentPass();
      const url = this.renderer.domElement.toDataURL('image/jpeg', 0.86);
      return {
        v: false,
        src: url,
        full: url,
        cap: lm.f,
        t: lm.f,
        cr: `${lm.k} · ${sh.label}`,
        lic: 'Interactive 3D render',
        rend: true,
      };
    });

    if (!this.isSoftwareGl) {
      this.setShadowMapSize(prevQualityIndex === 0 ? 2048 : 1024);
    }
    if (prevQualityIndex !== this.qualityIndex) {
      this.setQualityIndex(prevQualityIndex);
    }
    this.markerGroup.visible = savedMarkers;
    this.directionGroup.visible = savedDir;
    this.camera.position.copy(savedPos);
    this.controls.target.copy(savedTarget);
    return results;
  }

  capturePostcard(index: number, weatherText: string, opts?: { noteText?: string }): string {
    if (!this.renderer.supportsReadback) return '';
    const lm = LANDMARKS[index];
    const wasMarkersVisible = this.markerGroup.visible;
    const wasDirVisible = this.directionGroup.visible;
    const prevQualityIndex = this.qualityIndex;
    this.markerGroup.visible = false;
    this.directionGroup.visible = false;
    if (!this.isSoftwareGl) {
      if (prevQualityIndex !== 0) this.setQualityIndex(0);
      this.setShadowMapSize(4096);
      this.renderer.shadowMap.needsUpdate = true;
    }
    this.renderCurrentPass();
    if (!this.isSoftwareGl) {
      this.setShadowMapSize(prevQualityIndex === 0 ? 2048 : 1024);
    }
    if (prevQualityIndex !== this.qualityIndex) {
      this.setQualityIndex(prevQualityIndex);
    }
    this.markerGroup.visible = wasMarkersVisible;
    this.directionGroup.visible = wasDirVisible;

    const srcCanvas = this.renderer.domElement;
    const out = document.createElement('canvas');
    out.width = 1080;
    out.height = 1350;
    const ctx = out.getContext('2d');
    if (!ctx) return '';

    ctx.fillStyle = this.theme === 'daylight' ? '#a8d8ec' : '#0e0f13';
    ctx.fillRect(0, 0, 1080, 1350);

    const aspect = srcCanvas.width / srcCanvas.height;
    const targetW = 1080;
    const targetH = targetW / aspect;
    const drawY = (1350 - targetH) / 2;
    ctx.drawImage(srcCanvas, 0, drawY, targetW, targetH);

    const grad = ctx.createLinearGradient(0, 820, 0, 1350);
    grad.addColorStop(0, 'rgba(14,15,19,0)');
    grad.addColorStop(0.58, 'rgba(14,15,19,0.82)');
    grad.addColorStop(1, 'rgba(14,15,19,0.97)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 820, 1080, 530);

    ctx.fillStyle = this.theme === 'daylight' ? '#1c2330' : '#e8b04a';
    ctx.font = 'italic 600 28px Georgia, serif';
    ctx.fillText('cıtylit', 68, 86);

    const noteClean = opts?.noteText?.trim();
    const baseShiftY = noteClean ? -48 : 0;

    ctx.fillStyle = '#e8b04a';
    ctx.font = '600 22px system-ui, sans-serif';
    ctx.fillText(lm.c.toUpperCase(), 68, 1140 + baseShiftY);

    ctx.fillStyle = '#f3efe6';
    ctx.font = 'italic 400 72px Georgia, serif';
    ctx.fillText(lm.k, 68, 1222 + baseShiftY);

    ctx.fillStyle = '#a9a69e';
    ctx.font = '500 24px system-ui, sans-serif';
    ctx.fillText(weatherText, 68, 1278 + baseShiftY);

    if (noteClean) {
      ctx.fillStyle = '#7de3bc';
      ctx.font = 'italic 400 26px Georgia, serif';
      const clipped = noteClean.length > 84 ? `${noteClean.slice(0, 81)}…` : noteClean;
      ctx.fillText(`“${clipped}”`, 68, 1296);
    }

    return out.toDataURL('image/png');
  }

  /** Reapply diagnostic visibility after animated scene controllers have run. */
  private isolateVisualReviewScene(): void {
    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.copy(this.visualReviewBackground);
    } else {
      this.scene.background = this.visualReviewBackground.clone();
    }
    this.scene.fog = null;
    for (const child of this.scene.children) {
      child.visible = child === this.heroRoot || (child as THREE.Light).isLight === true;
    }
    this.studioShadow.visible = false;
    for (const child of this.heroRoot.children) {
      child.visible = child === this.currentGroup;
    }
  }

  private syncMiniatureDepth(camera: THREE.PerspectiveCamera, target: THREE.Vector3): void {
    const dist = camera.position.distanceTo(target);
    const wideFocus = this.places.isOpen || this.isStudio();
    const aperture = wideFocus ? 0.7 : this.baseAperture + this.rackFocusBlend * 0.28;
    this.renderer.setPostFXFocus(dist);
    this.renderer.setPostFXAperture(aperture);
    if (wideFocus) {
      this.miniaturePass.setFocus(dist);
    } else {
      const baseRange = THREE.MathUtils.clamp(dist * 0.24, 0.8, 3.4);
      const macroRange = THREE.MathUtils.clamp(dist * 0.14, 0.55, 1.8);
      const depthRange = THREE.MathUtils.lerp(baseRange, macroRange, this.rackFocusBlend);
      this.miniaturePass.setFocus(dist, depthRange, aperture);
    }
    this.miniaturePass.setExposure(this.renderer.toneMappingExposure);
    const depth = this.n8aoPass.enabled
      ? this.n8aoPass.beautyRenderTarget.depthTexture
      : this.composer.readBuffer.depthTexture;
    this.miniaturePass.setDepth(depth ?? null, camera.near, camera.far);
  }

  private renderCurrentPass(): void {
    if (this.visualReviewMode !== 'none') {
      if (this.visualReviewMode !== 'neutral') {
        this.isolateVisualReviewScene();
      }
      this.renderer.setRenderTarget(null);
      this.renderer.render(this.scene, this.camera, false);
      return;
    }
    if (this.overdrawActive) {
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
      this.rendererBackend === 'webgl' && !this.isSoftwareGl && this.qualityIndex < 2;
    if (this.renderer.isWebGPU && !this.globe.isOpen) {
      const cam = this.places.isOpen ? this.places.camera : this.camera;
      const target = this.places.isOpen ? this.places.controls.target : this.controls.target;
      this.syncMiniatureDepth(cam, target);
    }

    if (this.globe.isOpen) {
      this.renderer.render(this.globe.group, this.globe.camera);
    } else if (this.places.isOpen) {
      this.renderPass.camera = this.places.camera;
      this.n8aoPass.camera = this.places.camera;
      if (useComposer) {
        this.syncMiniatureDepth(this.places.camera, this.places.controls.target);
        this.composer.render();
      } else {
        this.renderer.render(this.scene, this.places.camera, this.renderer.isWebGPU);
      }
    } else {
      this.renderPass.camera = this.camera;
      this.n8aoPass.camera = this.camera;
      if (useComposer) {
        this.syncMiniatureDepth(this.camera, this.controls.target);
        this.composer.render();
      } else {
        this.renderer.render(this.scene, this.camera, this.renderer.isWebGPU);
      }
    }
  }

  private bindEvents(canvas: HTMLCanvasElement): void {
    const onResize = () => {
      this.lastInteractAt = this.elapsed;
      const w = window.innerWidth;
      const h = window.innerHeight;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.globe.setAspect(w / h);
      this.places.setAspect(w / h);
      this.renderer.setSize(w, h);
      this.composer.setSize(w, h);
      this.computeResponsiveFraming();
      this.applyLensShift();
      this.frameCurrentLandmark();
      // The viewport is in motion: render cheap until it settles.
      this.resizeSettleUntil = performance.now() + 320;
      this.setResizeTransient(true);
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
        this.hoverHits.length = 0;
        this.hoverRaycaster.intersectObject(this.currentGroup, true, this.hoverHits);
        this.hoveredHero = this.hoverHits.length > 0;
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
        raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);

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
    } else if (!this.disposed && !this.contextLost) {
      this.lastTick = performance.now();
      this.scheduleNextFrame();
    }
  }

  /** Pre-compile common custom shader variants to avoid landmark switch stutters. */
  prewarmShaders(): void {
    if (this.warmupDone || this.disposed || this.isSoftwareGl) return;
    this.warmupDone = true;

    const geo = new THREE.BoxGeometry(0.1, 0.1, 0.1);
    const warmupGroup = new THREE.Group();
    warmupGroup.position.set(0, -50, 0);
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
    const mats = [
      MWater('#1a7598', 0.1, 0.25),
      MCascade('#d9f4ff', 0.88),
      G('#ffe1a0', 0.85),
      Mc('#4f9146'),
      treeWarmMat,
      grassWarmMat,
    ];
    for (let i = 0; i < mats.length; i++) {
      warmupGroup.add(new THREE.Mesh(geo, mats[i]));
    }
    this.scene.add(warmupGroup);

    const finish = () => {
      this.scene.remove(warmupGroup);
      geo.dispose();
      treeWarmMat.dispose();
      grassWarmMat.dispose();
    };
    // The materials from builders/primitives are cached and shared, so they are
    // deliberately not disposed here. compileAsync uses
    // KHR_parallel_shader_compile where available, keeping shader compilation
    // off the boot's critical path; fall back to the synchronous path on
    // drivers that don't expose it.
    if (typeof this.renderer.compileAsync === 'function') {
      void this.renderer.compileAsync(warmupGroup, this.camera, this.scene).then(finish, () => {
        try {
          this.renderer.compile(warmupGroup, this.camera, this.scene);
        } catch {
          // Ignore warmup failures on constrained drivers
        }
        finish();
      });
    } else {
      try {
        this.renderer.compile(warmupGroup, this.camera, this.scene);
      } catch {
        // Ignore warmup failures on constrained drivers
      }
      finish();
    }
  }

  private scheduleNextFrame(): void {
    if (this.disposed || this.paused) return;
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
      batterySoftIdle: this.isSoftwareGl && quiet,
      quietIdle: quiet,
    });
  }

  private readonly frame = (now: number): void => {
    if (this.disposed || this.contextLost || this.paused) return;
    try {
      const rawFrameMs = now - this.lastTick;
      const dt = Math.max(0, Math.min(0.05, rawFrameMs / 1000));
      this.lastTick = Math.max(this.lastTick, now);
      this.elapsed += dt;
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

      // One dissolve driver for every camera mode: a landmark switch armed while
      // another stage is open still completes instead of stranding the cut plane.
      this.stepSwitchDissolve(dt);
      // Prop-family calibration eases in every stage so a slider drag is never
      // stranded when the user switches between hero, globe and places.
      this.updatePropScaleCalibration(dt);

      // Window schedule advances in every camera mode: Places and Globe share the
      // same facade materials, so a frozen schedule would show the hero's hour.
      updateWindowLights(
        this.weather.current.timeOfDay,
        dt * this.motionScale,
        this.weather.current.cover
      );
      // Sky glow tracks real occupancy: the more rooms are lit, the harder the city
      // pushes sodium into the air, so it swells at 20:00 and dies back by 03:00.
      const occupancyPollution =
        windowLitFraction() * THREE.MathUtils.smoothstep(this.weather.current.night, 0.1, 0.75);
      WU.pollution.value +=
        (occupancyPollution - WU.pollution.value) *
        (this.motionScale === 0 ? 1 : Math.min(1, dt * 1.5));

      // Auto quality monitor: drop a tier when clearly off target, then fine-tune
      // resolution so the 60fps budget is met without losing shadows or post FX.
      if (this.qualitySetting === 'auto' && !this.isSoftwareGl && !this.qualityBenchmark) {
        this.autoScaleTimer += dt;
        this.autoScaleAcc += dt;
        this.autoScaleSamples++;
        if (this.autoScaleTimer >= 1 && this.autoScaleSamples >= 8) {
          const avgMs = (this.autoScaleAcc / this.autoScaleSamples) * 1000;
          if (avgMs > 22 && this.qualityIndex === 0) {
            this.setQualityIndex(1);
          } else if (avgMs > 18.5 && this.renderScale > renderScaleFloor(devicePixelRatio || 1)) {
            this.renderScale = Math.max(
              renderScaleFloor(devicePixelRatio || 1),
              this.renderScale - 0.1
            );
            this.applyRenderScale();
          } else if (avgMs < 13.5 && this.renderScale < 1) {
            this.renderScale = Math.min(1, this.renderScale + 0.05);
            this.applyRenderScale();
          }
          this.autoScaleTimer = 0;
          this.autoScaleAcc = 0;
          this.autoScaleSamples = 0;
        }
      }

      if (this.globe.isOpen) {
        this.globe.update(
          dt,
          this.elapsed,
          this.motionScale,
          this.keyLight,
          this.weather.current.night
        );
        // Auto-rotation and fly-to moves the globe camera; only a settled view
        // drops to the shared 30 fps idle cadence.
        const globeCamMoving =
          this.globe.camera.position.distanceToSquared(this.prevGlobeCamPos) > 1e-6;
        this.prevGlobeCamPos.copy(this.globe.camera.position);
        const throttleMs = this.stageThrottle(globeCamMoving || this.globe.isTransitioning());
        if (throttleMs === 0 || now - this.lastRenderAt >= throttleMs) {
          this.renderer.render(this.globe.group, this.globe.camera);
          this.lastRenderAt = now;
          this.updateAutoExposure(dt);
        }
      } else if (this.places.isOpen) {
        this.weather.update(dt, this.elapsed, {
          qualityIndex: this.qualityIndex,
          motionScale: this.motionScale,
          lowDetail: this.isSoftwareGl,
          keyLight: this.keyLight,
          fillLight: this.fillLight,
          hemiLight: this.hemiLight,
          scene: this.scene,
          renderer: this.renderer,
          camera: this.camera,
          onThunder: this.onThunder,
        });
        updateRimLight(
          this.rimLight,
          this.weather.current.night,
          WU.sun.value,
          WU.sunHor.value,
          dt,
          this.motionScale,
          0
        );
        this.updateFoliageWindSway(dt);
        this.weather.clouds.visible = false;
        this.weather.groundShadow.visible = false;
        this.weather.rainLines.visible = false;
        this.weather.stormCurtain.visible = false;
        const placesEnvLerp = this.motionScale === 0 ? 1 : 1 - Math.exp(-dt * 2.8);
        if (this.isStudio()) {
          this.scene.environmentIntensity +=
            (0.55 - this.scene.environmentIntensity) * placesEnvLerp;
        } else {
          const envCeiling = this.usingSkyHdr ? 0.22 : 0.48;
          const envFloor = this.usingSkyHdr ? 0.07 : 0.16;
          const targetPlacesEnv =
            envFloor +
            (envCeiling - envFloor) *
              (1 - this.weather.current.night) *
              (1 - this.weather.current.cover * 0.35);
          this.scene.environmentIntensity +=
            (targetPlacesEnv - this.scene.environmentIntensity) * placesEnvLerp;
        }
        updateWetSurfaces(
          Math.max(this.weather.current.rain, this.places.getWeatherMode() === 'rain' ? 0.85 : 0)
        );

        this.places.update(
          dt,
          this.elapsed,
          this.motionScale,
          this.keyLight,
          this.scene.fog,
          this.weather.current,
          this.renderer.getPixelRatio()
        );

        const sel = this.places.getSelectedInfo();
        const sliceChanged = sel.sliceIndex !== this.lastPlaceSliceIndex;
        if (sliceChanged) {
          this.lastPlaceSliceIndex = sel.sliceIndex;
        }
        // Explorer slices have no landmark index; keep the ambient bed of the
        // current diorama so the Places stage never crashes on a missing entry.
        const lm = LANDMARKS[sel.landmarkIndex] ?? LANDMARKS[this.activeIndex] ?? LANDMARKS[0];
        this.places.camera.updateMatrixWorld();
        audioRight.setFromMatrixColumn(this.places.camera.matrixWorld, 0).normalize();
        audioForward.setFromMatrixColumn(this.places.camera.matrixWorld, 2).normalize().negate();
        ambientAudio.setCameraYaw(
          Math.atan2(
            this.places.camera.position.x - this.places.controls.target.x,
            this.places.camera.position.z - this.places.controls.target.z
          )
        );
        setSpatialListener(this.places.camera, audioRight, audioForward);
        ambientAudio.update(
          dt,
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

        // Orbit, pan, a fly-to or a slice change keeps Places at full rate; a
        // settled cutaway joins the same idle cadence as the hero stage.
        const placesCamMoving =
          this.places.camera.position.distanceToSquared(this.prevPlacesCamPos) > 1e-6 ||
          this.places.controls.target.distanceToSquared(this.prevPlacesTarget) > 1e-6;
        this.prevPlacesCamPos.copy(this.places.camera.position);
        this.prevPlacesTarget.copy(this.places.controls.target);
        const throttleMs = this.stageThrottle(
          placesCamMoving || sliceChanged || this.places.isTransitioning()
        );
        if (throttleMs === 0 || now - this.lastRenderAt >= throttleMs) {
          if (
            !this.isSoftwareGl &&
            this.qualityIndex < 2 &&
            (sliceChanged || this.places.isTransitioning() || (this.shadowFrameCounter++ & 1) === 0)
          ) {
            this.renderer.shadowMap.needsUpdate = true;
          }
          this.renderCurrentPass();
          this.lastRenderAt = now;
          this.updateAutoExposure(dt);
        }
      } else {
        // Sample drag velocity before the preset overwrites the camera position.
        this.trackOrbitVelocity(dt);

        // Camera fly preset, compass heading sweep & fact-pin focus interpolation.
        // Critically damped spring (analytic step, no allocations): x'' + 2w x'
        // + w^2 x = 0 with x = progress - 1. Seeded velocity carries a flick or
        // an in-flight interruption straight into the new preset.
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

        // Advanced once per frame above, in every camera mode.

        // Smooth choreographed switch settle + card drag swipe parallax
        const paraLerp = this.motionScale === 0 ? 1 : Math.min(1, dt * 10);
        this.cardParallaxCurrent += (this.cardParallaxTarget - this.cardParallaxCurrent) * paraLerp;
        if (this.switchSettle > 0.001) {
          this.switchSettle = Math.max(0, this.switchSettle - dt * 2.1);
        }
        const settleEase = this.motionScale > 0 ? this.switchSettle * this.switchSettle : 0;
        this.heroRoot.rotation.y = this.cardParallaxCurrent + this.switchDir * 0.06 * settleEase;
        this.heroRoot.scale.setScalar(1 - 0.025 * settleEase);

        // Warm upcoming & previous landmarks in the LRU pool between transitions
        if (
          !this.isSoftwareGl &&
          this.dissolvePhase === 0 &&
          this.elapsed - this.lastSwitchAt > 2.5
        ) {
          this.prewarmNextLandmark();
        }

        // Publish the shared creature environment once per frame: fields read it
        // for season/time/weather gating and coarse distance LOD.
        publishCreatureEnvironment(
          this.weather.current.timeOfDay,
          this.weather.current.night,
          this.weather.current.rain,
          this.weather.current.wind,
          this.weather.current.storm,
          getSeasonMonth() ?? 1,
          this.motionScale,
          this.qualityIndex,
          this.isSoftwareGl,
          this.camera.position.distanceTo(this.heroRoot.position)
        );

        // Landmark tick + sway + glowing windows
        const tickFn = this.currentGroup?.userData.tick as
          | ((t: number, dt: number) => void)
          | undefined;
        if (tickFn) {
          tickFn(this.elapsed * this.motionScale, dt * this.motionScale);
        }
        this.dioramaPhysics.step(dt * this.motionScale);
        for (let i = 0; i < this.activeAnimalLods.length; i++) {
          const target = this.activeAnimalLods[i];
          const setLod = target.userData.updateAnimalLod as (distance: number) => void;
          target.getWorldPosition(this.tmpAnimalLodPos);
          setLod(this.camera.position.distanceTo(this.tmpAnimalLodPos));
        }
        const litStrength = WU.lit.value;
        // Detect nighttime hours and toggle window & streetlight emissive materials
        // across all landmark models, then animate night-mode vehicle light sources,
        // coastal tides, and daylight bird flocks.
        this.updateNighttimeEmissives(dt);
        this.animateVehicleNightLights(dt);
        this.updateCoastalTide(dt);
        this.updateDaylightBirds(dt);
        this.updateAnimalAudio(dt);

        // Fact pin & private User Pin sprite pulse + float + pop-in + hover boost
        this.markerSprites.forEach((sp, i) => {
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
                const nextPop = Math.max(0, pop - dt * 2.2);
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
        });

        // Next-landmark soft directional trail & ground pulse (GPU vertex animation)
        const dirGoal = this.directionActive && !this.globe.isOpen && !this.places.isOpen ? 1 : 0;
        const dirRate = this.motionScale === 0 ? Math.min(1, dt * 10) : Math.min(1, dt * 5.5);
        this.directionStrength += (dirGoal - this.directionStrength) * dirRate;
        if (this.directionStrength > 0.005) {
          this.directionGroup.visible = true;
          const yawDiff = Math.atan2(
            Math.sin(this.directionTargetYaw - this.directionCurrentYaw),
            Math.cos(this.directionTargetYaw - this.directionCurrentYaw)
          );
          this.directionCurrentYaw += yawDiff * Math.min(1, dt * 7);
          this.directionGroup.rotation.y = this.directionCurrentYaw;

          const dayWarmth = this.theme === 'daylight' || this.isStudio() ? 0.88 : 1.0;
          this.directionPointsMat.uniforms.uAnimTime.value =
            this.elapsed * (this.motionScale > 0 ? 0.52 : 0);
          this.directionPointsMat.uniforms.uDayWarmth.value = dayWarmth;
          this.directionPointsMat.uniforms.uOpacity.value = 0.92 * this.directionStrength;
          this.directionPointsMat.uniforms.uPointScale.value = Math.min(
            260,
            Math.max(100, window.innerHeight * 0.22)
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

        // Architectural cutaway: sweep a section plane through the diorama so the
        // existing strata/rock reads as a sliced cross-section (damped smoothly).
        const cutawayGoal = this.cutawayActive && this.dissolvePhase === 0 ? 1 : 0;
        const cutawayPrev = this.cutawayAmount;
        if (Math.abs(cutawayGoal - this.cutawayAmount) > 0.0005 && this.cutawayReady) {
          this.cutawayAmount =
            this.motionScale === 0
              ? cutawayGoal
              : THREE.MathUtils.damp(this.cutawayAmount, cutawayGoal, 7, dt);
          this.applyCutawayAmount(this.cutawayAmount);
          if (!this.isSoftwareGl && Math.abs(this.cutawayAmount - cutawayPrev) > 0.01) {
            this.renderer.shadowMap.needsUpdate = true;
          }
        }

        // Weather simulation
        this.weather.update(dt, this.elapsed, {
          qualityIndex: this.qualityIndex,
          motionScale: this.motionScale,
          lowDetail: this.isSoftwareGl,
          keyLight: this.keyLight,
          fillLight: this.fillLight,
          hemiLight: this.hemiLight,
          scene: this.scene,
          renderer: this.renderer,
          camera: this.camera,
          onThunder: this.onThunder,
        });
        this.updateFoliageWindSway(dt);
        const hoverLerp = this.motionScale === 0 ? 1 : Math.min(1, dt * 7);
        this.hoverRimBoost += ((this.hoveredHero ? 1 : 0) - this.hoverRimBoost) * hoverLerp;
        this.rackFocusBlend +=
          ((this.hasCustomFocus ? 1 : 0) - this.rackFocusBlend) * Math.min(1, dt * 5);
        const nightVal = this.weather.current.night;
        const visual = this.activeSiteVisual;
        updateShadowMood(
          this.keyLight,
          nightVal,
          WU.sunHor.value,
          this.studioWeight,
          dt,
          this.motionScale
        );
        updateRimLight(
          this.rimLight,
          nightVal,
          WU.sun.value,
          WU.sunHor.value,
          dt,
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
          dt,
          this.motionScale
        );

        // Sky-blue fill: peaks at solar noon (low horizon ramp), fades with cloud
        // cover and vanishes at night. Only affects upward-facing surfaces.
        {
          const skyFillGoal = Math.max(
            0,
            (1 - WU.sunHor.value * 1.4) * // dims at golden hour
              (1 - this.weather.current.cover * 0.7) * // dims under cloud
              (1 - nightVal) * // off at night
              (1 - this.studioWeight) *
              0.18 // off in studio
          );
          const sfLerp = this.motionScale === 0 ? 1 : Math.min(1, dt * 2.0);
          this.skyFillLight.intensity += (skyFillGoal - this.skyFillLight.intensity) * sfLerp;
        }

        // Pooled dual non-shadowing night point lights anchored to each landmark's focal architecture
        const nightGlowMix =
          !this.isStudio() && nightVal > 0.15
            ? THREE.MathUtils.smoothstep(nightVal, 0.15, 0.8) *
              (0.45 + litStrength * 0.55) *
              (1 - this.studioWeight)
            : 0;
        const ptLerp = this.motionScale === 0 ? 1 : Math.min(1, dt * 3.5);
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

        // Moonlight: only lifts the scene when the disc is actually up and visible.
        const moonOpacity = (this.weather.moonDisc.material as THREE.MeshBasicMaterial).opacity;
        const moonGoal = moonOpacity * nightVal * 0.5 * (1 - this.studioWeight);
        this.moonLight.intensity += (moonGoal - this.moonLight.intensity) * ptLerp;
        if (this.weather.moonDisc.position.lengthSq() > 0.001) {
          this.moonLight.position
            .copy(this.weather.moonDisc.position)
            .normalize()
            .multiplyScalar(26);
          this.moonLight.target.position.set(0, 0.8, 0);
        }

        // Dynamic night readability lift in MiniaturePass so shaded landmark colors stay luminous at night
        const targetPostNight = this.isStudio()
          ? 0
          : Math.min(1, Math.max(0, (1 - WU.sun.value) * visual.grade.nightLift * 3.2));
        if (Math.abs(targetPostNight - this.lastPostNightFactor) > 0.01) {
          this.lastPostNightFactor = targetPostNight;
          this.miniaturePass.setGrade({ nightFactor: targetPostNight });
        }

        const themeLerp = this.motionScale === 0 ? 1 : 1 - Math.exp(-dt * 4.5);
        const envLerp = this.motionScale === 0 ? 1 : 1 - Math.exp(-dt * 2.8);
        this.studioWeight += ((this.isStudio() ? 1 : 0) - this.studioWeight) * themeLerp;
        if (!this.isSoftwareGl && this.qualityIndex < 2) {
          this.bloomPass.enabled = this.studioWeight < 0.99;
        }
        this.ringMat.color.lerp(this.targetRingCol, themeLerp);
        this.ringMat.emissive.lerp(this.targetRingCol, themeLerp);
        this.ringMat.emissiveIntensity +=
          (this.targetRingEmissive + this.hoverRimBoost * 0.18 - this.ringMat.emissiveIntensity) *
          themeLerp;
        const nightBloomMix = THREE.MathUtils.smoothstep(nightVal, 0.15, 0.8);
        const horVal = WU.sunHor.value;

        // Screen-space sun glow: High tier, dawn/dusk only. Reuses the beauty
        // buffer inside MiniaturePass, so no extra program or draw call.
        if (
          !this.isSoftwareGl &&
          this.qualityIndex === 0 &&
          GOD_RAYS_ENABLED &&
          this.studioWeight < 0.5
        ) {
          const disc = this.weather.sunDisc;
          this.sunScreenTmp.copy(disc.position).project(this.camera);
          const onScreen =
            disc.visible &&
            this.sunScreenTmp.z < 1 &&
            Math.abs(this.sunScreenTmp.x) < 1.2 &&
            Math.abs(this.sunScreenTmp.y) < 1.2;
          const glow = onScreen ? (disc.material as THREE.MeshBasicMaterial).opacity : 0;
          this.miniaturePass.setSunGlow(
            this.sunScreenTmp.x * 0.5 + 0.5,
            this.sunScreenTmp.y * 0.5 + 0.5,
            glow,
            GOD_RAY_STRENGTH * horVal * (1 - nightVal)
          );
        } else {
          this.miniaturePass.setSunGlow(0.5, 0.85, 0, 0);
        }

        // Analytical time-of-day grade on top of the authored per-site split tone:
        // warm highlights / cool shadows at dusk, teal-leaning night, neutral noon.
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

        // Emitter-gated bloom: the daylight threshold sits above pale sunlit masonry
        // so only true light sources bloom by day; at night it drops back to let lit
        // windows and lamps glow as before.
        const bloomGoalThreshold = this.isStudio()
          ? 1.15
          : THREE.MathUtils.lerp(1.22, 0.8, nightBloomMix) - horVal * 0.06;
        const bloomGoalStrength = this.isStudio()
          ? 0.14
          : THREE.MathUtils.lerp(0.16, 0.26, nightBloomMix) + horVal * 0.04;
        this.bloomPass.threshold += (bloomGoalThreshold - this.bloomPass.threshold) * themeLerp;
        this.bloomPass.strength += (bloomGoalStrength - this.bloomPass.strength) * themeLerp;

        // Dynamic day / golden-hour / night IBL regime switch (zero per-frame PMREM cost)
        const desiredSkyProbe =
          nightVal > 0.55 ? this.nightEnvTex : horVal > 0.35 ? this.goldenEnvTex : this.dayEnvTex;
        this.envTex = desiredSkyProbe;
        const desiredEnv = this.studioWeight > 0.5 ? this.roomEnvTex : desiredSkyProbe;
        if (this.scene.environment !== desiredEnv) {
          this.scene.environment = desiredEnv;
        }

        const envCeiling = this.usingSkyHdr && desiredSkyProbe === this.dayEnvTex ? 0.36 : 0.62;
        const envFloor =
          desiredSkyProbe === this.nightEnvTex ? 0.34 : this.usingSkyHdr ? 0.18 : 0.3;
        const rainSpecularBoost = 1 + this.weather.current.rain * 0.28;
        const skyEnvIntensity =
          (envFloor +
            (envCeiling - envFloor) *
              (1 - this.weather.current.night * 0.85) *
              (1 - this.weather.current.cover * 0.32)) *
          rainSpecularBoost;
        const targetEnvIntensity = skyEnvIntensity + (0.55 - skyEnvIntensity) * this.studioWeight;
        this.scene.environmentIntensity +=
          (targetEnvIntensity - this.scene.environmentIntensity) * envLerp;
        updateWetSurfaces(this.weather.current.rain);

        // Localized atmosphere shell: ridge fog, heat shimmer, valley mist, sea and spray mist
        const fog = this.scene.fog;
        const fogColor =
          fog instanceof THREE.FogExp2 ? fog.color : (this.scene.background as THREE.Color);
        this.atmosphere.update(dt, this.elapsed, {
          qualityIndex: this.qualityIndex,
          motionScale: this.motionScale,
          night: this.weather.current.night,
          rain: this.weather.current.rain,
          fog: this.weather.current.fog,
          cover: this.weather.current.cover,
          wind: this.weather.current.wind,
          fogColor,
          studioWeight: this.studioWeight,
        });

        // Wind-driven leaves & grass wisps + distant biome horizon relief
        this.windParticles.update(dt, this.elapsed, {
          qualityIndex: this.qualityIndex,
          motionScale: this.motionScale,
          wind: this.weather.current.wind,
          rain: this.weather.current.rain,
          fog: this.weather.current.fog,
          storm: this.weather.current.storm,
          cover: this.weather.current.cover,
          night: this.weather.current.night,
          season: WU.season.value,
          windDir: WU.windDir.value,
        });
        if (this.studioWeight >= 0.96) {
          this.windParticles.points.visible = false;
        }
        this.horizon.update(dt, this.motionScale, {
          fogColor,
          skyColor: this.weather.skyTopColor,
          sunGlow: this.weather.sunGlowColor,
          pollutionTint: this.pollutionTintCol,
          hor: WU.sunHor.value,
          night: this.weather.current.night,
          rain: this.weather.current.rain,
          studioWeight: this.studioWeight,
        });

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
        this.controls.update();
        this.updateLods(this.camera);

        // Update ambient audio synthesizer and position the listener in the diorama
        const lm = LANDMARKS[this.activeIndex] ?? LANDMARKS[0];
        this.camera.updateMatrixWorld();
        audioRight.setFromMatrixColumn(this.camera.matrixWorld, 0).normalize();
        audioForward.setFromMatrixColumn(this.camera.matrixWorld, 2).normalize().negate();
        ambientAudio.setCameraYaw(
          Math.atan2(
            this.camera.position.x - this.controls.target.x,
            this.camera.position.z - this.controls.target.z
          )
        );
        setSpatialListener(this.camera, audioRight, audioForward);
        ambientAudio.update(
          dt,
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

        // Adaptive idle frame pacing, now shared with the Places and Globe
        // stages. Never throttle while orbiting, dissolving, flying, time-lapsing
        // or within the settle window; simulation still advances every rAF.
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

        if (throttleMs === 0 || now - this.lastRenderAt >= throttleMs) {
          const shadowStride = this.isUserOrbiting ? 3 : 2;
          const keyMoved = this.keyLight.position.distanceToSquared(this.lastShadowKeyPos) > 0.002;
          const animateShadows =
            this.hasAnimatedShadowScene &&
            this.motionScale > 0 &&
            this.shadowFrameCounter++ % shadowStride === 0;
          if (
            !this.isSoftwareGl &&
            this.qualityIndex < 2 &&
            (this.dissolvePhase > 0 || keyMoved || animateShadows)
          ) {
            this.renderer.shadowMap.needsUpdate = true;
            this.lastShadowKeyPos.copy(this.keyLight.position);
          }
          const benchmarkStart = this.qualityBenchmark ? performance.now() : 0;
          this.renderer.startGpuTiming();
          this.renderCurrentPass();
          this.renderer.endGpuTiming();
          if (this.qualityBenchmark) {
            this.sampleQualityBenchmark(
              rawFrameMs,
              performance.now() - benchmarkStart,
              this.renderer.takeGpuMs()
            );
          }
          this.lastRenderAt = now;
          this.updateAutoExposure(dt);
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
      if (this.dissolvePhase !== 0) {
        this.dissolvePhase = 0;
        this.dissolveT = 0;
        this.pendingIndex = null;
        WU.dy.value = 100;
        this.dustPoints.visible = false;
        if (this.currentGroup) setContactShadowFade(this.currentGroup, 1);
      }
      this.afterDraw(() => this.scheduleNextFrame());
    }
  };

  dispose(): void {
    this.setVisualReviewMode('none');
    this.disposed = true;
    if (this.overdrawActive) this.setOverdrawDebug(false);
    this.overdrawMaterial?.dispose();
    this.silhouetteReviewMaterial?.dispose();
    this.debugBoundsLayer?.dispose();
    this.debugBoundsLayer = null;
    this.normalReviewMaterial?.dispose();
    this.wireframeReviewMaterial?.dispose();
    cancelAnimationFrame(this.rafId);
    window.clearTimeout(this.afterDrawTimer);
    this.unbindListeners();
    this.scene.remove(this.cutawayCap);
    this.cutawayCap.geometry.dispose();
    this.cutawayCapMat.dispose();
    for (const mat of this.cutawayClippedMaterials) {
      mat.clippingPlanes = null;
    }
    this.cutawayClippedMaterials.clear();
    if (this.currentGroup) this.disposeTransientResources(this.currentGroup);
    if (this.outgoingGroup) this.disposeTransientResources(this.outgoingGroup);
    for (const cached of this.landmarkCache.values()) {
      this.disposeTransientResources(cached.group);
    }
    this.landmarkCache.clear();
    this.markerSprites.forEach((s) => {
      this.markerGroup.remove(s);
      s.material.dispose();
    });
    this.markerSprites = [];
    this.interactives = [];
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
    this.dustGeo.dispose();
    this.dustMat.dispose();
    this.vehicleBulbGeo.dispose();
    this.vehicleHaloGeo.dispose();
    this.vehicleHeadBulbMat.dispose();
    this.vehicleTailBulbMat.dispose();
    this.vehicleHeadHaloMat.dispose();
    this.controls.dispose();
    this.globe.dispose();
    this.places.dispose();
    this.daylightBirds.dispose();
    this.windParticles.dispose();
    this.horizon.dispose();
    this.atmosphere.dispose();
    this.exposureSampleRT?.dispose();
    this.pmrem.dispose();
    this.dayEnvTex.dispose();
    this.goldenEnvTex.dispose();
    this.nightEnvTex.dispose();
    this.roomEnvTex.dispose();
    this.n8aoPass.dispose();
    this.bloomPass.dispose();
    this.miniaturePass.dispose();
    this.smaaPass.dispose();
    this.composer.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
