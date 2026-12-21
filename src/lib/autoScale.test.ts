import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AUTO_SCALE_CONFIG,
  createAutoScaleState,
  evaluateAutoScale,
  type AutoScaleSample,
} from './autoScale.ts';

function sample(overrides: Partial<AutoScaleSample> = {}): AutoScaleSample {
  return {
    windowSeconds: 1.1,
    samples: 60,
    avgFrameMs: 16.6,
    avgGpuMs: null,
    avgRenderMs: 4.5,
    qualityIndex: 0,
    floorScale: 0.75,
    throttled: false,
    transient: false,
    ...overrides,
  };
}

test('autoScale ignores throttled idle and transient windows', () => {
  const initial = createAutoScaleState(1);
  const throttled = evaluateAutoScale(initial, sample({ avgFrameMs: 33.4, throttled: true }));
  assert.equal(throttled.changed, false);
  assert.equal(throttled.downgradeToBalanced, false);
  assert.equal(throttled.nextRenderScale, 1);

  const transient = evaluateAutoScale(initial, sample({ avgFrameMs: 30, transient: true }));
  assert.equal(transient.changed, false);
  assert.equal(transient.downgradeToBalanced, false);
  assert.equal(transient.nextRenderScale, 1);
});

test('autoScale recovers renderScale back to 1.0 on a 60Hz vsync-locked display', () => {
  let state = createAutoScaleState(0.85);
  // Window 1: steady 60Hz with low CPU render work (first fast window arms hysteresis)
  let res = evaluateAutoScale(state, sample({ avgFrameMs: 16.7, avgRenderMs: 5 }));
  state = res.state;
  assert.equal(res.nextRenderScale, 0.85);

  // Window 2: recovers +0.05 and starts cooldown
  res = evaluateAutoScale(state, sample({ avgFrameMs: 16.7, avgRenderMs: 5 }));
  state = res.state;
  assert.equal(res.nextRenderScale, 0.9);
  assert.equal(res.changed, true);

  // During cooldown, no resize thrash
  res = evaluateAutoScale(state, sample({ avgFrameMs: 16.7, avgRenderMs: 5, windowSeconds: 1.0 }));
  state = res.state;
  assert.equal(res.changed, false);
  assert.equal(res.nextRenderScale, 0.9);

  // After cooldown clears, next 2 fast windows raise to 0.95
  res = evaluateAutoScale(state, sample({ windowSeconds: AUTO_SCALE_CONFIG.cooldownSeconds }));
  state = res.state;
  res = evaluateAutoScale(state, sample({ avgFrameMs: 16.7, avgRenderMs: 5 }));
  state = res.state;
  res = evaluateAutoScale(state, sample({ avgFrameMs: 16.7, avgRenderMs: 5 }));
  assert.equal(res.nextRenderScale, 0.95);
});

test('autoScale requires sustained slow windows before downgrading High to Balanced', () => {
  let state = createAutoScaleState(1);
  // First slow window steps down renderScale (if above floor) instead of immediately dropping tier
  let res = evaluateAutoScale(state, sample({ avgFrameMs: 25, avgRenderMs: 20, floorScale: 0.75 }));
  state = res.state;
  assert.equal(res.downgradeToBalanced, false);
  assert.equal(res.nextRenderScale, 0.9);

  // Clear cooldown and stay slow at floor scale: requires 2 consecutive slow windows to drop tier
  state = { ...createAutoScaleState(0.75), cooldownSeconds: 0 };
  res = evaluateAutoScale(state, sample({ avgFrameMs: 25, avgRenderMs: 20, floorScale: 0.75 }));
  state = res.state;
  assert.equal(res.downgradeToBalanced, false);
  assert.equal(state.slowWindows, 1);

  res = evaluateAutoScale(state, sample({ avgFrameMs: 25, avgRenderMs: 20, floorScale: 0.75 }));
  assert.equal(res.downgradeToBalanced, true);
  assert.equal(res.changed, true);
});

test('autoScale trusts GPU timestamp query over vsync frame interval when available', () => {
  let state = createAutoScaleState(0.9);
  // GPU is genuinely overloaded (20ms) even if rAF reports 16.6ms
  const overloaded = evaluateAutoScale(
    state,
    sample({ avgFrameMs: 16.6, avgGpuMs: 20, avgRenderMs: 4 })
  );
  assert.equal(overloaded.changed, true);
  assert.equal(overloaded.nextRenderScale, 0.8);

  // GPU has plenty of headroom (6ms) -> recovers cleanly after 2 windows
  state = createAutoScaleState(0.9);
  state = evaluateAutoScale(state, sample({ avgFrameMs: 16.6, avgGpuMs: 6, avgRenderMs: 3 })).state;
  const recovered = evaluateAutoScale(
    state,
    sample({ avgFrameMs: 16.6, avgGpuMs: 6, avgRenderMs: 3 })
  );
  assert.equal(recovered.changed, true);
  assert.equal(recovered.nextRenderScale, 0.95);
});
