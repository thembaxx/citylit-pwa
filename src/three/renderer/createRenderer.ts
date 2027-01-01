import * as THREE from 'three';
import {
  readRendererPreference,
  shouldSkipWebGpuProbe,
  wantsMsaa,
  takeWebGPUProbe,
  type GPUCapableNavigator,
} from './webgpuProbe.ts';
export { prefersGpuProbe, readRendererPreference, shouldSkipWebGpuProbe } from './webgpuProbe.ts';
import { detectSoftwareGl } from './detectSoftwareGl.ts';
import { detectMobileProfile } from '../../lib/mobileProfile.ts';
import type {
  RendererBackend,
  RendererPreference,
  RendererSelection,
  WebGPUAdapterProfile,
} from './types';

interface GPUAdapterLike {
  readonly info?: {
    readonly isFallbackAdapter?: boolean;
    readonly vendor?: string;
    readonly architecture?: string;
    readonly device?: string;
    readonly description?: string;
    readonly subgroupMinSize?: number;
    readonly subgroupMaxSize?: number;
  };
  readonly limits?: {
    readonly maxComputeWorkgroupSizeX?: number;
    readonly maxComputeInvocationsPerWorkgroup?: number;
  };
}

function readAdapterProfile(rawAdapter: unknown): WebGPUAdapterProfile | undefined {
  if (!rawAdapter || typeof rawAdapter !== 'object') return undefined;
  const adapter = rawAdapter as GPUAdapterLike;
  const info = adapter.info;
  const limits = adapter.limits;
  if (!info && !limits) return undefined;
  return {
    vendor: typeof info?.vendor === 'string' ? info.vendor : undefined,
    architecture: typeof info?.architecture === 'string' ? info.architecture : undefined,
    device: typeof info?.device === 'string' ? info.device : undefined,
    description: typeof info?.description === 'string' ? info.description : undefined,
    subgroupMinSize:
      typeof info?.subgroupMinSize === 'number' && Number.isFinite(info.subgroupMinSize)
        ? info.subgroupMinSize
        : undefined,
    subgroupMaxSize:
      typeof info?.subgroupMaxSize === 'number' && Number.isFinite(info.subgroupMaxSize)
        ? info.subgroupMaxSize
        : undefined,
    maxComputeWorkgroupSizeX:
      typeof limits?.maxComputeWorkgroupSizeX === 'number' &&
      Number.isFinite(limits.maxComputeWorkgroupSizeX)
        ? limits.maxComputeWorkgroupSizeX
        : undefined,
    maxComputeInvocationsPerWorkgroup:
      typeof limits?.maxComputeInvocationsPerWorkgroup === 'number' &&
      Number.isFinite(limits.maxComputeInvocationsPerWorkgroup)
        ? limits.maxComputeInvocationsPerWorkgroup
        : undefined,
  };
}

/** Outcome of the async WebGPU probe, consumed by the pure decision below. */
export interface RendererProbe {
  preference: RendererPreference;
  hasGpu: boolean;
  hasAdapter: boolean;
  /** True only when WebGPURenderer.init() produced a real WebGPU backend. */
  webgpuReady: boolean;
  /** Error text when probing or init threw. */
  error?: string;
}

/**
 * Backend policy, kept pure so the WebGPU -> WebGL fallback can be unit-tested
 * without a browser or a GPU. WebGPU is used only when the user allows it and
 * every probe succeeds; any miss keeps the original WebGL stack.
 */
export function decideRendererBackend(probe: RendererProbe): {
  backend: RendererBackend;
  reason: string;
} {
  if (probe.preference === 'webgl') {
    return { backend: 'webgl', reason: 'WebGL requested by renderer preference' };
  }
  if (!probe.hasGpu) return { backend: 'webgl', reason: 'navigator.gpu unavailable' };
  if (!probe.hasAdapter) return { backend: 'webgl', reason: 'no WebGPU adapter' };
  if (probe.error) return { backend: 'webgl', reason: `WebGPU init failed: ${probe.error}` };
  if (!probe.webgpuReady) {
    return { backend: 'webgl', reason: 'WebGPURenderer fell back to WebGL2' };
  }
  return { backend: 'webgpu', reason: 'WebGPU backend initialised' };
}

