import {
  type Dispatch,
  type RefObject,
  type SetStateAction,
  useCallback,
  useEffect,
  useState,
} from 'react';
import { ambientAudio } from '../audio/ambientAudio';
import type { RouteFlythroughTelemetry } from '../components/globe/RouteFlythroughDock';
import { LANDMARKS } from '../data/landmarks';
import { HERITAGE_ROUTES } from '../data/routes';
import { WILDLIFE, type WildlifeSpot } from '../data/wildlife';
import { getDefaultEraMorphForLandmark, type AtmosphereMoodPreset } from '../lib/atmosphereMoods';
import { retryImport } from '../lib/retryImport';
import {
  PASSPORT_STATUS_KEY,
  WILDLIFE_SIGHTINGS_KEY,
  readStoredPassportStatuses,
  readStoredWildlifeSightings,
} from '../services/appStorage';
import type { CitylitEngine } from '../three/CitylitEngine';
import type {
  AtmosphereMoodId,
  EraMorphId,
  LandmarkPassportStatus,
  LiveWeatherSample,
} from '../types/citylit';

export const IDLE_FLYTHROUGH: RouteFlythroughTelemetry = {
  active: false,
  playing: false,
  progress01: 0,
  activeStopIndex: 0,
  distanceKm: 0,
  totalKm: 0,
  elevationM: 0,
};

interface UseFieldGuideFeaturesParams {
  engineRef: RefObject<CitylitEngine | null>;
  booted: boolean;
  globeOpen: boolean;
  placesOpen: boolean;
  month: number;
  timeHour: number;
  index: number;
  liveWeather?: LiveWeatherSample;
  initialLandmarkName: string;
  initialRouteId: string | null;
  showFact: (text: string) => void;
  showToast: (msg: string) => void;
  clearBannersForWildlife: () => void;
  setVisited: Dispatch<SetStateAction<Set<number>>>;
  setTimeLapseActive: Dispatch<SetStateAction<boolean>>;
  setTimeScrubbed: Dispatch<SetStateAction<boolean>>;
  setTimeHour: Dispatch<SetStateAction<number>>;
  setMonth: Dispatch<SetStateAction<number>>;
}

