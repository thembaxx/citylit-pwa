/**
 * Pure choreography & easing helpers for seamless 3D landmark transitions.
 * Kept free of Three.js imports so curves and bounds can be unit-tested in Node.
 */

export interface DissolveSweepBounds {
  readonly bottomY: number;
  readonly topY: number;
  readonly span: number;
  readonly outDuration: number;
  readonly inDuration: number;
}

export interface DissolveFrameSample {
  readonly progress: number;
  readonly eased: number;
  readonly cutY: number;
  readonly dustOpacity: number;
  readonly yawOffset: number;
  readonly scale: number;
  readonly shadowFade: number;
  readonly ringPulse: number;
}

export function clamp01(value: number): number {
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

export function easeOutCubic(t: number): number {
  const u = 1 - clamp01(t);
  return 1 - u * u * u;
}

export function easeInCubic(t: number): number {
  const u = clamp01(t);
  return u * u * u;
}

export function easeInOutCubic(t: number): number {
  const u = clamp01(t);
  return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
}

export function easeOutQuint(t: number): number {
  const u = 1 - clamp01(t);
  return 1 - u * u * u * u * u;
}

/**
 * Wrap the dissolve sweep tightly around the actual diorama vertical bounds so
 * short coastal/street models and tall mountain peaks share the same crisp pace
 * with zero dead sky travel before geometry begins dissolving.
 */
export function computeDissolveSweepBounds(
  boxMinY: number,
  boxMaxY: number,
  padBelow = 0.25,
  padAbove = 0.42
): DissolveSweepBounds {
  const safeMin = Number.isFinite(boxMinY) ? boxMinY : -0.2;
  const safeMax = Number.isFinite(boxMaxY) ? boxMaxY : 5.5;
  const bottomY = Math.max(-2.2, Math.min(safeMin - padBelow, 0.05));
  const topY = Math.min(11.5, Math.max(bottomY + 1.8, safeMax + padAbove));
  const span = Math.max(1.8, topY - bottomY);

  // Subtle height-adaptive durations: compact models feel snappy, tall peaks breathe.
  const heightNorm = clamp01((span - 2.4) / 6.6);
  const outDuration = 0.38 + heightNorm * 0.14;
  const inDuration = 0.52 + heightNorm * 0.2;
  return { bottomY, topY, span, outDuration, inDuration };
}

/**
 * Sample Phase 1 (outgoing model gracefully sweeps downward into plinth mist).
 */
export function sampleDissolveOut(
  rawProgress: number,
  topY: number,
  bottomY: number,
  switchDir: 1 | -1
): DissolveFrameSample {
  const progress = clamp01(rawProgress);
  const eased = easeInOutCubic(progress);
  const cutY = progress === 0 ? topY : progress === 1 ? bottomY : topY + (bottomY - topY) * eased;
  const dustOpacity = Math.sin(progress * Math.PI) * 0.92;
  const yawOffset = -switchDir * easeInCubic(progress) * 0.085;
  const scale = 1 - easeInCubic(progress) * 0.032;
  const shadowFade = 1 - easeInCubic(progress);
  const ringPulse = Math.sin(progress * Math.PI) * 0.65;
  return { progress, eased, cutY, dustOpacity, yawOffset, scale, shadowFade, ringPulse };
}

/**
 * Sample Phase 2 (incoming model rises & crystallizes upward with gentle settle).
 */
export function sampleDissolveIn(
  rawProgress: number,
  bottomY: number,
  topY: number,
  switchDir: 1 | -1
): DissolveFrameSample {
  const progress = clamp01(rawProgress);
  const eased = easeOutQuint(progress);
  const cutY =
    progress === 0 ? bottomY : progress === 1 ? topY : bottomY + (topY - bottomY) * eased;
  const dustOpacity = Math.sin(Math.pow(progress, 0.72) * Math.PI) * 0.95;
  const yawOffset = switchDir * (1 - eased) * 0.095;
  const scale = 0.964 + 0.036 * easeOutCubic(progress);
  const shadowFade = easeOutCubic(progress);
  const inEndRing = Math.sin(progress * Math.PI) * 0.85;
  return { progress, eased, cutY, dustOpacity, yawOffset, scale, shadowFade, ringPulse: inEndRing };
}

export interface AtmosphereTransitionBlend {
  /** 0 = outgoing biome/atmosphere, 1 = incoming biome/atmosphere. */
  readonly atmosphereMix: number;
  /** Extra luminous energy on the plinth ring and dissolve rim (0..1). */
  readonly ringGlow: number;
  /** Gentle fog lift during peak seam crossfade to mask geometry swap (0..1). */
  readonly fogLift: number;
  /** Dust vortex / compute particle burst surge multiplier (0..1). */
  readonly dustSurge: number;
}

/**
 * Compute normalized incoming overlap progress [0..1] once the outgoing dissolve
 * passes `handoffThreshold` (default 0.76), so the next landmark begins warming
 * and revealing smoothly before the outgoing sweep finishes.
 */
export function computeOverlapHandoffProgress(
  outProgress: number,
  handoffThreshold = 0.76
): number {
  const safeThreshold = Math.min(0.95, Math.max(0.25, handoffThreshold));
  const p = clamp01(outProgress);
  if (p <= safeThreshold) return 0;
  return easeOutCubic((p - safeThreshold) / (1 - safeThreshold));
}

/**
 * Sample lockstep sky/fog/ring/particle blend values across Phase 1 (out) and Phase 2 (in)
 * so environmental mood shifts organically across the model handoff.
 */
export function computeAtmosphereTransitionBlend(
  phase: 0 | 1 | 2,
  rawProgress: number
): AtmosphereTransitionBlend {
  const p = clamp01(rawProgress);
  if (phase === 0) {
    return { atmosphereMix: 0, ringGlow: 0, fogLift: 0, dustSurge: 0 };
  }
  if (phase === 1) {
    const e = easeInOutCubic(p);
    const bell = Math.sin(p * Math.PI);
    return {
      atmosphereMix: e * 0.48,
      ringGlow: bell * 0.72,
      fogLift: Math.pow(p, 1.45) * 0.85,
      dustSurge: bell * 0.85,
    };
  }
  const e = easeOutCubic(p);
  const bell = Math.sin(p * Math.PI);
  return {
    atmosphereMix: 0.48 + e * 0.52,
    ringGlow: bell * 0.92,
    fogLift: (1 - e) * 0.85,
    dustSurge: Math.sin(Math.pow(p, 0.72) * Math.PI),
  };
}
