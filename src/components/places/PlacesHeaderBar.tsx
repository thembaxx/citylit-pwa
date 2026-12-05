import {
  ArrowLeft,
  Clock,
  CloudFog,
  CloudRain,
  CloudSnow,
  CloudSun,
  Compass,
  DotsThree,
  GlobeHemisphereEast,
  MapPin,
  SpeakerHigh,
  SpeakerSlash,
  X,
  type Icon,
} from '@phosphor-icons/react';
import { m } from 'motion/react';
import { PRESS_SCALE, SPRING } from '../../lib/motion';
import { TIME_PRESETS } from '../../lib/timePresets';
import type { PlacesWeatherMode } from '../../three/placesScene';
import { PLACE_SLICE_SPECS } from '../../three/placesSliceBuilders';
import type { SavedCustomPlace, WeatherDisplayState } from '../../types/citylit';
import { WeatherIcon } from '../WeatherIcon';
import { Menu, type MenuItem } from '../ui/Menu';

const QUICK_TIMES = TIME_PRESETS.map(({ label, hour }) => ({ label, hour }));

const WEATHER_MODES: ReadonlyArray<{ id: PlacesWeatherMode; label: string }> = [
  { id: 'auto', label: 'Auto' },
  { id: 'rain', label: 'Rain' },
  { id: 'snow', label: 'Snow' },
  { id: 'fog', label: 'Mist' },
];

const MOBILE_WEATHER_ICONS: Record<PlacesWeatherMode, Icon> = {
  auto: CloudSun,
  rain: CloudRain,
  snow: CloudSnow,
  fog: CloudFog,
};

