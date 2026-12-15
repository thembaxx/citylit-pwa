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
