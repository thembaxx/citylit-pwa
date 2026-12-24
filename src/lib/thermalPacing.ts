/**
 * Adaptive thermal & battery pacing policy: steps down shadow map refresh
 * cadence when the user is idle and nothing interactive is moving, waking
 * instantaneously on orbit, gesture, or scene transition.
 */
export interface ThermalPacingInput {
  isMobileGpu: boolean;
  isUserOrbiting: boolean;
  idleSeconds: number;
  hasActiveTransition: boolean;
}

export const IDLE_COOLING_DELAY_S = 4.5;

/** Computes the target shadow-map frame stride for the current interaction state. */
export function resolveAdaptiveShadowStride(input: ThermalPacingInput): number {
  if (input.hasActiveTransition) return 1;
  if (input.isUserOrbiting) return input.isMobileGpu ? 12 : 6;
  if (input.idleSeconds >= IDLE_COOLING_DELAY_S) {
    return input.isMobileGpu ? 20 : 10;
  }
  return input.isMobileGpu ? 8 : 4;
}

/** Whether idle thermal cooling is currently engaged. */
export function isThermalCoolingActive(idleSeconds: number, isUserOrbiting: boolean): boolean {
  return !isUserOrbiting && idleSeconds >= IDLE_COOLING_DELAY_S;
}
