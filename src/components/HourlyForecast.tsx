import { SunDim, SunHorizon } from '@phosphor-icons/react';
import { useId, useMemo, useState } from 'react';
import { AnimatePresence, m } from 'motion/react';
import { ambientAudio } from '../audio/ambientAudio';
import { getForecastSlots, WEATHER_CONDITIONS } from '../data/weatherData';
import {
  buildForecastCurve,
  getSolarQuickPresets,
  resolveSlotHour,
  shortestHourDelta,
  type SolarQuickPreset,
} from '../lib/forecastChart';
import { SPRING } from '../lib/motion';
import { buildPrecipitationRadarFrame } from '../lib/precipitationRadar';
import type { ForecastSlot, LiveWeatherSample } from '../types/citylit';
import {
  FORECAST_CHART_H,
  FORECAST_CHART_W,
  ForecastChart,
  ForecastHeaderRow,
} from './HourlyForecastChart';
import { WeatherIcon } from './WeatherIcon';
import { PrecipitationRadarPanel } from './weather/PrecipitationRadarPanel';

export interface HourlyForecastProps {
  /** Active landmark index used when deriving seasonal forecast slots. */
  landmarkIndex?: number;
  /** Active calendar month [1..12]. */
  month: number;
  /** Optional precomputed/live forecast slots; falls back to getForecastSlots(). */
  forecast?: ForecastSlot[];
  /** Optional live weather sample anchored to the active landmark. */
  liveWeather?: LiveWeatherSample;
  /** Current 3D scene time of day [0..24) for highlighting matching slot. */
  activeTimeHour?: number;
  reducedMotion?: boolean;
  /** Invoked when the user clicks an upcoming hour to preview that sky state. */
  onSelectHour?: (hour: number) => void;
}

function SolarPresetRow({
  presets,
  activeTimeHour,
  baseDelay,
  reducedMotion,
  onSelectHour,
}: {
  presets: readonly SolarQuickPreset[];
  activeTimeHour?: number;
  baseDelay: number;
  reducedMotion: boolean;
  onSelectHour?: (hour: number) => void;
}) {
  return (
    <div
      role="group"
      aria-label="Solar lighting presets"
      className="grid grid-cols-2 gap-1.5 mt-1.5 pt-1.5 border-t border-white/[0.08]"
    >
      {presets.map((preset, idx) => {
        const isActive =
          typeof activeTimeHour === 'number' &&
          Number.isFinite(activeTimeHour) &&
          shortestHourDelta(activeTimeHour, preset.hour) <= 0.35;
        const isSunrise = preset.id === 'sunrise';
        const Icon = isSunrise ? SunHorizon : SunDim;
        const accentText = isSunrise ? 'text-[#f5b471]' : 'text-[#e8b04a]';
        return (
          <m.button
            key={preset.id}
            type="button"
            initial={reducedMotion ? false : { opacity: 0, y: 8, scale: 0.94 }}
            animate={{
              opacity: 1,
              y: 0,
              scale: 1,
              transition: reducedMotion
                ? { duration: 0 }
                : { ...SPRING.snappy, delay: baseDelay + idx * 0.03 },
            }}
            whileHover={reducedMotion ? undefined : { y: -1.5, scale: 1.02 }}
            whileTap={reducedMotion ? undefined : { scale: 0.96 }}
            transition={SPRING.snappy}
            aria-pressed={isActive}
            aria-label={`Jump to ${preset.label} at ${preset.timeLabel}`}
            onClick={() => {
              ambientAudio.playUi('tab');
              onSelectHour?.(preset.hour);
            }}
            className={`flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-lg border text-[10.5px] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#e8b04a] ${
              isActive
                ? 'border-[#e8b04a]/65 bg-[#e8b04a]/16 text-[#f6d58e]'
                : 'border-white/10 bg-white/[0.03] text-[#d6d1c6] hover:border-[#e8b04a]/45 hover:bg-white/[0.06]'
            }`}
          >
            <span className="inline-flex items-center gap-1 min-w-0">
              <Icon
                size={13}
                weight={isActive ? 'fill' : 'regular'}
                className={`shrink-0 ${accentText}`}
              />
              <span className="font-medium truncate">{preset.label}</span>
            </span>
            <span className="font-mono text-[9.5px] tabular-nums opacity-80 shrink-0">
              {preset.timeLabel}
            </span>
          </m.button>
        );
      })}
    </div>
  );
}

