/**
 * Tracks post-rain surface wetness so stone, road, and plinth materials keep
 * a subtle glossy sky-reflection sheen after a shower and dry gradually.
 */
export interface PostRainWetnessState {
  /** Normalized surface wetness in [0, 1]. */
  wetness: number;
}

export function createPostRainWetness(): PostRainWetnessState {
  return { wetness: 0 };
}

/**
 * Advances wetness by `dt` seconds given live `rain` intensity [0, 1+].
 * Charges rapidly during rainfall (~2.5s) and dries gently (~26s time constant)
 * after rain stops. Returns the updated wetness in [0, 1].
 */
export function stepPostRainWetness(state: PostRainWetnessState, rain: number, dt: number): number {
  const safeDt = Math.max(0, Math.min(0.25, dt));
  const clampedRain = Math.max(0, Math.min(1, rain));
  if (clampedRain > state.wetness) {
    const wetRate = 1 - Math.exp(-safeDt * (1.2 + clampedRain * 1.4));
    state.wetness += (clampedRain - state.wetness) * wetRate;
  } else {
    const dryRate = 1 - Math.exp(-safeDt / 26);
    state.wetness += (clampedRain - state.wetness) * dryRate;
    if (state.wetness < 0.002) state.wetness = 0;
  }
  return state.wetness;
}

/** Subtle IBL specular sheen lift applied on top of base environmentIntensity. */
export function wetnessEnvBoost(wetness: number): number {
  return Math.max(0, Math.min(1, wetness)) * 0.14;
}
