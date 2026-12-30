import * as THREE from 'three';
import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { PLACE_SLICE_SPECS, type PlaceSliceSpec } from '../data/placeSliceSpecs.ts';
import { detectMobileProfile } from '../lib/mobileProfile.ts';
import { retryImport } from '../lib/retryImport.ts';
import type { RadarEchoCell } from '../lib/precipitationRadar';
import type { OsmPlaceData } from '../services/osmService';
import type { QualityIndex } from '../types/citylit';
import type { GlobeController } from './globeScene';
import type {
  PlacesController,
  PlacesSelectionInfo,
  PlacesWeatherMode,
  SliceStageCallback,
} from './placesScene';
import type { BuiltPlaceSlice } from './placesSliceBuilders';

export interface LazyGlobeController extends GlobeController {
  preload: () => Promise<void>;
}

export interface LazyPlacesController extends PlacesController {
  preload: () => Promise<void>;
}

const EMPTY_PINS: THREE.Mesh[] = [];
const EMPTY_SLICES: BuiltPlaceSlice[] = [];

function sliceMatchesProvince(spec: PlaceSliceSpec, province: string): boolean {
  if (province === 'All') return true;
  if (province === 'Northern Cape / Karoo') {
    return spec.province === 'Northern Cape' || spec.province === 'Western Cape';
  }
  return spec.province === province;
}