export function PlacesTopHeader({
  activeProvince,
  matchingCount,
  soundOn,
  reducedMotion,
  onToggleSound,
  onResetView,
  onBackToLandmarks,
  onSwitchToGlobe,
  onClose,
}: {
  activeProvince: string;
  matchingCount: number;
  soundOn: boolean;
  reducedMotion: boolean;
  onToggleSound: () => void;
  onResetView: () => void;
  onBackToLandmarks: () => void;
  onSwitchToGlobe: () => void;
  onClose: () => void;
}) {
  const headerMenuItems: MenuItem[] = [
    { icon: Compass, label: 'Reset camera view', onSelect: onResetView },
    {
      icon: soundOn ? SpeakerHigh : SpeakerSlash,
      label: soundOn ? 'Mute ambient sound' : 'Unmute ambient sound',
      onSelect: onToggleSound,
    },
    { icon: ArrowLeft, label: 'Back to landmarks', onSelect: onBackToLandmarks },
    { icon: GlobeHemisphereEast, label: 'Open 3D South Africa globe', onSelect: onSwitchToGlobe },
  ];

  return (
    <div className="absolute left-3.5 sm:left-4 top-[calc(14px+env(safe-area-inset-top,0px))] right-3.5 sm:right-4 flex items-center justify-between gap-2">
      <div className="min-w-0 drop-shadow-[0_1px_8px_rgba(0,0,0,0.85)]">
        <div className="font-serif-display italic text-[19px] sm:text-[22px] text-[#f3efe6] leading-tight whitespace-nowrap">
          South Africa
        </div>
        <div className="text-[10.5px] sm:text-[11px] uppercase tracking-[0.12em] text-[#e8b04a] mt-0.5 truncate">
          {activeProvince === 'All'
            ? `Places · ${PLACE_SLICE_SPECS.length} Slices`
            : `${activeProvince} · ${matchingCount}`}
        </div>
      </div>

      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 pointer-events-auto">
        <m.button
          type="button"
          whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
          transition={SPRING.snappy}
          onClick={onToggleSound}
          aria-label={soundOn ? 'Mute ambient sound' : 'Unmute ambient sound'}
          title="Ambient sound"
          className={`w-9 h-9 sm:w-10 sm:h-10 rounded-full grid place-items-center bg-[#121319]/92 border transition-colors cursor-pointer shadow-lg ${
            soundOn
              ? 'border-[#e8b04a] text-[#e8b04a]'
              : 'border-white/15 text-[#f3efe6] hover:border-[#e8b04a] hover:text-[#e8b04a]'
          }`}
        >
          {soundOn ? <SpeakerHigh size={16} /> : <SpeakerSlash size={16} />}
        </m.button>

        <m.button
          type="button"
          whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
          transition={SPRING.snappy}
          onClick={onResetView}
          aria-label="Reset camera view"
          title="Reset camera view"
          className="hidden sm:grid w-10 h-10 rounded-full place-items-center bg-[#121319]/92 border border-white/15 text-[#f3efe6] hover:border-[#e8b04a] hover:text-[#e8b04a] transition-colors cursor-pointer shadow-lg"
        >
          <Compass size={17} />
        </m.button>

        <m.button
          type="button"
          whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
          transition={SPRING.snappy}
          onClick={onBackToLandmarks}
          aria-label="Back to landmarks"
          title="Back to the landmark diorama"
          className="h-9 sm:h-10 px-3 sm:px-3.5 rounded-full inline-flex items-center gap-1.5 bg-[#121319]/92 border border-white/15 text-[12.5px] sm:text-[13px] font-medium text-[#f3efe6] hover:border-[#e8b04a] hover:text-[#e8b04a] transition-colors cursor-pointer shadow-lg"
        >
          <ArrowLeft size={15} weight="bold" />
          <span className="hidden sm:inline">Landmarks</span>
        </m.button>

        <m.button
          type="button"
          whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
          transition={SPRING.snappy}
          onClick={onSwitchToGlobe}
          aria-label="Switch to 3D South Africa globe"
          title="Switch to 3D Globe"
          className="h-9 sm:h-10 px-3 sm:px-3.5 rounded-full inline-flex items-center gap-1.5 bg-[#121319]/92 border border-white/15 text-[12.5px] sm:text-[13px] font-medium text-[#f3efe6] hover:border-[#e8b04a] hover:text-[#e8b04a] transition-colors cursor-pointer shadow-lg"
        >
          <GlobeHemisphereEast size={15} weight="bold" />
          <span className="hidden sm:inline">Globe</span>
        </m.button>

        <m.button
          type="button"
          whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
          transition={SPRING.snappy}
          onClick={onClose}
          aria-label="Close Places archipelago"
          className="w-9 h-9 sm:w-10 sm:h-10 rounded-full grid place-items-center bg-[#121319]/92 border border-white/15 text-[#f3efe6] hover:border-[#e8b04a] hover:text-[#e8b04a] transition-colors cursor-pointer shadow-lg"
        >
          <X size={17} />
        </m.button>

        <Menu
          ariaLabel="Places view actions"
          reducedMotion={reducedMotion}
          items={headerMenuItems}
          trigger={
            <m.button
              type="button"
              whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
              aria-label="More Places actions"
              title="More actions"
              className="sm:hidden w-9 h-9 rounded-full grid place-items-center bg-[#121319]/92 border border-white/15 text-[#f3efe6] hover:border-[#e8b04a] hover:text-[#e8b04a] transition-colors cursor-pointer shadow-lg"
            >
              <DotsThree size={17} weight="bold" />
            </m.button>
          }
        />
      </div>
    </div>
  );
}

