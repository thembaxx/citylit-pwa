import { detectMobileProfile } from '../../lib/mobileProfile.ts';
import type { RendererPreference } from './types';

const PREFERENCE_KEY = 'cl-renderer-pref';

/**
 * HiDPI displays already resolve edges at device resolution. Stacking 4x MSAA
 * on top multiplies shaded samples for no visible benefit, so only 1x/low-DPR
 * displays pay for multisampling.
 */
export function wantsMsaa(): boolean {
  const dpr = typeof devicePixelRatio === 'number' ? devicePixelRatio : 1;
  return dpr <= 1.25;
}

export interface GPUCapableNavigator {
  gpu?: {
    requestAdapter(options?: {
      powerPreference?: 'high-performance' | 'low-power';
      featureLevel?: 'compatibility';
    }): Promise<GPUAdapter | null>;
  };
}

/**
 * Phones/tablets use TBDR GPUs where the WebGL2 mobile profile already targets
 * 60fps. Auto mode stays on WebGL2 there so start-up never downloads the large
 * three-webgpu/tsl chunks or stalls on a WebGPU probe. An explicit
 * `?renderer=webgpu` choice still attempts WebGPU.
 */
export function shouldSkipWebGpuProbe(
  preference: RendererPreference,
  isMobileGpu: boolean
): boolean {
  return preference === 'auto' && isMobileGpu;
}

/** `?renderer=webgl|webgpu` wins; otherwise use the persisted choice, else auto. */
export function readRendererPreference(): RendererPreference {
  try {
    const url = new URLSearchParams(window.location.search).get('renderer');
    if (url === 'webgl' || url === 'webgpu') return url;
    const stored = window.localStorage.getItem(PREFERENCE_KEY);
    if (stored === 'webgl' || stored === 'webgpu') return stored;
    const settings = window.localStorage.getItem('cl-st');
    if (settings) {
      const renderer = (JSON.parse(settings) as { renderer?: unknown }).renderer;
      if (renderer === 'webgl' || renderer === 'webgpu') return renderer;
    }
  } catch {
    // Ignore URL/storage failures.
  }
  return 'auto';
}

/** Start HDR decoding alongside the GPU probe and defer WebGL detection until fallback. */
export function prefersGpuProbe(): boolean {
  const preference = readRendererPreference();
  return (
    preference !== 'webgl' &&
    !!(navigator as GPUCapableNavigator).gpu &&
    !shouldSkipWebGpuProbe(preference, detectMobileProfile().isMobileGpu)
  );
}

async function probeWebGPU(gpu: NonNullable<GPUCapableNavigator['gpu']>) {
  return Promise.all([
    // Three requests its own adapter at init. On high-DPR screens the canvas
    // MSAA decision is independent of adapter type, so use the actual device's
    // profile when available and avoid a second trip to the GPU process.
    !wantsMsaa() && typeof GPUDevice !== 'undefined' && 'adapterInfo' in GPUDevice.prototype
      ? undefined
      : gpu.requestAdapter({ powerPreference: 'high-performance', featureLevel: 'compatibility' }),
    import('three/webgpu'),
    import('three/tsl'),
    import('three/addons/tsl/display/BloomNode.js'),
    import('three/addons/tsl/display/SSAONode.js'),
    import('three/addons/tsl/display/DepthOfFieldNode.js'),
    import('three/src/renderers/webgpu/utils/WebGPUConstants.js'),
  ]);
}

let startupProbe: ReturnType<typeof probeWebGPU> | undefined;

/** Share one initial adapter request without creating a device before mount. */
export function warmWebGPU(): void {
  if (startupProbe || !prefersGpuProbe()) return;
  const gpu = (navigator as GPUCapableNavigator).gpu!;
  const pending = probeWebGPU(gpu);
  startupProbe = pending;
  void pending.catch(() => {
    if (startupProbe === pending) startupProbe = undefined;
  });
}

/** A warm probe belongs only to the first renderer. Remounts need a fresh adapter. */
export function takeWebGPUProbe(gpu: NonNullable<GPUCapableNavigator['gpu']>) {
  const pending = startupProbe;
  startupProbe = undefined;
  return pending ?? probeWebGPU(gpu);
}
