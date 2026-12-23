export const DIAL_CENTER = 30;
export const CARDINALS_8 = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;
export const CARDINAL_TARGETS: ReadonlyArray<{ label: 'N' | 'E' | 'S' | 'W'; deg: number }> = [
  { label: 'N', deg: 0 },
  { label: 'E', deg: 90 },
  { label: 'S', deg: 180 },
  { label: 'W', deg: 270 },
];

export const DIAL_TICKS = Array.from({ length: 36 }, (_, i) => {
  const deg = i * 10;
  const angle = ((deg - 90) * Math.PI) / 180;
  const cardinal = deg % 90 === 0;
  const intercardinal = !cardinal && deg % 45 === 0;
  const inner = cardinal ? 21.5 : intercardinal ? 22.8 : 24.2;
  return {
    x1: DIAL_CENTER + Math.cos(angle) * inner,
    y1: DIAL_CENTER + Math.sin(angle) * inner,
    x2: DIAL_CENTER + Math.cos(angle) * 26.2,
    y2: DIAL_CENTER + Math.sin(angle) * 26.2,
    cardinal,
    intercardinal,
  };
});

export function formatBearing(deg: number): { padded: string; cardinal: string } {
  const norm = ((Math.round(deg) % 360) + 360) % 360;
  return {
    padded: String(norm).padStart(3, '0'),
    cardinal: CARDINALS_8[Math.round(norm / 45) % 8],
  };
}

/**
 * Wrap `targetDeg` into the equivalent angle closest to `currentDeg` so a
 * spring-driven dial rotates along the shortest arc across the 0°/360° seam.
 */
export function shortestWrappedAngle(currentDeg: number, targetDeg: number): number {
  const delta = ((((targetDeg - currentDeg) % 360) + 540) % 360) - 180;
  return currentDeg + delta;
}

export function pointerToDialInfo(
  el: HTMLElement | null,
  clientX: number,
  clientY: number
): { rx: number; ry: number; radial: number; bearing: number } | null {
  if (!el) return null;
  const rect = el.getBoundingClientRect();
  const rx = clientX - (rect.left + rect.width * 0.5);
  const ry = clientY - (rect.top + rect.height * 0.5);
  const deg = (Math.atan2(ry, rx) * 180) / Math.PI + 90;
  return {
    rx,
    ry,
    radial: Math.hypot(rx, ry),
    bearing: ((deg % 360) + 360) % 360,
  };
}

export interface SpringState {
  value: number;
  velocity: number;
}

export interface SpringConfig {
  /** Natural response period in seconds (smaller = snappier). */
  response: number;
  /** Damping ratio: <1 underdamped (organic settle), 1 critical, >1 overdamped. */
  dampingRatio: number;
}

/**
 * Tuned liquid-filled mechanical compass springs. Closed-form integration makes
 * motion identical across 60Hz, 80Hz, and 120Hz ProMotion displays.
 */
export const COMPASS_SPRINGS = {
  /** Responsive magnetic needle suspended in low-viscosity oil. */
  needle: { response: 0.34, dampingRatio: 0.68 },
  /** Heavier floating compass rose trailing slightly behind the needle. */
  rose: { response: 0.44, dampingRatio: 0.78 },
  /** Crisp hover/tap heading marker on the bezel. */
  marker: { response: 0.24, dampingRatio: 0.84 },
  /** Subtle 2.5D dial tilt tracking camera pitch. */
  tilt: { response: 0.48, dampingRatio: 0.82 },
  /** Smooth viewport orientation-change (portrait <-> landscape) FLIP settle. */
  orientation: { response: 0.42, dampingRatio: 0.76 },
} as const satisfies Record<string, SpringConfig>;

/**
 * Exact closed-form damped harmonic oscillator step.
 * Guarantees frame-rate independence across variable refresh rates (including
 * iPhone 15 Pro Max ProMotion 120Hz) and never explodes on background tab resumes.
 */
export function stepAnalyticalSpring(
  state: SpringState,
  target: number,
  config: SpringConfig,
  rawDt: number
): void {
  const dt = Math.min(Math.max(rawDt, 0), 0.05);
  if (dt <= 0) return;

  const response = Math.max(0.04, config.response);
  const zeta = Math.max(0.1, config.dampingRatio);
  const omega = (2 * Math.PI) / response;
  const x0 = state.value - target;
  const v0 = state.velocity;

  let x: number;
  let v: number;

  if (zeta < 0.9999) {
    // Underdamped: organic magnetic settle with subtle natural overshoot.
    const omegaD = omega * Math.sqrt(1 - zeta * zeta);
    const decay = Math.exp(-zeta * omega * dt);
    const cos = Math.cos(omegaD * dt);
    const sin = Math.sin(omegaD * dt);
    const c2 = (v0 + zeta * omega * x0) / omegaD;
    x = decay * (x0 * cos + c2 * sin);
    v = decay * (-zeta * omega * (x0 * cos + c2 * sin) + (-x0 * omegaD * sin + c2 * omegaD * cos));
  } else if (zeta <= 1.0001) {
    // Critically damped: fastest possible settle without bounce (reduced motion).
    const decay = Math.exp(-omega * dt);
    const c2 = v0 + omega * x0;
    x = decay * (x0 + c2 * dt);
    v = decay * (c2 - omega * (x0 + c2 * dt));
  } else {
    // Overdamped.
    const s = Math.sqrt(zeta * zeta - 1);
    const r1 = -omega * (zeta - s);
    const r2 = -omega * (zeta + s);
    const c1 = (v0 - r2 * x0) / (r1 - r2);
    const c2 = x0 - c1;
    const e1 = Math.exp(r1 * dt);
    const e2 = Math.exp(r2 * dt);
    x = c1 * e1 + c2 * e2;
    v = c1 * r1 * e1 + c2 * r2 * e2;
  }

  state.value = target + x;
  state.velocity = v;
}

export function isSpringSettled(
  state: SpringState,
  target: number,
  posEpsilon = 0.015,
  velEpsilon = 0.05
): boolean {
  return Math.abs(state.value - target) <= posEpsilon && Math.abs(state.velocity) <= velEpsilon;
}

/**
 * Compute GPU-composited FLIP offset from a previous bounding rect to the
 * post-orientation-change rect, ignoring minor Safari address-bar shifts.
 */
export function computeFlipOffset(
  prev: { left: number; top: number; width: number; height: number },
  next: { left: number; top: number; width: number; height: number },
  thresholdPx = 12
): { dx: number; dy: number; scale: number } | null {
  const prevCx = prev.left + prev.width * 0.5;
  const prevCy = prev.top + prev.height * 0.5;
  const nextCx = next.left + next.width * 0.5;
  const nextCy = next.top + next.height * 0.5;
  const dx = prevCx - nextCx;
  const dy = prevCy - nextCy;
  const scale = next.width > 1 ? Math.min(1.6, Math.max(0.6, prev.width / next.width)) : 1;
  if (Math.abs(dx) < thresholdPx && Math.abs(dy) < thresholdPx && Math.abs(scale - 1) < 0.05) {
    return null;
  }
  return { dx, dy, scale };
}