export function PlacesWeatherStrip({
  weather,
  weatherMode,
  activeTimeHour,
  savedPlaces,
  reducedMotion,
  onSelectTimePreset,
  onSelectWeatherMode,
  onOpenSavedPlace,
  onRemoveSavedPlace,
}: {
  weather: WeatherDisplayState;
  weatherMode: PlacesWeatherMode;
  activeTimeHour: number;
  savedPlaces: readonly SavedCustomPlace[];
  reducedMotion: boolean;
  onSelectTimePreset: (hour: number) => void;
  onSelectWeatherMode: (mode: PlacesWeatherMode) => void;
  onOpenSavedPlace?: (place: SavedCustomPlace) => void;
  onRemoveSavedPlace?: (id: string) => void;
}) {
  const timeWeatherMenuItems: MenuItem[] = [
    ...QUICK_TIMES.map((preset) => ({
      icon: Clock,
      label: preset.label,
      selected: Math.abs(activeTimeHour - preset.hour) < 1.5,
      onSelect: () => onSelectTimePreset(preset.hour),
    })),
    ...WEATHER_MODES.map((mode) => ({
      icon: MOBILE_WEATHER_ICONS[mode.id],
      label: mode.label,
      selected: weatherMode === mode.id,
      onSelect: () => onSelectWeatherMode(mode.id),
    })),
  ];

  return (
    <div className="absolute left-3.5 sm:left-4 top-[calc(62px+env(safe-area-inset-top,0px))] max-w-[calc(100vw-28px)] space-y-1.5 pointer-events-auto">
      <div className="flex flex-wrap items-center gap-1.5">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#121319]/90 border border-white/15 text-[11.5px] text-[#f3efe6] shadow-md">
          <WeatherIcon condition={weather.condition} night={weather.night} size={16} />
          <span className="font-semibold tabular-nums">{weather.temp}°C</span>
          <span className="text-[#a9a69e] hidden sm:inline">· {weather.label}</span>
        </div>

        <Menu
          ariaLabel="Time and weather controls"
          reducedMotion={reducedMotion}
          items={timeWeatherMenuItems}
          trigger={
            <m.button
              type="button"
              whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
              aria-label="Time and weather controls"
              className="sm:hidden inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#121319]/90 border border-white/15 text-[11px] text-[#f3efe6] shadow-md cursor-pointer"
            >
              <Clock size={13} className="text-[#e8b04a]" />
              <span>Time &amp; weather</span>
            </m.button>
          }
        />

        <div className="hidden sm:inline-flex items-center p-0.5 rounded-full bg-[#121319]/90 border border-white/15 shadow-md">
          {QUICK_TIMES.map((preset) => {
            const active = Math.abs(activeTimeHour - preset.hour) < 1.5;
            return (
              <button
                key={preset.label}
                type="button"
                onClick={() => onSelectTimePreset(preset.hour)}
                className={`px-2.5 py-0.5 rounded-full text-[11px] transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#e8b04a] text-[#1a1405] font-semibold'
                    : 'text-[#a9a69e] hover:text-[#f3efe6]'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        <div
          role="group"
          aria-label="Atmosphere shader mode"
          className="hidden sm:inline-flex items-center p-0.5 rounded-full bg-[#121319]/90 border border-white/15 shadow-md"
        >
          {WEATHER_MODES.map((wm) => {
            const active = weatherMode === wm.id;
            return (
              <button
                key={wm.id}
                type="button"
                aria-pressed={active}
                onClick={() => onSelectWeatherMode(wm.id)}
                className={`px-2.5 py-0.5 rounded-full text-[11px] transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#e8b04a] text-[#1a1405] font-semibold'
                    : 'text-[#a9a69e] hover:text-[#f3efe6]'
                }`}
              >
                {wm.label}
              </button>
            );
          })}
        </div>
      </div>

      {savedPlaces.length > 0 && onOpenSavedPlace && (
        <div className="flex flex-wrap items-center gap-1.5">
          {savedPlaces.map((sp) => (
            <div
              key={sp.id}
              className="inline-flex items-center rounded-full bg-[#121319]/90 border border-[#5cd6a9]/40 shadow-md overflow-hidden"
            >
              <button
                type="button"
                onClick={() => onOpenSavedPlace(sp)}
                className="inline-flex items-center gap-1 pl-2.5 pr-1.5 py-1 text-[11px] text-[#d9f7eb] hover:text-[#5cd6a9] cursor-pointer"
              >
                <MapPin size={11} weight="fill" className="text-[#5cd6a9]" />
                <span>{sp.label}</span>
              </button>
              {onRemoveSavedPlace && (
                <button
                  type="button"
                  onClick={() => onRemoveSavedPlace(sp.id)}
                  aria-label={`Remove saved place ${sp.label}`}
                  className="pr-2 pl-0.5 py-1 text-[#a9a69e] hover:text-[#ff7a8a] cursor-pointer"
                >
                  <X size={11} />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
