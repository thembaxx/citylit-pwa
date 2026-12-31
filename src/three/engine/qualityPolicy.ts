import type { MobileRenderProfile } from '../../lib/mobileProfile.ts';
import type { QualityIndex, QualitySetting } from '../../types/citylit.ts';

export interface QualityPolicyInput {
  qualityIndex: QualityIndex;
  qualitySetting: QualitySetting;
  isSoftwareGl: boolean;
  cinematic: boolean;
  studioWeight: number;
  mobileProfile: MobileRenderProfile;
  devicePixelRatio: number;
  motionActive: boolean;
  hasAoPass: boolean;
}

export interface QualityPassPolicy {
  highFx: boolean;
  midFx: boolean;
  postFx: boolean;
  cinematicDesktop: boolean;
  /** True when the tier benefits from loading/enabling N8AO on this device. */
  wantsRealtimeAo: boolean;
  /** True when N8AO should be enabled right now (requires `hasAoPass`). */
  aoEnabled: boolean;
  /** True when RenderPass must run instead of N8AO. */
  renderPassEnabled: boolean;
  bloomAllowed: boolean;
  useInlineBloom: boolean;
  legacyBloomEnabled: boolean;
  useInlineFxaa: boolean;
  smaaEnabled: boolean;
  mobileFast: boolean;
  shadowsOn: boolean;
  shadowMapSize: number;
  shadowStride: number;
  maxAnisotropyCap: number;
  basePixelRatio: number;
}

/**
 * Pure pass-routing and budget policy for all quality tiers across mobile TBDR
 * GPUs, desktop GPUs, Cinematic mode, and software WebGL.
 */
export function resolveQualityPassPolicy(input: QualityPolicyInput): QualityPassPolicy {
  const {
    qualityIndex: idx,
    qualitySetting,
    isSoftwareGl,
    cinematic,
    studioWeight,
    mobileProfile,
    devicePixelRatio,
    motionActive,
    hasAoPass,
  } = input;

  const highFx = !isSoftwareGl && idx === 0;
  const midFx = !isSoftwareGl && idx === 1;
  const postFx = highFx || midFx;
  const cinematicDesktop = cinematic && !isSoftwareGl && !mobileProfile.isMobileGpu;

  const suspendAoForMotion = motionActive && qualitySetting === 'auto' && devicePixelRatio > 1.5;
  const wantsRealtimeAo =
    (highFx && !mobileProfile.disableRealtimeAo && !suspendAoForMotion) ||
    (cinematicDesktop && idx < 2);
  const aoEnabled = wantsRealtimeAo && hasAoPass;
  const renderPassEnabled = postFx && !aoEnabled;

  const bloomAllowed = postFx && studioWeight < 0.99;
  const useInlineBloom = bloomAllowed && (mobileProfile.preferMobileBloom || idx === 1);
  const legacyBloomEnabled = bloomAllowed && !useInlineBloom;

  const useInlineFxaa =
    postFx && (mobileProfile.preferInlineFxaa || idx === 1) && !cinematicDesktop;
  const smaaEnabled = postFx && !useInlineFxaa;
  const mobileFast = mobileProfile.mobileFastGrade || idx >= 1;

  const shadowsOn = !isSoftwareGl && idx < 2;
  const shadowMapSize = cinematicDesktop
    ? 4096
    : idx === 0 || !mobileProfile.isMobileGpu
      ? mobileProfile.shadowMapSize
      : Math.min(1024, mobileProfile.shadowMapSize);
  const shadowStride = mobileProfile.isMobileGpu ? (motionActive ? 12 : 8) : motionActive ? 6 : 4;
  const maxAnisotropyCap = mobileProfile.isMobileGpu ? 4 : 16;

  const dpr = devicePixelRatio || 1;
  // Four tiers (0 high, 1 balanced, 2 low, 3 performance). An indexed table
  // silently produced undefined for tier 3, which then became NaN in
  // applyRenderScale(). Every tier must resolve to a finite ratio.
  const basePixelRatio = mobileProfile.isMobileGpu
    ? ([mobileProfile.maxPixelRatio, Math.min(mobileProfile.maxPixelRatio, 1.15), 1, 1][idx] ?? 1)
    : ([Math.min(dpr, 1.5), Math.min(dpr, 1.25), 1, 1][idx] ?? 1);

  return {
    highFx,
    midFx,
    postFx,
    cinematicDesktop,
    wantsRealtimeAo,
    aoEnabled,
    renderPassEnabled,
    bloomAllowed,
    useInlineBloom,
    legacyBloomEnabled,
    useInlineFxaa,
    smaaEnabled,
    mobileFast,
    shadowsOn,
    shadowMapSize,
    shadowStride,
    maxAnisotropyCap,
    basePixelRatio,
  };
}
