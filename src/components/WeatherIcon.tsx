import {
  Cloud,
  CloudFog,
  CloudLightning,
  CloudMoon,
  CloudRain,
  CloudSnow,
  CloudSun,
  MoonStars,
  Sun,
  Wind,
  type Icon,
} from '@phosphor-icons/react';
import type { WeatherConditionKey } from '../types/citylit';

/**
 * The display conditions WeatherIcon can render. Extends the core
 * `WeatherConditionKey` with a `snow` state — the 3D places scene can be forced
 * into snowfall even though snow is not a base climatology condition.
 */
export type WeatherIconCondition = WeatherConditionKey | 'snow';

interface WeatherIconProps {
  condition: WeatherIconCondition;
  night?: boolean;
  size?: number;
  className?: string;
  /**
   * Small in-card variant: lighter stroke weight plus a very subtle, slow
   * idle motion (drift / fall / pulse) that scales with the condition so a
   * diorama info card quietly mirrors its current sky state.
   */
  animated?: boolean;
}

const ANIMATED_BY_CONDITION: Record<WeatherIconCondition, string> = {
  sun: 'wfx-sun',
  partly: 'wfx-sun',
  cloud: 'wfx-drift',
  rain: 'wfx-rain',
  storm: 'wfx-rain',
  fog: 'wfx-fog',
  wind: 'wfx-wind',
  snow: 'wfx-snow',
};

interface IconSpec {
  day: Icon;
  dayTone: string;
  night?: Icon;
  nightTone?: string;
}

const ICON_BY_CONDITION: Record<WeatherIconCondition, IconSpec> = {
  sun: { day: Sun, dayTone: 'text-amber-300', night: MoonStars, nightTone: 'text-sky-200' },
  partly: {
    day: CloudSun,
    dayTone: 'text-amber-200',
    night: CloudMoon,
    nightTone: 'text-slate-200',
  },
  cloud: { day: Cloud, dayTone: 'text-slate-300' },
  rain: { day: CloudRain, dayTone: 'text-sky-300' },
  storm: { day: CloudLightning, dayTone: 'text-indigo-300' },
  fog: { day: CloudFog, dayTone: 'text-zinc-300' },
  wind: { day: Wind, dayTone: 'text-cyan-200' },
  snow: { day: CloudSnow, dayTone: 'text-sky-200' },
};

export function WeatherIcon({
  condition,
  night = false,
  size = 24,
  className = '',
  animated = false,
}: WeatherIconProps) {
  const animClass = animated ? ` wfx-idle ${ANIMATED_BY_CONDITION[condition]}` : '';
  const spec = ICON_BY_CONDITION[condition];
  const IconComp = night && spec.night ? spec.night : spec.day;
  const tone = night && spec.nightTone ? spec.nightTone : spec.dayTone;
  return (
    <IconComp
      size={size}
      weight={animated ? 'light' : 'duotone'}
      className={`${tone} ${className}${animClass}`}
    />
  );
}
