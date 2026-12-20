import {
  Clock,
  CloudFog,
  CloudRain,
  CloudSnow,
  CloudSun,
  MapPin,
  X,
  type Icon,
} from '@phosphor-icons/react';
import { m } from 'motion/react';
import { ambientAudio } from '../../audio/ambientAudio';
import { PRESS_SCALE, SPRING } from '../../lib/motion';
import { TIME_PRESETS } from '../../lib/timePresets';
import type { PlacesWeatherMode } from '../../three/placesScene';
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
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#121319]/95 border border-white/15 text-[11.5px] text-[#f3efe6] shadow-md">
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
              className="sm:hidden inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#121319]/95 border border-white/15 text-[11px] text-[#f3efe6] shadow-md cursor-pointer focus-visible:outline-2 focus-visible:outline-[#e8b04a]"
            >
              <Clock size={13} className="text-[#e8b04a]" />
              <span>Time &amp; weather</span>
            </m.button>
          }
        />

        <div
          role="group"
          aria-label="Time of day"
          className="hidden sm:inline-flex items-center p-0.5 rounded-full bg-[#121319]/95 border border-white/15 shadow-md"
        >
          {QUICK_TIMES.map((preset) => {
            const rawDiff = Math.abs((((activeTimeHour % 24) + 24) % 24) - preset.hour);
            const active = Math.min(rawDiff, 24 - rawDiff) < 1.5;
            return (
              <m.button
                key={preset.label}
                type="button"
                whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
                aria-pressed={active}
                onClick={() => {
                  ambientAudio.playUi('tab');
                  onSelectTimePreset(preset.hour);
                }}
                className={`relative px-2.5 py-0.5 rounded-full text-[11px] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#e8b04a] ${
                  active ? 'text-[#1a1405] font-semibold' : 'text-[#a9a69e] hover:text-[#f3efe6]'
                }`}
              >
                {active &&
                  (reducedMotion ? (
                    <span className="absolute inset-0 rounded-full bg-[#e8b04a]" />
                  ) : (
                    <m.span
                      layoutId="places-time-pill"
                      transition={SPRING.snappy}
                      className="absolute inset-0 rounded-full bg-[#e8b04a]"
                    />
                  ))}
                <span className="relative z-10">{preset.label}</span>
              </m.button>
            );
          })}
        </div>

        <div
          role="group"
          aria-label="Atmosphere shader mode"
          className="hidden sm:inline-flex items-center p-0.5 rounded-full bg-[#121319]/95 border border-white/15 shadow-md"
        >
          {WEATHER_MODES.map((wm) => {
            const active = weatherMode === wm.id;
            return (
              <m.button
                key={wm.id}
                type="button"
                whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
                aria-pressed={active}
                onClick={() => {
                  ambientAudio.playUi('tab');
                  onSelectWeatherMode(wm.id);
                }}
                className={`relative px-2.5 py-0.5 rounded-full text-[11px] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#e8b04a] ${
                  active ? 'text-[#1a1405] font-semibold' : 'text-[#a9a69e] hover:text-[#f3efe6]'
                }`}
              >
                {active &&
                  (reducedMotion ? (
                    <span className="absolute inset-0 rounded-full bg-[#e8b04a]" />
                  ) : (
                    <m.span
                      layoutId="places-weather-pill"
                      transition={SPRING.snappy}
                      className="absolute inset-0 rounded-full bg-[#e8b04a]"
                    />
                  ))}
                <span className="relative z-10">{wm.label}</span>
              </m.button>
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
                onClick={() => {
                  ambientAudio.playUi('tap', { intensity: 0.72 });
                  onOpenSavedPlace(sp);
                }}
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
