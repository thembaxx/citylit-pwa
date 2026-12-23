import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  extractIosPulseDelays,
  HAPTIC_PRESET_PATTERNS,
  isIosWebKitDevice,
  triggerHapticPattern,
} from './haptics.ts';

test('isIosWebKitDevice identifies iPhone 15 Pro Max and iPadOS while excluding Android/desktop', () => {
  assert.equal(
    isIosWebKitDevice({
      userAgent:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1',
      platform: 'iPhone',
      maxTouchPoints: 5,
    }),
    true
  );
  assert.equal(
    isIosWebKitDevice({
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15',
      platform: 'MacIntel',
      maxTouchPoints: 5,
    }),
    true
  );
  assert.equal(
    isIosWebKitDevice({
      userAgent: 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/131.0',
      platform: 'Linux armv8l',
      maxTouchPoints: 5,
    }),
    false
  );
  assert.equal(
    isIosWebKitDevice({
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15',
      platform: 'MacIntel',
      maxTouchPoints: 0,
    }),
    false
  );
});

test('extractIosPulseDelays enforces minimum Taptic gap and caps long biome arrays', () => {
  assert.deepEqual(extractIosPulseDelays(12), [0]);
  assert.deepEqual(extractIosPulseDelays(0), []);
  assert.deepEqual(extractIosPulseDelays([]), []);
  assert.deepEqual(extractIosPulseDelays(HAPTIC_PRESET_PATTERNS.cardinal), [0]);
  assert.deepEqual(extractIosPulseDelays(HAPTIC_PRESET_PATTERNS.cardinalN), [0, 70]);
  assert.deepEqual(extractIosPulseDelays(HAPTIC_PRESET_PATTERNS.reset), [0, 66]);
  assert.deepEqual(extractIosPulseDelays(HAPTIC_PRESET_PATTERNS.landmark), [0, 78]);

  // Tightly spaced Android patterns expand to respect the 55ms Taptic Engine gap
  // and cap follow-up taps at 2 so iOS never rattles excessively.
  assert.deepEqual(extractIosPulseDelays([10, 10, 10, 10, 10, 10, 10, 10, 10]), [0, 55, 110]);
});

test('triggerHapticPattern delegates to navigator.vibrate when supported and degrades safely in SSR/Node', () => {
  const originalNavigator = globalThis.navigator;
  try {
    const calls: Array<number | number[]> = [];
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        userAgent: 'Android',
        platform: 'Linux',
        maxTouchPoints: 5,
        vibrate: (pattern: number | number[]) => {
          calls.push(pattern);
          return true;
        },
      },
    });
    assert.equal(triggerHapticPattern([12, 58, 16]), true);
    assert.deepEqual(calls, [[12, 58, 16]]);

    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: undefined,
    });
    assert.equal(triggerHapticPattern(14), false);
  } finally {
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: originalNavigator,
    });
  }
});

test('compass, chrome callbacks, and ambientAudio wire distinct iPhone Taptic presets', () => {
  const hapticsSrc = readFileSync(new URL('./haptics.ts', import.meta.url), 'utf8');
  assert.ok(hapticsSrc.includes("input.setAttribute('switch', '')"));
  assert.ok(hapticsSrc.includes('label.click()'));

  const audioSrc = readFileSync(new URL('../audio/ambientAudio.ts', import.meta.url), 'utf8');
  assert.ok(audioSrc.includes('triggerHapticPattern'));
  assert.ok(audioSrc.includes('triggerHapticPreset'));
  assert.ok(audioSrc.includes('disposeHaptics()'));

  const compassSrc = readFileSync(
    new URL('../components/compass/useCompassController.ts', import.meta.url),
    'utf8'
  );
  assert.ok(compassSrc.includes("ambientAudio.haptic(isTrueNorth ? 'cardinalN' : 'cardinal')"));
  assert.ok(compassSrc.includes("ambientAudio.haptic('reset')"));
  assert.ok(compassSrc.includes("ambientAudio.haptic(crossed === 'N' ? 'cardinal' : 'tick')"));

  const chromeSrc = readFileSync(
    new URL('../hooks/useChromeCallbacks.ts', import.meta.url),
    'utf8'
  );
  assert.ok(chromeSrc.includes("ambientAudio.haptic('landmark')"));
  assert.ok(chromeSrc.includes("ambientAudio.haptic('cardinal')"));
});
