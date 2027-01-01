import { prefetchLandmarkBuilder } from './three/builders/lazyLandmarkBuilders';
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { AnimatePresence, LayoutGroup, m } from 'motion/react';
import { EASE_SMOOTH_OUT, toastVariants, Z } from './lib/motion';
import { adjacentRouteStop } from './lib/routeNavigation';
import { retryImport } from './lib/retryImport';
import { useCoordinateExplorer } from './hooks/useCoordinateExplorer';
import { referenceDisplayFactor } from './lib/scale';
import { syncThemeColor } from './lib/themeColor';
import {
  getSystemMotionPreference,
  shouldReduceMotion,
  subscribeToMotionPreference,
} from './lib/motionPreference';
import { getSafeArea, onSafeAreaChange } from './lib/uiSafeArea';
import { resolveAutoTheme, resolveTheme } from './lib/theme';
import {
  readInitialCoordinate,
  getLandmarkShareUrl,
  readInitialGlobeState,
  readInitialRouteId,
  resolveRouteStopIndex,
  setUrlForCoordinates,
  setUrlForGlobe,
  setUrlForLandmark,
} from './lib/urlState';
import { ambientAudio } from './audio/ambientAudio';
import { AudioVisualizerBar } from './components/AudioVisualizerBar';
import { BootSplash } from './components/BootSplash';
import { Compass } from './components/Compass';
import { FieldCallouts } from './components/FieldCallouts';
import { LandmarkCard } from './components/LandmarkCard';
import { TopBar } from './components/TopBar';
import type { MyCitylitTab } from './components/MyCitylitSheet';
import { WeatherWidget } from './components/WeatherWidget';
import { ZenHudDrawer } from './components/ZenHudDrawer';
import { GlobeHoverTooltip, globeHoverStore } from './components/GlobeHoverTooltip';
import { CinematicStampOverlays } from './components/CinematicStampOverlays';
import { LANDMARKS, PROVINCES, slugifyLandmark } from './data/landmarks';
import {
  DEFAULT_PROP_SCALES,
  formatMetres,
  referenceHeightM,
  SCALE_FACTS,
  scaleRatio,
} from './data/scaleFacts';
import { HERITAGE_ROUTES } from './data/routes';
import { getSkyEvent, getUpcomingSkyEvents } from './data/skyEvents';
import { WILDLIFE } from './data/wildlife';
import { getCoastalTideState } from './lib/tide';
import {
  createCollectionId,
  decodeSharedCollection,
  type LandmarkCollection,
} from './lib/tripPlanning';
import {
  COLLECTIONS_STORAGE_KEY,
  EGGS_STORAGE_KEY,
  ITINERARY_STORAGE_KEY,
  NOTES_STORAGE_KEY,
  SAVED_PLACES_KEY,
  VISIT_DATES_KEY,
  VISIT_DETAILS_KEY,
  ZEN_STORAGE_KEY,
  readSettings,
  readStoredCollections,
  readStoredEggs,
  readStoredItinerary,
  readStoredNotes,
  readStoredSavedPlaces,
  readStoredSet,
  readStoredVisitDates,
  readStoredVisitDetails,
  readStoredZenMode,
} from './services/appStorage';
import { deleteJournalPhoto, saveJournalPhoto } from './services/journalPhotoService';
import { getWeatherMoment } from './data/weatherMoments';
import {
  fetchLiveWeather,
  getBestMonths,
  getForecastSlots,
  getMonthCondition,
  getSASTParts,
  pad2,
  type LiveWeatherResult,
  WEATHER_CONDITIONS,
} from './data/weatherData';
import { useFieldGuideFeatures } from './hooks/useFieldGuideFeatures';
import { useFullscreenState } from './hooks/useFullscreenState';
import { useOnlineStatus, usePWARegistration } from './hooks/usePWAInstall';
import { useChromeCallbacks } from './hooks/useChromeCallbacks';
import { useCitylitBackup } from './hooks/useCitylitBackup';
import { useViewportChrome } from './hooks/useViewportChrome';
import { formatCoordinates } from './lib/formatCoordinates';
import type { CitylitEngine } from './three/CitylitEngine';
import { loadCachedThumbnails, saveCachedThumbnails } from './three/thumbnailCache';
import type { PlacesSelectionInfo, PlacesWeatherMode } from './three/placesScene';
import type {
  CitylitSettings,
  ForecastSlot,
  LandmarkNote,
  LandmarkVisitDetails,
  LiveWeatherSample,
  NoteCategory,
  PostcardFramingId,
  ResolvedTheme,
  ScaleReferenceKind,
  SavedCustomPlace,
  SkyEvent,
  WeatherConditionKey,
  WeatherDisplayState,
  WeatherMoment,
} from './types/citylit';

const EMPTY_NOTES: readonly LandmarkNote[] = [];

function readInitialLandmarkIndex(): number {
  const hash = window.location.hash.slice(1).toLowerCase();
  const requestedIndex = LANDMARKS.findIndex((lm) => slugifyLandmark(lm.k) === hash);
  const route = HERITAGE_ROUTES.find((candidate) => candidate.id === INITIAL_ROUTE_ID);
  if (route) return resolveRouteStopIndex(route.stopIndices, requestedIndex);
  if (
    INITIAL_SHARED_COLLECTION?.indices.length &&
    !INITIAL_SHARED_COLLECTION.indices.includes(requestedIndex)
  ) {
    return INITIAL_SHARED_COLLECTION.indices[0];
  }
  if (requestedIndex >= 0) return requestedIndex;
  const sharedFirst = INITIAL_SHARED_COLLECTION?.indices[0];
  if (sharedFirst !== undefined) return sharedFirst;
  try {
    const lastViewed = Number(localStorage.getItem('cl-last-landmark'));
    if (Number.isInteger(lastViewed) && lastViewed >= 0 && lastViewed < LANDMARKS.length)
      return lastViewed;
  } catch {
    // Ignore storage failures.
  }
  return 0;
}

const INITIAL_GLOBE = readInitialGlobeState(PROVINCES);
const INITIAL_ROUTE_ID = readInitialRouteId(HERITAGE_ROUTES.map((route) => route.id));
const INITIAL_SHARED_COLLECTION =
  typeof window === 'undefined'
    ? null
    : decodeSharedCollection(new URLSearchParams(window.location.search).get('collection') ?? '');

import {
  GalleryModal,
  GlobeOverlay,
  InfoDrawer,
  LazyMount,
  MyCitylitSheet,
  PassportModal,
  PlacesOverlay,
  PostcardModal,
  ScaleRulerModal,
  SearchSheet,
  SettingsModal,
} from './components/lazyOverlays';

