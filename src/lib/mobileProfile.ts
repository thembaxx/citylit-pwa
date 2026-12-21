/**
 * Pure mobile/TBDR hardware detection signals used to pick the 60fps mobile
 * render profile without waiting for two slow stuttering windows.
 */
export interface MobileProfileInput {
  innerWidth: number;
  innerHeight: number;
  devicePixelRatio: number;
  coarsePointer: boolean;
  hardwareConcurrency?: number;
  deviceMemory?: number;
}

export interface MobileRenderProfile {
  /** True when targeting mobile/tablet TBDR GPUs (Mali, Adreno, Apple A-series). */
  isMobileGpu: boolean;
  /** Maximum pixel ratio ceiling before dynamic resolution scaling. */
  maxPixelRatio: number;
  /** Preferred shadow map size for standard (non-Cinematic) tiers. */
  shadowMapSize: number;
  /** Use single-pass inline FXAA instead of 3-pass SMAA. */
  preferInlineFxaa: boolean;
  /** Use quarter-res Dual-Kawase bloom instead of 11-pass UnrealBloomPass. */
  preferMobileBloom: boolean;
  /** Disable real-time N8AO pass and rely on baked vertex/proximity AO. */
  disableRealtimeAo: boolean;
  /** Skip god-rays and 4-tap clarity extra fetches inside MiniaturePass. */
  mobileFastGrade: boolean;
}

export function resolveMobileProfile(input: MobileProfileInput): MobileRenderProfile {
  const minDim = Math.min(input.innerWidth, input.innerHeight);
  const maxDim = Math.max(input.innerWidth, input.innerHeight);
  const lowCores = typeof input.hardwareConcurrency === 'number' && input.hardwareConcurrency <= 6;
  const lowRam = typeof input.deviceMemory === 'number' && input.deviceMemory <= 4;

  const isPhoneSize = minDim <= 520 || (input.coarsePointer && maxDim <= 1024);
  const isMobileGpu = isPhoneSize || (input.coarsePointer && (lowCores || lowRam));

  if (isMobileGpu) {
    return {
      isMobileGpu: true,
      maxPixelRatio: lowRam ? 1.0 : Math.min(Math.max(1, input.devicePixelRatio || 1), 1.25),
      shadowMapSize: lowRam ? 512 : 1024,
      preferInlineFxaa: true,
      preferMobileBloom: true,
      disableRealtimeAo: true,
      mobileFastGrade: true,
    };
  }

  return {
    isMobileGpu: false,
    maxPixelRatio: Math.min(Math.max(1, input.devicePixelRatio || 1), 1.5),
    shadowMapSize: 2048,
    preferInlineFxaa: false,
    preferMobileBloom: false,
    disableRealtimeAo: false,
    mobileFastGrade: false,
  };
}

export function detectMobileProfile(): MobileRenderProfile {
  if (typeof window === 'undefined') {
    return resolveMobileProfile({
      innerWidth: 1280,
      innerHeight: 720,
      devicePixelRatio: 1,
      coarsePointer: false,
    });
  }
  const nav = navigator as Navigator & { deviceMemory?: number };
  const coarsePointer =
    typeof window.matchMedia === 'function'
      ? window.matchMedia('(pointer: coarse)').matches
      : false;
  return resolveMobileProfile({
    innerWidth: window.innerWidth,
    innerHeight: window.innerHeight,
    devicePixelRatio: window.devicePixelRatio || 1,
    coarsePointer,
    hardwareConcurrency: nav.hardwareConcurrency,
    deviceMemory: nav.deviceMemory,
  });
}
