import { CalendarBlank, Moon, Pause, Play, Sun, SunDim, SunHorizon } from '@phosphor-icons/react';
import { m } from 'motion/react';
import { ambientAudio } from '../../audio/ambientAudio';
import {
  getSeasonName,
  MONTHS,
  type getExtremeWeatherWarnings,
} from '../../data/weatherData';
import { PRESS_SCALE } from '../../lib/motion';
import { TIME_PRESETS as SHARED_TIME_PRESETS, type TimePresetKey } from '../../lib/timePresets';
import type { WeatherDisplayState } from '../../types/citylit';
import { PillNavigation } from '../ui/PillNavigation';
import { WARNING_STYLE } from './WeatherTrigger';

const PRESET_ICONS: Record<TimePresetKey, typeof Sun> = {
  dawn: SunHorizon,
  noon: Sun,
  dusk: SunDim,
  night: Moon,
};

export const WEATHER_TIME_PRESETS = SHARED_TIME_PRESETS.map((preset) => ({
  value: preset.key,
  label: preset.label,
  hour: preset.hour,
  icon: PRESET_ICONS[preset.key],
}));

const TIME_PRESET_HOUR = new Map(WEATHER_TIME_PRESETS.map((preset) => [preset.value, preset.hour]));
const pad2 = (value: number): string => String(value).padStart(2, '0');