export function App() {
  usePWARegistration();
  const isOnline = useOnlineStatus();

  const canvasHostRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<CitylitEngine | null>(null);
  const confettiCanvasRef = useRef<HTMLCanvasElement>(null);

  const [booted, setBooted] = useState(false);
  const [index, setIndex] = useState<number>(readInitialLandmarkIndex);
  const [displayIndex, setDisplayIndex] = useState<number>(readInitialLandmarkIndex);
  const displayIndexRef = useRef(displayIndex);
  const [favorites, setFavorites] = useState<Set<number>>(() => readStoredSet('cl-f'));
  const [visited, setVisited] = useState<Set<number>>(() => readStoredSet('cl-vs'));
  const [foundEggs, setFoundEggs] = useState<Set<string>>(readStoredEggs);
  const foundEggsRef = useRef(foundEggs);
  const [rulerOpen, setRulerOpen] = useState(false);
  // Captured at mount for the engine's one-time setup effect (deep-link open).
  const visitedRef = useRef(visited);
  const [settings, setSettings] = useState<CitylitSettings>(readSettings);
  const settingsRef = useRef(settings);
  const [autoResolvedTheme, setAutoResolvedTheme] = useState<'daylight' | 'dark'>(() =>
    resolveAutoTheme()
  );
  const effectiveTheme: ResolvedTheme =
    settings.theme === 'auto' ? autoResolvedTheme : resolveTheme(settings.theme);
  const [thumbnails, setThumbnails] = useState<Record<number, string>>({});

  const [soundOn, setSoundOn] = useState(false);
  const [todOpen, setTodOpen] = useState(false);
  const [timeHour, setTimeHour] = useState(() => {
    const { h, m: minutes } = getSASTParts();
    return h + minutes / 60;
  });
  /** True once the user has taken manual control of the time-of-day slider. */
  const [timeScrubbed, setTimeScrubbed] = useState(false);
  const [timeLapseActive, setTimeLapseActive] = useState(false);
  const timeHourRef = useRef(timeHour);
  const [month, setMonth] = useState(() => new Date().getMonth() + 1);
  /** Calendar day/year used by the curated sky-event calendar. */
  const [calendarDay, setCalendarDay] = useState(() => new Date().getDate());
  const [calendarYear, setCalendarYear] = useState(() => new Date().getFullYear());
  /** Real hourly forecast, used instead of the climate estimate when available. */
  const [liveForecast, setLiveForecast] = useState<ForecastSlot[] | null>(null);
  /** Most recent real observation, reused while a refresh is in flight. */
  const lastLiveRef = useRef<{ index: number; result: LiveWeatherResult } | null>(null);
  const [weatherExpanded, setWeatherExpanded] = useState(false);
  const [weatherState, setWeatherState] = useState<WeatherDisplayState>(() => {
    const lm = LANDMARKS[readInitialLandmarkIndex()];
    const { h, m: minutes } = getSASTParts();
    const q = getMonthCondition(
      readInitialLandmarkIndex(),
      new Date().getMonth() + 1,
      h + minutes / 60
    );
    return {
      condition: q.k,
      temp: q.temp,
      night: h < 6 || h >= 19,
      label: WEATHER_CONDITIONS[q.k].label,
      timeText: `${pad2(h)}:${pad2(minutes)} SAST`,
      city: lm.c.split(' · ')[0],
      source: 'Climate',
    };
  });
  const skyIsDark = [
    effectiveTheme === 'dark',
    timeHour < 6,
    timeHour >= 19,
    weatherState.night,
  ].some(Boolean);

  const { fullscreen, idleInFullscreen, exitFullscreen, handleToggleFullscreen } =
    useFullscreenState();
  const [docHidden, setDocHidden] = useState(() =>
    typeof document !== 'undefined' ? document.hidden : false
  );
  const [searchOpen, setSearchOpen] = useState(false);
  const [instantOpen, setInstantOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const galleryOpenRef = useRef(galleryOpen);
  const [passportOpen, setPassportOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [globeOpen, setGlobeOpen] = useState(INITIAL_GLOBE.open);
  const [placesOpen, setPlacesOpen] = useState(false);
  const [placesTourActive, setPlacesTourActive] = useState(false);
  const [zenMode, setZenMode] = useState(readStoredZenMode);
  const [selectedPlace, setSelectedPlace] = useState<PlacesSelectionInfo | null>(null);
  const [exploring, setExploring] = useState(false);
  const [activeProvince, setActiveProvince] = useState(INITIAL_GLOBE.province);
  const globeUrlSynced = useRef(false);
  const [placesWeatherMode, setPlacesWeatherMode] = useState<PlacesWeatherMode>('auto');

  const [postcardUrl, setPostcardUrl] = useState('');
  const [postcardLandmarkIndex, setPostcardLandmarkIndex] = useState(readInitialLandmarkIndex);
  const [postcardOpen, setPostcardOpen] = useState(false);
  const [postcardNoteId, setPostcardNoteId] = useState<string | null>(null);
  const [postcardPreviewHour, setPostcardPreviewHour] = useState(13);
  const [postcardFraming, setPostcardFraming] = useState<PostcardFramingId>('current');
  const [postcardAperture, setPostcardAperture] = useState(1);

  const [tourActive, setTourActive] = useState(false);
  const { compact, setCompact } = useViewportChrome();
  const [showDirection, setShowDirection] = useState(false);
  const [pinDropMode, setPinDropMode] = useState(false);
  const [pendingDropPos, setPendingDropPos] = useState<[number, number, number] | null>(null);
  const [activeRouteId, setActiveRouteId] = useState<string | null>(INITIAL_ROUTE_ID);
  const activeRouteIdRef = useRef<string | null>(INITIAL_ROUTE_ID);
  const [savedPlaces, setSavedPlaces] = useState<SavedCustomPlace[]>(readStoredSavedPlaces);
  const [activeExplorerCoords, setActiveExplorerCoords] = useState<{
    lat: number;
    lon: number;
  } | null>(null);
  const [notesByLandmark, setNotesByLandmark] =
    useState<Record<number, LandmarkNote[]>>(readStoredNotes);
  const notesByLandmarkRef = useRef(notesByLandmark);
  const indexRef = useRef(index);
  const [activeNoteCallout, setActiveNoteCallout] = useState<{
    id: number;
    landmarkIndex: number;
    noteId: string;
  } | null>(null);
  const [factBanner, setFactBanner] = useState<{ id: number; text: string } | null>(null);
  const factText = factBanner?.text ?? null;
  const [toastBanner, setToastBanner] = useState<{ id: number; text: string } | null>(null);
  const toastText = toastBanner?.text ?? null;
  const [hintVisible, setHintVisible] = useState(true);
  const [cineBanner, setCineBanner] = useState<{ id: number; value: number } | null>(null);
  const cineKey = cineBanner?.value ?? null;
  const [stampToast, setStampToast] = useState<{ id: number; text: string } | null>(null);
  const stampBanner = stampToast?.text ?? null;
  const [myCitylitOpen, setMyCitylitOpen] = useState(Boolean(INITIAL_SHARED_COLLECTION));
  const [myCitylitTab, setMyCitylitTab] = useState<MyCitylitTab>('plan');
  const [itinerary, setItinerary] = useState<number[]>(
    () => INITIAL_SHARED_COLLECTION?.indices ?? readStoredItinerary()
  );
  const [visitedAt, setVisitedAt] = useState<Record<number, number>>(readStoredVisitDates);
  const [visitDetails, setVisitDetails] =
    useState<Record<number, LandmarkVisitDetails>>(readStoredVisitDetails);
  const [collections, setCollections] = useState<LandmarkCollection[]>(readStoredCollections);

  const activeRoute = useMemo(
    () => HERITAGE_ROUTES.find((r) => r.id === activeRouteId) ?? null,
    [activeRouteId]
  );

  // Auto-dismissing banners are stored as id-carrying objects, so a repeat of the
  // same message re-arms its timer through a single dependency.
  const factDurationRef = useRef(5200);

  useEffect(() => {
    notesByLandmarkRef.current = notesByLandmark;
  }, [notesByLandmark]);

  useEffect(() => {
    indexRef.current = index;
  }, [index]);

  const systemReducedMotion = useSyncExternalStore(
    subscribeToMotionPreference,
    getSystemMotionPreference,
    () => false
  );
  const reducedMotion = shouldReduceMotion(settings.motion, systemReducedMotion);

  const showToast = useCallback((msg: string) => {
    ambientAudio.playUi('info');
    setToastBanner((previous) => ({ id: (previous?.id ?? 0) + 1, text: msg }));
  }, []);

  // Each auto-dismissing banner owns its timer inside an effect so the handle is
  // always released on unmount instead of leaking out of a callback.
  useEffect(() => {
    if (toastBanner === null) return;
    const timer = window.setTimeout(() => setToastBanner(null), 2600);
    return () => window.clearTimeout(timer);
  }, [toastBanner]);

  useEffect(() => {
    if (factBanner === null) return;
    const timer = window.setTimeout(() => setFactBanner(null), factDurationRef.current);
    return () => window.clearTimeout(timer);
  }, [factBanner]);

  useEffect(() => {
    if (activeNoteCallout === null) return;
    const timer = window.setTimeout(() => setActiveNoteCallout(null), 8500);
    return () => window.clearTimeout(timer);
  }, [activeNoteCallout]);

  useEffect(() => {
    if (stampToast === null) return;
    const timer = window.setTimeout(() => setStampToast(null), 2200);
    return () => window.clearTimeout(timer);
  }, [stampToast]);

  useEffect(() => {
    if (cineBanner === null) return;
    const timer = window.setTimeout(() => setCineBanner(null), 2200);
    return () => window.clearTimeout(timer);
  }, [cineBanner]);
  const clearBannersForWildlife = useCallback(() => {
    setFactBanner(null);
    setActiveNoteCallout(null);
  }, []);

  const showFact = useCallback((text: string) => {
    ambientAudio.playUi('subtle', { intensity: 0.7 });
    setActiveNoteCallout(null);
    factDurationRef.current = 5200;
    setFactBanner((previous) => ({ id: (previous?.id ?? 0) + 1, text }));
  }, []);

  const {
    cutawayActive,
    setCutawayActive,
    cutawayDepth,
    setCutawayDepth,
    cutawaySupported,
    setCutawaySupported,
    stargazingActive,
    setStargazingActive,
    activeMoodId,
    setActiveMoodId,
    eraMorph,
    stormFrontsVisible,
    setStormFrontsVisible,
    flythroughRouteId,
    setFlythroughRouteId,
    flythroughState,
    sightedWildlifeIds,
    setSightedWildlifeIds,
    wildlifeCard,
    setWildlifeCard,
    passportStatuses,
    setPassportStatuses,
    handleWildlifeTap,
    handleSetPassportStatus,
    handleApplyAtmosphereMood,
    handleChangeEraMorph,
    resetForLandmarkSelect,
    handleStartFlythrough,
    handleToggleFlythroughPlay,
    handleSeekFlythrough,
    handleStopFlythrough,
  } = useFieldGuideFeatures({
    engineRef,
    booted,
    globeOpen,
    placesOpen,
    month,
    timeHour,
    index,
    liveWeather: weatherState.live,
    initialLandmarkName: LANDMARKS[readInitialLandmarkIndex()].k,
    initialRouteId: INITIAL_ROUTE_ID,
    showFact,
    showToast,
    clearBannersForWildlife,
    setVisited,
    setTimeLapseActive,
    setTimeScrubbed,
    setTimeHour,
    setMonth,
  });

  const addFoundEgg = useCallback((id: string) => {
    setFoundEggs((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  }, []);

  const resetEggs = useCallback(() => {
    setFoundEggs(new Set<string>());
    try {
      localStorage.removeItem(EGGS_STORAGE_KEY);
    } catch {
      // Ignore storage failures
    }
    engineRef.current?.setFoundEggs(new Set<string>());
    showToast('Hidden details cleared');
  }, [showToast]);

  const showUserNoteCallout = useCallback((landmarkIndex: number, noteId: string) => {
    ambientAudio.playUi('subtle', { intensity: 0.8 });
    setFactBanner(null);
    setActiveNoteCallout((previous) => ({
      id: (previous?.id ?? 0) + 1,
      landmarkIndex,
      noteId,
    }));
  }, []);

  const launchConfetti = useCallback(() => {
    void retryImport(() => import('./lib/confetti'))
      .then(({ launchConfettiBurst }) => {
        launchConfettiBurst(confettiCanvasRef.current, reducedMotion);
      })
      .catch(() => {});
  }, [reducedMotion]);

  const selectLandmark = useCallback(
    (nextIndex: number, opts: { cinematic?: boolean; immediate?: boolean } = {}) => {
      const wrapped = ((nextIndex % LANDMARKS.length) + LANDMARKS.length) % LANDMARKS.length;
      setIndex(wrapped);
      try {
        localStorage.setItem('cl-last-landmark', String(wrapped));
      } catch {
        // Ignore storage failures.
      }
      setFactBanner(null);
      setActiveNoteCallout(null);
      setPinDropMode(false);
      setPendingDropPos(null);
      resetForLandmarkSelect(wrapped);
      engineRef.current?.setPinDropMode(false);
      setUrlForLandmark(slugifyLandmark(LANDMARKS[wrapped].k), activeRouteIdRef.current);
      engineRef.current?.setUserNotes(wrapped, notesByLandmarkRef.current[wrapped] ?? []);
      if (opts.immediate) engineRef.current?.showLandmarkImmediate(wrapped);
      else engineRef.current?.transitionToLandmark(wrapped);
      if (opts.cinematic && !reducedMotion) {
        setCineBanner((previous) => ({ id: (previous?.id ?? 0) + 1, value: Date.now() }));
      }
    },
    [reducedMotion, resetForLandmarkSelect]
  );

  const selectLandmarkFromGlobe = useCallback(
    (pickedIndex: number) => {
      ambientAudio.playUi('open');
      globeHoverStore.set(null);
      if (engineRef.current?.globe.isOpen) engineRef.current.closeGlobe();
      setGlobeOpen(false);
      selectLandmark(pickedIndex, { cinematic: true });
    },
    [selectLandmark]
  );

  // Initialize Three.js engine once. The engine and its Three.js chunk are
  // dynamically imported so the DOM UI can paint before the WebGL bundle loads.
  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;

    let unmounted = false;
    const initialOsmAbort = new AbortController();
    let engine: CitylitEngine | null = null;
    let cancelThumbs: (() => void) | null = null;
    let thumbTimer = 0;
    let prewarmTimer = 0;

    const onVisibility = () => {
      setDocHidden(document.hidden);
      ambientAudio.handleVisibilityChange(document.hidden);
    };
    document.addEventListener('visibilitychange', onVisibility);

    // Start only the selected builder alongside the engine. Its loader shares
    // the pending import with Engine.create and retries on demand after failure.
    const initialIdx = readInitialLandmarkIndex();
    prefetchLandmarkBuilder(LANDMARKS[initialIdx].k);
    void retryImport(() => import('./three/CitylitEngine'))
      .then(async ({ CitylitEngine: Engine }) => {
        if (unmounted) return;

        const instance = await Engine.create(
          host,
          {
            onFirstInteract: () => setHintVisible(false),
            onFactDot: (text) => showFact(text),
            onWildlifeTap: handleWildlifeTap,
            onHiddenDetailFound: (id, label, fact) => {
              addFoundEgg(id);
              ambientAudio.playUi('success', { intensity: 0.85 });
              ambientAudio.vibrate(18);
              factDurationRef.current = 6200;
              setFactBanner((previous) => ({
                id: (previous?.id ?? 0) + 1,
                text: `${label} — ${fact}`,
              }));
              launchConfetti();
              showToast('Hidden detail found');
            },
            onUserNotePin: (noteId) => showUserNoteCallout(displayIndexRef.current, noteId),
            onPinDropPosition: (pos) => {
              setPinDropMode(false);
              if (pos) {
                setPendingDropPos(pos);
                ambientAudio.playUi('tap', { intensity: 0.8 });
                showToast('3D point locked — write your note');
              }
            },
            onGlobePinHover: (pinIndex, x, y) => {
              globeHoverStore.set((prev) => {
                if (pinIndex === null) return prev === null ? prev : null;
                const px = x ?? 0;
                const py = y ?? 0;
                if (
                  prev &&
                  prev.index === pinIndex &&
                  Math.abs(prev.x - px) < 8 &&
                  Math.abs(prev.y - py) < 8
                ) {
                  return prev;
                }
                return { index: pinIndex, x: px, y: py };
              });
            },
            onGlobeReset: () => setActiveProvince('All'),
            onLandmarkMounted: (mountedIndex) => {
              displayIndexRef.current = mountedIndex;
              setDisplayIndex(mountedIndex);
            },
            onSelectLandmarkFromGlobe: selectLandmarkFromGlobe,
            onSelectPlaceSlice: (info) => {
              setSelectedPlace(info);
            },
            onOpenLandmarkFromPlaces: (pickedIndex) => {
              instance.closePlaces();
              setPlacesOpen(false);
              setPlacesTourActive(false);
              selectLandmark(pickedIndex, { cinematic: true });
            },
          },
          { initialLandmarkIndex: initialIdx }
        );
        engine = instance;
        engineRef.current = instance;
        instance.places.setOnTourStateChange(({ highlightIndex, active }) => {
          setPlacesTourActive(active);
          setSelectedPlace((prev) =>
            prev ? { ...prev, highlightIndex: highlightIndex ?? undefined } : prev
          );
        });
        // Clipping planes are not forwarded by the WebGPU scene renderer.
        setCutawaySupported(instance.rendererBackend !== 'webgpu');
        instance.setPaused(document.hidden || galleryOpenRef.current);

        const initialTheme = resolveTheme(readSettings().theme);
        document.documentElement.dataset.theme = initialTheme;
        instance.setTheme(initialTheme, true);
        instance.setSeasonMonth(new Date().getMonth() + 1, true);
        instance.setFoundEggs(foundEggsRef.current);
        const initialSettings = settingsRef.current;
        instance.applyQuality(initialSettings.quality);
        instance.setFpsCap(initialSettings.fpsCap ?? 'auto');
        instance.setWildlifeEnabled(initialSettings.wildlife ?? true);
        instance.setHiddenDetailsEnabled(initialSettings.hiddenDetails ?? true);
        instance.setScaleReference(
          initialSettings.scaleMode ? (initialSettings.scaleReference ?? 'person') : null
        );
        instance.setPropScales(initialSettings.propScales ?? DEFAULT_PROP_SCALES, true);
        instance.setDebugBounds(initialSettings.debugBounds ?? false);
        for (const [lmKey, lmNotes] of Object.entries(notesByLandmarkRef.current)) {
          instance.setUserNotes(Number(lmKey), lmNotes);
        }
        const initialCoord = readInitialCoordinate();
        if (initialCoord) {
          setActiveExplorerCoords(initialCoord);
          void retryImport(() => import('./services/osmService'))
            .then(({ loadOsmPlace }) => loadOsmPlace(initialCoord, 400, initialOsmAbort.signal))
            .then((data) => {
              if (unmounted || initialOsmAbort.signal.aborted) return;
              const info = instance.openOsmPlace(data);
              setSelectedPlace(info);
              setPlacesOpen(true);
            });
        } else {
          instance.showLandmarkImmediate(initialIdx);
          // Wait behind the splash while the first landmark's shader programs link
          // instead of freezing the first rendered frame for seconds.
          await instance.waitForActiveShaders();
          if (unmounted) return;
          if (INITIAL_GLOBE.open) {
            instance.openGlobe(visitedRef.current);
            instance.globe.setActiveProvince(INITIAL_GLOBE.province);
            if (INITIAL_GLOBE.province !== 'All') {
              instance.globe.flyToProvince(INITIAL_GLOBE.province);
            }
            setGlobeOpen(true);
          }
        }
        if (initialCoord || INITIAL_GLOBE.open || galleryOpenRef.current) {
          await new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
          );
        } else {
          await instance.waitForFirstLandmarkFrame();
        }
        if (unmounted) return;
        setBooted(true);
        // Let the splash fade out before starting the optional landmark
        // prewarm; each compiled material can block a task on slow drivers.
        prewarmTimer = window.setTimeout(() => {
          if (!unmounted) instance.prewarmShaders();
        }, 700);

        void loadCachedThumbnails(initialTheme).then((cached) => {
          if (unmounted) return;
          const accumulated: Record<number, string> = cached ? { ...cached } : {};
          if (cached && Object.keys(cached).length > 0) {
            setThumbnails(cached);
          }
          if (cached && Object.keys(cached).length >= LANDMARKS.length) {
            return;
          }
          thumbTimer = window.setTimeout(() => {
            if (unmounted) return;
            // Fill missing thumbnails only after a long idle spell, sliced and shader-gated.
            cancelThumbs = instance.generateThumbnailsAsync(
              (batch) => {
                Object.assign(accumulated, batch);
                setThumbnails((prev) => ({ ...prev, ...batch }));
              },
              () => {
                if (!unmounted) {
                  void saveCachedThumbnails(initialTheme, accumulated);
                }
              },
              { background: true }
            );
          }, 2200);
        });
      })
      .catch((error: unknown) => {
        if (!unmounted) {
          // Leave the UI usable (search/info/offline media) if WebGL fails.
          console.error('Failed to load the 3D engine', error);
          setBooted(true);
        }
      });

    return () => {
      unmounted = true;
      initialOsmAbort.abort();
      window.clearTimeout(thumbTimer);
      window.clearTimeout(prewarmTimer);
      cancelThumbs?.();
      document.removeEventListener('visibilitychange', onVisibility);
      engine?.dispose();
      engineRef.current = null;
    };
  }, [
    selectLandmark,
    selectLandmarkFromGlobe,
    showFact,
    showToast,
    showUserNoteCallout,
    addFoundEgg,
    handleWildlifeTap,
    launchConfetti,
    setCutawaySupported,
  ]);

  // Pause WebGL render loop while tab is hidden or full-screen opaque gallery covers viewport
  useEffect(() => {
    galleryOpenRef.current = galleryOpen;
    engineRef.current?.setPaused(docHidden || galleryOpen);
  }, [docHidden, galleryOpen]);

  // Dynamically update resolved theme from local wall-clock time when 'auto' is selected.
  // The 30s poll keeps the day/night palette within half a minute of the real
  // sunrise/sunset boundary; focus and visibility resume settle it immediately.
  useEffect(() => {
    const sync = () => setAutoResolvedTheme(resolveAutoTheme());
    const onResume = () => {
      if (!document.hidden) sync();
    };
    let interval = 0;
    if (settings.theme === 'auto') {
      sync();
      interval = window.setInterval(sync, 30_000);
      document.addEventListener('visibilitychange', onResume);
      window.addEventListener('focus', onResume);
    }
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onResume);
      window.removeEventListener('focus', onResume);
    };
  }, [settings.theme]);

  // Sync audio & engine settings
  useEffect(() => {
    document.body.classList.toggle('rm', reducedMotion);
    ambientAudio.setPreferences({
      volume: settings.volume / 100,
      mixer: settings.mixer,
      haptics: settings.haptics,
      reducedMotion,
      uiSounds: settings.uiSounds,
      ambientLayers: {
        wildlife: settings.ambientWildlife ?? true,
        coastalWind: settings.ambientCoastalWind ?? true,
      },
    });
    document.documentElement.dataset.theme = effectiveTheme;
    syncThemeColor(effectiveTheme, document);
    engineRef.current?.applyQuality(settings.quality);
    engineRef.current?.setFpsCap(settings.fpsCap ?? 'auto');
    engineRef.current?.setTheme(effectiveTheme);
    engineRef.current?.setMotionPreferences(reducedMotion);
    engineRef.current?.setTiltEnabled(settings.tilt);
    engineRef.current?.setCinematic(settings.cinematic);
    settingsRef.current = settings;
    engineRef.current?.setScaleReference(
      settings.scaleMode ? (settings.scaleReference ?? 'person') : null
    );
    engineRef.current?.setPropScales(settings.propScales ?? DEFAULT_PROP_SCALES);
    engineRef.current?.setDebugBounds(settings.debugBounds ?? false);
    engineRef.current?.setWildlifeEnabled(settings.wildlife ?? true);
    engineRef.current?.setHiddenDetailsEnabled(settings.hiddenDetails ?? true);
    try {
      localStorage.setItem('cl-st', JSON.stringify(settings));
    } catch {
      // Ignore storage failures
    }
  }, [settings, effectiveTheme, reducedMotion]);

  useEffect(() => {
    foundEggsRef.current = foundEggs;
    engineRef.current?.setFoundEggs(foundEggs);
    try {
      if (foundEggs.size === 0) window.localStorage.removeItem(EGGS_STORAGE_KEY);
      else window.localStorage.setItem(EGGS_STORAGE_KEY, JSON.stringify([...foundEggs]));
    } catch {
      // Ignore storage failures.
    }
  }, [foundEggs]);

  // Persist user data here rather than inside state updaters: React may re-run an
  // updater more than once, and storage writes must not be duplicated.
  useEffect(() => {
    try {
      if (favorites.size === 0) window.localStorage.removeItem('cl-f');
      else window.localStorage.setItem('cl-f', JSON.stringify([...favorites]));
    } catch {
      // Ignore storage failures.
    }
  }, [favorites]);

  useEffect(() => {
    try {
      window.localStorage.setItem(ZEN_STORAGE_KEY, zenMode ? '1' : '0');
    } catch {
      // Ignore storage failures.
    }
  }, [zenMode]);

  // Update weather & Three.js sky whenever index/month/timeHour changes
  useEffect(() => {
    const lm = LANDMARKS[index];
    const city = lm.c.split(' · ')[0];
    const { h, m: minutes } = getSASTParts();
    const isNow =
      Math.abs(timeHour - (h + minutes / 60)) < 0.7 && month === new Date().getMonth() + 1;
    const cond = getMonthCondition(index, month, timeHour);
    const night = timeHour < 6 || timeHour >= 19;

    const applyState = (
      k: WeatherConditionKey,
      temp: number,
      isNight: boolean,
      source: string,
      sample?: LiveWeatherSample,
      label?: string,
      nextForecast?: ForecastSlot[]
    ) => {
      const live = source === 'Live' ? sample : undefined;
      setWeatherState({
        condition: k,
        temp,
        night: isNight,
        label: label ?? WEATHER_CONDITIONS[k].label,
        timeText: `${pad2(Math.floor(timeHour))}:${pad2(Math.floor((timeHour % 1) * 60))} SAST`,
        city,
        source,
        live,
      });
      setLiveForecast(live && nextForecast?.length ? nextForecast : null);
      if (live) {
        engineRef.current?.setLiveWeather(live, timeHour);
      } else {
        engineRef.current?.setWeather(k, isNight, timeHour);
      }
    };

    const applyLive = (result: LiveWeatherResult) => {
      lastLiveRef.current = { index, result };
      applyState(
        result.condition,
        result.temp,
        result.night,
        'Live',
        result.sample,
        result.label,
        result.forecast
      );
    };

    engineRef.current?.setSeasonMonth(month);
    const cached = lastLiveRef.current;
    if (isNow && isOnline && cached?.index === index) {
      // Keep the scene on real conditions while the next observation loads.
      applyLive(cached.result);
    } else {
      applyState(cond.k, cond.temp, night, 'Climate');
    }

    if (isNow && isOnline && !timeLapseActive) {
      let cancelled = false;
      fetchLiveWeather(index)
        .then((live) => {
          if (!cancelled) applyLive(live);
        })
        .catch(() => {
          // Keep the last observation, or the climatology estimate, on failure
        });
      return () => {
        cancelled = true;
      };
    }
    return undefined;
  }, [index, month, timeHour, isOnline, timeLapseActive]);

  // The dated sky calendar and the real-condition weather moments both feed
  // the same weather scene: one drives the sky, the other the ground weather.
  const skyEvent = useMemo<SkyEvent | null>(
    () => getSkyEvent(month, calendarDay, calendarYear),
    [month, calendarDay, calendarYear]
  );
  const upcomingSkyEvents = useMemo(
    () => getUpcomingSkyEvents(month, calendarDay, calendarYear, 3),
    [month, calendarDay, calendarYear]
  );
  const weatherMoment = useMemo<WeatherMoment | null>(
    () =>
      weatherState.live ? getWeatherMoment(LANDMARKS[index]?.k ?? '', weatherState.live) : null,
    [index, weatherState.live]
  );

  // `booted` is read here so the scene effects are replayed once the
  // dynamically imported engine finishes initialising.
  useEffect(() => {
    if (!booted) return;
    engineRef.current?.setSkyEvent(skyEvent);
    engineRef.current?.setWeatherMoment(weatherMoment);
    engineRef.current?.setLunarDate(calendarYear, month, calendarDay);
  }, [skyEvent, weatherMoment, calendarYear, month, calendarDay, booted]);

  useEffect(() => {
    timeHourRef.current = timeHour;
  }, [timeHour]);

  useEffect(() => {
    engineRef.current?.setTimeLapsePlaying(
      timeLapseActive && !docHidden && !globeOpen && !placesOpen
    );
  }, [timeLapseActive, docHidden, globeOpen, placesOpen]);

  useEffect(() => {
    if (!globeOpen && !placesOpen && !fullscreen) {
      const id = window.requestAnimationFrame(() => {
        engineRef.current?.refreshFraming();
      });
      return () => window.cancelAnimationFrame(id);
    }
    return undefined;
  }, [fullscreen, globeOpen, placesOpen]);

  // HUD coverage drives the stage composition: the diorama is framed inside
  // the free area of the viewport instead of hiding behind a drawer.
  useEffect(() => {
    if (!booted) return undefined;
    const push = () => {
      engineRef.current?.setUiInsets(getSafeArea());
    };
    push();
    return onSafeAreaChange(push);
  }, [booted]);

  // 24-hour atmospheric Time Lapse cycle
  useEffect(() => {
    if (!timeLapseActive || docHidden || globeOpen || placesOpen) return undefined;
    let raf = 0;
    let last = performance.now();
    let lastUiSync = last;
    let curHour = timeHourRef.current;

    const step = (now: number) => {
      const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
      last = now;
      curHour = (curHour + dt * 2.2) % 24;
      engineRef.current?.setSunAltitudeFromSlider(curHour);
      if (now - lastUiSync >= 280) {
        lastUiSync = now;
        setTimeHour(curHour);
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [timeLapseActive, docHidden, globeOpen, placesOpen]);

  // Keep the scene on SAST real time until the user takes manual control
  useEffect(() => {
    if (timeScrubbed || timeLapseActive) return undefined;
    const timer = window.setInterval(() => {
      const { h, m: minutes } = getSASTParts();
      setTimeHour(h + minutes / 60);
    }, 60000);
    return () => window.clearInterval(timer);
  }, [timeScrubbed, timeLapseActive]);

  // Stamp Explorer Passport after lingering 3 seconds on a landmark
  useEffect(() => {
    let timer = 0;
    if (!visited.has(index))
      timer = window.setTimeout(() => {
        const next = new Set(visited);
        next.add(index);
        setVisited(next);
        try {
          localStorage.setItem('cl-vs', JSON.stringify([...next]));
        } catch {
          // Ignore storage failures
        }
        if (!visitedAt[index]) {
          const dates = { ...visitedAt, [index]: Date.now() };
          setVisitedAt(dates);
          try {
            localStorage.setItem(VISIT_DATES_KEY, JSON.stringify(dates));
          } catch {
            // Ignore storage failures
          }
        }
        setStampToast((previous) => ({ id: (previous?.id ?? 0) + 1, text: LANDMARKS[index].k }));
        launchConfetti();
      }, 3000);
    return () => window.clearTimeout(timer);
  }, [index, visited, visitedAt, launchConfetti]);

  // Auto-tour follows the active curated route, or the full atlas when no route is selected.
  // Pausing while the document is hidden avoids advancing through places off-screen.
  useEffect(() => {
    if (!tourActive) return undefined;
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      const route = HERITAGE_ROUTES.find((candidate) => candidate.id === activeRouteIdRef.current);
      const stops = route?.stopIndices;
      if (!stops?.length) {
        selectLandmark(index + 1, { cinematic: true });
        return;
      }
      const nextStop = adjacentRouteStop(stops, index);
      if (nextStop !== null) selectLandmark(nextStop, { cinematic: true });
    }, 18000);
    return () => window.clearInterval(timer);
  }, [tourActive, index, selectLandmark]);

  // Sync visited set to Places 3D highlights when passport stamps update
  useEffect(() => {
    engineRef.current?.places.refreshVisited(visited);
  }, [visited]);

  // Keep 3D directional indicator aligned with the landmark currently shown
  // by the card, so it doesn't jump ahead during the model dissolve.
  useEffect(() => {
    engineRef.current?.setDirectionGuide(showDirection && !fullscreen, displayIndex);
  }, [showDirection, displayIndex, fullscreen]);

  useEffect(() => {
    engineRef.current?.globe.setActiveRoute(
      activeRoute ? activeRoute.stopIndices : [],
      activeRoute?.color ?? '#e8b04a'
    );
  }, [activeRoute]);

  // Global keyboard shortcuts
  // The listener subscribes once; the effect event reads the latest
  // navigation state on every key press without re-attaching the handler.
  const onGlobalKey = useEffectEvent((e: KeyboardEvent) => {
    if (
      e.target instanceof HTMLInputElement ||
      e.target instanceof HTMLTextAreaElement ||
      galleryOpen
    ) {
      return;
    }
    if (placesOpen) {
      if (e.key === 'ArrowRight') {
        const next = engineRef.current?.places.stepSlice(1, activeProvince);
        if (next) {
          engineRef.current?.focusPlaceSiteAudio(next.landmarkIndex);
          setSelectedPlace(next);
        }
        return;
      }
      if (e.key === 'ArrowLeft') {
        const prev = engineRef.current?.places.stepSlice(-1, activeProvince);
        if (prev) {
          engineRef.current?.focusPlaceSiteAudio(prev.landmarkIndex);
          setSelectedPlace(prev);
        }
        return;
      }
      if (e.key === 'Enter' && selectedPlace) {
        engineRef.current?.closePlaces();
        setPlacesOpen(false);
        selectLandmark(selectedPlace.landmarkIndex, { cinematic: true });
        return;
      }
    }
    const modalFree = !(
      globeOpen ||
      placesOpen ||
      settingsOpen ||
      passportOpen ||
      searchOpen ||
      postcardOpen ||
      infoOpen
    );
    if (e.key === 'ArrowRight' || e.key === ']') selectLandmark(index + 1);
    else if (e.key === 'ArrowLeft' || e.key === '[') selectLandmark(index - 1);
    else if (e.key === ' ') {
      if (modalFree) {
        e.preventDefault();
        ambientAudio.playUi('toggle');
        setTourActive((v) => !v);
      }
    } else if (e.key === 'p' || e.key === 'P') {
      if (modalFree) {
        e.preventDefault();
        const stepped = engineRef.current?.stepInteractivePin(e.shiftKey ? -1 : 1);
        if (stepped?.kind === 'note' && stepped.noteId) {
          showUserNoteCallout(index, stepped.noteId);
        } else if (stepped?.kind === 'fact' && stepped.text) {
          showFact(stepped.text);
        }
      }
    } else if (e.key === 'r' || e.key === 'R' || e.key === '0') {
      if (modalFree || infoOpen) {
        engineRef.current?.frameCurrentLandmark();
      }
    } else if (e.key === 's' || e.key === 'S') {
      if (modalFree && !rulerOpen) {
        e.preventDefault();
        ambientAudio.playUi('toggle');
        setSettings((prev) => ({ ...prev, scaleMode: !prev.scaleMode }));
      }
    } else if (e.key === 'z' || e.key === 'Z') {
      if (modalFree && !rulerOpen && !myCitylitOpen && !fullscreen) {
        e.preventDefault();
        ambientAudio.playUi('toggle');
        setWeatherExpanded(false);
        setTodOpen(false);
        setZenMode((prev) => !prev);
      }
    } else if (e.key === '/') {
      e.preventDefault();
      setInstantOpen(true);
      setSearchOpen(true);
    } else if (e.key === 'Escape') {
      if (settingsOpen) setSettingsOpen(false);
      else if (postcardOpen) setPostcardOpen(false);
      else if (passportOpen) setPassportOpen(false);
      else if (searchOpen) setSearchOpen(false);
      else if (infoOpen) setInfoOpen(false);
      else if (placesOpen) {
        ambientAudio.playUi('close');
        engineRef.current?.closePlaces();
        setPlacesOpen(false);
      } else if (globeOpen) {
        ambientAudio.playUi('close');
        engineRef.current?.closeGlobe();
        setGlobeOpen(false);
      } else if (rulerOpen) {
        setRulerOpen(false);
      } else if (activeNoteCallout) {
        setActiveNoteCallout(null);
      } else if (fullscreen) exitFullscreen();
    }
  });

  useEffect(() => {
    window.addEventListener('keydown', onGlobalKey);
    return () => window.removeEventListener('keydown', onGlobalKey);
  }, []);

  // Mirror globe state into the URL for deep-linking. Skip the first run so an
  // incoming `?lat=&lon=` coordinate link isn't clobbered on mount.
  useEffect(() => {
    if (!globeUrlSynced.current) {
      globeUrlSynced.current = true;
      return;
    }
    setUrlForGlobe(globeOpen, activeProvince);
  }, [globeOpen, activeProvince]);

  const toggleFavorite = useCallback(
    (targetIndex: number) => {
      ambientAudio.playUi(favorites.has(targetIndex) ? 'toggle' : 'success', { intensity: 0.75 });
      setFavorites((prev) => {
        const next = new Set(prev);
        if (next.has(targetIndex)) next.delete(targetIndex);
        else next.add(targetIndex);
        return next;
      });
      ambientAudio.vibrate(10);
    },
    [favorites]
  );

  const persistNotes = useCallback((next: Record<number, LandmarkNote[]>) => {
    try {
      localStorage.setItem(NOTES_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }, []);

  const handleAddNote = useCallback(
    (
      text: string,
      category: NoteCategory = 'memory',
      customPosition?: readonly [number, number, number],
      targetIndex = index,
      photoId?: string
    ) => {
      const existing = notesByLandmarkRef.current[targetIndex] ?? [];
      const position: [number, number, number] = customPosition
        ? [customPosition[0], customPosition[1], customPosition[2]]
        : (engineRef.current?.computeDefaultNotePosition(targetIndex, existing.length) ?? [
            Number((Math.cos(existing.length * 2.4) * 2.4).toFixed(2)),
            2.2,
            Number((Math.sin(existing.length * 2.4) * 2.4).toFixed(2)),
          ]);
      const newNote: LandmarkNote = {
        id:
          typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID()
            : `note-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        text,
        category,
        ...(photoId ? { photoId } : {}),
        position,
        createdAt: Date.now(),
      };
      const updatedList = [...existing, newNote];
      const next = { ...notesByLandmarkRef.current, [targetIndex]: updatedList };
      setNotesByLandmark(next);
      persistNotes(next);
      setPendingDropPos(null);
      setPinDropMode(false);
      engineRef.current?.setPinDropMode(false);
      engineRef.current?.setUserNotes(targetIndex, updatedList, newNote.id);
      ambientAudio.playUi('success', { intensity: 0.72 });
      ambientAudio.vibrate(10);
      showToast('Pinned private note in 3D');
    },
    [index, persistNotes, showToast]
  );

  const handleAddPhotoMemory = useCallback(
    async (file: File, caption: string, targetIndex: number) => {
      let saved: { id: string; blob: Blob } | null = null;
      try {
        saved = await saveJournalPhoto(file);
        handleAddNote(
          caption || `Photo memory at ${LANDMARKS[targetIndex].k}`,
          'photo',
          undefined,
          targetIndex,
          saved.id
        );
      } catch (error) {
        if (saved) void deleteJournalPhoto(saved.id);
        showToast(error instanceof Error ? error.message : 'Could not save this photo');
      }
    },
    [handleAddNote, showToast]
  );

  const handleUpdateNote = useCallback(
    (noteId: string, text: string, targetIndex = index) => {
      const existing = notesByLandmarkRef.current[targetIndex] ?? [];
      const updatedList = existing.map((n) => (n.id === noteId ? { ...n, text } : n));
      const next = { ...notesByLandmarkRef.current, [targetIndex]: updatedList };
      setNotesByLandmark(next);
      persistNotes(next);
      engineRef.current?.setUserNotes(targetIndex, updatedList);
      ambientAudio.playUi('tap', { intensity: 0.65 });
      showToast('Note updated');
    },
    [index, persistNotes, showToast]
  );

  const handleDeleteNote = useCallback(
    (noteId: string, targetIndex = index) => {
      const existing = notesByLandmarkRef.current[targetIndex] ?? [];
      const removedNote = existing.find((note) => note.id === noteId);
      if (removedNote?.photoId) void deleteJournalPhoto(removedNote.photoId);
      const updatedList = existing.filter((n) => n.id !== noteId);
      const next = { ...notesByLandmarkRef.current };
      if (updatedList.length > 0) next[targetIndex] = updatedList;
      else delete next[targetIndex];
      setNotesByLandmark(next);
      persistNotes(next);
      engineRef.current?.setUserNotes(targetIndex, updatedList);
      setActiveNoteCallout((prev) =>
        prev && prev.landmarkIndex === targetIndex && prev.noteId === noteId ? null : prev
      );
      ambientAudio.playUi('toggle');
      showToast('Note removed');
    },
    [index, persistNotes, showToast]
  );

  const handleFocusNote = useCallback(
    (noteId: string, targetIndex = index) => {
      engineRef.current?.focusUserNote(noteId);
      showUserNoteCallout(targetIndex, noteId);
    },
    [index, showUserNoteCallout]
  );

  const handleStepPin = useCallback(
    (dir: 1 | -1, targetIndex = index) => {
      const stepped = engineRef.current?.stepInteractivePin(dir);
      if (stepped?.kind === 'note' && stepped.noteId) {
        showUserNoteCallout(targetIndex, stepped.noteId);
      } else if (stepped?.kind === 'fact' && stepped.text) {
        showFact(stepped.text);
      }
    },
    [index, showFact, showUserNoteCallout]
  );

  const handleJumpToNote = useCallback(
    (landmarkIndex: number, noteId: string) => {
      if (globeOpen) engineRef.current?.closeGlobe();
      if (placesOpen) engineRef.current?.closePlaces();
      setGlobeOpen(false);
      setPlacesOpen(false);
      if (landmarkIndex !== index) {
        selectLandmark(landmarkIndex, { cinematic: true });
        window.setTimeout(() => {
          engineRef.current?.focusUserNote(noteId);
          showUserNoteCallout(landmarkIndex, noteId);
        }, 620);
      } else {
        engineRef.current?.focusUserNote(noteId);
        showUserNoteCallout(landmarkIndex, noteId);
      }
    },
    [globeOpen, placesOpen, index, selectLandmark, showUserNoteCallout]
  );

  const handleSelectRoute = useCallback(
    (routeId: string | null) => {
      activeRouteIdRef.current = routeId;
      setActiveRouteId(routeId);
      setUrlForLandmark(slugifyLandmark(LANDMARKS[index].k), routeId);
      if (!routeId) {
        showToast('Heritage route cleared');
        return;
      }
      const route = HERITAGE_ROUTES.find((r) => r.id === routeId);
      if (!route) return;
      showToast(`Following ${route.name}`);
      if (!route.stopIndices.includes(index)) {
        selectLandmark(route.stopIndices[0], { cinematic: true });
      }
    },
    [index, selectLandmark, showToast]
  );

  const stepRouteStop = useCallback(
    (direction: 1 | -1, fromIndex = index) => {
      if (!activeRoute || activeRoute.stopIndices.length === 0) return;
      const nextStop = adjacentRouteStop(activeRoute.stopIndices, fromIndex, direction);
      if (nextStop !== null) selectLandmark(nextStop, { cinematic: true });
    },
    [activeRoute, index, selectLandmark]
  );

  const handleViewRouteOnGlobe = useCallback(
    (routeId: string) => {
      const route = HERITAGE_ROUTES.find((r) => r.id === routeId);
      if (!route || !engineRef.current) return;
      activeRouteIdRef.current = routeId;
      setActiveRouteId(routeId);
      setUrlForLandmark(slugifyLandmark(LANDMARKS[index].k), routeId);
      setSearchOpen(false);
      setInfoOpen(false);
      setWeatherExpanded(false);
      if (engineRef.current.places.isOpen) engineRef.current.closePlaces();
      setPlacesOpen(false);
      engineRef.current.openGlobe(visited);
      engineRef.current.globe.setActiveRoute(route.stopIndices, route.color);
      setGlobeOpen(true);
    },
    [visited, index]
  );

  const handleShareUrl = useCallback(
    async (url: string, title: string) => {
      if (navigator.share) {
        try {
          await navigator.share({ title: `${title} · Citylit`, url });
          return;
        } catch {
          // Fall through to clipboard if sharing was cancelled or unavailable.
        }
      }
      try {
        await navigator.clipboard.writeText(url);
        showToast('Collection link copied');
      } catch {
        showToast('Could not copy the link');
      }
    },
    [showToast]
  );

  const handleToggleSound = useCallback(() => {
    const enabled = ambientAudio.toggle();
    setSoundOn(enabled);
    if (enabled) ambientAudio.playUi('toggle');
  }, []);

  const ambientSoundProps = useMemo(() => {
    const toggleLayer = (layer: 'wildlife' | 'coastalWind', next: boolean) => {
      const key = layer === 'wildlife' ? 'ambientWildlife' : 'ambientCoastalWind';
      setSettings((prev) => ({ ...prev, [key]: next }));
      ambientAudio.setLayerToggles({ [layer]: next });
      if (next && !ambientAudio.isEnabled()) setSoundOn(ambientAudio.setEnabled(true));
    };
    return {
      soundOn,
      ambientWildlifeOn: settings.ambientWildlife ?? true,
      ambientCoastalWindOn: settings.ambientCoastalWind ?? true,
      volume: settings.volume,
      onToggleSound: handleToggleSound,
      onToggleAmbientWildlife: (next: boolean) => toggleLayer('wildlife', next),
      onToggleAmbientCoastalWind: (next: boolean) => toggleLayer('coastalWind', next),
      onChangeVolume: (volume: number) => setSettings((prev) => ({ ...prev, volume })),
    };
  }, [
    soundOn,
    settings.ambientWildlife,
    settings.ambientCoastalWind,
    settings.volume,
    handleToggleSound,
  ]);

  const shareCurrentLandmark = useCallback(
    async (targetIndex = index) => {
      const lm = LANDMARKS[targetIndex];
      const url = getLandmarkShareUrl(slugifyLandmark(lm.k), activeRouteIdRef.current);
      if (navigator.share) {
        try {
          await navigator.share({ title: `${lm.k} · Citylit`, text: lm.f, url });
          return;
        } catch {
          // Fallback to clipboard copy
        }
      }
      try {
        await navigator.clipboard.writeText(url);
        showToast('Link copied');
      } catch {
        showToast('Ready to share');
      }
    },
    [index, showToast]
  );

  const handleOpenPostcard = useCallback(
    (targetIndex = index) => {
      if (!engineRef.current) return;
      setPostcardLandmarkIndex(targetIndex);
      setPostcardNoteId(null);
      setPostcardPreviewHour(timeHour);
      setPostcardFraming('current');
      setPostcardAperture(1);
      const url = engineRef.current.capturePostcard(
        targetIndex,
        `${weatherState.temp}°C · ${weatherState.label} · ${weatherState.timeText}`,
        { framing: 'current', apertureScale: 1 }
      );
      setPostcardUrl(url);
      setPostcardOpen(true);
    },
    [index, weatherState, timeHour]
  );

  const handleRegeneratePostcard = useCallback(
    (opts: {
      noteId?: string | null;
      hour?: number;
      framing?: PostcardFramingId;
      apertureScale?: number;
    }) => {
      if (!engineRef.current) return;
      const nextHour = opts.hour ?? postcardPreviewHour;
      const nextNoteId = opts.noteId !== undefined ? opts.noteId : postcardNoteId;
      const nextFraming = opts.framing ?? postcardFraming;
      const nextAperture = opts.apertureScale ?? postcardAperture;
      if (opts.hour !== undefined) {
        setPostcardPreviewHour(opts.hour);
        setTimeHour(opts.hour);
        setTimeScrubbed(true);
        setTimeLapseActive(false);
        engineRef.current.setSunAltitudeImmediate(opts.hour);
      }
      if (opts.noteId !== undefined) {
        setPostcardNoteId(opts.noteId);
      }
      if (opts.framing !== undefined) {
        setPostcardFraming(opts.framing);
      }
      if (opts.apertureScale !== undefined) {
        setPostcardAperture(opts.apertureScale);
      }
      const noteObj = nextNoteId
        ? (notesByLandmarkRef.current[postcardLandmarkIndex] ?? []).find((n) => n.id === nextNoteId)
        : undefined;
      const cond = getMonthCondition(postcardLandmarkIndex, month, nextHour);
      const timeStr = `${pad2(Math.floor(nextHour))}:${pad2(Math.floor((nextHour % 1) * 60))} SAST`;
      const weatherLine = `${cond.temp}°C · ${WEATHER_CONDITIONS[cond.k].label} · ${timeStr}`;
      const url = engineRef.current.capturePostcard(postcardLandmarkIndex, weatherLine, {
        noteText: noteObj?.text,
        framing: nextFraming,
        apertureScale: nextAperture,
      });
      setPostcardUrl(url);
    },
    [
      month,
      postcardAperture,
      postcardFraming,
      postcardLandmarkIndex,
      postcardNoteId,
      postcardPreviewHour,
    ]
  );

  const handleDownloadPostcard = useCallback(
    (exportUrl?: string) => {
      const targetUrl = exportUrl ?? postcardUrl;
      if (!targetUrl) return;
      const a = document.createElement('a');
      a.href = targetUrl;
      a.download = `${slugifyLandmark(LANDMARKS[postcardLandmarkIndex].k)}-citylit.png`;
      a.click();
      showToast('Postcard saved');
    },
    [postcardUrl, postcardLandmarkIndex, showToast]
  );

  const handleSharePostcard = useCallback(
    async (exportUrl?: string) => {
      const targetUrl = exportUrl ?? postcardUrl;
      if (!targetUrl) return;
      try {
        const response = await fetch(targetUrl);
        if (!response.ok) throw new Error(`Postcard fetch failed: ${response.status}`);
        const blob = await response.blob();
        const file = new File(
          [blob],
          `${slugifyLandmark(LANDMARKS[postcardLandmarkIndex].k)}-citylit.png`,
          { type: 'image/png' }
        );
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({
            files: [file],
            title: `${LANDMARKS[postcardLandmarkIndex].k} · Citylit`,
          });
          return;
        }
      } catch {
        // Fallback to download
      }
      handleDownloadPostcard(targetUrl);
    },
    [postcardUrl, postcardLandmarkIndex, handleDownloadPostcard]
  );

  const captureFallbackShots = useCallback(
    (idx: number) => engineRef.current?.captureGalleryShots(idx) ?? [],
    []
  );

  /** Leave both exploration stages and restore the landmark diorama. */
  const backToLandmarks = useCallback(() => {
    if (!engineRef.current) return;
    ambientAudio.playUi('close');
    if (engineRef.current.places.isOpen) engineRef.current.closePlaces();
    if (engineRef.current.globe.isOpen) engineRef.current.closeGlobe();
    setPlacesOpen(false);
    setPlacesTourActive(false);
    setGlobeOpen(false);
    setSelectedPlace(null);
    setUrlForLandmark(slugifyLandmark(LANDMARKS[index].k), activeRouteIdRef.current);
  }, [index]);

  const toggleGlobe = useCallback(() => {
    if (!engineRef.current) return;
    if (globeOpen) {
      ambientAudio.playUi('close');
      globeHoverStore.set(null);
      // Never leave the Places stage visible behind a closed globe.
      if (engineRef.current.places.isOpen) engineRef.current.closePlaces();
      engineRef.current.closeGlobe();
      setPlacesOpen(false);
      setPlacesTourActive(false);
      setGlobeOpen(false);
    } else {
      ambientAudio.playUi('open');
      setSearchOpen(false);
      setInfoOpen(false);
      setWeatherExpanded(false);
      setTodOpen(false);
      if (engineRef.current.places.isOpen) engineRef.current.closePlaces();
      setPlacesOpen(false);
      setPlacesTourActive(false);
      engineRef.current.openGlobe(visited);
      if (activeProvince !== 'All') {
        engineRef.current.globe.flyToProvince(activeProvince);
      }
      setGlobeOpen(true);
    }
  }, [globeOpen, visited, activeProvince]);

  const openPlaces = useCallback(() => {
    if (!engineRef.current) return;
    ambientAudio.playUi('open');
    setSearchOpen(false);
    setInfoOpen(false);
    setWeatherExpanded(false);
    setTodOpen(false);
    setGlobeOpen(false);
    setPlacesTourActive(false);
    const info = engineRef.current.openPlaces(visited, activeProvince, index);
    engineRef.current.focusPlaceSiteAudio(info.landmarkIndex);
    setSelectedPlace(info);
    setPlacesOpen(true);
  }, [visited, activeProvince, index]);

  const exploreCoordinates = useCoordinateExplorer({
    engineRef,
    onExploringChange: setExploring,
    onStart: () => {
      setSearchOpen(false);
      setInfoOpen(false);
      setWeatherExpanded(false);
      setTodOpen(false);
      setGlobeOpen(false);
    },
    onLoaded: (center, data, engine) => {
      const info = engine.openOsmPlace(data);
      setActiveExplorerCoords(center);
      setSelectedPlace(info);
      setPlacesOpen(true);
      setUrlForCoordinates(center);
      showToast(`Exploring ${formatCoordinates(center)}`);
    },
  });

  const persistCollections = useCallback(
    (next: LandmarkCollection[]) => {
      setCollections(next);
      try {
        localStorage.setItem(COLLECTIONS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        showToast('Collections could not be saved on this device');
      }
    },
    [showToast]
  );

  const persistItinerary = useCallback(
    (next: number[]) => {
      try {
        window.localStorage.setItem(ITINERARY_STORAGE_KEY, JSON.stringify(next));
      } catch {
        showToast('Itinerary could not be saved on this device');
      }
    },
    [showToast]
  );

  const addItineraryStop = useCallback(
    (stop: number) => {
      if (itinerary.includes(stop)) return;
      const next = [...itinerary, stop];
      persistItinerary(next);
      setItinerary(next);
    },
    [itinerary, persistItinerary]
  );

  const replaceItinerary = useCallback(
    (indices: number[]) => {
      const next = [
        ...new Set(
          indices.filter((stop) => Number.isInteger(stop) && stop >= 0 && stop < LANDMARKS.length)
        ),
      ];
      persistItinerary(next);
      setItinerary(next);
    },
    [persistItinerary]
  );

  const moveItineraryStop = useCallback(
    (from: number, to: number) => {
      if (from < 0 || to < 0 || from >= itinerary.length || to >= itinerary.length) return;
      const next = [...itinerary];
      const [stop] = next.splice(from, 1);
      next.splice(to, 0, stop);
      persistItinerary(next);
      setItinerary(next);
    },
    [itinerary, persistItinerary]
  );

  const saveVisitDetails = useCallback(
    (targetIndex: number, details: LandmarkVisitDetails) => {
      const next = { ...visitDetails, [targetIndex]: details };
      setVisitDetails(next);
      try {
        localStorage.setItem(VISIT_DETAILS_KEY, JSON.stringify(next));
      } catch {
        showToast('Visit details could not be saved on this device');
      }
    },
    [visitDetails, showToast]
  );

  const saveCollection = useCallback(
    (name: string, indices: number[]) => {
      const collection: LandmarkCollection = {
        id: createCollectionId(),
        name,
        indices: [...indices],
        createdAt: Date.now(),
      };
      persistCollections([collection, ...collections].slice(0, 100));
      showToast('Collection saved on this device');
    },
    [collections, persistCollections, showToast]
  );

  const deleteCollection = useCallback(
    (id: string) => {
      persistCollections(collections.filter((collection) => collection.id !== id));
      showToast('Collection removed');
    },
    [collections, persistCollections, showToast]
  );

  const persistSavedPlaces = useCallback(
    (next: SavedCustomPlace[]) => {
      try {
        window.localStorage.setItem(SAVED_PLACES_KEY, JSON.stringify(next));
      } catch {
        showToast('Saved places could not be saved on this device');
      }
    },
    [showToast]
  );

  const handleToggleSavePlace = useCallback(
    (place: { lat: number; lon: number; label: string; detail: string }) => {
      const existingIdx = savedPlaces.findIndex(
        (p) => Math.abs(p.lat - place.lat) < 0.0002 && Math.abs(p.lon - place.lon) < 0.0002
      );
      let next: SavedCustomPlace[];
      if (existingIdx >= 0) {
        next = savedPlaces.filter((_, idx) => idx !== existingIdx);
      } else {
        const created: SavedCustomPlace = {
          id:
            typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
              ? crypto.randomUUID()
              : `place-${Date.now()}`,
          lat: place.lat,
          lon: place.lon,
          label: place.label,
          detail: place.detail,
          savedAt: Date.now(),
        };
        next = [created, ...savedPlaces].slice(0, 12);
      }
      persistSavedPlaces(next);
      setSavedPlaces(next);
      ambientAudio.playUi(existingIdx >= 0 ? 'toggle' : 'success', { intensity: 0.7 });
      showToast(existingIdx >= 0 ? 'Removed saved place' : 'Saved coordinate slice');
    },
    [savedPlaces, persistSavedPlaces, showToast]
  );

  const handleRemoveSavedPlace = useCallback(
    (id: string) => {
      const next = savedPlaces.filter((p) => p.id !== id);
      persistSavedPlaces(next);
      setSavedPlaces(next);
      ambientAudio.playUi('toggle');
    },
    [savedPlaces, persistSavedPlaces]
  );

  const handleOpenSavedPlace = useCallback(
    (place: SavedCustomPlace) => {
      void exploreCoordinates({ lat: place.lat, lon: place.lon });
    },
    [exploreCoordinates]
  );

  const closePlaces = useCallback(() => {
    if (!engineRef.current) return;
    ambientAudio.playUi('close');
    engineRef.current.closePlaces();
    setPlacesOpen(false);
    setPlacesTourActive(false);
    setSelectedPlace(null);
    setActiveExplorerCoords(null);
    setUrlForLandmark(slugifyLandmark(LANDMARKS[index].k), activeRouteIdRef.current);
  }, [index]);

  const handleBackupRestored = useCitylitBackup({
    displayIndex,
    engineRef,
    setVisited,
    setFavorites,
    setFoundEggs,
    setNotesByLandmark,
    setSavedPlaces,
    setItinerary,
    setCollections,
    setVisitedAt,
    setVisitDetails,
    setSightedWildlifeIds,
    setPassportStatuses,
    setSettings,
    setZenMode,
    showToast,
  });

  const { topBarCallbacks, cardCallbacks, placesCallbacks, onToggleZen } = useChromeCallbacks({
    displayIndex,
    engineRef,
    setSettings,
    setZenMode,
    setTodOpen,
    setWeatherExpanded,
    setInstantOpen,
    setSearchOpen,
    setMyCitylitTab,
    setMyCitylitOpen,
    setCompact,
    setShowDirection,
    setCutawayActive,
    setPinDropMode,
    setPendingDropPos,
    setInfoOpen,
    setGalleryOpen,
    setSelectedPlace,
    setPlacesTourActive,
    showToast,
    selectLandmark,
    toggleFavorite,
    handleStepPin,
    stepRouteStop,
    handleSelectRoute,
    handleAddNote,
    handleUpdateNote,
    handleDeleteNote,
    handleFocusNote,
    handleOpenPostcard,
    shareCurrentLandmark,
  });

  const forecast = useMemo(
    () => liveForecast ?? getForecastSlots(index, month),
    [liveForecast, index, month]
  );
  const bestMonths = useMemo(() => getBestMonths(index), [index]);
  const scaleFact = SCALE_FACTS[LANDMARKS[index].k];
  const scaleKind: ScaleReferenceKind = settings.scaleReference ?? 'person';
  const referenceFactor = scaleFact?.modelUnits
    ? referenceDisplayFactor(scaleFact.magnitudeM, scaleFact.modelUnits, scaleKind)
    : null;

  return (
    <LayoutGroup>
      <div className="relative w-full h-full overflow-hidden select-none">
        {/* Three.js WebGL Viewport */}
        <div ref={canvasHostRef} className="fixed inset-0" />

        {/* Vignette */}
        {!globeOpen && !placesOpen && (
          <>
            <div
              aria-hidden="true"
              className={`fixed inset-0 pointer-events-none bg-[radial-gradient(ellipse_at_center,transparent_58%,rgba(0,0,0,0.42))] transition-opacity duration-[250ms] ease-out ${
                effectiveTheme === 'dark' ? 'opacity-100' : 'opacity-0'
              }`}
            />
            <div
              aria-hidden="true"
              className={`fixed inset-0 pointer-events-none bg-[radial-gradient(ellipse_at_center,transparent_64%,rgba(16,32,48,0.16))] transition-opacity duration-[250ms] ease-out ${
                effectiveTheme === 'daylight' ? 'opacity-100' : 'opacity-0'
              }`}
            />
          </>
        )}

        {/* Top Navigation */}
        <TopBar
          {...ambientSoundProps}
          todOpen={todOpen}
          fullscreen={fullscreen}
          idleInFullscreen={idleInFullscreen}
          globeOpen={globeOpen || placesOpen}
          theme={effectiveTheme}
          skyIsDark={skyIsDark}
          scaleMode={settings.scaleMode ?? false}
          zenMode={zenMode}
          reducedMotion={reducedMotion}
          onToggleFullscreen={handleToggleFullscreen}
          {...topBarCallbacks}
        />

        {/* Scale-mode badge */}
        {settings.scaleMode &&
          !globeOpen &&
          !placesOpen &&
          !fullscreen &&
          !zenMode &&
          scaleFact?.magnitudeM && (
            <div
              style={{ zIndex: Z.modeHud }}
              className="fixed left-[calc(1rem+env(safe-area-inset-left,0px))] top-[calc(116px+env(safe-area-inset-top,0px))] max-w-[min(320px,calc(100vw-32px))] px-3 py-2 rounded-xl bg-[#121319]/90 border border-[#e8b04a]/35 text-[11.5px] text-[#f3efe6] pointer-events-none sm:top-[calc(70px+env(safe-area-inset-top,0px))]"
            >
              <div className="font-medium">
                {formatMetres(scaleFact.magnitudeM)} {scaleFact.label} · ≈
                {Math.round(
                  scaleRatio(scaleFact.magnitudeM, referenceHeightM(scaleKind))
                ).toLocaleString('en-ZA')}{' '}
                {scaleKind === 'eiffel' ? 'Eiffel Towers' : `${scaleKind}s`} tall
              </div>
              {referenceFactor !== null && Math.abs(referenceFactor - 1) >= 0.02 && (
                <div className="mt-0.5 text-[10.5px] text-[#a9a69e]">
                  Silhouette {referenceFactor > 1 ? 'enlarged' : 'reduced'} ×
                  {referenceFactor.toFixed(1)} for legibility
                </div>
              )}
            </div>
          )}

        {/* Quick Time-of-Day Scrubber */}
        {todOpen && !fullscreen && !globeOpen && !placesOpen && (
          <div className="fixed left-1/2 -translate-x-1/2 top-[calc(130px+env(safe-area-inset-top,0px))] z-20 w-[min(300px,calc(100vw-36px))] px-4 py-3 bg-[#121319]/92 border border-white/15 rounded-2xl shadow-xl">
            <input
              type="range"
              min={0}
              max={24}
              step={0.1}
              value={timeHour}
              onChange={(e) => {
                const val = Number(e.target.value);
                setTimeLapseActive(false);
                setTimeHour(val);
                setTimeScrubbed(true);
                engineRef.current?.setSunAltitudeFromSlider(val);
                ambientAudio.playUi('tick');
              }}
              aria-label="Time of day hour"
              className="w-full accent-[#e8b04a] cursor-pointer"
            />
            <div className="flex justify-between text-[11px] text-[#a9a69e] mt-1">
              <span>Midnight</span>
              <span>Dawn</span>
              <span>Noon</span>
              <span>Dusk</span>
              <span>Night</span>
            </div>
            {timeScrubbed && (
              <button
                type="button"
                onClick={() => {
                  const { h, m: minutes } = getSASTParts();
                  setTimeLapseActive(false);
                  setTimeHour(h + minutes / 60);
                  setTimeScrubbed(false);
                }}
                className="mt-2 w-full py-1 rounded-lg border border-[#e8b04a]/45 bg-[#e8b04a]/10 text-[11px] text-[#e8b04a] cursor-pointer"
              >
                Return to live time
              </button>
            )}
          </div>
        )}

        {/* Weather & Globe Button */}
        <WeatherWidget
          landmarkIndex={index}
          weather={weatherState}
          expanded={weatherExpanded}
          month={month}
          bestMonths={bestMonths}
          forecast={forecast}
          activeTimeHour={timeHour}
          timeLapseActive={timeLapseActive}
          visible={!fullscreen && !zenMode}
          globeOpen={globeOpen || placesOpen}
          reducedMotion={reducedMotion}
          skyEvent={skyEvent}
          upcomingSkyEvents={upcomingSkyEvents}
          weatherMoment={weatherMoment}
          calendarDay={calendarDay}
          calendarYear={calendarYear}
          activeMoodId={activeMoodId}
          onApplyAtmosphereMood={handleApplyAtmosphereMood}
          onChangeCalendarDate={(year, minutes, day) => {
            setCalendarYear(year);
            setMonth(minutes);
            setCalendarDay(day);
          }}
          onResetCalendarDate={() => {
            const today = new Date();
            setCalendarYear(today.getFullYear());
            setMonth(today.getMonth() + 1);
            setCalendarDay(today.getDate());
          }}
          onToggleExpand={() => {
            setWeatherExpanded((v) => {
              const next = !v;
              if (next) {
                setTodOpen(false);
                setInfoOpen(false);
              }
              return next;
            });
            window.requestAnimationFrame(() => engineRef.current?.refreshFraming());
          }}
          onSelectTimePreset={(h) => {
            setActiveMoodId(null);
            setTimeLapseActive(false);
            setTimeHour(h);
            setTimeScrubbed(true);
            engineRef.current?.setSunAltitudeImmediate(h);
          }}
          onToggleTimeLapse={() => {
            setActiveMoodId(null);
            setTimeScrubbed(true);
            setTimeLapseActive((v) => !v);
          }}
          onChangeMonth={(minutes) => {
            setActiveMoodId(null);
            setMonth(minutes);
            setCalendarDay((d) => Math.min(d, new Date(calendarYear, minutes, 0).getDate()));
          }}
          onTriggerRainbow={() => engineRef.current?.toggleRainRainbow()}
          onToggleGlobe={toggleGlobe}
        />

        {/* Compass */}
        <Compass
          getEngine={() => engineRef.current}
          landmarkIndex={index}
          visible={(!fullscreen || !idleInFullscreen) && !zenMode}
          directionActive={showDirection}
          reducedMotion={reducedMotion}
        />

        {/* Bottom Landmark Card */}
        <LandmarkCard
          index={displayIndex}
          isFavorite={favorites.has(displayIndex)}
          compact={compact}
          directionActive={showDirection}
          cutawayActive={cutawayActive}
          cutawaySupported={cutawaySupported}
          cutawayDepth={cutawayDepth}
          onChangeCutawayDepth={setCutawayDepth}
          stargazingActive={stargazingActive}
          onToggleStargazing={() => setStargazingActive((v) => !v)}
          activeTimeHour={timeHour}
          month={month}
          calendarYear={calendarYear}
          calendarDay={calendarDay}
          passportStatus={
            passportStatuses[displayIndex] ?? (visited.has(displayIndex) ? 'visited' : 'none')
          }
          onSetPassportStatus={(next) => handleSetPassportStatus(displayIndex, next)}
          pinDropMode={pinDropMode}
          pendingDropPos={pendingDropPos}
          activeRoute={activeRoute}
          notes={notesByLandmark[displayIndex] ?? EMPTY_NOTES}
          activeNoteId={
            activeNoteCallout?.landmarkIndex === displayIndex ? activeNoteCallout.noteId : null
          }
          visible={!fullscreen && !globeOpen && !placesOpen && !zenMode}
          reducedMotion={reducedMotion}
          onOpenGlobe={toggleGlobe}
          weather={weatherState}
          {...cardCallbacks}
        />

        {/* Zen Canvas Mode Capsule */}
        <ZenHudDrawer
          open={zenMode && !fullscreen && !globeOpen && !placesOpen}
          landmarkIndex={displayIndex}
          isFavorite={favorites.has(displayIndex)}
          soundOn={soundOn}
          reducedMotion={reducedMotion}
          onPrev={cardCallbacks.onPrev}
          onNext={cardCallbacks.onNext}
          onToggleFavorite={cardCallbacks.onToggleFavorite}
          onToggleSound={handleToggleSound}
          onOpenPlaces={openPlaces}
          onOpenGlobe={toggleGlobe}
          onOpenSearch={topBarCallbacks.onOpenSearch}
          onToggleTod={topBarCallbacks.onToggleTod}
          onOpenMyCitylit={topBarCallbacks.onOpenMyCitylit}
          onOpenSettings={() => setSettingsOpen(true)}
          onExitZen={onToggleZen}
        />

        {/* Desktop Orbit Hint */}
        <AnimatePresence>
          {!fullscreen && !globeOpen && !placesOpen && !zenMode && hintVisible && (
            <m.div
              key="desktop-orbit-hint"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: reducedMotion ? 0 : 0.35, ease: EASE_SMOOTH_OUT }}
              className={`hidden md:block fixed right-[calc(1rem+env(safe-area-inset-right,0px))] bottom-[calc(18px+env(safe-area-inset-bottom,0px))] text-[12px] pointer-events-none transition-colors duration-[250ms] ease-out ${
                skyIsDark
                  ? 'text-[#c8c4bc] drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]'
                  : 'text-[#1c2330]/80 drop-shadow-[0_1px_6px_rgba(255,255,255,0.55)]'
              }`}
            >
              Drag to orbit · Scroll to zoom · Space tour · R reframe · Z zen · Tap pins
            </m.div>
          )}
        </AnimatePresence>

        {/* Minimalist Ambient Audio Frequency Bar (visible only when sound is ON) */}
        <AudioVisualizerBar
          active={soundOn && !zenMode}
          theme={effectiveTheme}
          reducedMotion={reducedMotion}
        />

        {/* Globe Overlay HUD */}
        <LazyMount open={globeOpen}>
          <GlobeOverlay
            open={globeOpen}
            activeProvince={activeProvince}
            stormFrontsVisible={stormFrontsVisible}
            flythroughRouteId={flythroughRouteId}
            flythroughState={flythroughState}
            reducedMotion={reducedMotion}
            onSelectProvince={(pv) => {
              setActiveProvince(pv);
              engineRef.current?.globe.flyToProvince(pv);
            }}
            onSelectLandmark={selectLandmarkFromGlobe}
            onToggleStormFronts={() => setStormFrontsVisible((v) => !v)}
            onSelectFlythroughRouteId={setFlythroughRouteId}
            onStartFlythrough={handleStartFlythrough}
            onToggleFlythroughPlay={handleToggleFlythroughPlay}
            onSeekFlythrough={handleSeekFlythrough}
            onStopFlythrough={handleStopFlythrough}
            onResetView={() => {
              setActiveProvince('All');
              engineRef.current?.globe.resetView();
            }}
            onOpenPlaces={openPlaces}
            onBackToLandmarks={backToLandmarks}
            onClose={toggleGlobe}
          />
        </LazyMount>
        <GlobeHoverTooltip globeOpen={globeOpen} visited={visited} reducedMotion={reducedMotion} />
        {/* Places 3D Geological Diorama Archipelago HUD */}
        <LazyMount open={placesOpen}>
          <PlacesOverlay
            key={placesOpen ? 'places-open' : 'places-closed'}
            open={placesOpen}
            activeProvince={activeProvince}
            selectedPlace={selectedPlace}
            visited={visited}
            weather={weatherState}
            weatherMode={placesWeatherMode}
            activeTimeHour={timeHour}
            {...ambientSoundProps}
            activeExplorerCoords={activeExplorerCoords}
            savedPlaces={savedPlaces}
            placesTourActive={placesTourActive}
            reducedMotion={reducedMotion}
            skyIsDark={skyIsDark}
            onSelectProvince={(pv) => {
              setActiveProvince(pv);
              setPlacesTourActive(false);
              if (!engineRef.current) return;
              engineRef.current.places.flyToProvince(pv);
              const nextInfo = engineRef.current.places.getSelectedInfo();
              engineRef.current.focusPlaceSiteAudio(nextInfo.landmarkIndex);
              setSelectedPlace(nextInfo);
            }}
            onStepSlice={(dir) => {
              if (!engineRef.current) return;
              setPlacesTourActive(false);
              const nextInfo = engineRef.current.places.stepSlice(dir, activeProvince);
              engineRef.current.focusPlaceSiteAudio(nextInfo.landmarkIndex);
              setSelectedPlace(nextInfo);
            }}
            onOpenLandmark={(pickedIndex) => {
              engineRef.current?.closePlaces();
              setPlacesOpen(false);
              setPlacesTourActive(false);
              setSelectedPlace(null);
              setActiveExplorerCoords(null);
              selectLandmark(pickedIndex, { cinematic: true });
            }}
            onResetView={() => {
              setActiveProvince('All');
              setPlacesTourActive(false);
              engineRef.current?.places.resetOverview();
            }}
            onSwitchToGlobe={toggleGlobe}
            onBackToLandmarks={backToLandmarks}
            {...placesCallbacks}
            onToggleSection={(active) => {
              engineRef.current?.places.setSectionView(active);
            }}
            onSelectTimePreset={(h) => {
              setTimeHour(h);
              setTimeScrubbed(true);
              engineRef.current?.setSunAltitudeImmediate(h);
            }}
            onSelectWeatherMode={(mode) => {
              setPlacesWeatherMode(mode);
              engineRef.current?.places.setWeatherMode(mode);
            }}
            onToggleSavePlace={handleToggleSavePlace}
            onOpenSavedPlace={handleOpenSavedPlace}
            onRemoveSavedPlace={handleRemoveSavedPlace}
            onClose={closePlaces}
          />
        </LazyMount>

        {/* Fact, Wildlife Sightings & Private User Pin Callouts */}
        <FieldCallouts
          wildlifeCard={wildlifeCard}
          sightedWildlifeCount={sightedWildlifeIds.size}
          totalWildlifeCount={WILDLIFE.length}
          factText={factText}
          activeNoteCallout={activeNoteCallout}
          notesByLandmark={notesByLandmark}
          reducedMotion={reducedMotion}
          onDismissWildlife={() => setWildlifeCard(null)}
          onDismissFact={() => setFactBanner(null)}
          onDeleteNote={handleDeleteNote}
          onDismissNote={() => setActiveNoteCallout(null)}
        />

        {/* Toast Notification */}
        <AnimatePresence>
          {toastText && (
            <m.div
              key="toast"
              variants={toastVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              transition={reducedMotion ? { duration: 0 } : undefined}
              style={{ zIndex: Z.transient + 5 }}
              className="fixed left-1/2 -translate-x-1/2 bottom-[calc(var(--cl-card-h,218px)+env(safe-area-inset-bottom,0px)+30px)] px-4 py-2 rounded-full bg-[#121319]/95 border border-white/15 text-[13px] text-[#f3efe6] shadow-lg"
            >
              {toastText}
            </m.div>
          )}
        </AnimatePresence>

        {/* Offline Status Pill */}
        <AnimatePresence>
          {!isOnline && (
            <m.div
              key="offline-pill"
              variants={toastVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              transition={reducedMotion ? { duration: 0 } : undefined}
              style={{ zIndex: Z.transient + 5 }}
              role="status"
              aria-live="polite"
              className="fixed left-1/2 -translate-x-1/2 bottom-[calc(18px+env(safe-area-inset-bottom,0px))] px-3.5 py-1.5 rounded-full bg-[#14161e] border border-[#e8b04a]/40 text-[12px] text-[#e8b04a] text-center max-w-[calc(100vw-2rem)]"
            >
              Offline · 3D landmarks are available; live weather, search & uncached photos need
              internet
            </m.div>
          )}
        </AnimatePresence>

        {/* Cinematic Tour Letterbox & Passport Stamp */}
        <CinematicStampOverlays
          cineKey={cineKey}
          landmarkName={LANDMARKS[index].k}
          landmarkCity={LANDMARKS[index].c}
          stampBanner={stampBanner}
          reducedMotion={reducedMotion}
        />

        {/* Confetti Canvas */}
        <canvas
          ref={confettiCanvasRef}
          style={{ zIndex: Z.transient }}
          className="fixed inset-0 pointer-events-none"
        />

        {/* Modals & Drawers */}
        <LazyMount open={searchOpen}>
          <SearchSheet
            open={searchOpen}
            activeIndex={index}
            thumbnails={thumbnails}
            visited={visited}
            favorites={favorites}
            reducedMotion={reducedMotion}
            instantOpen={instantOpen}
            onClose={() => setSearchOpen(false)}
            onPrepareLandmark={(i) => engineRef.current?.prepareLandmark(i)}
            onSelectLandmark={(i) => selectLandmark(i)}
            onSelectTime={(h) => {
              setTimeLapseActive(false);
              setTimeHour(h);
              setTimeScrubbed(true);
              engineRef.current?.setSunAltitudeFromSlider(h);
            }}
            onToggleFavorite={toggleFavorite}
            onOpenPassport={() => setPassportOpen(true)}
            onOpenSettings={() => setSettingsOpen(true)}
            onOpenRuler={() => {
              setSearchOpen(false);
              setRulerOpen(true);
            }}
            onExploreCoordinates={(center) => void exploreCoordinates(center)}
            exploring={exploring}
            onInstalledToast={showToast}
          />
        </LazyMount>
        <LazyMount open={infoOpen}>
          <InfoDrawer
            open={infoOpen}
            index={displayIndex}
            bestMonths={bestMonths}
            month={month}
            activeEraMorph={eraMorph}
            onChangeEraMorph={handleChangeEraMorph}
            reducedMotion={reducedMotion}
            onWildlifeFact={showFact}
            onClose={() => setInfoOpen(false)}
            onOpenGallery={() => {
              setInfoOpen(false);
              setGalleryOpen(true);
            }}
          />
        </LazyMount>
        <LazyMount open={galleryOpen}>
          <GalleryModal
            open={galleryOpen}
            index={displayIndex}
            captureFallbackShots={captureFallbackShots}
            reducedMotion={reducedMotion}
            onClose={() => setGalleryOpen(false)}
            onShare={shareCurrentLandmark}
          />
        </LazyMount>
        <LazyMount open={passportOpen}>
          <PassportModal
            open={passportOpen}
            visited={visited}
            foundEggs={foundEggs}
            sightedWildlifeCount={sightedWildlifeIds.size}
            totalWildlifeCount={WILDLIFE.length}
            notesByLandmark={notesByLandmark}
            activeRouteId={activeRouteId}
            reducedMotion={reducedMotion}
            onClose={() => setPassportOpen(false)}
            onJumpToNote={handleJumpToNote}
            onOpenRuler={() => {
              setPassportOpen(false);
              setRulerOpen(true);
            }}
            onResetEggs={resetEggs}
            onSelectRoute={handleSelectRoute}
            onViewRouteOnGlobe={handleViewRouteOnGlobe}
            onResetPassport={() => {
              setVisited(new Set());
              setVisitedAt({});
              try {
                localStorage.removeItem('cl-vs');
                localStorage.removeItem(VISIT_DATES_KEY);
              } catch {
                // Ignore storage errors
              }
              showToast('Passport stamps cleared');
              resetEggs();
            }}
          />
        </LazyMount>
        <LazyMount open={rulerOpen}>
          <ScaleRulerModal
            open={rulerOpen}
            visited={visited}
            reference={scaleKind}
            reducedMotion={reducedMotion}
            onChangeReference={(kind) => setSettings((prev) => ({ ...prev, scaleReference: kind }))}
            onClose={() => setRulerOpen(false)}
            onSelectLandmark={(i) => {
              setRulerOpen(false);
              setPassportOpen(false);
              setSearchOpen(false);
              selectLandmark(i);
            }}
          />
        </LazyMount>
        <LazyMount open={settingsOpen}>
          <SettingsModal
            open={settingsOpen}
            settings={settings}
            effectiveTheme={effectiveTheme}
            reducedMotion={reducedMotion}
            tourActive={tourActive}
            onToggleTour={() => {
              ambientAudio.playUi('toggle');
              setTourActive((v) => !v);
            }}
            onUpdate={(patch) => setSettings((prev) => ({ ...prev, ...patch }))}
            onRequestTilt={() =>
              engineRef.current?.requestTiltPermission() ?? Promise.resolve(false)
            }
            onCachePruned={(result) => {
              if (result.mode === 'purge-3d') setThumbnails({});
              if (result.removedItems > 0) showToast('Offline 3D & tile cache pruned');
            }}
            onBackupRestored={handleBackupRestored}
            onClose={() => setSettingsOpen(false)}
          />
        </LazyMount>
        <LazyMount open={postcardOpen}>
          <PostcardModal
            open={postcardOpen}
            dataUrl={postcardUrl}
            landmarkName={LANDMARKS[postcardLandmarkIndex].k}
            notes={notesByLandmark[postcardLandmarkIndex] ?? []}
            selectedNoteId={postcardNoteId}
            previewHour={postcardPreviewHour}
            framing={postcardFraming}
            apertureScale={postcardAperture}
            reducedMotion={reducedMotion}
            onRegeneratePostcard={handleRegeneratePostcard}
            onShare={handleSharePostcard}
            onDownload={handleDownloadPostcard}
            onClose={() => setPostcardOpen(false)}
          />
        </LazyMount>
        <LazyMount open={myCitylitOpen}>
          <MyCitylitSheet
            open={myCitylitOpen}
            initialTab={myCitylitTab}
            onTabChange={setMyCitylitTab}
            currentIndex={index}
            itinerary={itinerary}
            visited={visited}
            visitedAt={visitedAt}
            visitDetails={visitDetails}
            favorites={favorites}
            passportStatuses={passportStatuses}
            weatherSummary={`[${weatherState.temp}°C ${weatherState.label}${
              LANDMARKS[index].biome === 'coastal'
                ? ` · ${getCoastalTideState(timeHour).phase}`
                : ''
            }]`}
            notesByLandmark={notesByLandmark}
            collections={collections}
            reducedMotion={reducedMotion}
            onClose={() => setMyCitylitOpen(false)}
            onSelectLandmark={(pickedIndex) => {
              setActiveRouteId(null);
              activeRouteIdRef.current = null;
              selectLandmark(pickedIndex);
            }}
            onAddStop={addItineraryStop}
            onRemoveStop={(stop) =>
              replaceItinerary(itinerary.filter((stopIndex) => stopIndex !== stop))
            }
            onMoveStop={moveItineraryStop}
            onSetItinerary={replaceItinerary}
            onSaveCollection={saveCollection}
            onSaveVisitDetails={saveVisitDetails}
            onSetPassportStatus={handleSetPassportStatus}
            onDeleteCollection={deleteCollection}
            onUseCollection={(indices) => {
              replaceItinerary(indices);
              setMyCitylitTab('plan');
              showToast('Collection loaded into your itinerary');
            }}
            onAddPhotoNote={handleAddPhotoMemory}
            onShare={handleShareUrl}
            onToast={showToast}
          />
        </LazyMount>
        <BootSplash done={booted} reducedMotion={reducedMotion} />
      </div>
    </LayoutGroup>
  );
}
export default App;