export function createLazyGlobeController(
  rendererDom: HTMLElement,
  initialAspect: number,
  isSoftwareGl: boolean,
  initialQuality: QualityIndex = 0
): LazyGlobeController {
  const rootGroup = new THREE.Group();
  rootGroup.name = 'lazy-globe-root';
  rootGroup.visible = false;

  let aspect = initialAspect;
  let quality = initialQuality;
  const stubCamera = new THREE.PerspectiveCamera(42, initialAspect, 0.1, 100);
  stubCamera.position.set(0, 0, 11);
  const stubControls = {
    target: new THREE.Vector3(),
    enabled: false,
    update: () => {},
  } as unknown as OrbitControls;

  let real: GlobeController | null = null;
  let loadPromise: Promise<GlobeController | null> | null = null;
  let disposed = false;

  let desiredOpen = false;
  let desiredProvince: string | undefined;
  let desiredVisited: Set<number> | null = null;
  let activeProvincePending: string | null = null;
  let pendingRoute: { stops: readonly number[] | null; color?: string } | null = null;
  let pendingFlyProvince: string | null = null;
  let pendingFlyLandmark: { idx: number; zoom?: number } | null = null;
  let pendingFlyCoords: { lat: number; lon: number; zoom?: number } | null = null;
  let pendingStormsVisible = false;
  let pendingStormCells: readonly RadarEchoCell[] | null = null;
  let pendingFlythroughStops: readonly number[] | null = null;

  let globeLoadSilent = false;

  const ensureLoaded = (silent = false): Promise<GlobeController | null> => {
    if (real) return Promise.resolve(real);
    if (disposed) return Promise.resolve(null);
    if (!silent) globeLoadSilent = false;
    if (!loadPromise) {
      globeLoadSilent = silent;
      loadPromise = retryImport(() => import('./globeScene'))
        .then(({ createGlobeScene }) => {
          if (disposed) return null;
          const ctrl = createGlobeScene(rendererDom, aspect, isSoftwareGl, quality);
          ctrl.setAspect(aspect);
          rootGroup.add(ctrl.group);
          real = ctrl;
          if (desiredOpen) {
            rootGroup.visible = true;
            ctrl.open(desiredVisited ?? new Set(), desiredProvince);
            if (activeProvincePending) ctrl.setActiveProvince(activeProvincePending);
            if (pendingRoute) ctrl.setActiveRoute(pendingRoute.stops, pendingRoute.color);
            ctrl.setStormFrontsVisible(pendingStormsVisible);
            if (pendingStormCells) ctrl.updateStormRadar(pendingStormCells);
            if (pendingFlythroughStops) {
              ctrl.startRouteFlythrough(pendingFlythroughStops);
              pendingFlythroughStops = null;
            }
            if (pendingFlyProvince) ctrl.flyToProvince(pendingFlyProvince);
            if (pendingFlyLandmark) {
              ctrl.flyToLandmark(pendingFlyLandmark.idx, pendingFlyLandmark.zoom);
            }
            if (pendingFlyCoords) {
              ctrl.flyTo(pendingFlyCoords.lat, pendingFlyCoords.lon, pendingFlyCoords.zoom);
            }
          } else {
            ctrl.close();
          }
          return ctrl;
        })
        .catch((err) => {
          loadPromise = null;
          if (!disposed && (!globeLoadSilent || desiredOpen)) {
            console.error('[citylit] failed to load globe stage', err);
          }
          return null;
        });
    }
    return loadPromise;
  };

  const proxy: LazyGlobeController = {
    group: rootGroup,
    get camera() {
      return real ? real.camera : stubCamera;
    },
    get controls() {
      return real ? real.controls : stubControls;
    },
    get pins() {
      return real ? real.pins : EMPTY_PINS;
    },
    get isOpen() {
      return real ? real.isOpen : desiredOpen;
    },
    set isOpen(val: boolean) {
      desiredOpen = val;
      if (real) real.isOpen = val;
    },
    preload: async () => {
      await ensureLoaded(true);
    },
    isTransitioning: () => (real ? real.isTransitioning() : false),
    open: (visited, province) => {
      desiredOpen = true;
      desiredVisited = visited;
      desiredProvince = province;
      rootGroup.visible = true;
      if (real) {
        real.open(visited, province);
      } else {
        void ensureLoaded();
      }
    },
    close: () => {
      desiredOpen = false;
      rootGroup.visible = false;
      pendingFlyProvince = null;
      pendingFlyLandmark = null;
      pendingFlyCoords = null;
      real?.close();
    },
    flyTo: (lat, lon, zoom) => {
      if (real) {
        real.flyTo(lat, lon, zoom);
      } else {
        pendingFlyCoords = { lat, lon, zoom };
        pendingFlyLandmark = null;
        pendingFlyProvince = null;
        void ensureLoaded();
      }
    },
    flyToLandmark: (landmarkIndex, zoom) => {
      if (real) {
        real.flyToLandmark(landmarkIndex, zoom);
      } else {
        pendingFlyLandmark = { idx: landmarkIndex, zoom };
        pendingFlyProvince = null;
        pendingFlyCoords = null;
        void ensureLoaded();
      }
    },
    flyToProvince: (provinceName) => {
      if (real) {
        real.flyToProvince(provinceName);
      } else {
        pendingFlyProvince = provinceName;
        pendingFlyLandmark = null;
        pendingFlyCoords = null;
        void ensureLoaded();
      }
    },
    refreshPinColors: (visited) => {
      desiredVisited = visited;
      real?.refreshPinColors(visited);
    },
    setActiveProvince: (provinceName) => {
      activeProvincePending = provinceName;
      real?.setActiveProvince(provinceName);
    },
    setActiveRoute: (stopIndices, colorHex) => {
      pendingRoute = { stops: stopIndices, color: colorHex };
      real?.setActiveRoute(stopIndices, colorHex);
    },
    setStormFrontsVisible: (visible) => {
      pendingStormsVisible = visible;
      real?.setStormFrontsVisible(visible);
    },
    updateStormRadar: (cells) => {
      pendingStormCells = cells;
      real?.updateStormRadar(cells);
    },
    startRouteFlythrough: (stopIndices) => {
      if (real) {
        real.startRouteFlythrough(stopIndices);
      } else {
        pendingFlythroughStops = stopIndices;
        void ensureLoaded();
      }
    },
    setRouteFlythroughPlaying: (playing) => {
      real?.setRouteFlythroughPlaying(playing);
    },
    seekRouteFlythrough: (progress01) => {
      real?.seekRouteFlythrough(progress01);
    },
    stopRouteFlythrough: () => {
      pendingFlythroughStops = null;
      real?.stopRouteFlythrough();
    },
    getRouteFlythroughState: () =>
      real
        ? real.getRouteFlythroughState()
        : {
            active: false,
            playing: false,
            progress01: 0,
            activeStopIndex: 0,
            distanceKm: 0,
            totalKm: 0,
            elevationM: 0,
          },
    update: (dt, elapsed, motionScale, keyLight, night) => {
      real?.update(dt, elapsed, motionScale, keyLight, night);
    },
    hoverPin: (ndcX, ndcY, radiusPx) => (real ? real.hoverPin(ndcX, ndcY, radiusPx) : null),
    clearHover: () => {
      real?.clearHover();
    },
    pickPin: (ndcX, ndcY, radiusPx) => (real ? real.pickPin(ndcX, ndcY, radiusPx) : null),
    zoomBy: (factor) => {
      real?.zoomBy(factor);
    },
    resetView: () => {
      pendingFlyProvince = null;
      pendingFlyLandmark = null;
      pendingFlyCoords = null;
      real?.resetView();
    },
    cancelFly: () => {
      real?.cancelFly();
    },
    setAspect: (nextAspect) => {
      aspect = nextAspect;
      stubCamera.aspect = nextAspect;
      stubCamera.updateProjectionMatrix();
      real?.setAspect(nextAspect);
    },
    setQuality: (idx) => {
      quality = idx;
      real?.setQuality(idx);
    },
    dispose: () => {
      disposed = true;
      real?.dispose();
      real = null;
    },
  };

  return proxy;
}

