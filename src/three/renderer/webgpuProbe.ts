import { detectMobileProfile } from '../../lib/mobileProfile.ts';
import type { RendererPreference } from './types';

export interface GPUProbeSource {
  requestAdapter(options?: GPURequestAdapterOptions): Promise<GPUAdapter | null>;
}

export type GPUCapableNavigator = Navigator & {
  gpu?: GPUProbeSource;
};

type WebGPUProbeResult = [
  GPUAdapter | null,
  typeof import('three/webgpu'),
  typeof import('three/tsl'),
  typeof import('three/addons/tsl/display/BloomNode.js'),
  typeof import('three/addons/tsl/display/SSAONode.js'),
  typeof import('three/addons/tsl/display/DepthOfFieldNode.js'),
  typeof import('three/src/renderers/webgpu/utils/WebGPUConstants.js'),
];

const RENDERER_PREF_KEY = 'cl-renderer-pref';
const SETTINGS_KEY = 'cl-st';

function parseRendererPreference(raw: unknown): RendererPreference | null {
  if (raw === 'auto' || raw === 'webgpu' || raw === 'webgl') return raw;
  return null;
}

export function readRendererPreference(): RendererPreference {
  if (typeof window === 'undefined') return 'auto';
  try {
    const param = new URLSearchParams(window.location.search).get('renderer');
    const fromUrl = parseRendererPreference(param);
    if (fromUrl) return fromUrl;
  } catch {
    // Ignore malformed location state and fall through to stored preferences.
  }
  try {
    const fromKey = parseRendererPreference(window.localStorage.getItem(RENDERER_PREF_KEY));
    if (fromKey) return fromKey;
    const rawSettings = window.localStorage.getItem(SETTINGS_KEY);
    if (rawSettings) {
      const parsed = JSON.parse(rawSettings) as { renderer?: unknown };
      const fromSettings = parseRendererPreference(parsed?.renderer);
      if (fromSettings) return fromSettings;
    }
  } catch {
    // Ignore storage access or JSON parse failures.
  }
  return 'auto';
}

export function shouldSkipWebGpuProbe(
  preference: RendererPreference,
  isMobileGpu: boolean
): boolean {
  return preference === 'auto' && isMobileGpu;
}

export function prefersGpuProbe(): boolean {
  if (typeof navigator === 'undefined') return false;
  const preference = readRendererPreference();
  if (preference === 'webgl') return false;
  if (shouldSkipWebGpuProbe(preference, detectMobileProfile().isMobileGpu)) return false;
  return Boolean((navigator as GPUCapableNavigator).gpu);
}

export function wantsMsaa(): boolean {
  const dpr =
    typeof window !== 'undefined' && typeof window.devicePixelRatio === 'number'
      ? window.devicePixelRatio
      : typeof globalThis.devicePixelRatio === 'number'
        ? globalThis.devicePixelRatio
        : 1;
  return (dpr || 1) < 2;
}

let pendingProbe: Promise<WebGPUProbeResult> | null = null;

function startWebGPUProbe(gpu: GPUProbeSource): Promise<WebGPUProbeResult> {
  return Promise.all([
    gpu.requestAdapter({ powerPreference: 'high-performance' }),
    import('three/webgpu'),
    import('three/tsl'),
    import('three/addons/tsl/display/BloomNode.js'),
    import('three/addons/tsl/display/SSAONode.js'),
    import('three/addons/tsl/display/DepthOfFieldNode.js'),
    import('three/src/renderers/webgpu/utils/WebGPUConstants.js'),
  ]);
}

export function warmWebGPU(): void {
  if (pendingProbe) return;
  if (!prefersGpuProbe()) return;
  const gpu = (navigator as GPUCapableNavigator).gpu;
  if (!gpu) return;
  pendingProbe = startWebGPUProbe(gpu);
  // Prevent unhandled rejection warnings if the engine never consumes the warm probe.
  pendingProbe.catch(() => {});
}

export function takeWebGPUProbe(gpu: GPUProbeSource): Promise<WebGPUProbeResult> {
  if (pendingProbe) {
    const probe = pendingProbe;
    pendingProbe = null;
    return probe;
  }
  return startWebGPUProbe(gpu);
}