export function HourlyForecast({
  landmarkIndex = 0,
  month,
  forecast,
  liveWeather,
  activeTimeHour,
  reducedMotion = false,
  onSelectHour,
}: HourlyForecastProps) {
  const gradId = useId();
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [radarOpen, setRadarOpen] = useState(false);

  const slots = useMemo(
    () => (forecast && forecast.length > 0 ? forecast : getForecastSlots(landmarkIndex, month)),
    [forecast, landmarkIndex, month]
  );

  const solarPresets = useMemo(() => getSolarQuickPresets(month), [month]);

  const curve = useMemo(
    () => buildForecastCurve(slots, FORECAST_CHART_W, FORECAST_CHART_H),
    [slots]
  );

  const activeSlotIndex = useMemo(() => {
    if (hoveredIndex !== null && hoveredIndex < slots.length) return hoveredIndex;
    if (typeof activeTimeHour !== 'number' || !Number.isFinite(activeTimeHour)) return 0;
    let bestIdx = 0;
    let bestDelta = Infinity;
    for (let i = 0; i < slots.length; i++) {
      const h = resolveSlotHour(slots[i], activeTimeHour);
      const d = shortestHourDelta(h, activeTimeHour);
      if (d < bestDelta) {
        bestDelta = d;
        bestIdx = i;
      }
    }
    return bestDelta <= 1.5 ? bestIdx : -1;
  }, [hoveredIndex, slots, activeTimeHour]);

  const focusedSlot = hoveredIndex !== null ? slots[hoveredIndex] : undefined;
  const radarHour = focusedSlot
    ? resolveSlotHour(focusedSlot, activeTimeHour ?? 12)
    : (activeTimeHour ?? 12);
  const radarFrame = useMemo(
    () =>
      radarOpen
        ? buildPrecipitationRadarFrame({
            month,
            hour: radarHour,
            activeIndex: landmarkIndex,
            liveSample: hoveredIndex === null ? liveWeather : undefined,
          })
        : null,
    [radarOpen, month, radarHour, landmarkIndex, hoveredIndex, liveWeather]
  );

  if (slots.length === 0) {
    return (
      <div className="rounded-lg border border-white/10 bg-white/[0.025] px-3 py-2.5 text-[11px] text-[#7f7d77]">
        Hourly forecast unavailable.
      </div>
    );
  }

  const focusedLabel = focusedSlot
    ? `${focusedSlot.night && focusedSlot.condition === 'sun' ? 'Clear night' : WEATHER_CONDITIONS[focusedSlot.condition].label}`
    : null;
  const colWidth = FORECAST_CHART_W / slots.length;

  return (
    <m.section
      aria-label="Upcoming hourly weather forecast"
      initial={reducedMotion ? false : { opacity: 0, y: 8, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={reducedMotion ? { duration: 0 } : { ...SPRING.morph, delay: 0.03 }}
      className="weather-forecast rounded-lg border border-white/10 bg-white/[0.025] px-2 pt-2.5 pb-1.5"
    >
      <ForecastHeaderRow
        focusedSlot={focusedSlot}
        focusedLabel={focusedLabel}
        minTemp={curve.minTemp}
        maxTemp={curve.maxTemp}
        radarEnabled={radarOpen}
        onToggleRadar={() => setRadarOpen((open) => !open)}
        reducedMotion={reducedMotion}
      />

      <AnimatePresence initial={false}>
        {radarOpen && radarFrame && (
          <PrecipitationRadarPanel frame={radarFrame} reducedMotion={reducedMotion} />
        )}
      </AnimatePresence>

      <ForecastChart
        slots={slots}
        curve={curve}
        activeSlotIndex={activeSlotIndex}
        reducedMotion={reducedMotion}
        gradientId={gradId}
        columnWidth={colWidth}
      />

      <div
        className="grid gap-0.5 mt-0.5"
        style={{ gridTemplateColumns: `repeat(${slots.length}, minmax(0, 1fr))` }}
      >
        {slots.map((slot, i) => {
          const isFocus = i === activeSlotIndex;
          const condText =
            slot.night && slot.condition === 'sun'
              ? 'Clear night'
              : WEATHER_CONDITIONS[slot.condition].label;
          return (
            <m.button
              key={slot.label}
              type="button"
              initial={reducedMotion ? false : { opacity: 0, y: 10, scale: 0.9 }}
              animate={{
                opacity: 1,
                y: 0,
                scale: 1,
                transition: reducedMotion
                  ? { duration: 0 }
                  : { ...SPRING.snappy, delay: 0.06 + i * 0.03 },
              }}
              whileHover={reducedMotion ? undefined : { y: -2, scale: 1.04 }}
              whileTap={reducedMotion ? undefined : { scale: 0.95 }}
              transition={SPRING.snappy}
              onMouseEnter={() => setHoveredIndex(i)}
              onMouseLeave={() => setHoveredIndex(null)}
              onFocus={() => setHoveredIndex(i)}
              onBlur={() => setHoveredIndex(null)}
              onClick={() => {
                ambientAudio.playUi('tick');
                const targetHour = resolveSlotHour(slot, activeTimeHour ?? 12);
                onSelectHour?.(targetHour);
              }}
              aria-label={`${slot.label}, ${condText}, ${slot.temp} degrees Celsius`}
              className={`flex flex-col items-center justify-center min-h-[44px] py-1 rounded-lg transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#e8b04a] ${
                isFocus ? 'bg-white/[0.07]' : 'hover:bg-white/[0.04]'
              }`}
            >
              <WeatherIcon
                condition={slot.condition}
                night={slot.night}
                size={17}
                className="mb-1"
              />
              <span
                className={`text-[10px] font-mono tabular-nums leading-none whitespace-nowrap ${
                  isFocus ? 'text-[#e8b04a] font-medium' : 'text-[#a9a69e]'
                }`}
              >
                {slot.label}
              </span>
            </m.button>
          );
        })}
      </div>

      <SolarPresetRow
        presets={solarPresets}
        activeTimeHour={activeTimeHour}
        baseDelay={0.06 + slots.length * 0.03}
        reducedMotion={reducedMotion}
        onSelectHour={onSelectHour}
      />
    </m.section>
  );
}