export function createLazyPlacesController(
  rendererDom: HTMLElement,
  initialAspect: number,
  isSoftwareGl: boolean,
  onSliceStage?: SliceStageCallback
): LazyPlacesController {
  const rootGroup = new THREE.Group();
  rootGroup.name = 'lazy-places-root';
  rootGroup.visible = false;

  let aspect = initialAspect;
  const stubCamera = new THREE.PerspectiveCamera(38, initialAspect, 0.25, 95);
  stubCamera.position.set(4.9, 3.6, 5.5);
  const stubControls = {
    target: new THREE.Vector3(0, 0.72, 0),
    enabled: false,
    minDistance: 3.2,
    maxDistance: 13.5,
    update: () => {},
  } as unknown as OrbitControls;

  let real: PlacesController | null = null;
  let loadPromise: Promise<PlacesController | null> | null = null;
  let disposed = false;

  let desiredOpen = false;
  let selectedSliceIndex = 0;
  let desiredVisited = new Set<number>();
  let desiredProvince = 'All';
  let desiredLandmarkIndex: number | undefined;
  let desiredWeatherMode: PlacesWeatherMode = 'auto';
  let desiredSection = false;
  let desiredTourStateChange:
    | ((state: { highlightIndex: number | null; active: boolean }) => void)
    | null = null;
  let pendingOsm: OsmPlaceData | null = null;

  const computePendingSelection = (): PlacesSelectionInfo => {
    if (pendingOsm) {
      const coordSub = `${pendingOsm.center.lat.toFixed(3)}, ${pendingOsm.center.lon.toFixed(3)}`;
      return {
        sliceIndex: PLACE_SLICE_SPECS.length,
        landmarkIndex: -1,
        province: 'Coordinate Explorer',
        subtitle: coordSub,
        explorer: {
          label: 'Coordinate Explorer',
          detail: coordSub,
          stats: {
            buildings: pendingOsm.buildings.length,
            roads: pendingOsm.roads.length,
            water: pendingOsm.water.length,
            green: pendingOsm.green.length,
            elevation: Math.round(pendingOsm.elevationM),
          },
        },
      };
    }
    const spec = PLACE_SLICE_SPECS[selectedSliceIndex] ?? PLACE_SLICE_SPECS[0];
    return {
      sliceIndex: selectedSliceIndex,
      landmarkIndex: spec.landmarkIndex,
      province: spec.province,
      subtitle: spec.subtitle,
    };
  };

  let placesLoadSilent = false;

  const ensureLoaded = (silent = false): Promise<PlacesController | null> => {
    if (real) return Promise.resolve(real);
    if (disposed) return Promise.resolve(null);
    if (!silent) placesLoadSilent = false;
    if (!loadPromise) {
      placesLoadSilent = silent;
      loadPromise = retryImport(() => import('./placesScene'))
        .then(({ createPlacesScene }) => {
          if (disposed) return null;
          const ctrl = createPlacesScene(
            rendererDom,
            aspect,
            isSoftwareGl,
            detectMobileProfile().isMobileGpu ? 2 : 6,
            onSliceStage
          );
          ctrl.setAspect(aspect);
          rootGroup.add(ctrl.group);
          real = ctrl;
          ctrl.setWeatherMode(desiredWeatherMode);
          if (desiredTourStateChange) ctrl.setOnTourStateChange(desiredTourStateChange);
          if (desiredOpen) {
            rootGroup.visible = true;
            ctrl.open(desiredVisited, desiredProvince, desiredLandmarkIndex);
            if (pendingOsm) {
              ctrl.addOsmSlice(pendingOsm);
              pendingOsm = null;
            } else if (
              selectedSliceIndex >= 0 &&
              selectedSliceIndex < PLACE_SLICE_SPECS.length &&
              selectedSliceIndex !== ctrl.getSelectedInfo().sliceIndex
            ) {
              ctrl.selectSlice(selectedSliceIndex, false);
            }
            if (desiredSection) ctrl.setSectionView(true);
          } else {
            ctrl.close();
          }
          return ctrl;
        })
        .catch((err) => {
          loadPromise = null;
          if (!disposed && (!placesLoadSilent || desiredOpen)) {
            console.error('[citylit] failed to load places stage', err);
          }
          return null;
        });
    }
    return loadPromise;
  };

  const proxy: LazyPlacesController = {
    group: rootGroup,
    get camera() {
      return real ? real.camera : stubCamera;
    },
    get controls() {
      return real ? real.controls : stubControls;
    },
    get isOpen() {
      return real ? real.isOpen : desiredOpen;
    },
    set isOpen(val: boolean) {
      desiredOpen = val;
      if (real) real.isOpen = val;
    },
    get slices() {
      return real ? real.slices : EMPTY_SLICES;
    },
    get sliceCount() {
      return real ? real.sliceCount : PLACE_SLICE_SPECS.length;
    },
    getCachedSliceCount: () => (real ? real.getCachedSliceCount() : 0),
    preload: async () => {
      await ensureLoaded(true);
    },
    addOsmSlice: (data) => {
      if (real) {
        pendingOsm = null;
        return real.addOsmSlice(data);
      }
      pendingOsm = data;
      void ensureLoaded();
      return computePendingSelection();
    },
    removeOsmSlice: () => {
      pendingOsm = null;
      real?.removeOsmSlice();
    },
    open: (visited, province = 'All', activeLandmarkIndex) => {
      desiredOpen = true;
      desiredVisited = visited;
      desiredProvince = province;
      desiredLandmarkIndex = activeLandmarkIndex;
      rootGroup.visible = true;
      if (activeLandmarkIndex !== undefined) {
        const idx = PLACE_SLICE_SPECS.findIndex((s) => s.landmarkIndex === activeLandmarkIndex);
        if (idx >= 0) selectedSliceIndex = idx;
      }
      if (
        province !== 'All' &&
        !sliceMatchesProvince(
          PLACE_SLICE_SPECS[selectedSliceIndex] ?? PLACE_SLICE_SPECS[0],
          province
        )
      ) {
        const first = PLACE_SLICE_SPECS.findIndex((s) => sliceMatchesProvince(s, province));
        if (first >= 0) selectedSliceIndex = first;
      }
      if (real) {
        real.open(visited, province, activeLandmarkIndex);
      } else {
        void ensureLoaded();
      }
    },
    close: () => {
      desiredOpen = false;
      desiredSection = false;
      rootGroup.visible = false;
      real?.close();
    },
    flyToProvince: (provinceName) => {
      desiredProvince = provinceName;
      if (real) {
        real.flyToProvince(provinceName);
        selectedSliceIndex = real.getSelectedInfo().sliceIndex;
        desiredLandmarkIndex = real.getSelectedInfo().landmarkIndex;
        return;
      }
      if (provinceName !== 'All') {
        const matchingIdx = PLACE_SLICE_SPECS.findIndex((s) =>
          sliceMatchesProvince(s, provinceName)
        );
        if (
          matchingIdx >= 0 &&
          !sliceMatchesProvince(
            PLACE_SLICE_SPECS[selectedSliceIndex] ?? PLACE_SLICE_SPECS[0],
            provinceName
          )
        ) {
          selectedSliceIndex = matchingIdx;
          desiredLandmarkIndex = PLACE_SLICE_SPECS[matchingIdx].landmarkIndex;
        }
      }
      void ensureLoaded();
    },
    selectSlice: (sliceIndex, focusCamera) => {
      selectedSliceIndex = sliceIndex;
      desiredLandmarkIndex = PLACE_SLICE_SPECS[sliceIndex]?.landmarkIndex;
      if (real) {
        real.selectSlice(sliceIndex, focusCamera);
      } else {
        void ensureLoaded();
      }
    },
    stepSlice: (dir, provinceName) => {
      if (real) {
        const info = real.stepSlice(dir, provinceName);
        selectedSliceIndex = info.sliceIndex;
        desiredLandmarkIndex = info.landmarkIndex;
        return info;
      }
      const pool = PLACE_SLICE_SPECS.map((s, idx) => ({ s, idx })).filter((entry) =>
        sliceMatchesProvince(entry.s, provinceName)
      );
      const list = pool.length > 0 ? pool : PLACE_SLICE_SPECS.map((s, idx) => ({ s, idx }));
      const curPos = list.findIndex((e) => e.idx === selectedSliceIndex);
      const nextPos =
        curPos >= 0 ? (curPos + dir + list.length) % list.length : dir > 0 ? 0 : list.length - 1;
      selectedSliceIndex = list[nextPos].idx;
      desiredLandmarkIndex = list[nextPos].s.landmarkIndex;
      pendingOsm = null;
      void ensureLoaded();
      return computePendingSelection();
    },
    refreshVisited: (visited) => {
      desiredVisited = visited;
      real?.refreshVisited(visited);
    },
    hoverAt: (ndcX, ndcY) => (real ? real.hoverAt(ndcX, ndcY) : null),
    updatePointerWake: (ndcX, ndcY) => (real ? real.updatePointerWake(ndcX, ndcY) : false),
    pickAt: (ndcX, ndcY) => (real ? real.pickAt(ndcX, ndcY) : null),
    getSelectedInfo: () => (real ? real.getSelectedInfo() : computePendingSelection()),
    focusHighlight: (index) => {
      real?.focusHighlight(index);
    },
    stepHighlight: (dir) => (real ? real.stepHighlight(dir) : 0),
    setTourActive: (active) => {
      real?.setTourActive(active);
    },
    isTourActive: () => (real ? real.isTourActive() : false),
    setOnTourStateChange: (cb) => {
      desiredTourStateChange = cb;
      real?.setOnTourStateChange(cb);
    },
    isTransitioning: () => (real ? real.isTransitioning() : false),
    setSectionView: (active) => {
      desiredSection = active;
      real?.setSectionView(active);
    },
    isSectionView: () => (real ? real.isSectionView() : desiredSection),
    zoomBy: (factor) => {
      real?.zoomBy(factor);
    },
    resetOverview: () => {
      real?.resetOverview();
    },
    setWeatherMode: (mode) => {
      desiredWeatherMode = mode;
      real?.setWeatherMode(mode);
    },
    getWeatherMode: () => (real ? real.getWeatherMode() : desiredWeatherMode),
    update: (dt, elapsed, motionScale, keyLight, fog, weatherState, pixelRatio) => {
      real?.update(dt, elapsed, motionScale, keyLight, fog, weatherState, pixelRatio);
    },
    setAspect: (nextAspect) => {
      aspect = nextAspect;
      stubCamera.aspect = nextAspect;
      stubCamera.updateProjectionMatrix();
      real?.setAspect(nextAspect);
    },
    dispose: () => {
      disposed = true;
      real?.dispose();
      real = null;
    },
  };

  return proxy;
}
