/**
 * Dual-engine haptic feedback for mobile devices.
 *
 * - Android / Chromium: uses `navigator.vibrate(pattern)` directly.
 * - iPhone / iOS Safari 17.4+ (including iPhone 15 Pro Max): `navigator.vibrate`
 *   is a silent no-op, so we trigger Apple's hardware Taptic Engine via a
 *   hidden native `<input type="checkbox" switch>` label click executed
 *   synchronously inside the active user gesture.
 */

export type HapticPreset = 'tick' | 'cardinal' | 'cardinalN' | 'reset' | 'landmark';

export const HAPTIC_PRESET_PATTERNS: Record<HapticPreset, readonly number[]> = {
  /** Subtle machined-bezel detent while crossing a compass cardinal. */
  tick: [8],
  /** Crisp single snap for E / S / W cardinal points and camera presets. */
  cardinal: [14],
  /** Distinct magnetic double-pulse lock for True North (0°). */
  cardinalN: [12, 58, 16],
  /** Grounded double-pulse confirm when resetting landmark orientation. */
  reset: [10, 56, 18],
  /** Expressive orientation snap when stepping between landmarks. */
  landmark: [16, 62, 12],
};

const MIN_SWITCH_GAP_MS = 55;
const MAX_IOS_FOLLOWUP_PULSES = 2;

let switchLabel: HTMLLabelElement | null = null;
let lastSwitchPulseAt = 0;
let pendingTimers: number[] = [];

export function isIosWebKitDevice(
  nav:
    | Pick<Navigator, 'userAgent' | 'platform' | 'maxTouchPoints'>
    | undefined = typeof navigator !== 'undefined' ? navigator : undefined
): boolean {
  if (!nav) return false;
  const ua = nav.userAgent ?? '';
  if (/iPhone|iPad|iPod/i.test(ua)) return true;
  // iPadOS Safari reports MacIntel with touch points.
  return nav.platform === 'MacIntel' && (nav.maxTouchPoints ?? 0) > 1;
}

export function extractIosPulseDelays(
  pattern: number | readonly number[],
  maxFollowUps = MAX_IOS_FOLLOWUP_PULSES
): number[] {
  if (typeof pattern === 'number') return pattern > 0 ? [0] : [];
  if (pattern.length === 0) return [];
  const delays: number[] = [];
  let elapsed = 0;
  for (let i = 0; i < pattern.length; i++) {
    const ms = Math.max(0, pattern[i] ?? 0);
    if (i % 2 === 0) {
      if (ms > 0) {
        if (delays.length === 0) {
          delays.push(0);
        } else if (delays.length <= maxFollowUps) {
          const prev = delays[delays.length - 1] ?? 0;
          delays.push(Math.max(prev + MIN_SWITCH_GAP_MS, elapsed));
        } else {
          break;
        }
      }
    }
    elapsed += ms;
  }
  return delays;
}

function getSwitchTrigger(): HTMLLabelElement | null {
  if (switchLabel && switchLabel.isConnected) return switchLabel;
  if (typeof document === 'undefined' || !document.body) return null;

  const input = document.createElement('input');
  input.type = 'checkbox';
  input.setAttribute('switch', '');
  input.setAttribute('aria-hidden', 'true');
  input.tabIndex = -1;

  const label = document.createElement('label');
  label.setAttribute('aria-hidden', 'true');
  // Keep inside viewport with zero visual/hit footprint so iOS Safari never
  // scrolls or flashes focus when triggering the Taptic switch.
  label.style.position = 'fixed';
  label.style.left = '0';
  label.style.top = '0';
  label.style.width = '1px';
  label.style.height = '1px';
  label.style.opacity = '0.001';
  label.style.pointerEvents = 'none';
  label.style.overflow = 'hidden';
  label.style.clipPath = 'inset(50%)';
  label.style.zIndex = '-1';
  label.appendChild(input);

  document.body.appendChild(label);
  switchLabel = label;
  return label;
}

function fireIosSwitchTap(): boolean {
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (now - lastSwitchPulseAt < MIN_SWITCH_GAP_MS) return false;
  const label = getSwitchTrigger();
  if (!label) return false;
  lastSwitchPulseAt = now;
  label.click();
  return true;
}

export function clearPendingHaptics(): void {
  if (pendingTimers.length === 0) return;
  for (const id of pendingTimers) {
    if (typeof window !== 'undefined') window.clearTimeout(id);
  }
  pendingTimers = [];
}

/**
 * Trigger a vibration pattern via the best native hardware engine available:
 * `navigator.vibrate` on Android/Chromium, or synchronous Taptic switch taps
 * on iPhone / iOS Safari 17.4+.
 */
export function triggerHapticPattern(pattern: number | readonly number[]): boolean {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      return navigator.vibrate(typeof pattern === 'number' ? pattern : (pattern as number[]));
    }
    if (!isIosWebKitDevice() || typeof window === 'undefined') return false;

    const delays = extractIosPulseDelays(pattern);
    if (delays.length === 0) return false;

    clearPendingHaptics();
    const firedFirst = fireIosSwitchTap();
    if (!firedFirst) return false;

    for (let i = 1; i < delays.length; i++) {
      const delay = delays[i];
      const timerId = window.setTimeout(() => {
        pendingTimers = pendingTimers.filter((id) => id !== timerId);
        try {
          fireIosSwitchTap();
        } catch {
          // Ignore transient Safari gesture expiration on follow-up pulses.
        }
      }, delay);
      pendingTimers.push(timerId);
    }
    return true;
  } catch {
    return false;
  }
}

export function triggerHapticPreset(preset: HapticPreset): boolean {
  return triggerHapticPattern(HAPTIC_PRESET_PATTERNS[preset]);
}

export function disposeHaptics(): void {
  clearPendingHaptics();
  if (switchLabel && switchLabel.parentNode) {
    switchLabel.parentNode.removeChild(switchLabel);
  }
  switchLabel = null;
}