export function createWebGLRendererSelection(
  softwareGl: boolean,
  reason: string
): RendererSelection {
  const renderer = new THREE.WebGLRenderer({
    antialias: !softwareGl && wantsMsaa(),
    powerPreference: 'high-performance',
    preserveDrawingBuffer: false,
  });
  return { backend: 'webgl', renderer, reason };
}

/** Match Three's feature allowlist, including features newer than the DOM typings. */
export function rendererFeatures(
  available: ReadonlySet<string>,
  names: readonly string[]
): GPUFeatureName[] {
  return names.filter((feature): feature is GPUFeatureName => available.has(feature));
}

export async function selectRenderer(softwareGl?: boolean): Promise<RendererSelection> {
  const preference = readRendererPreference();
  if (shouldSkipWebGpuProbe(preference, detectMobileProfile().isMobileGpu)) {
    return createWebGLRendererSelection(
      softwareGl ?? detectSoftwareGl(),
      'mobile profile prefers WebGL2'
    );
  }
  const gpu = (navigator as GPUCapableNavigator).gpu;

  if (preference === 'webgl' || !gpu) {
    const decision = decideRendererBackend({
      preference,
      hasGpu: !!gpu,
      hasAdapter: false,
      webgpuReady: false,
    });
    return createWebGLRendererSelection(softwareGl ?? detectSoftwareGl(), decision.reason);
  }

  let candidate: import('three/webgpu').WebGPURenderer | null = null;
  let device: GPUDevice | undefined;
  try {
    const [adapter, webgpu, tsl, bloomModule, ssaoModule, dofModule, constants] =
      await takeWebGPUProbe(gpu);
    if (adapter === null) {
      const decision = decideRendererBackend({
        preference,
        hasGpu: true,
        hasAdapter: false,
        webgpuReady: false,
      });
      return createWebGLRendererSelection(softwareGl ?? detectSoftwareGl(), decision.reason);
    }

    // Desktop needs the adapter before construction for the MSAA decision.
    // Reuse that exact adapter with the same feature set as Three's backend.
    if (adapter) {
      const requiredFeatures = rendererFeatures(
        adapter.features,
        Object.values(constants.GPUFeatureName)
      );
      device = await adapter.requestDevice({ requiredFeatures });
    }
    candidate = new webgpu.WebGPURenderer({
      device,
      antialias: !!adapter && wantsMsaa() && !(adapter as GPUAdapterLike).info?.isFallbackAdapter,
      alpha: false,
      powerPreference: 'high-performance',
      trackTimestamp: true,
    });
    await candidate.init();

    const backend = candidate.backend as { isWebGPUBackend?: boolean; device?: GPUDevice };
    const decision = decideRendererBackend({
      preference,
      hasGpu: true,
      hasAdapter: true,
      webgpuReady: !!backend.isWebGPUBackend,
    });
    if (decision.backend === 'webgl') {
      candidate.dispose();
      device?.destroy();
      return createWebGLRendererSelection(softwareGl ?? detectSoftwareGl(), decision.reason);
    }

    const profileSource = (adapter as GPUAdapterLike | undefined) ?? {
      info: backend.device?.adapterInfo,
      limits: backend.device?.limits,
    };
    const adapterProfile = readAdapterProfile(profileSource);
    return {
      backend: 'webgpu',
      software: profileSource.info?.isFallbackAdapter === true,
      renderer: candidate,
      ownedDevice: device,
      reason: decision.reason,
      adapterProfile,
      webgpuModule: webgpu,
      tslModule: tsl,
      bloomModule,
      ssaoModule,
      dofModule,
    };
  } catch (error) {
    candidate?.dispose();
    device?.destroy();
    const message = error instanceof Error ? error.message : String(error);
    const decision = decideRendererBackend({
      preference,
      hasGpu: true,
      hasAdapter: true,
      webgpuReady: false,
      error: message,
    });
    return createWebGLRendererSelection(softwareGl ?? detectSoftwareGl(), decision.reason);
  }
}
