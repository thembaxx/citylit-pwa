import { CloudRain } from '@phosphor-icons/react';
import { AnimatePresence, m } from 'motion/react';
import { ambientAudio } from '../audio/ambientAudio';
import type { buildForecastCurve } from '../lib/forecastChart';
import {
  DURATION,
  EASE_SMOOTH_OUT,
  PRESS_SCALE,
  SPRING,
  swapTransition,
  swapVariants,
} from '../lib/motion';
import type { ForecastSlot } from '../types/citylit';

export const FORECAST_CHART_W = 300;
export const FORECAST_CHART_H = 64;

interface ForecastHeaderRowProps {
  focusedSlot?: ForecastSlot;
  focusedLabel: string | null;
  minTemp: number;
  maxTemp: number;
  radarEnabled?: boolean;
  onToggleRadar?: () => void;
  reducedMotion?: boolean;
}

export function ForecastHeaderRow({
  focusedSlot,
  focusedLabel,
  minTemp,
  maxTemp,
  radarEnabled = false,
  onToggleRadar,
  reducedMotion,
}: ForecastHeaderRowProps) {
  return (
    <div className="flex items-center justify-between gap-2 px-1.5 mb-1">
      <span className="text-[11px] font-medium text-[#d6d1c6] whitespace-nowrap">
        Hourly outlook
      </span>
      <div className="flex items-center gap-1.5 min-w-0">
        <AnimatePresence mode="wait" initial={false}>
          {focusedSlot && focusedLabel ? (
            <m.span
              key="focused"
              variants={swapVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              transition={reducedMotion ? { duration: 0 } : swapTransition}
              className="text-[10.5px] font-mono tabular-nums text-[#e8b04a] truncate"
            >
              {focusedSlot.label} · {focusedLabel} · {focusedSlot.temp}°
            </m.span>
          ) : (
            <m.span
              key="range"
              variants={swapVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              transition={reducedMotion ? { duration: 0 } : swapTransition}
              className="text-[10.5px] font-mono tabular-nums text-[#a9a69e] whitespace-nowrap"
            >
              <span>{minTemp}°</span>
              <span className="mx-1 text-white/30">–</span>
              <span className="text-[#e8b04a]">{maxTemp}°C</span>
            </m.span>
          )}
        </AnimatePresence>

        {onToggleRadar && (
          <m.button
            type="button"
            whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
            transition={SPRING.snappy}
            onClick={() => {
              ambientAudio.playUi(radarEnabled ? 'collapse' : 'expand', { intensity: 0.72 });
              onToggleRadar();
            }}
            aria-pressed={radarEnabled}
            aria-label="Toggle precipitation radar map layer"
            title="Precipitation radar map layer"
            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[9.5px] font-medium transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-sky-400 ${
              radarEnabled
                ? 'border-sky-400/60 bg-sky-400/18 text-sky-200'
                : 'border-white/12 bg-white/[0.04] text-[#a9a69e] hover:border-sky-400/45 hover:text-sky-200'
            }`}
          >
            <CloudRain size={11} weight={radarEnabled ? 'fill' : 'regular'} />
            <span>Radar</span>
          </m.button>
        )}
      </div>
    </div>
  );
}

interface ForecastChartProps {
  slots: ForecastSlot[];
  curve: ReturnType<typeof buildForecastCurve>;
  activeSlotIndex: number;
  reducedMotion?: boolean;
  gradientId: string;
  columnWidth: number;
}

// Temperature curve, night bands and per-hour guide ticks.
export function ForecastChart({
  slots,
  curve,
  activeSlotIndex,
  reducedMotion,
  gradientId,
  columnWidth,
}: ForecastChartProps) {
  return (
    <svg
      viewBox={`0 0 ${FORECAST_CHART_W} ${FORECAST_CHART_H}`}
      className="w-full h-16 overflow-visible block"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`area-${gradientId}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#e8b04a" stopOpacity="0.28" />
          <stop offset="72%" stopColor="#e8b04a" stopOpacity="0.06" />
          <stop offset="100%" stopColor="#e8b04a" stopOpacity="0" />
        </linearGradient>
      </defs>

      {slots.map((slot, i) =>
        slot.night ? (
          <rect
            key={`night-${slot.label}-${i}`}
            x={i * columnWidth}
            y={4}
            width={columnWidth}
            height={FORECAST_CHART_H - 6}
            rx={4}
            fill="rgba(126, 156, 214, 0.06)"
          />
        ) : null
      )}

      {curve.points.map((pt, i) => {
        const isFocus = i === activeSlotIndex;
        return (
          <line
            key={`guide-${pt.slot.label}-${i}`}
            x1={pt.x}
            y1={pt.y + 4}
            x2={pt.x}
            y2={FORECAST_CHART_H - 2}
            stroke={isFocus ? 'rgba(232, 176, 74, 0.45)' : 'rgba(255, 255, 255, 0.08)'}
            strokeWidth={isFocus ? 1.2 : 0.8}
            strokeDasharray={isFocus ? undefined : '2 2'}
          />
        );
      })}

      <m.path
        d={curve.areaPath}
        fill={`url(#area-${gradientId})`}
        initial={reducedMotion ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: reducedMotion ? 0 : DURATION.medium }}
      />
      <m.path
        d={curve.linePath}
        fill="none"
        stroke="#e8b04a"
        strokeWidth={1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={reducedMotion ? false : { pathLength: 0.15, opacity: 0.4 }}
        animate={{ pathLength: 1, opacity: 1 }}
        transition={
          reducedMotion ? { duration: 0 } : { duration: DURATION.emphasis, ease: EASE_SMOOTH_OUT }
        }
      />

      {curve.points.map((pt, i) => {
        const isFocus = i === activeSlotIndex;
        const isHot = pt.temp === curve.maxTemp && curve.maxTemp > curve.minTemp;
        return (
          <m.g
            key={`pt-${pt.slot.label}-${i}`}
            initial={reducedMotion ? false : { opacity: 0, y: 5 }}
            animate={{
              opacity: 1,
              y: 0,
              transition: reducedMotion
                ? { duration: 0 }
                : { ...SPRING.snappy, delay: 0.08 + i * 0.025 },
            }}
          >
            <circle
              cx={pt.x}
              cy={pt.y}
              r={isFocus ? 4 : 2.8}
              fill={isFocus ? '#f3efe6' : '#121319'}
              stroke="#e8b04a"
              strokeWidth={isFocus ? 2 : 1.5}
            />
            <text
              x={pt.x}
              y={Math.max(11, pt.y - 8)}
              textAnchor="middle"
              fill={isFocus || isHot ? '#f3efe6' : '#d6d1c6'}
              fontSize={10.5}
              fontWeight={isFocus || isHot ? 600 : 500}
              className="font-mono tabular-nums"
            >
              {pt.temp}°
            </text>
          </m.g>
        );
      })}
    </svg>
  );
}
