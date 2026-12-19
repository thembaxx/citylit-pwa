/**
 * Data and pure helpers for `LandmarkCard`, extracted verbatim so the card
 * component itself stays within the size and complexity limits in
 * `.oxlintrc.json`. Behaviour lives with the card; this module only holds
 * the slide variants, note/camera metadata, and the weather/bearing maths.
 */
import {
  ArrowDown,
  Crosshair,
  Drone,
  FilmStrip,
  Footprints,
  MagnifyingGlass,
  type Icon,
} from '@phosphor-icons/react';
import type { Variants } from 'motion/react';
import type {
  CameraPreset,
  NoteCategory,
  WeatherConditionKey,
  WeatherDisplayState,
} from '../types/citylit';
import { DURATION, EASE_SMOOTH_OUT, SPRING } from './motion';

export interface SlideCustom {
  dir: number;
  reduced: boolean;
}

export const smallButtonClass =
  'min-w-11 min-h-11 rounded-full grid place-items-center bg-white/[0.06] border border-white/15 text-[#f3efe6] hover:border-[#e8b04a] hover:text-[#e8b04a] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e8b04a]';

export const cardItemVariants: Variants = {
  initial: ({ dir, reduced }: SlideCustom) =>
    reduced ? { opacity: 1 } : { opacity: 0, x: dir * 12, y: 6, filter: 'blur(3px)' },
  animate: ({ reduced }: SlideCustom) => ({
    opacity: 1,
    x: 0,
    y: 0,
    filter: 'blur(0px)',
    transition: reduced
      ? { duration: 0 }
      : {
          x: { ...SPRING.surface },
          y: { ...SPRING.surface },
          opacity: { duration: DURATION.medium, ease: EASE_SMOOTH_OUT },
          filter: { duration: DURATION.medium, ease: EASE_SMOOTH_OUT },
        },
  }),
  exit: ({ dir, reduced }: SlideCustom) =>
    reduced
      ? { opacity: 0, transition: { duration: 0 } }
      : {
          opacity: 0,
          x: -dir * 10,
          y: -4,
          filter: 'blur(2px)',
          transition: { duration: DURATION.quick, ease: EASE_SMOOTH_OUT },
        },
};

export const cardContentVariants: Variants = {
  initial: { opacity: 0 },
  animate: ({ reduced }: SlideCustom) => ({
    opacity: 1,
    transition: {
      duration: reduced ? 0 : DURATION.medium,
      ease: EASE_SMOOTH_OUT,
      staggerChildren: reduced ? 0 : 0.05,
    },
  }),
  exit: ({ reduced }: SlideCustom) => ({
    opacity: 0,
    transition: { duration: reduced ? 0 : DURATION.quick, ease: EASE_SMOOTH_OUT },
  }),
};

export const NOTE_CATEGORIES: ReadonlyArray<{
  id: NoteCategory;
  label: string;
  dotColor: string;
  textColor: string;
  activeClass: string;
}> = [
  {
    id: 'memory',
    label: 'Memory',
    dotColor: '#38c793',
    textColor: '#5cd6a9',
    activeClass: 'bg-[#38c793]/18 border-[#5cd6a9]/75 text-[#5cd6a9]',
  },
  {
    id: 'photo',
    label: 'Photo',
    dotColor: '#e8b04a',
    textColor: '#e8b04a',
    activeClass: 'bg-[#e8b04a]/18 border-[#e8b04a]/75 text-[#e8b04a]',
  },
  {
    id: 'history',
    label: 'History',
    dotColor: '#ff7a8a',
    textColor: '#ff7a8a',
    activeClass: 'bg-[#ff7a8a]/18 border-[#ff7a8a]/75 text-[#ff7a8a]',
  },
];

export const CAMERA_PRESETS: ReadonlyArray<{
  id: CameraPreset;
  label: string;
  icon: Icon;
  emoji: string;
  description: string;
}> = [
  {
    id: 'default',
    label: 'Default',
    icon: Crosshair,
    emoji: '👁️',
    description: 'Eye-level hero view of the whole site',
  },
  {
    id: 'aerial',
    label: 'Aerial',
    icon: Drone,
    emoji: '🚁',
    description: 'Look down from above the landmark',
  },
  {
    id: 'low',
    label: 'Low',
    icon: ArrowDown,
    emoji: '🔭',
    description: 'Ground-level detail and human scale',
  },
  {
    id: 'street',
    label: 'Trail',
    icon: Footprints,
    emoji: '🥾',
    description: 'Human-scale eye-level path around the site',
  },
  {
    id: 'detail',
    label: 'Macro',
    icon: MagnifyingGlass,
    emoji: '📸',
    description: 'Close-up of textures and fine detail',
  },
  {
    id: 'cinematic',
    label: 'Cinematic',
    icon: FilmStrip,
    emoji: '🎬',
    description: 'Slow spline-guided sweeping orbit around the diorama',
  },
];

const CARDINALS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;

export function nextBearingSummary(
  from: readonly [number, number],
  to: readonly [number, number]
): { cardinal: string; km: number } {
  const rad = Math.PI / 180;
  const lat1 = from[0] * rad;
  const lat2 = to[0] * rad;
  const dLat = lat2 - lat1;
  const dLon = (to[1] - from[1]) * rad;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const km = Math.round(6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  const deg = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
  const cardinal = CARDINALS[Math.round(deg / 45) % 8];
  return { cardinal, km };
}

export function getCategoryMeta(category: NoteCategory = 'memory') {
  return NOTE_CATEGORIES.find((c) => c.id === category) ?? NOTE_CATEGORIES[0];
}

/** Typical relative humidity by display condition, used when no live observation is available. */
export function typicalHumidity(condition: WeatherConditionKey): number {
  return condition === 'rain'
    ? 88
    : condition === 'storm'
      ? 92
      : condition === 'fog'
        ? 95
        : condition === 'cloud'
          ? 78
          : condition === 'partly'
            ? 62
            : condition === 'wind'
              ? 58
              : 48;
}

/**
 * Air quality is estimated from the condition, wind, humidity and landmark
 * biome (no live AQI source is available offline). Lower is better.
 */
export function airQualityInsight(
  weather: WeatherDisplayState,
  biome: string
): { score: number; band: string; color: string } {
  let score = 30;
  if (biome === 'urban') score += 12;
  else if (biome === 'coastal') score -= 6;
  switch (weather.condition) {
    case 'rain':
      score -= 14;
      break;
    case 'storm':
      score -= 16;
      break;
    case 'fog':
      score += 12;
      break;
    case 'cloud':
      score += 6;
      break;
    case 'wind':
      score -= 6;
      break;
  }
  const live = weather.live;
  if (live) {
    if (live.windSpeed >= 25) score -= 10;
    else if (live.windSpeed >= 15) score -= 4;
    if (live.humidity >= 90) score += 6;
  }
  const hr = typeof window !== 'undefined' ? new Date().getHours() : 12;
  if ((hr >= 7 && hr <= 9) || (hr >= 16 && hr <= 18)) score += 8;
  if (hr >= 21 || hr <= 5) score -= 4;
  score = Math.max(0, Math.min(100, score));
  if (score > 60) return { score, band: 'Poor', color: '#ff7a8a' };
  if (score > 30) return { score, band: 'Fair', color: '#e8b04a' };
  return { score, band: 'Good', color: '#38c793' };
}
