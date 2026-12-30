import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_QUIET_SECONDS,
  IDLE_QUIET_MS,
  IDLE_REDUCED_MS,
  IDLE_SOFTWARE_MS,
  frameThrottleMs,
  nextFrameStamp,
  advanceSweep,
  stageQuiet,
} from './framePacing.ts';

test('an active stage with no fps cap renders every frame', () => {
  assert.equal(
    frameThrottleMs({
      fpsCapMs: 0,
      reducedStaticIdle: false,
      batterySoftIdle: false,
      quietIdle: false,
    }),
    0
  );
});

test('idle classes use their own pacing (15 / 20 / 30 fps)', () => {
  const base = { fpsCapMs: 0, batterySoftIdle: false, quietIdle: false };
  assert.equal(frameThrottleMs({ ...base, reducedStaticIdle: true }), IDLE_REDUCED_MS);
  assert.equal(
    frameThrottleMs({
      fpsCapMs: 0,
      reducedStaticIdle: false,
      batterySoftIdle: true,
      quietIdle: false,
    }),
    IDLE_SOFTWARE_MS
  );
  assert.equal(
    frameThrottleMs({
      fpsCapMs: 0,
      reducedStaticIdle: false,
      batterySoftIdle: false,
      quietIdle: true,
    }),
    IDLE_QUIET_MS
  );
});

test('the strictest idle cap wins over other idle flags', () => {
  assert.equal(
    frameThrottleMs({
      fpsCapMs: 0,
      reducedStaticIdle: true,
      batterySoftIdle: true,
      quietIdle: true,
    }),
    IDLE_REDUCED_MS
  );
  assert.equal(
    frameThrottleMs({
      fpsCapMs: 0,
      reducedStaticIdle: false,
      batterySoftIdle: true,
      quietIdle: true,
    }),
    IDLE_SOFTWARE_MS
  );
});

test('a user fps cap is a ceiling, not an override of idle pacing', () => {
  const active = {
    fpsCapMs: 1000 / 60,
    reducedStaticIdle: false,
    batterySoftIdle: false,
    quietIdle: false,
  };
  assert.equal(frameThrottleMs(active), 1000 / 60);
  const idle = { ...active, quietIdle: true };
  assert.equal(frameThrottleMs(idle), IDLE_QUIET_MS);
  assert.equal(frameThrottleMs({ ...idle, desktop60: true }), 1000 / 60);
  assert.equal(
    frameThrottleMs({ ...idle, desktop60: true, reducedStaticIdle: true }),
    IDLE_REDUCED_MS
  );
  const slowCap = { ...active, fpsCapMs: 100 };
  assert.equal(frameThrottleMs(slowCap), 100);
  assert.equal(frameThrottleMs({ ...slowCap, quietIdle: true }), 100);
});

test('stageQuiet requires both settled motion and elapsed idle time', () => {
  assert.equal(stageQuiet({ active: true, idleSeconds: 10 }), false);
  assert.equal(stageQuiet({ active: false, idleSeconds: DEFAULT_QUIET_SECONDS - 0.01 }), false);
  assert.equal(stageQuiet({ active: false, idleSeconds: DEFAULT_QUIET_SECONDS }), true);
  assert.equal(stageQuiet({ active: true, idleSeconds: 0 }), false);
});

test('frame pacing never renders faster than any active user or idle ceiling', () => {
  const caps = [0, 8, 16, 33, 66, 120];
  for (const fpsCapMs of caps) {
    for (const reducedStaticIdle of [false, true]) {
      for (const batterySoftIdle of [false, true]) {
        for (const quietIdle of [false, true]) {
          const interval = frameThrottleMs({
            fpsCapMs,
            reducedStaticIdle,
            batterySoftIdle,
            quietIdle,
          });
          assert.ok(interval >= fpsCapMs);
          if (reducedStaticIdle) assert.ok(interval >= IDLE_REDUCED_MS);
          else if (batterySoftIdle) assert.ok(interval >= IDLE_SOFTWARE_MS);
          else if (quietIdle) assert.ok(interval >= IDLE_QUIET_MS);
        }
      }
    }
  }
});

test('stage quietness is monotonic with idle time and never ignores active motion', () => {
  for (const thresholdSeconds of [0, 0.5, 1.5, DEFAULT_QUIET_SECONDS, 30]) {
    let previouslyQuiet = false;
    for (let step = 0; step <= 400; step++) {
      const idleSeconds = (thresholdSeconds * 2 + 1) * (step / 400);
      const quiet = stageQuiet({ active: false, idleSeconds, thresholdSeconds });
      assert.ok(!previouslyQuiet || quiet, `quiet regressed at ${idleSeconds}s`);
      assert.equal(stageQuiet({ active: true, idleSeconds, thresholdSeconds }), false);
      previouslyQuiet = quiet;
    }
  }
});

test('stageQuiet supports the shorter hero reduced-motion threshold', () => {
  assert.equal(stageQuiet({ active: false, idleSeconds: 1.6, thresholdSeconds: 1.5 }), true);
  assert.equal(stageQuiet({ active: false, idleSeconds: 1.4, thresholdSeconds: 1.5 }), false);
});

test('rounded RAF timestamps preserve 60 and 30 fps across common refresh rates', () => {
  for (const hz of [60, 90, 120, 144]) {
    for (const fps of [30, 60]) {
      let stamp = 1000;
      let count = 0;
      for (let i = 1; i <= hz * 10; i++) {
        const next = nextFrameStamp(1000 + Math.round((i * 10000) / hz) / 10, stamp, 1000 / fps);
        if (next !== null) {
          stamp = next;
          count++;
        }
      }
      assert.equal(count, fps * 10);
    }
  }
  assert.equal(nextFrameStamp(2500, 1000, 1000 / 60), 2500);
  assert.equal(nextFrameStamp(2505, 2500, 1000 / 60), null);
});
test('cold switches retain the outgoing landmark until ready and always recover', () => {
  let t = 0;
  for (let i = 0; i < 200; i++) {
    const next = advanceSweep(t, 1 / 30, true, i * 16);
    assert.ok(next >= t && next <= 0.3);
    t = next;
  }
  assert.equal(advanceSweep(t, 0.05, false, 3400), t + 0.05);
  assert.equal(advanceSweep(t, 0.05, true, 5000), t + 0.05);
});