export function useFieldGuideFeatures({
  engineRef,
  booted,
  globeOpen,
  placesOpen,
  month,
  timeHour,
  index,
  liveWeather,
  initialLandmarkName,
  initialRouteId,
  showFact,
  showToast,
  clearBannersForWildlife,
  setVisited,
  setTimeLapseActive,
  setTimeScrubbed,
  setTimeHour,
  setMonth,
}: UseFieldGuideFeaturesParams) {
  const [cutawayActive, setCutawayActive] = useState(false);
  const [cutawayDepth, setCutawayDepth] = useState(0.54);
  const [cutawaySupported, setCutawaySupported] = useState(true);
  const [stargazingActive, setStargazingActive] = useState(false);
  const [activeMoodId, setActiveMoodId] = useState<AtmosphereMoodId | null>(null);
  const [eraMorph, setEraMorph] = useState<EraMorphId>(() =>
    getDefaultEraMorphForLandmark(initialLandmarkName)
  );
  const [stormFrontsVisible, setStormFrontsVisible] = useState(false);
  const [flythroughRouteId, setFlythroughRouteId] = useState<string>(
    initialRouteId ?? HERITAGE_ROUTES[0].id
  );
  const [flythroughState, setFlythroughState] = useState<RouteFlythroughTelemetry>(IDLE_FLYTHROUGH);
  const [sightedWildlifeIds, setSightedWildlifeIds] = useState<Set<string>>(
    readStoredWildlifeSightings
  );
  const [wildlifeCard, setWildlifeCard] = useState<{
    id: number;
    spot: WildlifeSpot;
    isNew: boolean;
  } | null>(null);
  const [passportStatuses, setPassportStatuses] = useState<Record<number, LandmarkPassportStatus>>(
    readStoredPassportStatuses
  );

  useEffect(() => {
    if (wildlifeCard === null) return undefined;
    const timer = window.setTimeout(() => setWildlifeCard(null), 6500);
    return () => window.clearTimeout(timer);
  }, [wildlifeCard]);

  useEffect(() => {
    engineRef.current?.setCutawayMode(
      cutawaySupported && cutawayActive && !globeOpen && !placesOpen
    );
  }, [engineRef, cutawaySupported, cutawayActive, globeOpen, placesOpen]);

  useEffect(() => {
    engineRef.current?.setCutawayDepth(cutawayDepth);
  }, [engineRef, cutawayDepth]);

  useEffect(() => {
    engineRef.current?.setStargazing(stargazingActive && !globeOpen && !placesOpen);
  }, [engineRef, stargazingActive, globeOpen, placesOpen]);

  useEffect(() => {
    if (!booted) return;
    engineRef.current?.globe.setStormFrontsVisible(stormFrontsVisible);
    if (!stormFrontsVisible || !globeOpen) return;
    let cancelled = false;
    void retryImport(() => import('../lib/precipitationRadar')).then(
      ({ buildPrecipitationRadarFrame }) => {
        if (cancelled) return;
        const frame = buildPrecipitationRadarFrame({
          month,
          hour: timeHour,
          activeIndex: index,
          liveSample: liveWeather,
        });
        engineRef.current?.globe.updateStormRadar(frame.cells);
      }
    );
    return () => {
      cancelled = true;
    };
  }, [engineRef, booted, stormFrontsVisible, globeOpen, month, timeHour, index, liveWeather]);

  useEffect(() => {
    if (!globeOpen) {
      engineRef.current?.globe.stopRouteFlythrough();
      return undefined;
    }
    const id = window.setInterval(() => {
      const state = engineRef.current?.globe.getRouteFlythroughState();
      if (state) setFlythroughState(state);
    }, 120);
    return () => window.clearInterval(id);
  }, [engineRef, globeOpen]);

  const handleWildlifeTap = useCallback(
    (id: string, fact: string) => {
      ambientAudio.vibrate(10);
      const spot = WILDLIFE.find((w) => w.id === id);
      if (!spot) {
        showFact(fact);
        return;
      }
      clearBannersForWildlife();
      setSightedWildlifeIds((prev) => {
        const isNew = !prev.has(spot.id);
        const next = isNew ? new Set([...prev, spot.id]) : prev;
        if (isNew) {
          try {
            localStorage.setItem(WILDLIFE_SIGHTINGS_KEY, JSON.stringify([...next]));
          } catch {
            // Ignore storage failures
          }
        }
        setWildlifeCard((prevCard) => ({
          id: (prevCard?.id ?? 0) + 1,
          spot,
          isNew,
        }));
        return next;
      });
    },
    [clearBannersForWildlife, showFact]
  );

  const handleSetPassportStatus = useCallback(
    (targetIndex: number, status: LandmarkPassportStatus) => {
      setPassportStatuses((prev) => {
        const next = { ...prev };
        if (status === 'none') delete next[targetIndex];
        else next[targetIndex] = status;
        try {
          localStorage.setItem(PASSPORT_STATUS_KEY, JSON.stringify(next));
        } catch {
          // Ignore storage failures
        }
        return next;
      });
      if (status === 'visited') {
        setVisited((prev) => {
          if (prev.has(targetIndex)) return prev;
          const next = new Set(prev);
          next.add(targetIndex);
          try {
            localStorage.setItem('cl-vs', JSON.stringify([...next]));
          } catch {
            // Ignore storage failures
          }
          return next;
        });
      }
      showToast(
        status === 'visited'
          ? `Stamped ${LANDMARKS[targetIndex].k} as Visited`
          : status === 'wishlist'
            ? `Added ${LANDMARKS[targetIndex].k} to Wishlist`
            : `Cleared stamp for ${LANDMARKS[targetIndex].k}`
      );
    },
    [setVisited, showToast]
  );

  const handleApplyAtmosphereMood = useCallback(
    (mood: AtmosphereMoodPreset) => {
      setActiveMoodId(mood.id);
      setTimeLapseActive(false);
      setTimeScrubbed(true);
      setTimeHour(mood.hour);
      setMonth(mood.month);
      setStargazingActive(mood.stargazing);
      const isNight = mood.hour < 6 || mood.hour >= 19;
      engineRef.current?.setSeasonMonth(mood.month);
      engineRef.current?.setSunAltitudeImmediate(mood.hour);
      engineRef.current?.setWeather(mood.condition, isNight, mood.hour);
      engineRef.current?.setStargazing(mood.stargazing);
      ambientAudio.setMoodPresetTexture(mood.audioMood);
      showToast(`Mood: ${mood.label}`);
    },
    [engineRef, setMonth, setTimeHour, setTimeLapseActive, setTimeScrubbed, showToast]
  );

  const handleChangeEraMorph = useCallback(
    (eraId: EraMorphId) => {
      setEraMorph(eraId);
      engineRef.current?.setEraMorph(eraId);
    },
    [engineRef]
  );

  const resetForLandmarkSelect = useCallback(
    (wrapped: number) => {
      setCutawayActive(false);
      setEraMorph(getDefaultEraMorphForLandmark(LANDMARKS[wrapped].k));
      engineRef.current?.setEraMorph('contemporary');
      engineRef.current?.setCutawayMode(false);
    },
    [engineRef]
  );

  const handleStartFlythrough = useCallback(
    (routeId: string) => {
      const route = HERITAGE_ROUTES.find((r) => r.id === routeId);
      if (!route || !engineRef.current) return;
      setFlythroughRouteId(routeId);
      engineRef.current.globe.setActiveRoute(route.stopIndices, route.color);
      engineRef.current.globe.startRouteFlythrough(route.stopIndices);
      setFlythroughState(engineRef.current.globe.getRouteFlythroughState());
    },
    [engineRef]
  );

  const handleToggleFlythroughPlay = useCallback(() => {
    const g = engineRef.current?.globe;
    if (!g) return;
    const cur = g.getRouteFlythroughState();
    g.setRouteFlythroughPlaying(!cur.playing);
    setFlythroughState(g.getRouteFlythroughState());
  }, [engineRef]);

  const handleSeekFlythrough = useCallback(
    (progress01: number) => {
      const g = engineRef.current?.globe;
      if (!g) return;
      g.seekRouteFlythrough(progress01);
      setFlythroughState(g.getRouteFlythroughState());
    },
    [engineRef]
  );

  const handleStopFlythrough = useCallback(() => {
    const g = engineRef.current?.globe;
    if (!g) return;
    g.stopRouteFlythrough();
    setFlythroughState(g.getRouteFlythroughState());
  }, [engineRef]);

  return {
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
    flythroughState: globeOpen ? flythroughState : IDLE_FLYTHROUGH,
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
  };
}
