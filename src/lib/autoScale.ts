/**
 * Hysteresis-backed dynamic resolution & tier controller for the `auto` quality
 * setting. Kept pure and DOM-free so recovery and spike rejection are
 * unit-tested with `node --test`.
 *
 * Why this exists: the previous monitor averaged raw rAF intervals (`dt`). On a
 * 60 Hz display vsync fixes `dt` at ~16.7 ms even when the GPU only uses 4 ms,
 * so a single GC hitch or landmark switch could drop `renderScale` below 1.0
 * and it could never satisfy `< 13.5 ms` to recover back to full crispness.
 */

export interface AutoScaleState {
  renderScale: number;
  slowWindows: number;
  fastWindows: number;
  cooldownSeconds: number;
}

export interface AutoScaleSample {
  /** Window duration in seconds. */
  windowSeconds: number;
  /** Number of rendered samples collected inside this window. */
  samples: number;
  /** Average rAF interval in ms (capped to 50 ms per frame in the engine). */
  avgFrameMs: number;
  /** Average GPU timestamp time in ms when available, else null. */
  avgGpuMs: number | null;
  /** Average CPU render-call time in ms (only reliable when non-blocking). */
  avgRenderMs: number;
  /** Current quality tier (0 = high, 1 = balanced, 2 = low, 3 = performance). */
  qualityIndex: 0 | 1 | 2 | 3;
  /** Lowest allowed render scale for the current display pixel ratio. */
  floorScale: number;
  /** True when the engine deliberately throttled the frame rate (idle / fps cap). */
  throttled: boolean;
  /** True during transient work (dissolve, resize, prewarm) that shouldn't downgrade quality. */
  transient: boolean;
}

export interface AutoScaleDecision {
  state: AutoScaleState;
  nextRenderScale: number;
  downgradeToBalanced: boolean;
  changed: boolean;
}

export const AUTO_SCALE_CONFIG = {
  /** Target frame budget for 60 fps. */
  targetMs: 16.67,
  /** Above this sustained cost, step renderScale down. */
  downscaleThresholdMs: 18.5,
  /** Above this sustained cost on High, step down to Balanced after hysteresis. */
  tierDowngradeThresholdMs: 22.0,
  /** Below this measured GPU/CPU cost, recover renderScale upward toward 1.0. */
  upscaleWorkThresholdMs: 12.5,
  /**
   * When neither GPU timing nor fast CPU timing is available (fallback to rAF
   * interval), a steady 60 Hz frame pace allows gentle recovery back to 1.0.
   */
  upscaleFrameThresholdMs: 17.2,
  /** Render CPU must also have comfortable headroom during rAF-based recovery. */
  upscaleCpuGuardMs: 11.0,
  /** Step sizes. */
  stepDown: 0.1,
  stepUp: 0.05,
  /** Consecutive slow windows needed before dropping tier (prevents spike drops). */
  slowWindowsForTierDrop: 2,
  /** Consecutive fast windows needed before stepping resolution back up. */
  fastWindowsForUpscale: 2,
  /** Seconds to wait after any resize/tier change before sampling again. */
  cooldownSeconds: 2.0,
  /** Minimum frames required to trust a window. */
  minSamples: 12,
  /** Minimum duration of a measurement window in seconds. */
  minWindowSeconds: 1.0,
} as const;

export function createAutoScaleState(initialScale = 1): AutoScaleState {
  return {
    renderScale: initialScale,
    slowWindows: 0,
    fastWindows: 0,
    cooldownSeconds: 0,
  };
}

/**
 * Evaluate one measurement window and return the next state and action.
 * Never reallocates or downgrades during throttled idle periods or transient
 * transitions (dissolve/resize).
 */
export function evaluateAutoScale(
  prev: AutoScaleState,
  sample: AutoScaleSample,
  config = AUTO_SCALE_CONFIG
): AutoScaleDecision {
  const next: AutoScaleState = { ...prev };

  if (next.cooldownSeconds > 0) {
    next.cooldownSeconds = Math.max(0, next.cooldownSeconds - Math.max(0, sample.windowSeconds));
    return {
      state: next,
      nextRenderScale: next.renderScale,
      downgradeToBalanced: false,
      changed: false,
    };
  }

  if (
    sample.throttled ||
    sample.transient ||
    sample.windowSeconds < config.minWindowSeconds ||
    sample.samples < config.minSamples
  ) {
    return {
      state: next,
      nextRenderScale: next.renderScale,
      downgradeToBalanced: false,
      changed: false,
    };
  }

  const hasGpu =
    sample.avgGpuMs !== null && Number.isFinite(sample.avgGpuMs) && sample.avgGpuMs > 0;
  const effectiveCostMs = hasGpu
    ? Math.max(sample.avgGpuMs!, sample.avgRenderMs)
    : Math.max(sample.avgFrameMs, sample.avgRenderMs);

  // Over budget: accumulate slow windows before lowering tier or resolution.
  if (effectiveCostMs > config.downscaleThresholdMs) {
    next.fastWindows = 0;
    next.slowWindows += 1;

    if (
      sample.qualityIndex === 0 &&
      effectiveCostMs > config.tierDowngradeThresholdMs &&
      next.slowWindows >= config.slowWindowsForTierDrop
    ) {
      next.slowWindows = 0;
      next.cooldownSeconds = config.cooldownSeconds;
      return {
        state: next,
        nextRenderScale: next.renderScale,
        downgradeToBalanced: true,
        changed: true,
      };
    }

    if (next.renderScale > sample.floorScale) {
      const reduced = Math.max(sample.floorScale, +(next.renderScale - config.stepDown).toFixed(3));
      if (reduced < next.renderScale) {
        next.renderScale = reduced;
        next.slowWindows = 0;
        next.cooldownSeconds = config.cooldownSeconds;
        return {
          state: next,
          nextRenderScale: reduced,
          downgradeToBalanced: false,
          changed: true,
        };
      }
    }

    return {
      state: next,
      nextRenderScale: next.renderScale,
      downgradeToBalanced: false,
      changed: false,
    };
  }

  // Comfortable headroom: recover smoothly back to full resolution (1.0).
  next.slowWindows = 0;
  const canUpscale =
    next.renderScale < 1 &&
    (hasGpu
      ? effectiveCostMs < config.upscaleWorkThresholdMs
      : sample.avgFrameMs <= config.upscaleFrameThresholdMs &&
        sample.avgRenderMs <= config.upscaleCpuGuardMs);

  if (canUpscale) {
    next.fastWindows += 1;
    if (next.fastWindows >= config.fastWindowsForUpscale) {
      const raised = Math.min(1, +(next.renderScale + config.stepUp).toFixed(3));
      next.renderScale = raised;
      next.fastWindows = 0;
      next.cooldownSeconds = config.cooldownSeconds;
      return {
        state: next,
        nextRenderScale: raised,
        downgradeToBalanced: false,
        changed: raised !== prev.renderScale,
      };
    }
  } else {
    next.fastWindows = 0;
  }

  return {
    state: next,
    nextRenderScale: next.renderScale,
    downgradeToBalanced: false,
    changed: false,
  };
}
