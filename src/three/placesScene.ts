import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  clampCameraGoalToBounds,
  stepSphericalCameraGoal,
  type CameraBounds,
} from './cameraTransition';
import {
  createPlacesShaderEnv,
  createPlacesVolumetricFogLayer,
  createPlacesWeatherParticles,
  createSliceCloudMaterial,
  createStrataTerrainMaterial,
} from './placesShaders';
import { PLACE_SLICE_SPECS, SLICE_HALF, type PlaceSliceSpec } from '../data/placeSliceSpecs';
import {
  buildPlaceSlice,
  createSliceSharedAssets,
  type BuiltPlaceSlice,
} from './placesSliceBuilders';
import { PLACES_PEDESTAL_BOTTOM_Y } from './placesPedestal';
import { getBrushedNormalTexture, getBrushedRoughnessTexture, getSoftTexture, WU } from './shaders';
import { createDissolveDustRig } from './engine/dissolveDust';
import {
  computeDissolveSweepBounds,
  sampleDissolveIn,
  sampleDissolveOut,
} from './engine/switchTransition';
import { LANDMARKS } from '../data/landmarks';
import { getSiteVisualProfile } from './siteVisuals';
import { getSliceHighlightFocus, HIGHLIGHT_COLORS, HIGHLIGHT_FOCUS } from '../lib/placeEditorial';
import type { OsmPlaceData } from '../services/osmService';
import { collectProtectedResources, disposeObjectResources } from './disposeUtils';
import { createOsmSlice } from './osmSlice';

export type PlacesWeatherMode = 'auto' | 'rain' | 'snow' | 'fog';

export interface ExplorerInfo {
  label: string;
  detail: string;
  stats: { buildings: number; roads: number; water: number; green: number; elevation: number };
}

export interface PlacesSelectionInfo {
  sliceIndex: number;
  landmarkIndex: number;
  province: string;
  subtitle: string;
  /** Present for on-demand coordinate slices (landmarkIndex is -1). */
  explorer?: ExplorerInfo;
  /** Set when the pick landed on an editorial highlight marker. */
  highlightIndex?: number;
}

export interface PlacesController {
  group: THREE.Group;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  isOpen: boolean;
  /** Currently materialized slices held in the LRU cache (kept for compatibility). */
  readonly slices: BuiltPlaceSlice[];
  readonly sliceCount: number;
  getCachedSliceCount: () => number;
  /** Generate and select a diorama slice from an OSM patch; replaces the previous explorer slice. */
  addOsmSlice: (data: OsmPlaceData) => PlacesSelectionInfo;
  removeOsmSlice: () => void;
  open: (visited: Set<number>, province?: string, activeLandmarkIndex?: number) => void;
  close: () => void;
  flyToProvince: (provinceName: string) => void;
  selectSlice: (sliceIndex: number, focusCamera?: boolean) => void;
  stepSlice: (dir: 1 | -1, provinceName: string) => PlacesSelectionInfo;
  refreshVisited: (visited: Set<number>) => void;
  hoverAt: (ndcX: number, ndcY: number) => number | null;
  /** Project the pointer onto the active waterline and publish the wake uniform. */
  updatePointerWake: (ndcX: number, ndcY: number) => boolean;
  pickAt: (ndcX: number, ndcY: number) => PlacesSelectionInfo | null;
  getSelectedInfo: () => PlacesSelectionInfo;
  /** Spring the camera onto one of the editorial highlight markers. */
  focusHighlight: (index: number) => void;
  /** Step forward or back across the active slice's editorial hotspots. */
  stepHighlight: (dir: 1 | -1) => number;
  /** Toggle guided hotspot camera tour across the current slice. */
  setTourActive: (active: boolean) => void;
  isTourActive: () => boolean;
  setOnTourStateChange: (
    cb: ((state: { highlightIndex: number | null; active: boolean }) => void) | null
  ) => void;
  /** True while a slice's dust-dissolve switch is still running. */
  isTransitioning: () => boolean;
  /** Low, front-on camera that reads the geological cut face of the slice. */
  setSectionView: (active: boolean) => void;
  isSectionView: () => boolean;
  zoomBy: (factor: number) => void;
  resetOverview: () => void;
  setWeatherMode: (mode: PlacesWeatherMode) => void;
  getWeatherMode: () => PlacesWeatherMode;
  update: (
    dt: number,
    elapsed: number,
    motionScale: number,
    keyLight: THREE.DirectionalLight,
    fog: THREE.Fog | THREE.FogExp2 | null,
    weatherState?: { rain: number; wind: number; cover: number; night: number },
    pixelRatio?: number
  ) => void;
  setAspect: (aspect: number) => void;
  dispose: () => void;
}

const HERO_TARGET = new THREE.Vector3(0, 0.62, 0);
const HERO_CAM = new THREE.Vector3(4.85, 3.35, 5.55);

/** Slices that keep a light ambient snowfall even in clear weather. */
const ALPINE_SNOW_SLICES = new Set([
  'Sani Pass',
  'Drakensberg Amphitheatre',
  'Golden Gate Highlands',
]);

export type SliceStageCallback = (root: THREE.Group, reveal: () => void) => void;

