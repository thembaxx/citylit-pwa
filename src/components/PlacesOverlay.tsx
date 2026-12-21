import { useState } from 'react';
import { m } from 'motion/react';
import { ambientAudio } from '../audio/ambientAudio';
import { LANDMARKS, PROVINCES } from '../data/landmarks';
import { getMonthCondition } from '../data/weatherData';
import { PRESS_SCALE, SPRING } from '../lib/motion';
import { resolveExplorerEditorial, resolvePlaceEditorial } from '../lib/placeEditorial';
import type { PlacesSelectionInfo, PlacesWeatherMode } from '../three/placesScene';
import { PLACE_SLICE_SPECS } from '../data/placeSliceSpecs';
import type { SavedCustomPlace, WeatherDisplayState } from '../types/citylit';
import type { WeatherIconCondition } from './WeatherIcon';
import { PlacesExplorerCard } from './places/PlacesExplorerCard';
import { PlacesSliceCard } from './places/PlacesCards';
import { PlacesTopHeader } from './places/PlacesHeaderBar';
import { PlacesWeatherStrip } from './places/PlacesWeatherStrip';

interface PlacesOverlayProps {
  open: boolean;
  activeProvince: string;
  selectedPlace: PlacesSelectionInfo | null;
  visited: Set<number>;
  weather: WeatherDisplayState;
  weatherMode: PlacesWeatherMode;
  activeTimeHour: number;
  soundOn: boolean;
  ambientWildlifeOn?: boolean;
  ambientCoastalWindOn?: boolean;
  volume?: number;
  activeExplorerCoords?: { lat: number; lon: number } | null;
  savedPlaces?: readonly SavedCustomPlace[];
  placesTourActive?: boolean;
  reducedMotion?: boolean;
  skyIsDark?: boolean;
  onSelectProvince: (province: string) => void;
  onStepSlice: (dir: 1 | -1) => void;
  onOpenLandmark: (landmarkIndex: number) => void;
  onBackToLandmarks: () => void;
  onResetView: () => void;
  onSwitchToGlobe: () => void;
  onToggleSound: () => void;
  onToggleAmbientWildlife?: (next: boolean) => void;
  onToggleAmbientCoastalWind?: (next: boolean) => void;
  onChangeVolume?: (volume: number) => void;
  onFocusHighlight: (index: number) => void;
  onStepHighlight?: (dir: 1 | -1) => void;
  onTogglePlacesTour?: () => void;
  onToggleSection: (active: boolean) => void;
  onSelectTimePreset: (hour: number) => void;
  onSelectWeatherMode: (mode: PlacesWeatherMode) => void;
  onToggleSavePlace?: (place: { lat: number; lon: number; label: string; detail: string }) => void;
  onOpenSavedPlace?: (place: SavedCustomPlace) => void;
  onRemoveSavedPlace?: (id: string) => void;
  onClose: () => void;
}

function placeCardCondition(
  weatherMode: PlacesWeatherMode,
  index: number,
  hour: number
): WeatherIconCondition {
  if (weatherMode === 'rain') return 'rain';
  if (weatherMode === 'snow') return 'snow';
  if (weatherMode === 'fog') return 'fog';
  return getMonthCondition(index, Math.min(12, Math.max(1, new Date().getMonth() + 1)), hour).k;
}

