import type { CoastalTidePhase, CoastalTideState } from '../types/citylit';

/**
 * Coastal tide oscillation curve across the 24-hour cycle.
 *
 * Uses a smooth semidiurnal lunar-solar harmonic (2 high tides and 2 low tides
 * every 24 hours, with a gentle diurnal inequality) so wrapping cleanly across
 * midnight (24 -> 0) stays continuous during Time-Lapse and slider scrubs.
 *
 * Offsets are kept subtle (`[-0.011, +0.045]` plus up to `±0.004` wave swell)
 * so low tide never exposes beneath the square diorama plinth lip (`y = 0.04`)
 * and high tide laps higher up coves, reefs, and beaches without flooding roads.
 */

export const TIDE_CENTER_OFFSET = 0.017;
export const TIDE_HALF_AMPLITUDE = 0.028;
export const TIDE_WAVE_AMPLITUDE = 0.004;

export function computeCoastalTideOffset(
  hour: number,
  wavePhaseSec = 0,
  waveScale = 0,
  tidalRangeScale = 1
): number {
  const h = Number.isFinite(hour) ? ((hour % 24) + 24) % 24 : 12;
  // Semidiurnal primary wave (2 cycles per 24h; high tides around 06:30 & 18:30)
  const semidiurnal = Math.sin(((h - 3.5) / 12) * Math.PI * 2);
  // Subtle diurnal inequality so morning and evening high tides differ naturally
  const diurnal = 0.16 * Math.sin(((h - 5) / 24) * Math.PI * 2);
  const tideNorm = Math.max(-1, Math.min(1, (semidiurnal + diurnal) / 1.16));

  const rangeScale = Math.max(
    0.7,
    Math.min(1.25, Number.isFinite(tidalRangeScale) ? tidalRangeScale : 1)
  );
  const clampedScale = Math.max(0, Math.min(1, Number.isFinite(waveScale) ? waveScale : 0));
  const swell =
    clampedScale > 0 && Number.isFinite(wavePhaseSec)
      ? TIDE_WAVE_AMPLITUDE * Math.sin(wavePhaseSec * 0.95) * clampedScale
      : 0;

  // Guard lower bound at -0.015 so even Spring low tide + trough swell stays above plinth rim (y = 0.04)
  return Math.max(-0.015, TIDE_CENTER_OFFSET + tideNorm * TIDE_HALF_AMPLITUDE * rangeScale + swell);
}

const TIDE_EXTREMES: readonly { readonly hour: number; readonly kind: 'High' | 'Low' }[] = [
  { hour: 0.5, kind: 'Low' },
  { hour: 6.5, kind: 'High' },
  { hour: 12.5, kind: 'Low' },
  { hour: 18.5, kind: 'High' },
];

function formatHourShort(hour: number): string {
  const h = Math.floor(((hour % 24) + 24) % 24);
  const m = Math.round((hour - Math.floor(hour)) * 60) % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function getCoastalTideState(hour: number, tidalRangeScale = 1): CoastalTideState {
  const h = Number.isFinite(hour) ? ((hour % 24) + 24) % 24 : 12;
  const rangeScale = Math.max(
    0.7,
    Math.min(1.25, Number.isFinite(tidalRangeScale) ? tidalRangeScale : 1)
  );
  const offsetM = computeCoastalTideOffset(h, 0, 0, rangeScale);
  const minOffset = Math.max(-0.015, TIDE_CENTER_OFFSET - TIDE_HALF_AMPLITUDE * rangeScale);
  const maxOffset = TIDE_CENTER_OFFSET + TIDE_HALF_AMPLITUDE * rangeScale;
  const span = Math.max(1e-5, maxOffset - minOffset);
  const norm = Math.max(0, Math.min(1, (offsetM - minOffset) / span));
  const nextOffset = computeCoastalTideOffset((h + 0.15) % 24, 0, 0, rangeScale);
  const rising = nextOffset >= offsetM;

  let phase: CoastalTidePhase;
  if (norm >= 0.78) {
    phase = 'High Tide';
  } else if (norm <= 0.22) {
    phase = 'Low Tide';
  } else if (rising) {
    phase = 'Rising Tide';
  } else {
    phase = 'Ebbing Tide';
  }

  let bestExtreme = TIDE_EXTREMES[0];
  let bestDelta = 99;
  for (const ex of TIDE_EXTREMES) {
    const delta = ex.hour >= h ? ex.hour - h : ex.hour + 24 - h;
    if (delta > 0.25 && delta < bestDelta) {
      bestDelta = delta;
      bestExtreme = ex;
    }
  }

  const heightMeters = Number(
    Math.max(0.18, Math.min(2.55, 1.25 + (norm * 2 - 1) * 0.9 * rangeScale)).toFixed(2)
  );
  const tidalKind: CoastalTideState['tidalKind'] =
    rangeScale >= 1.11 ? 'Spring Tide' : rangeScale <= 0.9 ? 'Neap Tide' : 'Moderate Tide';

  return {
    offsetM,
    heightMeters,
    percent: Math.round(norm * 100),
    phase,
    rising,
    nextExtremeLabel: `${bestExtreme.kind} ~${formatHourShort(bestExtreme.hour)}`,
    tidalKind,
  };
}
