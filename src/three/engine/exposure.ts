import type { ResolvedTheme } from '../../types/citylit';

export interface DeterministicExposureInput {
  theme: ResolvedTheme;
  timeOfDay: number;
  cloudCover: number;
  rain: number;
  cinematic: boolean;
}

/**
 * Pure analytical exposure curve that replaces GPU-to-CPU pixel readbacks
 * (`readRenderTargetPixelsAsync`) and WebGPU's extra 64x8 full-scene render.
 *
 * Smoothly lifts dusk/night and overcast scenes while keeping bright midday
 * stone and cream strata comfortably below clipping.
 */
export function computeDeterministicExposure(input: DeterministicExposureInput): number {
  const { theme, timeOfDay, cloudCover, rain, cinematic } = input;
  const base = cinematic ? 1.16 : 1.08;
  const themeFactor = theme === 'dark' ? 1.06 : 1.0;

  // Approximate solar elevation curve peaking at solar noon (12:30).
  const hour = ((timeOfDay % 24) + 24) % 24;
  const sunPhase = Math.cos(((hour - 12.5) / 12) * Math.PI);
  const daylight01 = Math.max(0, Math.min(1, sunPhase * 0.65 + 0.5));

  // Gentle lift when overcast or raining so dioramas stay crisp and readable.
  const weatherLift =
    Math.max(0, Math.min(1, cloudCover)) * 0.06 + Math.max(0, Math.min(1, rain)) * 0.05;

  // Studio keeps a neutral, consistent tabletop exposure regardless of clock.
  if (theme === 'studio') {
    return clampExposure(base + weatherLift * 0.25, theme);
  }

  // Slight twilight/night lift without blowing out pale masonry.
  const timeFactor = theme === 'dark' ? 0.94 + daylight01 * 0.14 : 0.92 + daylight01 * 0.12;
  return clampExposure(base * themeFactor * timeFactor + weatherLift, theme);
}

function clampExposure(value: number, theme: ResolvedTheme): number {
  if (theme === 'dark') {
    return Math.min(1.28, Math.max(0.8, value));
  }
  return Math.min(1.9, Math.max(0.7, value));
}