export function createPlacesScene(
  rendererDom: HTMLElement,
  initialAspect: number,
  isSoftwareGl: boolean,
  maxCachedSlices = 4,
  onSliceStage?: SliceStageCallback
): PlacesController {
  const camera = new THREE.PerspectiveCamera(38, initialAspect, 0.25, 95);
  camera.position.copy(HERO_CAM);

  const controls = new OrbitControls(camera, rendererDom);
  controls.enableDamping = !isSoftwareGl;
  controls.dampingFactor = 0.065;
  controls.enablePan = true;
  controls.screenSpacePanning = false;
  controls.panSpeed = 0.65;
  controls.rotateSpeed = 0.68;
  controls.zoomSpeed = 0.95;
  controls.minDistance = 3.2;
  controls.maxDistance = 13.5;
  controls.minPolarAngle = 0.22;
  controls.maxPolarAngle = Math.PI * 0.485;
  controls.target.copy(HERO_TARGET);
  controls.enabled = false;

  const group = new THREE.Group();
  group.name = 'places-single-stage';
  group.visible = false;

  const env = createPlacesShaderEnv();
  const terrainMat = createStrataTerrainMaterial(env);
  const cloudMat = createSliceCloudMaterial(env);
  const shared = createSliceSharedAssets(env, terrainMat, cloudMat);

  // Compact single-slice cartographic stage base seated flush beneath the pedestal isolation feet
  const cartoGroup = new THREE.Group();
  cartoGroup.position.set(0, PLACES_PEDESTAL_BOTTOM_Y - 0.002, 0);
  group.add(cartoGroup);

  const shadowDiscGeo = new THREE.PlaneGeometry(5.6, 5.6);
  shadowDiscGeo.rotateX(-Math.PI / 2);
  const shadowDiscMat = new THREE.MeshBasicMaterial({
    map: getSoftTexture(),
    color: '#0b1422',
    transparent: true,
    opacity: 0.36,
    depthWrite: false,
  });
  const shadowDisc = new THREE.Mesh(shadowDiscGeo, shadowDiscMat);
  shadowDisc.position.y = -0.008;
  shadowDisc.renderOrder = 0;
  shadowDisc.userData.noShadow = true;
  shadowDisc.userData.cannotReceiveAO = true;
  cartoGroup.add(shadowDisc);

  // Sculpted chamfered brushed-brass compass bezel, cardinal pointers & specimen scale bar
  const makeBrassBevelRing = (rIn: number, rOut: number, depth = 0.007, curveSegments = 48) => {
    const shape = new THREE.Shape();
    shape.absarc(0, 0, rOut, 0, Math.PI * 2, false);
    const hole = new THREE.Path();
    hole.absarc(0, 0, rIn, 0, Math.PI * 2, true);
    shape.holes.push(hole);
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: true,
      bevelSize: 0.0025,
      bevelThickness: 0.002,
      bevelSegments: 1,
      curveSegments,
    });
    geo.rotateX(-Math.PI / 2);
    return geo.toNonIndexed();
  };
  const compassParts: THREE.BufferGeometry[] = [];
  compassParts.push(makeBrassBevelRing(2.138, 2.174, 0.007, 56));
  compassParts.push(makeBrassBevelRing(1.938, 1.956, 0.005, 56));
  for (let t = 0; t < 8; t++) {
    const angle = (t / 8) * Math.PI * 2;
    const isCardinal = t % 2 === 0;
    const tick = new THREE.BoxGeometry(
      isCardinal ? 0.024 : 0.013,
      isCardinal ? 0.009 : 0.006,
      isCardinal ? 0.145 : 0.082
    );
    tick.translate(0, 0.004, 0);
    tick.rotateY(-angle);
    tick.translate(Math.sin(angle) * 2.16, 0, Math.cos(angle) * 2.16);
    compassParts.push(tick.toNonIndexed());
  }
  // North cardinal bevelled diamond pointer
  const northShape = new THREE.Shape();
  northShape.moveTo(0, 0.095);
  northShape.lineTo(0.052, 0);
  northShape.lineTo(0, -0.045);
  northShape.lineTo(-0.052, 0);
  northShape.closePath();
  const northChevron = new THREE.ExtrudeGeometry(northShape, {
    depth: 0.008,
    bevelEnabled: true,
    bevelSize: 0.0025,
    bevelThickness: 0.0025,
    bevelSegments: 1,
  });
  northChevron.rotateX(-Math.PI / 2);
  northChevron.translate(0, 0.001, -2.29);
  compassParts.push(northChevron.toNonIndexed());

  // Raised 3D museum specimen scale bar & graduated brass ticks positioned cleanly ahead of the nameplate
  const scaleRail = new THREE.BoxGeometry(3.0, 0.006, 0.014);
  scaleRail.translate(0, 0.003, 1.8);
  compassParts.push(scaleRail.toNonIndexed());
  for (let s = -3; s <= 3; s++) {
    const sTick = new THREE.BoxGeometry(0.015, 0.008, s === 0 ? 0.08 : 0.05);
    sTick.translate(s * 0.5, 0.004, 1.8);
    compassParts.push(sTick.toNonIndexed());
  }
  const compassGeo = mergeGeometries(compassParts, false);
  compassParts.forEach((g) => g.dispose());
  const brushedNorm = getBrushedNormalTexture();
  const compassMat = new THREE.MeshPhysicalMaterial({
    color: '#dba94e',
    roughness: 0.34,
    metalness: 0.85,
    roughnessMap: getBrushedRoughnessTexture(),
    ...(brushedNorm ? { normalMap: brushedNorm, normalScale: new THREE.Vector2(0.32, 0.32) } : {}),
    clearcoat: 0.25,
    clearcoatRoughness: 0.35,
    transparent: true,
    opacity: 0.68,
    depthWrite: false,
  });
  const compassMesh = new THREE.Mesh(compassGeo, compassMat);
  compassMesh.position.y = 0.012;
  compassMesh.renderOrder = 1;
  compassMesh.userData.noShadow = true;
  compassMesh.userData.cannotReceiveAO = true;
  cartoGroup.add(compassMesh);

  // Subtle low-profile editorial hotspot reticles (raycastable, hidden stems/beacons at rest
  // and revealed cleanly on hover so scenic models remain unobstructed)
  const markerGeo = new THREE.SphereGeometry(0.068, 12, 10);
  const markerStemGeo = new THREE.CylinderGeometry(0.005, 0.005, 0.14, 6);
  const markerHaloGeo = new THREE.RingGeometry(0.062, 0.088, 24);
  markerHaloGeo.rotateX(-Math.PI / 2);
  const markerMats = (Object.keys(HIGHLIGHT_COLORS) as Array<keyof typeof HIGHLIGHT_COLORS>).map(
    (category) =>
      new THREE.MeshBasicMaterial({
        color: HIGHLIGHT_COLORS[category],
        transparent: true,
        opacity: 0.0,
        depthWrite: false,
      })
  );
  const markerHaloMats = (
    Object.keys(HIGHLIGHT_COLORS) as Array<keyof typeof HIGHLIGHT_COLORS>
  ).map(
    (category) =>
      new THREE.MeshBasicMaterial({
        color: HIGHLIGHT_COLORS[category],
        transparent: true,
        opacity: 0.16,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
  );
  const markerGroup = new THREE.Group();
  markerGroup.name = 'places-editorial-markers';
  markerGroup.visible = false;
  const markerHalos: THREE.Mesh[] = [];
  const markerStems: THREE.Mesh[] = [];
  const markerBaseY = new Float32Array(HIGHLIGHT_FOCUS.length);
  const markerScales = new Float32Array(HIGHLIGHT_FOCUS.length).fill(1);
  const markerMeshes = HIGHLIGHT_FOCUS.map((focus, index) => {
    markerBaseY[index] = focus[1];
    const colorMat = markerMats[index % markerMats.length];
    const haloMat = markerHaloMats[index % markerHaloMats.length];
    const marker = new THREE.Mesh(markerGeo, colorMat);
    marker.position.set(focus[0], focus[1], focus[2]);
    marker.userData.highlightIndex = index;
    marker.userData.noShadow = true;
    marker.userData.cannotReceiveAO = true;
    marker.renderOrder = 4;
    markerGroup.add(marker);

    const stem = new THREE.Mesh(markerStemGeo, colorMat);
    stem.position.set(focus[0], focus[1] - 0.08, focus[2]);
    stem.userData.noShadow = true;
    stem.userData.cannotReceiveAO = true;
    stem.renderOrder = 4;
    markerGroup.add(stem);
    markerStems.push(stem);

    const halo = new THREE.Mesh(markerHaloGeo, haloMat);
    halo.position.set(focus[0], focus[1] - 0.16, focus[2]);
    halo.userData.noShadow = true;
    halo.userData.cannotReceiveAO = true;
    halo.renderOrder = 4;
    markerGroup.add(halo);
    markerHalos.push(halo);

    return marker;
  });
  group.add(markerGroup);

  // The slice's own geological block is the base: no separate plinth, so the
  // layered cutaway walls run to the bottom exactly like the reference blocks.

  // Build geological slices lazily on demand and retain a bounded LRU pool
  // so initial boot avoids constructing 24 heavy isometric stages up front.
  // Mobile TBDR GPUs keep fewer built slices resident (2) while still covering
  // the selected, visible and in-flight transition slots.
  // Desktop keeps more slices (6) for richer landmark browsing without reloading.
  const MAX_CACHED_SLICES = Math.max(2, Math.min(6, Math.floor(maxCachedSlices)));
  interface SliceSlot {
    spec: PlaceSliceSpec;
    built: BuiltPlaceSlice | null;
    lastUsed: number;
    isOsm?: boolean;
  }
  const sliceSlots: SliceSlot[] = PLACE_SLICE_SPECS.map((spec) => ({
    spec,
    built: null,
    lastUsed: 0,
  }));
  let lruClock = 0;

  const configureSliceShadows = (built: BuiltPlaceSlice) => {
    built.root.position.set(0, 0, 0);
    built.root.visible = false;
    built.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj !== built.hitBox && obj !== built.ringMesh) {
        const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
        const isCloud = obj.parent?.parent === built.cloudGroup;
        if (!isCloud && mat && !mat.transparent && !('isShaderMaterial' in mat)) {
          obj.castShadow = !isSoftwareGl;
          obj.receiveShadow = !isSoftwareGl;
        }
      }
    });
  };

  const MAX_CACHED_OSM_SLICES = 3;
  const osmCacheKey = (data: OsmPlaceData): string =>
    `${data.center.lat.toFixed(5)},${data.center.lon.toFixed(5)},${data.radiusM}`;
  interface OsmCacheEntry {
    key: string;
    built: BuiltPlaceSlice;
    lastUsed: number;
  }
  const osmSliceCache = new Map<string, OsmCacheEntry>();
  let activeOsmKey: string | null = null;

  const disposeBuiltSlice = (built: BuiltPlaceSlice) => {
    group.remove(built.root);
    const activeRoots: THREE.Object3D[] = [];
    for (let i = 0; i < sliceSlots.length; i++) {
      const slotBuilt = sliceSlots[i].built;
      if (slotBuilt && slotBuilt !== built) activeRoots.push(slotBuilt.root);
    }
    for (const entry of osmSliceCache.values()) {
      if (entry.built !== built) activeRoots.push(entry.built.root);
    }
    const protectedResources = collectProtectedResources(activeRoots);
    disposeObjectResources(built.root, { protectedResources });
    built.dispose();
  };

  const evictOverflowOsmSlices = () => {
    while (osmSliceCache.size > MAX_CACHED_OSM_SLICES) {
      let oldestKey: string | null = null;
      let oldestUse = Infinity;
      for (const [key, entry] of osmSliceCache) {
        if (key === activeOsmKey) continue;
        if (entry.built === sliceSlots[selectedSliceIndex]?.built) continue;
        if (entry.built === sliceSlots[visibleSliceIndex]?.built) continue;
        if (entry.built === sliceSlots[pendingSliceIndex ?? -1]?.built) continue;
        if (entry.lastUsed < oldestUse) {
          oldestUse = entry.lastUsed;
          oldestKey = key;
        }
      }
      if (!oldestKey) break;
      const evicted = osmSliceCache.get(oldestKey);
      osmSliceCache.delete(oldestKey);
      if (evicted) disposeBuiltSlice(evicted.built);
    }
  };

  // Non-intersecting lower base mist halo sitting cleanly beneath the pedestal isolation feet
  const volumetricFogLayer = createPlacesVolumetricFogLayer(env);
  volumetricFogLayer.mesh.position.y = PLACES_PEDESTAL_BOTTOM_Y - 0.035;
  group.add(volumetricFogLayer.mesh);

  const weatherParticles = createPlacesWeatherParticles(PLACE_SLICE_SPECS, env);
  group.add(weatherParticles.points);

  let isOpen = false;
  let selectedSliceIndex = 0;
  let osmSliceIndex: number | null = null;
  let hoveredSliceIndex: number | null = null;
  let hoveredHighlightIndex: number | null = null;
  let activeHighlightIndex: number | null = null;
  let sliceTourActive = false;
  let sliceTourTimer = 0;
  let onTourStateChange:
    | ((state: { highlightIndex: number | null; active: boolean }) => void)
    | null = null;
  let visitedSet = new Set<number>();
  let weatherMode: PlacesWeatherMode = 'auto';
  let sectionActive = false;

  const flyGoalCamVec = new THREE.Vector3();
  const flyGoalTargetVec = new THREE.Vector3();
  let hasFlyGoal = false;
  let zoomTarget: number | null = null;
  const zoomOffsetTmp = new THREE.Vector3();
  const placesCamBounds: CameraBounds = {
    minDistance: controls.minDistance,
    maxDistance: controls.maxDistance,
    minPolarAngle: controls.minPolarAngle,
    maxPolarAngle: controls.maxPolarAngle,
    minTargetX: -1.8,
    maxTargetX: 1.8,
    minTargetY: 0.2,
    maxTargetY: 2.0,
    minTargetZ: -1.8,
    maxTargetZ: 1.8,
  };
  const setFlyGoal = (tx: number, ty: number, tz: number, cx: number, cy: number, cz: number) => {
    flyGoalTargetVec.set(tx, ty, tz);
    flyGoalCamVec.set(cx, cy, cz);
    clampCameraGoalToBounds(flyGoalTargetVec, flyGoalCamVec, placesCamBounds);
    hasFlyGoal = true;
    zoomTarget = null;
  };
  const raycaster = new THREE.Raycaster();
  const pointerVec = new THREE.Vector2();
  let lastRayNdcX = Number.NaN;
  let lastRayNdcY = Number.NaN;
  let lastRayCamVersion = -1;
  let camPoseVersion = 0;
  const wakePlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const wakeHit = new THREE.Vector3();
  const cloudBaseCol = new THREE.Color('#f8fbff');
  const cloudNightTmp = new THREE.Color('#42567a');
  const cloudWarmTmp = new THREE.Color('#ffd3a6');
  const fogBaseCol = new THREE.Color('#243044');
  const fogBaseTmp = new THREE.Color('#243044');
  const fogDeepTmp = new THREE.Color('#15223a');
  const fogMistTintTmp = new THREE.Color('#4a5f7a');
  const fogSnowTintTmp = new THREE.Color('#5a728e');
  const fogRainTintTmp = new THREE.Color('#34455a');
  const fogNightTintTmp = new THREE.Color('#142038');
  const dustSkyTmp = new THREE.Color('#dce9f2');
  const rimColHover = new THREE.Color('#ffd784');
  const rimColVisited = new THREE.Color('#7dffb0');
  const rimColDefault = new THREE.Color('#e8b04a');
  let lastRimState = -1;

  const dustColorTmp = new THREE.Color('#243044');
  const dust = createDissolveDustRig(140, 0.7, dustColorTmp);
  group.add(dust.points);

  const syncRaycaster = (ndcX: number, ndcY: number) => {
    if (ndcX === lastRayNdcX && ndcY === lastRayNdcY && lastRayCamVersion === camPoseVersion) {
      return;
    }
    lastRayNdcX = ndcX;
    lastRayNdcY = ndcY;
    lastRayCamVersion = camPoseVersion;
    pointerVec.set(ndcX, ndcY);
    raycaster.setFromCamera(pointerVec, camera);
  };

  // Place slices are much shorter than the hero diorama; bounds adapt per slice.
  const SWITCH_TOP_Y = 3.1;
  const SWITCH_BOTTOM_Y = -1.9;
  let switchTopY = SWITCH_TOP_Y;
  let switchBottomY = SWITCH_BOTTOM_Y;
  let switchOutDuration = 0.42;
  let switchInDuration = 0.56;
  const sliceBoxTmp = new THREE.Box3();
  const sliceDissolveTintTmp = new THREE.Color('#ffd98a');

  let visibleSliceIndex = 0;
  let switchPhase = 0; // 0 idle, 1 wipe out, 2 wipe in
  let switchT = 0;
  let pendingSliceIndex: number | null = null;
  let pendingSliceAnimate = false;
  let lastMotionScale = 1;

  const cancelSliceDissolve = () => {
    if (switchPhase === 0 && pendingSliceIndex === null) return;
    switchPhase = 0;
    switchT = 0;
    pendingSliceIndex = null;
    WU.dy.value = 100;
    dust.hide();
  };

  const onControlsStart = () => {
    hasFlyGoal = false;
    zoomTarget = null;
    if (sliceTourActive) {
      sliceTourActive = false;
      sliceTourTimer = 0;
      onTourStateChange?.({ highlightIndex: activeHighlightIndex, active: false });
    }
  };
  controls.addEventListener('start', onControlsStart);

  const sliceMatchesProvince = (spec: PlaceSliceSpec, prov: string) =>
    prov === 'All' || spec.province === prov;

  const evictOverflowSlices = () => {
    let cachedCount = 0;
    for (let i = 0; i < sliceSlots.length; i++) {
      if (sliceSlots[i].built && !sliceSlots[i].isOsm) cachedCount++;
    }
    while (cachedCount > MAX_CACHED_SLICES) {
      let oldestIdx = -1;
      let oldestUse = Infinity;
      for (let i = 0; i < sliceSlots.length; i++) {
        const slot = sliceSlots[i];
        if (!slot.built || slot.isOsm) continue;
        if (i === selectedSliceIndex || i === visibleSliceIndex || i === pendingSliceIndex) {
          continue;
        }
        if (slot.lastUsed < oldestUse) {
          oldestUse = slot.lastUsed;
          oldestIdx = i;
        }
      }
      if (oldestIdx < 0) break;
      const evicted = sliceSlots[oldestIdx].built;
      sliceSlots[oldestIdx].built = null;
      if (evicted) disposeBuiltSlice(evicted);
      cachedCount--;
    }
  };

  const ensureSliceBuilt = (idx: number): BuiltPlaceSlice | null => {
    if (idx < 0 || idx >= sliceSlots.length) return null;
    const slot = sliceSlots[idx];
    if (slot.built) {
      slot.lastUsed = ++lruClock;
      return slot.built;
    }
    const built = buildPlaceSlice(slot.spec, shared, idx);
    configureSliceShadows(built);
    group.add(built.root);
    slot.built = built;
    slot.lastUsed = ++lruClock;
    evictOverflowSlices();
    return built;
  };

  let lastPrewarmAt = -10;
  const prewarmNeighborSlice = (elapsed: number) => {
    if (isSoftwareGl || sliceSlots.length <= 1 || switchPhase !== 0) return;
    if (elapsed - lastPrewarmAt < 0.8) return;
    const nextIdx = (selectedSliceIndex + 1) % sliceSlots.length;
    if (!sliceSlots[nextIdx]?.built && !sliceSlots[nextIdx]?.isOsm) {
      ensureSliceBuilt(nextIdx);
      lastPrewarmAt = elapsed;
      return;
    }
    const prevIdx = (selectedSliceIndex - 1 + sliceSlots.length) % sliceSlots.length;
    if (!sliceSlots[prevIdx]?.built && !sliceSlots[prevIdx]?.isOsm) {
      ensureSliceBuilt(prevIdx);
      lastPrewarmAt = elapsed;
    }
  };

  const syncMarkersForLandmark = (landmarkIndex: number) => {
    const foci = getSliceHighlightFocus(landmarkIndex);
    for (let m = 0; m < markerMeshes.length; m++) {
      const f = foci[m] ?? HIGHLIGHT_FOCUS[m];
      markerBaseY[m] = f[1];
      markerMeshes[m].position.set(f[0], f[1], f[2]);
      markerStems[m].position.set(f[0], f[1] - 0.08, f[2]);
      markerHalos[m].position.set(f[0], f[1] - 0.16, f[2]);
    }
  };

  const applyActiveSlice = (nextIndex: number, animateEntrance: boolean) => {
    if (nextIndex < 0 || nextIndex >= sliceSlots.length) return;
    ensureSliceBuilt(nextIndex);
    visibleSliceIndex = nextIndex;
    syncMarkersForLandmark(sliceSlots[nextIndex].spec.landmarkIndex);
    for (let i = 0; i < sliceSlots.length; i++) {
      const s = sliceSlots[i].built;
      if (!s) continue;
      const active = i === nextIndex;
      s.root.visible = active;
      if (active) {
        s.root.position.set(0, 0, 0);
        s.root.scale.setScalar(animateEntrance ? 0.95 : 1.0);
      }
    }
  };

  const showActiveSlice = (nextIndex: number, animateEntrance = true) => {
    if (nextIndex < 0 || nextIndex >= sliceSlots.length) return;
    const changed = nextIndex !== selectedSliceIndex || nextIndex !== visibleSliceIndex;
    if (!changed) return;
    selectedSliceIndex = nextIndex;
    env.activeSliceIndex.value = nextIndex;
    hoveredSliceIndex = null;
    activeHighlightIndex = null;
    if (sliceTourActive) {
      sliceTourActive = false;
      sliceTourTimer = 0;
      onTourStateChange?.({ highlightIndex: null, active: false });
    }
    // Build immediately or when reduced motion swaps instantly so selection metadata is ready.
    if (lastMotionScale === 0) {
      cancelSliceDissolve();
      applyActiveSlice(nextIndex, animateEntrance);
      return;
    }
    const curSlice = sliceSlots[visibleSliceIndex]?.built;
    if (curSlice) {
      sliceBoxTmp.setFromObject(curSlice.root);
      if (!sliceBoxTmp.isEmpty()) {
        const bounds = computeDissolveSweepBounds(sliceBoxTmp.min.y, sliceBoxTmp.max.y, 0.2, 0.35);
        switchBottomY = bounds.bottomY;
        switchTopY = bounds.topY;
        switchOutDuration = bounds.outDuration;
      }
    } else {
      switchBottomY = SWITCH_BOTTOM_Y;
      switchTopY = SWITCH_TOP_Y;
      switchOutDuration = 0.42;
    }
    const targetSpec = sliceSlots[nextIndex].spec;
    const targetBiome =
      targetSpec.landmarkIndex >= 0
        ? (LANDMARKS[targetSpec.landmarkIndex]?.biome ?? 'mountain')
        : 'urban';
    const targetVisual = getSiteVisualProfile(targetSpec.landmarkName, targetBiome);
    sliceDissolveTintTmp.set(targetVisual.plinthRingDay).lerp(new THREE.Color('#ffd98a'), 0.45);
    WU.dissolveColor.value.copy(sliceDissolveTintTmp);
    pendingSliceIndex = nextIndex;
    pendingSliceAnimate = animateEntrance;
    switchPhase = 1;
    switchT = 0;
  };

  const stepSliceDissolve = (dt: number, elapsed: number) => {
    if (switchPhase === 0) return;
    if (lastMotionScale === 0) {
      if (pendingSliceIndex !== null) applyActiveSlice(pendingSliceIndex, pendingSliceAnimate);
      cancelSliceDissolve();
      return;
    }
    const showDust = (cutY: number, opacity: number, direction: -1 | 1) => {
      dustColorTmp.copy(dustSkyTmp).lerp(cloudNightTmp, Math.max(0, WU.lit.value - 0.15) * 0.7);
      dust.show(dustColorTmp, opacity, elapsed, cutY, {
        accentColor: WU.dissolveColor.value,
        direction,
        spread: 0.78,
      });
    };
    if (switchPhase === 1) {
      // Prewarm the pending slice while the outgoing slice wipes downward.
      if (
        pendingSliceIndex !== null &&
        !sliceSlots[pendingSliceIndex]?.built &&
        !sliceSlots[pendingSliceIndex]?.isOsm
      ) {
        ensureSliceBuilt(pendingSliceIndex);
      }
      switchT += dt / Math.max(0.2, switchOutDuration);
      const sample = sampleDissolveOut(switchT, switchTopY, switchBottomY, 1);
      WU.dy.value = sample.cutY;
      showDust(sample.cutY, sample.dustOpacity, -1);
      if (switchT >= 1) {
        if (pendingSliceIndex !== null) {
          applyActiveSlice(pendingSliceIndex, pendingSliceAnimate);
          const nextSlice = sliceSlots[pendingSliceIndex]?.built;
          if (nextSlice) {
            sliceBoxTmp.setFromObject(nextSlice.root);
            if (!sliceBoxTmp.isEmpty()) {
              const bounds = computeDissolveSweepBounds(
                sliceBoxTmp.min.y,
                sliceBoxTmp.max.y,
                0.2,
                0.35
              );
              switchBottomY = bounds.bottomY;
              switchTopY = bounds.topY;
              switchInDuration = bounds.inDuration;
            }
          }
        }
        pendingSliceIndex = null;
        switchPhase = 2;
        switchT = 0;
      }
    } else {
      switchT += dt / Math.max(0.24, switchInDuration);
      const sample = sampleDissolveIn(switchT, switchBottomY, switchTopY, 1);
      WU.dy.value = sample.cutY;
      showDust(sample.cutY, sample.dustOpacity, 1);
      if (switchT >= 1) {
        switchPhase = 0;
        WU.dy.value = 100;
        dust.hide();
      }
    }
  };

  const getSelectedInfo = (): PlacesSelectionInfo => {
    const slot = sliceSlots[selectedSliceIndex] ?? sliceSlots[0];
    return {
      sliceIndex: selectedSliceIndex,
      landmarkIndex: slot.spec.landmarkIndex,
      province: slot.spec.province,
      subtitle: slot.spec.subtitle,
      ...(activeHighlightIndex !== null ? { highlightIndex: activeHighlightIndex } : {}),
      explorer:
        slot.spec.landmarkIndex < 0
          ? {
              label: 'Coordinate Explorer',
              detail: slot.spec.subtitle,
              stats: (slot.built?.root.userData.osmStats ?? {
                buildings: 0,
                roads: 0,
                water: 0,
                green: 0,
                elevation: 0,
              }) as ExplorerInfo['stats'],
            }
          : undefined,
    };
  };

  const removeOsmSlice = () => {
    if (osmSliceIndex === null) return;
    const removed = sliceSlots.splice(osmSliceIndex, 1)[0];
    // Keep recently visited OSM slices warm in the bounded LRU pool instead of destroying them immediately.
    if (removed?.built) {
      const inCache =
        activeOsmKey !== null && osmSliceCache.get(activeOsmKey)?.built === removed.built;
      if (inCache) {
        removed.built.root.visible = false;
      } else {
        disposeBuiltSlice(removed.built);
      }
    }
    if (selectedSliceIndex >= sliceSlots.length) selectedSliceIndex = sliceSlots.length - 1;
    if (visibleSliceIndex >= sliceSlots.length) visibleSliceIndex = sliceSlots.length - 1;
    if (pendingSliceIndex !== null && pendingSliceIndex >= sliceSlots.length) {
      pendingSliceIndex = sliceSlots.length - 1;
    }
    osmSliceIndex = null;
    activeOsmKey = null;
  };

  const addOsmSlice = (data: OsmPlaceData): PlacesSelectionInfo => {
    const key = osmCacheKey(data);
    const cached = osmSliceCache.get(key);
    removeOsmSlice();
    let built: BuiltPlaceSlice;
    let isFresh = false;
    if (cached) {
      cached.lastUsed = ++lruClock;
      osmSliceCache.delete(key);
      osmSliceCache.set(key, cached);
      built = cached.built;
    } else {
      const created = createOsmSlice(shared, data, sliceSlots.length);
      built = created.built;
      configureSliceShadows(built);
      group.add(built.root);
      osmSliceCache.set(key, { key, built, lastUsed: ++lruClock });
      isFresh = true;
    }
    activeOsmKey = key;
    sliceSlots.push({
      spec: built.spec,
      built,
      lastUsed: ++lruClock,
      isOsm: true,
    });
    osmSliceIndex = sliceSlots.length - 1;
    evictOverflowOsmSlices();
    if (isFresh && onSliceStage && !isSoftwareGl) {
      // Stage newly built osmSlice hidden in the scene while textures upload (1/frame)
      // and shaders compile asynchronously before revealing.
      const stagedIndex = osmSliceIndex;
      selectedSliceIndex = stagedIndex;
      visibleSliceIndex = stagedIndex;
      built.root.visible = false;
      onSliceStage(built.root, () => {
        if (sliceSlots[stagedIndex]?.built !== built) return;
        syncMarkersForLandmark(built.spec.landmarkIndex);
        for (let i = 0; i < sliceSlots.length; i++) {
          const s = sliceSlots[i].built;
          if (!s) continue;
          s.root.visible = i === stagedIndex;
        }
        built.root.position.set(0, 0, 0);
        built.root.scale.setScalar(1.0);
      });
      return getSelectedInfo();
    }
    selectSlice(osmSliceIndex, false);
    return getSelectedInfo();
  };

  const selectSlice = (sliceIndex: number, focusCamera = true) => {
    if (sliceIndex < 0 || sliceIndex >= sliceSlots.length) return;
    const changed = sliceIndex !== selectedSliceIndex;
    showActiveSlice(sliceIndex, changed);
    if (focusCamera) {
      setFlyGoal(HERO_TARGET.x, HERO_TARGET.y, HERO_TARGET.z, HERO_CAM.x, HERO_CAM.y, HERO_CAM.z);
    }
  };

  const flyToProvince = (provinceName: string) => {
    if (provinceName === 'All') {
      setFlyGoal(HERO_TARGET.x, HERO_TARGET.y, HERO_TARGET.z, HERO_CAM.x, HERO_CAM.y, HERO_CAM.z);
      return;
    }
    const matchingIdx = sliceSlots.findIndex((s) => s.spec.province === provinceName);
    if (matchingIdx >= 0) {
      if (!sliceMatchesProvince(sliceSlots[selectedSliceIndex].spec, provinceName)) {
        showActiveSlice(matchingIdx, true);
      }
      setFlyGoal(HERO_TARGET.x, HERO_TARGET.y, HERO_TARGET.z, HERO_CAM.x, HERO_CAM.y, HERO_CAM.z);
    }
  };

  const stepSlice = (dir: 1 | -1, provinceName: string): PlacesSelectionInfo => {
    const pool = sliceSlots
      .map((s, idx) => ({ s, idx }))
      .filter((entry) => sliceMatchesProvince(entry.s.spec, provinceName));
    const list = pool.length > 0 ? pool : sliceSlots.map((s, idx) => ({ s, idx }));
    const curPos = list.findIndex((e) => e.idx === selectedSliceIndex);
    const nextPos =
      curPos >= 0 ? (curPos + dir + list.length) % list.length : dir > 0 ? 0 : list.length - 1;
    showActiveSlice(list[nextPos].idx, true);
    return getSelectedInfo();
  };

  const refreshVisited = (visited: Set<number>) => {
    visitedSet = visited;
  };

  const open = (visited: Set<number>, province = 'All', activeLandmarkIndex?: number) => {
    isOpen = true;
    controller.isOpen = true;
    group.visible = true;
    controls.enabled = true;
    markerGroup.visible = true;
    sectionActive = false;
    visitedSet = visited;

    if (activeLandmarkIndex !== undefined) {
      const matchIdx = sliceSlots.findIndex((s) => s.spec.landmarkIndex === activeLandmarkIndex);
      if (matchIdx >= 0) selectedSliceIndex = matchIdx;
    }

    if (
      province !== 'All' &&
      !sliceMatchesProvince(sliceSlots[selectedSliceIndex].spec, province)
    ) {
      const firstMatch = sliceSlots.findIndex((s) => s.spec.province === province);
      if (firstMatch >= 0) selectedSliceIndex = firstMatch;
    }

    // Opening the stage is a hard cut from the hero, not a slice change.
    cancelSliceDissolve();
    applyActiveSlice(selectedSliceIndex, false);
    camera.position.copy(HERO_CAM);
    controls.target.copy(HERO_TARGET);
    hasFlyGoal = false;
    zoomTarget = null;
    controls.update();
    camPoseVersion++;
  };

  const close = () => {
    // Finish any in-flight slice wipe before the hero stage takes over.
    if (pendingSliceIndex !== null) applyActiveSlice(pendingSliceIndex, pendingSliceAnimate);
    cancelSliceDissolve();
    isOpen = false;
    controller.isOpen = false;
    group.visible = false;
    controls.enabled = false;
    markerGroup.visible = false;
    sectionActive = false;
    hoveredSliceIndex = null;
    hoveredHighlightIndex = null;
    activeHighlightIndex = null;
    sliceTourActive = false;
    sliceTourTimer = 0;
    hasFlyGoal = false;
    zoomTarget = null;
  };

  const resetOverview = () => {
    activeHighlightIndex = null;
    sliceTourActive = false;
    sliceTourTimer = 0;
    onTourStateChange?.({ highlightIndex: null, active: false });
    setFlyGoal(HERO_TARGET.x, HERO_TARGET.y, HERO_TARGET.z, HERO_CAM.x, HERO_CAM.y, HERO_CAM.z);
  };

  const focusHighlight = (index: number) => {
    const slot = sliceSlots[selectedSliceIndex] ?? sliceSlots[0];
    const foci = getSliceHighlightFocus(slot.spec.landmarkIndex);
    const focus = foci[index] ?? HIGHLIGHT_FOCUS[index];
    if (!focus || !isOpen) return;
    activeHighlightIndex = index;
    sliceTourTimer = 0;
    sectionActive = false;
    // Keep edge hotspot goals inside OrbitControls bounds; setFlyGoal clamps
    // radius and polar limits so the spherical damping transition always settles.
    const camX = focus[0] + (focus[0] > 0.65 ? -1.4 : 1.75);
    const camZ = focus[2] + (focus[2] > 0.55 ? 2.15 : 2.65);
    setFlyGoal(focus[0], focus[1], focus[2], camX, focus[1] + 1.05, camZ);
  };

  const stepHighlight = (dir: 1 | -1): number => {
    const count = HIGHLIGHT_FOCUS.length;
    const next =
      activeHighlightIndex === null
        ? dir > 0
          ? 0
          : count - 1
        : (activeHighlightIndex + dir + count) % count;
    focusHighlight(next);
    return next;
  };

  const setTourActive = (active: boolean) => {
    if (!isOpen) return;
    sliceTourActive = active;
    sliceTourTimer = 0;
    if (active) {
      const startIdx = activeHighlightIndex ?? 0;
      focusHighlight(startIdx);
      onTourStateChange?.({ highlightIndex: startIdx, active: true });
    } else {
      onTourStateChange?.({ highlightIndex: activeHighlightIndex, active: false });
    }
  };

  const isTourActive = () => sliceTourActive;

  const setOnTourStateChange = (
    cb: ((state: { highlightIndex: number | null; active: boolean }) => void) | null
  ) => {
    onTourStateChange = cb;
  };

  const setSectionView = (active: boolean) => {
    if (!isOpen) return;
    sectionActive = active;
    if (active) {
      sliceTourActive = false;
      onTourStateChange?.({ highlightIndex: activeHighlightIndex, active: false });
      setFlyGoal(0, 0.62, 0, 0.45, 0.92, 5.15);
    } else {
      resetOverview();
    }
  };

  const isSectionView = () => sectionActive;

  const setWeatherMode = (mode: PlacesWeatherMode) => {
    weatherMode = mode;
  };

  const getWeatherMode = () => weatherMode;

  const hoverAt = (ndcX: number, ndcY: number): number | null => {
    if (!isOpen) return null;
    const activeSlice = sliceSlots[selectedSliceIndex]?.built;
    if (!activeSlice) return null;
    syncRaycaster(ndcX, ndcY);
    // Markers are tiny spheres and act as their own tap proxies; check them
    // before the coarse island hit-box so a marker tap always wins.
    const markerHits = raycaster.intersectObjects(markerMeshes, false);
    if (markerHits.length > 0) {
      hoveredHighlightIndex = (markerHits[0].object.userData.highlightIndex as number) ?? null;
      hoveredSliceIndex = selectedSliceIndex;
      return hoveredSliceIndex;
    }
    hoveredHighlightIndex = null;
    const hits = raycaster.intersectObject(activeSlice.hitBox, false);
    if (!hits.length) {
      hoveredSliceIndex = null;
      return null;
    }
    hoveredSliceIndex = selectedSliceIndex;
    return hoveredSliceIndex;
  };

  const updatePointerWake = (ndcX: number, ndcY: number): boolean => {
    if (!isOpen) return false;
    const activeSlice = sliceSlots[selectedSliceIndex]?.built;
    if (!activeSlice || activeSlice.waterLevel === undefined) return false;
    syncRaycaster(ndcX, ndcY);
    wakePlane.constant = -activeSlice.waterLevel;
    if (!raycaster.ray.intersectPlane(wakePlane, wakeHit)) return false;
    WU.wake.value.copy(wakeHit);
    // Only ripple while the pointer is over the slice's water footprint.
    return Math.abs(wakeHit.x) <= SLICE_HALF + 0.2 && Math.abs(wakeHit.z) <= SLICE_HALF + 0.2;
  };

  const pickAt = (ndcX: number, ndcY: number): PlacesSelectionInfo | null => {
    if (!isOpen) return null;
    const activeSlice = sliceSlots[selectedSliceIndex]?.built;
    if (!activeSlice) return null;
    syncRaycaster(ndcX, ndcY);
    const markerHits = raycaster.intersectObjects(markerMeshes, false);
    if (markerHits.length > 0) {
      return {
        ...getSelectedInfo(),
        highlightIndex: markerHits[0].object.userData.highlightIndex as number,
      };
    }
    const hits = raycaster.intersectObject(activeSlice.hitBox, false);
    if (!hits.length) return null;
    return getSelectedInfo();
  };

  const zoomBy = (factor: number) => {
    if (!isOpen) return;
    hasFlyGoal = false;
    zoomOffsetTmp.copy(camera.position).sub(controls.target);
    const baseLen = zoomTarget ?? zoomOffsetTmp.length();
    zoomTarget = Math.max(controls.minDistance, Math.min(controls.maxDistance, baseLen * factor));
  };

  const update: PlacesController['update'] = (
    dt,
    elapsed,
    motionScale,
    keyLight,
    fog,
    weatherState,
    pixelRatio = 1
  ) => {
    if (!isOpen) return;
    lastMotionScale = motionScale;
    stepSliceDissolve(dt, elapsed);

    if (sliceTourActive && switchPhase === 0) {
      sliceTourTimer += Math.max(0, dt);
      if (sliceTourTimer >= 5.5) {
        sliceTourTimer = 0;
        const nextStop = stepHighlight(1);
        onTourStateChange?.({ highlightIndex: nextStop, active: true });
      }
    }

    // Smooth spherical-orbit reset / focus fly interpolation (never cuts through the slice)
    if (hasFlyGoal) {
      if (
        stepSphericalCameraGoal(
          camera.position,
          controls.target,
          flyGoalCamVec,
          flyGoalTargetVec,
          dt,
          5.0,
          motionScale
        )
      ) {
        hasFlyGoal = false;
      }
    } else if (zoomTarget !== null) {
      zoomOffsetTmp.copy(camera.position).sub(controls.target);
      const len = zoomOffsetTmp.length();
      if (len < 1e-4 || Math.abs(len - zoomTarget) < 0.004 || motionScale === 0) {
        if (len >= 1e-4) {
          zoomOffsetTmp.setLength(zoomTarget);
          camera.position.copy(controls.target).add(zoomOffsetTmp);
        }
        zoomTarget = null;
      } else {
        const k = 1 - Math.exp(-Math.max(0, dt) * 8.5);
        zoomOffsetTmp.setLength(THREE.MathUtils.lerp(len, zoomTarget, k));
        camera.position.copy(controls.target).add(zoomOffsetTmp);
      }
    }

    // Keep pan tightly bounded around the single centered slice
    controls.target.x = Math.max(
      placesCamBounds.minTargetX,
      Math.min(placesCamBounds.maxTargetX, controls.target.x)
    );
    controls.target.z = Math.max(
      placesCamBounds.minTargetZ,
      Math.min(placesCamBounds.maxTargetZ, controls.target.z)
    );
    controls.target.y = Math.max(
      placesCamBounds.minTargetY,
      Math.min(placesCamBounds.maxTargetY, controls.target.y)
    );
    controls.update();
    camPoseVersion++;

    // Update volumetric fog lens & weather particle intensities
    const camDist = camera.position.distanceTo(controls.target);
    env.camDist.value = camDist;
    env.focusPos.value.copy(HERO_TARGET);
    env.focusClear.value = THREE.MathUtils.clamp((11.5 - camDist) / 6.5, 0.2, 1.0);
    env.pixelRatio.value = pixelRatio;
    env.activeSliceIndex.value = selectedSliceIndex;

    const liveRain = weatherState?.rain ?? WU.rain.value;
    const liveWind = weatherState?.wind ?? WU.wind.value;
    const liveCover = weatherState?.cover ?? 0.25;
    const liveNight = weatherState?.night ?? 0;

    let targetRain = liveRain;
    let targetSnow = 0;
    let targetWind = Math.max(0.45, liveWind);
    let targetFogDensity = 0.0115 + liveRain * 0.009 + liveCover * 0.004;
    let targetAlpineSnow = 0.25 + liveCover * 0.26;

    if (weatherMode === 'rain') {
      targetRain = Math.max(liveRain, 0.92);
      targetSnow = 0;
      targetWind = Math.max(liveWind, 1.48);
      targetFogDensity = 0.021;
      targetAlpineSnow = 0.0;
    } else if (weatherMode === 'snow') {
      targetRain = 0;
      targetSnow = 0.98;
      targetWind = Math.max(liveWind, 1.15);
      targetFogDensity = 0.018;
      targetAlpineSnow = 1.0;
    } else if (weatherMode === 'fog') {
      targetRain = liveRain * 0.35;
      targetSnow = 0;
      targetWind = Math.max(0.45, liveWind * 0.85);
      targetFogDensity = 0.03;
      targetAlpineSnow = 0.18;
    }

    const weatherLerp = 1 - Math.exp(-dt * 5.0);
    env.rainIntensity.value += (targetRain - env.rainIntensity.value) * weatherLerp;
    env.snowIntensity.value += (targetSnow - env.snowIntensity.value) * weatherLerp;
    env.windStrength.value += (targetWind - env.windStrength.value) * weatherLerp;
    env.volFogDensity.value += (targetFogDensity - env.volFogDensity.value) * weatherLerp;
    env.alpineAmbientSnow.value += (targetAlpineSnow - env.alpineAmbientSnow.value) * weatherLerp;

    // Keep water, volumetric fog & cloud GLSL shader uniforms locked to live sky/weather
    env.sunDir.value.copy(keyLight.position).normalize();
    env.sunColor.value.copy(keyLight.color);
    if (fog instanceof THREE.FogExp2) {
      fogBaseTmp.copy(fog.color);
      env.fogDensity.value = fog.density;
    } else if (fog instanceof THREE.Fog) {
      fogBaseTmp.copy(fog.color);
      env.fogDensity.value = 0.009;
    } else {
      fogBaseTmp.copy(fogBaseCol);
      env.fogDensity.value = 0.009;
    }

    if (weatherMode === 'fog') {
      fogBaseTmp.lerp(fogMistTintTmp, (1 - liveNight * 0.72) * 0.58);
    } else if (weatherMode === 'snow') {
      fogBaseTmp.lerp(fogSnowTintTmp, (1 - liveNight * 0.72) * 0.52);
    } else if (weatherMode === 'rain') {
      fogBaseTmp.lerp(fogRainTintTmp, (1 - liveNight * 0.65) * 0.45);
    }

    env.fogColor.value.copy(fogBaseTmp);
    fogDeepTmp
      .copy(fogBaseTmp)
      .multiplyScalar(0.62)
      .lerp(fogNightTintTmp, liveNight * 0.45);
    env.volFogDeepColor.value.copy(fogDeepTmp);

    const litStrength = WU.lit.value;
    const cloudTint = cloudMat.uniforms.uTint.value as THREE.Color;
    cloudTint
      .copy(cloudBaseCol)
      .lerp(cloudWarmTmp, (1 - WU.sun.value) * 0.45)
      .lerp(cloudNightTmp, Math.max(0, litStrength - 0.15) * 0.72);

    // Update only the single active visible slice (the logical selection can
    // lead the visible one for a few frames while the wipe runs).
    const s = sliceSlots[visibleSliceIndex]?.built ?? ensureSliceBuilt(visibleSliceIndex);
    if (!s) return;
    env.waterLevel.value = s.waterLevel ?? -10.0;

    prewarmNeighborSlice(elapsed);

    // Both WebGL GLSL and WebGPU TSL now run the exact per-particle slice match
    // and intensity cull; gating visibility avoids wasted draw work in clear skies.
    const alpineSlice = ALPINE_SNOW_SLICES.has(s.spec.landmarkName);
    weatherParticles.points.visible =
      env.rainIntensity.value > 0.02 ||
      env.snowIntensity.value > 0.02 ||
      (alpineSlice && env.alpineAmbientSnow.value > 0.02);

    const animTime = elapsed * motionScale;
    const scaleK = motionScale === 0 ? 1 : 1 - Math.exp(-dt * 12.0);
    if (Math.abs(1.0 - s.root.scale.x) > 1e-4) {
      s.root.scale.setScalar(s.root.scale.x + (1.0 - s.root.scale.x) * scaleK);
    }

    const isVisited = visitedSet.has(s.spec.landmarkIndex);
    const isHovered = hoveredSliceIndex === selectedSliceIndex;
    const rimMat = s.ringMesh.material as THREE.MeshStandardMaterial;
    s.ringMesh.visible = true;
    const rimState = isHovered ? 2 : isVisited ? 1 : 0;
    if (rimState !== lastRimState) {
      lastRimState = rimState;
      const rimCol = rimState === 2 ? rimColHover : rimState === 1 ? rimColVisited : rimColDefault;
      rimMat.color.copy(rimCol);
      rimMat.emissive.copy(rimCol);
    }
    const targetOpacity = isHovered ? 0.72 : isVisited ? 0.45 : 0.55;
    const targetEmissive = isHovered ? 0.62 : isVisited ? 0.36 : 0.45;
    const ringLerp = motionScale === 0 ? 1 : 1 - Math.exp(-dt * 10.0);
    if (Math.abs(targetOpacity - rimMat.opacity) > 2e-4) {
      rimMat.opacity += (targetOpacity - rimMat.opacity) * ringLerp;
    }
    if (Math.abs(targetEmissive - rimMat.emissiveIntensity) > 2e-4) {
      rimMat.emissiveIntensity += (targetEmissive - rimMat.emissiveIntensity) * ringLerp;
    }

    // Subtle ambient discoverability at rest; boost glow + float when hovered or active
    const safeDtMarkers = Math.max(0, dt);
    for (let m = 0; m < markerMeshes.length; m++) {
      const hoveredMarker = hoveredHighlightIndex === m;
      const activeMarker = activeHighlightIndex === m;
      const highlighted = hoveredMarker || activeMarker;
      const targetS = activeMarker ? 1.38 : hoveredMarker ? 1.24 : 0.78;
      const prevS = markerScales[m];
      const sVal =
        motionScale === 0 ? targetS : THREE.MathUtils.damp(prevS, targetS, 12, safeDtMarkers);
      markerScales[m] = sVal;
      const bob = motionScale === 0 ? 0 : Math.sin(animTime * 2.2 + m * 1.1) * 0.016;
      markerMeshes[m].position.y = markerBaseY[m] + bob;
      markerStems[m].position.y = markerBaseY[m] - 0.08 + bob * 0.5;
      if (Math.abs(sVal - prevS) > 2e-4 || Math.abs(targetS - sVal) > 2e-4) {
        markerMeshes[m].scale.setScalar(sVal);
        markerStems[m].scale.setScalar(sVal);
      }
      const pulse =
        motionScale === 0
          ? 1
          : 1 + (highlighted ? 0.12 : 0.06) * Math.sin(animTime * 2.6 + m * 0.9);
      markerHalos[m].scale.setScalar(sVal * pulse);
      const mMat = markerMats[m % markerMats.length];
      const targetMatOp = highlighted ? 0.96 : 0.36;
      if (Math.abs(targetMatOp - mMat.opacity) > 2e-4) {
        mMat.opacity += (targetMatOp - mMat.opacity) * ringLerp;
      }
      const haloMat = markerHaloMats[m];
      const targetHaloOp = highlighted ? 0.9 : 0.28;
      if (Math.abs(targetHaloOp - haloMat.opacity) > 2e-4) {
        haloMat.opacity += (targetHaloOp - haloMat.opacity) * ringLerp;
      }
    }

    s.tick?.(animTime, litStrength);
  };

  const setAspect = (aspect: number) => {
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
  };

  const dispose = () => {
    controls.removeEventListener('start', onControlsStart);
    controls.dispose();
    const disposedRoots = new Set<BuiltPlaceSlice>();
    sliceSlots.forEach((slot) => {
      if (slot.built && !disposedRoots.has(slot.built)) {
        disposedRoots.add(slot.built);
        disposeBuiltSlice(slot.built);
      }
      slot.built = null;
    });
    for (const entry of osmSliceCache.values()) {
      if (!disposedRoots.has(entry.built)) {
        disposedRoots.add(entry.built);
        disposeBuiltSlice(entry.built);
      }
    }
    osmSliceCache.clear();
    volumetricFogLayer.dispose();
    weatherParticles.dispose();
    shared.dispose();
    terrainMat.dispose();
    cloudMat.dispose();
    shadowDiscGeo.dispose();
    shadowDiscMat.dispose();
    compassGeo.dispose();
    compassMat.dispose();
    dust.dispose();
    markerGeo.dispose();
    markerStemGeo.dispose();
    markerHaloGeo.dispose();
    markerMats.forEach((mat) => mat.dispose());
    markerHaloMats.forEach((mat) => mat.dispose());
  };

  const controller: PlacesController = {
    group,
    camera,
    controls,
    isOpen,
    get slices() {
      return sliceSlots.map((slot) => slot.built).filter((b): b is BuiltPlaceSlice => b !== null);
    },
    get sliceCount() {
      return sliceSlots.length;
    },
    getCachedSliceCount: () => {
      let n = 0;
      for (let i = 0; i < sliceSlots.length; i++) {
        if (sliceSlots[i].built) n++;
      }
      return n;
    },
    addOsmSlice,
    removeOsmSlice,
    open,
    close,
    flyToProvince,
    selectSlice,
    stepSlice,
    refreshVisited,
    isTransitioning: () => switchPhase !== 0,
    hoverAt,
    updatePointerWake,
    pickAt,
    getSelectedInfo,
    focusHighlight,
    stepHighlight,
    setTourActive,
    isTourActive,
    setOnTourStateChange,
    setSectionView,
    isSectionView,
    zoomBy,
    resetOverview,
    setWeatherMode,
    getWeatherMode,
    update,
    setAspect,
    dispose,
  };

  return controller;
}