export function WeatherLiveConditions({
  weather,
  warnings,
}: {
  weather: WeatherDisplayState;
  warnings: ReturnType<typeof getExtremeWeatherWarnings>;
}) {
  return (
    <>
      {warnings.length > 0 && (
        <div className="space-y-1.5" role="status" aria-label="Extreme weather warnings">
          {warnings.map((w) => {
            const style = WARNING_STYLE[w.kind];
            const WarnIcon = style.icon;
            return (
              <div
                key={w.kind}
                className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border text-[11px] ${style.badgeClass}`}
              >
                <span className="inline-flex items-center gap-1.5 font-medium min-w-0">
                  <WarnIcon size={14} weight="fill" className={`shrink-0 ${style.iconClass}`} />
                  <span className="truncate">{w.label}</span>
                </span>
                <span className="text-[10px] opacity-85 shrink-0">{w.detail}</span>
              </div>
            );
          })}
        </div>
      )}

      {weather.live && (
        <div className="grid grid-cols-2 gap-1.5">
          {[
            ['Feels like', `${Math.round(weather.live.feelsLike)}°C`],
            ['Humidity', `${Math.round(weather.live.humidity)}%`],
            ['Wind', `${Math.round(weather.live.windSpeed)} km/h`],
            ['Cloud cover', `${Math.round(weather.live.cloudCover)}%`],
            ['Precipitation', `${weather.live.precipitation.toFixed(1)} mm/h`],
            ['Observed', weather.live.observedAt.slice(11, 16)],
          ].map(([label, value]) => (
            <div
              key={label}
              className="flex items-center justify-between px-2 py-1.5 rounded-lg bg-white/[0.03]"
            >
              <span className="text-[10px] text-[#a9a69e]">{label}</span>
              <span className="text-[11px] font-medium text-[#f3efe6]">{value}</span>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

export function WeatherTimeControls({
  activePreset,
  month,
  bestMonths,
  timeLapseActive,
  reducedMotion,
  onSelectTimePreset,
  onToggleTimeLapse,
  onChangeMonth,
}: {
  activePreset?: TimePresetKey;
  month: number;
  bestMonths: string;
  timeLapseActive: boolean;
  reducedMotion?: boolean;
  onSelectTimePreset: (hour: number) => void;
  onToggleTimeLapse: () => void;
  onChangeMonth: (month: number) => void;
}) {
  return (
    <>
      <div className="space-y-2">
        <PillNavigation
          layoutId="weather-time-preset"
          reducedMotion={reducedMotion}
          className="w-full justify-between"
          compact
          value={(activePreset ?? 'noon') as TimePresetKey}
          onChange={(key) =>
            onSelectTimePreset(TIME_PRESET_HOUR.get(key) ?? WEATHER_TIME_PRESETS[0].hour)
          }
          options={WEATHER_TIME_PRESETS.map((preset) => {
            const Icon = preset.icon;
            return {
              value: preset.value,
              label: (
                <>
                  <Icon size={13} />
                  <span>{preset.label}</span>
                </>
              ),
              ariaLabel: `Set time to ${preset.label}`,
            };
          })}
        />

        <m.button
          type="button"
          whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
          onClick={() => {
            ambientAudio.playUi('toggle');
            onToggleTimeLapse();
          }}
          className={`w-full flex items-center justify-between px-3 py-1.5 rounded-xl border text-[11.5px] font-medium transition-colors cursor-pointer ${
            timeLapseActive
              ? 'bg-[#e8b04a]/16 border-[#e8b04a]/65 text-[#e8b04a]'
              : 'bg-white/[0.04] border-white/12 text-[#d6d1c6] hover:border-[#e8b04a]/50 hover:text-[#e8b04a]'
          }`}
        >
          <span className="inline-flex items-center gap-1.5">
            {timeLapseActive ? <Pause size={13} weight="fill" /> : <Play size={13} weight="fill" />}
            <span>Time Lapse</span>
          </span>
          <span className="text-[10.5px] font-mono opacity-80">
            {timeLapseActive ? 'Cycling 24h…' : '24h Day–Night'}
          </span>
        </m.button>
      </div>

      <div>
        <div className="flex items-center justify-between text-[11px] text-[#a9a69e] mb-1.5">
          <span>
            {getSeasonName(month)} · {MONTHS[month - 1]}
          </span>
          <span className="text-[#e8b04a]">Best: {bestMonths}</span>
        </div>
        <input
          type="range"
          min={1}
          max={12}
          step={1}
          value={month}
          onChange={(e) => {
            onChangeMonth(Number(e.target.value));
            ambientAudio.playUi('tick');
          }}
          aria-label="Select month"
          className="w-full accent-[#e8b04a] cursor-pointer"
        />
        <div className="flex justify-between text-[10px] font-mono text-[#a9a69e]/75 mt-1">
          <span>Jan</span>
          <span>Apr</span>
          <span>Jul</span>
          <span>Oct</span>
          <span>Dec</span>
        </div>
      </div>
    </>
  );
}

export function WeatherSkyCalendar({
  calendarYear,
  month,
  calendarDay,
  reducedMotion,
  onResetCalendarDate,
  onChangeCalendarDate,
}: {
  calendarYear: number;
  month: number;
  calendarDay: number;
  reducedMotion?: boolean;
  onResetCalendarDate: () => void;
  onChangeCalendarDate: (year: number, month: number, day: number) => void;
}) {
  return (
    <div className="space-y-2 pt-1">
      <div className="flex items-center justify-between text-[11px] text-[#a9a69e]">
        <span className="inline-flex items-center gap-1.5">
          <CalendarBlank size={13} /> Sky calendar
        </span>
        <m.button
          type="button"
          whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
          onClick={onResetCalendarDate}
          className="text-[10px] text-[#e8b04a] hover:underline cursor-pointer"
        >
          Today
        </m.button>
      </div>

      <input
        type="date"
        value={`${calendarYear}-${pad2(month)}-${pad2(calendarDay)}`}
        onChange={(e) => {
          const [y, mon, d] = e.target.value.split('-').map(Number);
          if (y && mon && d) onChangeCalendarDate(y, mon, d);
          ambientAudio.playUi('tick');
        }}
        aria-label="Select date for real sky events"
        style={{ colorScheme: 'dark' }}
        className="w-full bg-white/[0.04] border border-white/12 rounded-lg px-2 py-1.5 text-[11px] text-[#f3efe6] cursor-pointer"
      />
    </div>
  );
}
