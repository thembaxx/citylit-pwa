/**
 * Exact closed-form damped spring state for the 3D diorama's subtle vertical
 * arrival settle when switching landmarks via Next/Prev, Search, Globe, or Routes.
 */
export interface DioramaArrivalState {
  offsetY: number;
  velocityY: number;
}

const ARRIVAL_INITIAL_OFFSET = -0.24;
const ARRIVAL_OMEGA = (2 * Math.PI) / 0.52;
const ARRIVAL_ZETA = 0.78;
const REST_EPSILON = 0.0015;

export function createDioramaArrivalState(): DioramaArrivalState {
  return { offsetY: 0, velocityY: 0 };
}

export function triggerDioramaArrival(state: DioramaArrivalState, reducedMotion: boolean): void {
  if (reducedMotion) {
    state.offsetY = 0;
    state.velocityY = 0;
    return;
  }
  state.offsetY = ARRIVAL_INITIAL_OFFSET;
  state.velocityY = 0.18;
}

export function stepDioramaArrival(
  state: DioramaArrivalState,
  dt: number,
  reducedMotion: boolean
): number {
  if (reducedMotion) {
    state.offsetY = 0;
    state.velocityY = 0;
    return 0;
  }
  if (Math.abs(state.offsetY) < REST_EPSILON && Math.abs(state.velocityY) < REST_EPSILON) {
    state.offsetY = 0;
    state.velocityY = 0;
    return 0;
  }
  const safeDt = Math.max(0, Math.min(0.05, dt));
  const w0 = ARRIVAL_OMEGA;
  const z = ARRIVAL_ZETA;
  const wd = w0 * Math.sqrt(1 - z * z);
  const decay = Math.exp(-z * w0 * safeDt);
  const c = Math.cos(wd * safeDt);
  const s = Math.sin(wd * safeDt);
  const x0 = state.offsetY;
  const v0 = state.velocityY;
  const b = (v0 + z * w0 * x0) / wd;

  state.offsetY = decay * (x0 * c + b * s);
  state.velocityY = decay * (-z * w0 * (x0 * c + b * s) + wd * (-x0 * s + b * c));
  return state.offsetY;
}
