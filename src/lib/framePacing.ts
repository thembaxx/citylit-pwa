/**
 * Shared render-pacing policy for the three camera stages (hero diorama,
 * Places cutaway and Globe). Keeping the decision pure makes the idle caps
 * testable without a renderer and stops each stage from growing its own
 * slightly different throttle.
 */

/** Milliseconds between redraws for each idle class (15 / 20 / 30 fps). */
export const IDLE_REDUCED_MS = 66;
export const IDLE_SOFTWARE_MS = 50;
export const IDLE_QUIET_MS = 20;
/** Shorter quiet interval for desktop GPUs (no TBDR stalling), allowing faster 60fps recovery. */
export const IDLE_QUIET_DESKTOP_MS = 10;

/** Default settle time before a static stage is allowed to drop to 30 fps. */
export const DEFAULT_QUIET_SECONDS = 2;

export interface FramePacingInput {
  /** Ceiling from the user's frame-rate cap setting; 0 means uncapped. */
  fpsCapMs: number;
  /** Reduced-motion static idle (strictest of the reduced-motion caps). */
  reducedStaticIdle: boolean;
  /** Software-GL idle. */
  batterySoftIdle: boolean;
  /** Ordinary hardware-GL settled idle. */
  quietIdle: boolean;
  /** Explicit 60 Hz desktop mode keeps ambient animation at the selected cadence. */
  desktop60?: boolean;
}

/**
 * Resolve the interval between two redraws. The user's cap is a ceiling: the
 * stricter idle pacing always wins, so a capped scene may render slower than
 * the chosen rate but never faster.
 */
export function frameThrottleMs(input: FramePacingInput): number {
  const idleMs = input.reducedStaticIdle
    ? IDLE_REDUCED_MS
    : input.batterySoftIdle
      ? IDLE_SOFTWARE_MS
      : input.quietIdle
        ? input.desktop60
          ? IDLE_QUIET_DESKTOP_MS
          : IDLE_QUIET_MS
        : 0;
  return Math.max(input.fpsCapMs, idleMs);
}

export interface StageQuietInput {
  /** Camera, tween or interaction currently in flight. */
  active: boolean;
  /** Seconds since the last meaningful interaction. */
  idleSeconds: number;
  /** Settle time; the hero's reduced-motion path uses a shorter one. */
  thresholdSeconds?: number;
}

/** A stage is quiet only once motion has stopped and input has gone away. */
export function stageQuiet(input: StageQuietInput): boolean {
  const threshold = input.thresholdSeconds ?? DEFAULT_QUIET_SECONDS;
  return !input.active && input.idleSeconds >= threshold;
}

// RAF timestamps are rounded and a 60 Hz display often reports 16.6 ms.
// Keep the scheduled phase across short frames (including 120/144 Hz screens)
// and discard debt after a stall instead of trying to render a burst.
export function nextFrameStamp(now: number, previous: number, interval: number): number | null {
  if (interval <= 0 || previous === 0) return now;
  const elapsed = now - previous;
  if (elapsed + 0.5 < interval) return null;
  return elapsed >= interval * 2 ? now : previous + interval;
}

// Let the outgoing sweep start immediately, but keep the landmark on screen
// while its replacement links. Ease into the hold rather than cutting to an
// empty plinth. A failed prewarm must never lock the switch.
export function advanceSweep(
  progress: number,
  increment: number,
  waiting: boolean,
  ageMs: number
): number {
  if (!waiting || ageMs >= 5000 || progress > 0.3) return progress + increment;
  return 0.3 - (0.3 - progress) * Math.exp(-increment / 0.3);
}
