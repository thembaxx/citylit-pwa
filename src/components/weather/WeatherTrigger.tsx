import {
  CaretDown,
  CloudLightning,
  CloudRain,
  ThermometerCold,
  ThermometerHot,
  Wind,
  type Icon,
} from '@phosphor-icons/react';
import { AnimatePresence, m, type Transition } from 'motion/react';
import type { ExtremeWeatherWarningKind, getExtremeWeatherWarnings } from '../../data/weatherData';
import { PRESS_SCALE, SPRING, swapTransition } from '../../lib/motion';
import type { WeatherDisplayState } from '../../types/citylit';
import { WeatherIcon } from '../WeatherIcon';
import { AnimatedNumber } from '../ui/AnimatedNumber';

export const WARNING_STYLE: Record<
  ExtremeWeatherWarningKind,
  { icon: Icon; iconClass: string; badgeClass: string }
> = {
  storm: {
    icon: CloudLightning,
    iconClass: 'text-amber-300',
    badgeClass: 'bg-amber-500/18 border-amber-400/40 text-amber-200',
  },
  heatwave: {
    icon: ThermometerHot,
    iconClass: 'text-orange-300',
    badgeClass: 'bg-orange-500/18 border-orange-400/40 text-orange-200',
  },
  freeze: {
    icon: ThermometerCold,
    iconClass: 'text-sky-200',
    badgeClass: 'bg-sky-400/16 border-sky-300/40 text-sky-100',
  },
  gale: {
    icon: Wind,
    iconClass: 'text-cyan-200',
    badgeClass: 'bg-cyan-400/16 border-cyan-300/40 text-cyan-100',
  },
  downpour: {
    icon: CloudRain,
    iconClass: 'text-blue-300',
    badgeClass: 'bg-blue-500/18 border-blue-400/40 text-blue-200',
  },
};

function WeatherWarningBadges({
  warnings,
  reducedMotion,
}: {
  warnings: ReturnType<typeof getExtremeWeatherWarnings>;
  reducedMotion?: boolean;
}) {
  return (
    <span className="inline-flex items-center gap-1 shrink-0">
      <AnimatePresence initial={false}>
        {warnings.slice(0, 2).map((w) => {
          const style = WARNING_STYLE[w.kind];
          const WarnIcon = style.icon;
          return (
            <m.span
              key={w.kind}
              initial={reducedMotion ? false : { opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={
                reducedMotion
                  ? { opacity: 0, transition: { duration: 0 } }
                  : { opacity: 0, scale: 0.94 }
              }
              transition={reducedMotion ? { duration: 0 } : SPRING.snappy}
              title={`${w.label}: ${w.detail}`}
              aria-label={`${w.label}: ${w.detail}`}
              className={`w-[18px] h-[18px] rounded-full border grid place-items-center ${style.badgeClass}`}
            >
              <WarnIcon size={11} weight="fill" className={style.iconClass} />
            </m.span>
          );
        })}
      </AnimatePresence>
    </span>
  );
}

function getTriggerMotion(reducedMotion: boolean) {
  if (reducedMotion) {
    return {
      layoutPos: false as const,
      swapInitial: { opacity: 0 },
      swapAnimate: { opacity: 1 },
      swapExit: { opacity: 0 },
      swapTrans: { duration: 0 },
      caretTrans: { duration: 0 },
    };
  }
  return {
    layoutPos: 'position' as const,
    swapInitial: { opacity: 0, y: 4, filter: 'blur(2px)' },
    swapAnimate: { opacity: 1, y: 0, filter: 'blur(0px)' },
    swapExit: { opacity: 0, y: -4, filter: 'blur(2px)' },
    swapTrans: swapTransition,
    caretTrans: SPRING.snappy,
  };
}

export function WeatherTrigger({
  weather,
  warnings,
  expanded,
  timeLapseActive,
  reducedMotion = false,
  caretTransition,
  onToggle,
}: {
  weather: WeatherDisplayState;
  warnings: ReturnType<typeof getExtremeWeatherWarnings>;
  expanded: boolean;
  timeLapseActive: boolean;
  reducedMotion?: boolean;
  caretTransition?: Transition;
  onToggle: () => void;
}) {
  const tm = getTriggerMotion(reducedMotion);
  return (
    <m.button
      type="button"
      whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
      onClick={onToggle}
      aria-expanded={expanded}
      className="group flex items-center gap-3 w-full text-left cursor-pointer rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e8b04a]"
    >
      <m.span layout={tm.layoutPos} className="shrink-0">
        <WeatherIcon condition={weather.condition} night={weather.night} size={28} />
      </m.span>
      <m.div layout={tm.layoutPos} className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <AnimatedNumber
            value={weather.temp}
            suffix="°C"
            className="text-[15px] font-semibold text-[#f3efe6]"
            reducedMotion={reducedMotion}
          />
          <WeatherWarningBadges warnings={warnings} reducedMotion={reducedMotion} />
          <AnimatePresence mode="wait" initial={false}>
            <m.span
              key={weather.label}
              initial={tm.swapInitial}
              animate={tm.swapAnimate}
              exit={tm.swapExit}
              transition={tm.swapTrans}
              className="text-[12px] text-[#e8b04a] truncate"
            >
              {weather.label}
            </m.span>
          </AnimatePresence>
          {timeLapseActive ? (
            <span className="shrink-0 px-1.5 py-px rounded text-[8px] font-semibold tracking-wider bg-[#e8b04a]/22 text-[#e8b04a]">
              24H
            </span>
          ) : (
            weather.live && (
              <span className="shrink-0 px-1 py-px rounded text-[8px] font-semibold tracking-wider bg-[#e8b04a]/15 text-[#e8b04a]">
                LIVE
              </span>
            )
          )}
        </div>
        <AnimatePresence mode="wait" initial={false}>
          <m.div
            key={weather.timeText}
            initial={tm.swapInitial}
            animate={tm.swapAnimate}
            exit={tm.swapExit}
            transition={tm.swapTrans}
            className="text-[11px] font-mono tabular-nums text-[#a9a69e] truncate"
          >
            {weather.timeText} · {weather.city}
          </m.div>
        </AnimatePresence>
      </m.div>
      <m.span
        aria-hidden="true"
        layout={tm.layoutPos}
        animate={{ rotate: expanded ? 180 : 0 }}
        transition={caretTransition ?? tm.caretTrans}
        className="shrink-0 text-[#a9a69e] group-hover:text-[#e8b04a] transition-colors"
      >
        <CaretDown size={13} weight="bold" />
      </m.span>
    </m.button>
  );
}
