export type MoonPhaseName =
  | 'New Moon'
  | 'Waxing Crescent'
  | 'First Quarter'
  | 'Waxing Gibbous'
  | 'Full Moon'
  | 'Waning Gibbous'
  | 'Last Quarter'
  | 'Waning Crescent';

export type TidalSpringNeapKind = 'Spring Tide' | 'Neap Tide' | 'Moderate Tide';

export interface MoonPhaseInfo {
  /** Normalized synodic cycle position in [0, 1): 0 = New Moon, 0.5 = Full Moon. */
  readonly phase: number;
  /** Sunlit lunar disc fraction in [0, 1]. */
  readonly illumination: number;
  /** Normalized marine/sky nocturnal radiance in [0.14, 1.0]. */
  readonly radiance: number;
  readonly waxing: boolean;
  readonly phaseName: MoonPhaseName;
  readonly tidalKind: TidalSpringNeapKind;
  /** Multiplier applied to coastal tidal half-amplitude (0.78 neap .. 1.24 spring). */
  readonly tidalRangeMultiplier: number;
}

export const SYNODIC_MONTH_DAYS = 29.53058867;
// Reference New Moon: 2000-01-06 18:14 UTC
const NEW_MOON_EPOCH_MS = Date.UTC(2000, 0, 6, 18, 14, 0);
const MS_PER_DAY = 86_400_000;

function phaseNameFor(phase: number): MoonPhaseName {
  if (phase < 0.045 || phase >= 0.955) return 'New Moon';
  if (phase < 0.205) return 'Waxing Crescent';
  if (phase < 0.295) return 'First Quarter';
  if (phase < 0.455) return 'Waxing Gibbous';
  if (phase < 0.545) return 'Full Moon';
  if (phase < 0.705) return 'Waning Gibbous';
  if (phase < 0.795) return 'Last Quarter';
  return 'Waning Crescent';
}

/**
 * Computes astronomical moon phase, sunlit illumination fraction, nocturnal
 * surface radiance, and spring/neap tidal range multiplier for a calendar date.
 */
export function computeLunarPhase(year: number, month: number, day: number): MoonPhaseInfo {
  const safeYear = Number.isFinite(year) ? Math.trunc(year) : 2026;
  const safeMonth = Number.isFinite(month) ? Math.max(1, Math.min(12, Math.trunc(month))) : 6;
  const safeDay = Number.isFinite(day) ? Math.max(1, Math.min(31, Math.trunc(day))) : 15;
  // Evaluate at local evening sky-viewing midpoint (20:00 SAST ≈ 18:00 UTC)
  const targetMs = Date.UTC(safeYear, safeMonth - 1, safeDay, 18, 0, 0);
  const daysSinceEpoch = (targetMs - NEW_MOON_EPOCH_MS) / MS_PER_DAY;
  const rawCycles = daysSinceEpoch / SYNODIC_MONTH_DAYS;
  const phase = ((rawCycles % 1) + 1) % 1;

  const angle = phase * Math.PI * 2;
  const illumination = Math.max(0, Math.min(1, 0.5 * (1 - Math.cos(angle))));
  const radiance = Number((0.14 + 0.86 * Math.pow(illumination, 0.85)).toFixed(4));

  // Alignment along Sun-Earth-Moon axis peaks at New (0) and Full (0.5) moons
  const syzygyAlignment = Math.abs(Math.cos(angle));
  const tidalKind: TidalSpringNeapKind =
    syzygyAlignment >= 0.72
      ? 'Spring Tide'
      : syzygyAlignment <= 0.28
        ? 'Neap Tide'
        : 'Moderate Tide';
  const tidalRangeMultiplier = Number((0.78 + 0.46 * syzygyAlignment).toFixed(4));

  return {
    phase,
    illumination,
    radiance,
    waxing: phase < 0.5,
    phaseName: phaseNameFor(phase),
    tidalKind,
    tidalRangeMultiplier,
  };
}