export function PlacesOverlay({
  open,
  activeProvince,
  selectedPlace,
  visited,
  weather,
  weatherMode,
  activeTimeHour,
  soundOn,
  ambientWildlifeOn = true,
  ambientCoastalWindOn = true,
  volume = 80,
  activeExplorerCoords = null,
  savedPlaces = [],
  placesTourActive = false,
  reducedMotion = false,
  skyIsDark = true,
  onSelectProvince,
  onStepSlice,
  onOpenLandmark,
  onBackToLandmarks,
  onResetView,
  onSwitchToGlobe,
  onToggleSound,
  onToggleAmbientWildlife,
  onToggleAmbientCoastalWind,
  onChangeVolume,
  onFocusHighlight,
  onStepHighlight,
  onTogglePlacesTour,
  onToggleSection,
  onSelectTimePreset,
  onSelectWeatherMode,
  onToggleSavePlace,
  onOpenSavedPlace,
  onRemoveSavedPlace,
  onClose,
}: PlacesOverlayProps) {
  const [sectionActive, setSectionActive] = useState(false);
  if (!open) return null;

  const matchingSpecs =
    activeProvince === 'All'
      ? PLACE_SLICE_SPECS
      : PLACE_SLICE_SPECS.filter((s) => s.province === activeProvince);
  const currentPosInFilter = selectedPlace
    ? Math.max(
        0,
        matchingSpecs.findIndex((s) => s.landmarkIndex === selectedPlace.landmarkIndex)
      )
    : 0;
  const activeLandmark = selectedPlace ? LANDMARKS[selectedPlace.landmarkIndex] : null;
  const editorial = selectedPlace
    ? selectedPlace.landmarkIndex >= 0
      ? resolvePlaceEditorial(selectedPlace.landmarkIndex)
      : resolveExplorerEditorial({
          label: selectedPlace.explorer?.label ?? 'Coordinate explorer',
          detail: selectedPlace.explorer?.detail ?? '',
          stats: selectedPlace.explorer?.stats ?? {
            buildings: 0,
            roads: 0,
            water: 0,
            green: 0,
            elevation: 0,
          },
          coords: activeExplorerCoords ?? { lat: 0, lon: 0 },
        })
    : null;

  const cardCondition =
    selectedPlace && selectedPlace.landmarkIndex >= 0
      ? placeCardCondition(weatherMode, selectedPlace.landmarkIndex, activeTimeHour)
      : weather.condition;

  const isExplorerSaved =
    activeExplorerCoords !== null &&
    savedPlaces.some(
      (p) =>
        Math.abs(p.lat - activeExplorerCoords.lat) < 0.0002 &&
        Math.abs(p.lon - activeExplorerCoords.lon) < 0.0002
    );

  return (
    <div className="fixed inset-0 z-20 pointer-events-none">
      <PlacesTopHeader
        activeProvince={activeProvince}
        matchingCount={matchingSpecs.length}
        soundOn={soundOn}
        ambientWildlifeOn={ambientWildlifeOn}
        ambientCoastalWindOn={ambientCoastalWindOn}
        volume={volume}
        reducedMotion={reducedMotion}
        skyIsDark={skyIsDark}
        onToggleSound={onToggleSound}
        onToggleAmbientWildlife={onToggleAmbientWildlife}
        onToggleAmbientCoastalWind={onToggleAmbientCoastalWind}
        onChangeVolume={onChangeVolume}
        onResetView={onResetView}
        onBackToLandmarks={onBackToLandmarks}
        onSwitchToGlobe={onSwitchToGlobe}
        onClose={onClose}
      />

      <PlacesWeatherStrip
        weather={weather}
        weatherMode={weatherMode}
        activeTimeHour={activeTimeHour}
        savedPlaces={savedPlaces}
        reducedMotion={reducedMotion}
        onSelectTimePreset={onSelectTimePreset}
        onSelectWeatherMode={onSelectWeatherMode}
        onOpenSavedPlace={onOpenSavedPlace}
        onRemoveSavedPlace={onRemoveSavedPlace}
      />

      <PlacesSliceCard
        selectedPlace={selectedPlace}
        activeLandmark={activeLandmark}
        isVisited={selectedPlace ? visited.has(selectedPlace.landmarkIndex) : false}
        editorial={editorial}
        cardCondition={cardCondition}
        weather={weather}
        currentPosInFilter={currentPosInFilter}
        totalInFilter={matchingSpecs.length}
        sectionActive={sectionActive}
        tourActive={placesTourActive}
        reducedMotion={reducedMotion}
        onFocusHighlight={onFocusHighlight}
        onStepHighlight={onStepHighlight ?? (() => {})}
        onToggleTour={onTogglePlacesTour ?? (() => {})}
        onStepSlice={onStepSlice}
        onToggleSection={() => {
          const next = !sectionActive;
          setSectionActive(next);
          onToggleSection(next);
        }}
        onOpenLandmark={onOpenLandmark}
      />

      <PlacesExplorerCard
        selectedPlace={selectedPlace}
        editorial={editorial}
        activeExplorerCoords={activeExplorerCoords}
        isExplorerSaved={isExplorerSaved}
        reducedMotion={reducedMotion}
        onFocusHighlight={onFocusHighlight}
        onToggleSavePlace={onToggleSavePlace}
      />

      <div className="hidden md:block fixed right-4 bottom-[calc(64px+env(safe-area-inset-bottom,0px))] text-[11.5px] pointer-events-none transition-colors duration-300">
        <span
          className={
            skyIsDark
              ? 'text-[#c8c4bc] drop-shadow-[0_1px_6px_rgba(0,0,0,0.9)]'
              : 'text-[#1c2838]/85 drop-shadow-[0_1px_6px_rgba(255,255,255,0.65)]'
          }
        >
          Drag to orbit · Tap a marker to focus · Double-tap slice to open · ← / → switch places
        </span>
      </div>

      <div className="absolute inset-x-0 bottom-[calc(14px+env(safe-area-inset-bottom,0px))] px-3.5 flex justify-center pointer-events-none">
        <div
          role="tablist"
          aria-label="Filter places by province"
          className="inline-flex max-w-full items-center gap-0.5 sm:gap-1 px-2 py-1 rounded-full bg-[#121319]/94 border border-white/12 shadow-[0_8px_24px_rgba(0,0,0,0.36)] overflow-x-auto no-scrollbar pointer-events-auto"
        >
          {['All', ...PROVINCES].map((pv) => {
            const active = activeProvince === pv;
            return (
              <m.button
                key={pv}
                type="button"
                role="tab"
                aria-selected={active}
                whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
                transition={SPRING.snappy}
                onClick={() => {
                  ambientAudio.playUi('tab');
                  onSelectProvince(pv);
                }}
                className={`province-pill relative shrink-0 whitespace-nowrap px-2.5 sm:px-3 py-1 text-[12px] transition-colors cursor-pointer rounded-full focus-visible:outline-2 focus-visible:outline-[#e8b04a] ${
                  active ? 'text-[#e8b04a] font-medium' : 'text-[#c8c4bc] hover:text-[#f3efe6]'
                }`}
              >
                <span className="relative z-10">{pv}</span>
                {active &&
                  (reducedMotion ? (
                    <span className="absolute inset-x-2.5 bottom-0 h-[2px] rounded-full bg-[#e8b04a]" />
                  ) : (
                    <m.span
                      layoutId="places-province-underline"
                      className="absolute inset-x-2.5 bottom-0 h-[2px] rounded-full bg-[#e8b04a]"
                      transition={SPRING.snappy}
                    />
                  ))}
              </m.button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
