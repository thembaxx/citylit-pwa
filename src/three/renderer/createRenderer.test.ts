import assert from 'node:assert/strict';
import test from 'node:test';
import {
  decideRendererBackend,
  readRendererPreference,
  rendererFeatures,
  shouldSkipWebGpuProbe,
} from './createRenderer.ts';

test('WebGPU device requests only Three features supported by the selected adapter', async () => {
  const { GPUFeatureName } = await import('three/src/renderers/webgpu/utils/WebGPUConstants.js');
  const names = Object.values(GPUFeatureName);
  const supported = new Set([
    'core-features-and-limits',
    'float32-filterable',
    'timestamp-query',
    'other-feature',
  ]);
  assert.deepEqual(rendererFeatures(supported, names).sort(), [
    'core-features-and-limits',
    'float32-filterable',
    'timestamp-query',
  ]);
  assert.deepEqual(rendererFeatures(new Set(), names), []);
});

/** Minimal `window` stand-in for the DOM bits read by readRendererPreference. */
interface StubWindow {
  location: { search: string };
  localStorage: {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
  };
}

function withWindow(search: string, stored: Record<string, string>, run: () => void): void {
  const global = globalThis as unknown as { window?: StubWindow };
  const previous = global.window;
  global.window = {
    location: { search },
    localStorage: {
      getItem: (key: string) => stored[key] ?? null,
      setItem: () => {},
    },
  };
  try {
    run();
  } finally {
    if (previous === undefined) delete global.window;
    else global.window = previous;
  }
}

test('readRendererPreference gives the URL override priority over stored settings', () => {
  withWindow('?renderer=webgl', { 'cl-renderer-pref': 'webgpu' }, () => {
    assert.equal(readRendererPreference(), 'webgl');
  });
  withWindow('?renderer=webgpu', { 'cl-st': JSON.stringify({ renderer: 'webgl' }) }, () => {
    assert.equal(readRendererPreference(), 'webgpu');
  });
});

test('readRendererPreference honours the dedicated key, then the settings blob', () => {
  withWindow('', { 'cl-renderer-pref': 'webgpu' }, () => {
    assert.equal(readRendererPreference(), 'webgpu');
  });
  withWindow('', { 'cl-st': JSON.stringify({ renderer: 'webgl' }) }, () => {
    assert.equal(readRendererPreference(), 'webgl');
  });
  withWindow(
    '',
    {
      'cl-renderer-pref': 'webgpu',
      'cl-st': JSON.stringify({ renderer: 'webgl' }),
    },
    () => {
      assert.equal(readRendererPreference(), 'webgpu');
    }
  );
});

test('readRendererPreference defaults to auto for missing or invalid values', () => {
  withWindow('', {}, () => assert.equal(readRendererPreference(), 'auto'));
  withWindow('?renderer=canvas', { 'cl-renderer-pref': 'metal' }, () => {
    assert.equal(readRendererPreference(), 'auto');
  });
  withWindow('', { 'cl-st': '{not json' }, () => {
    assert.equal(readRendererPreference(), 'auto');
  });
});

test('decideRendererBackend selects WebGPU only when every probe succeeds', () => {
  assert.deepEqual(
    decideRendererBackend({
      preference: 'auto',
      hasGpu: true,
      hasAdapter: true,
      webgpuReady: true,
    }),
    { backend: 'webgpu', reason: 'WebGPU backend initialised' }
  );
});

test('renderer selection satisfies the backend contract for every probe combination', () => {
  const preferences = ['auto', 'webgpu', 'webgl'] as const;
  const errors = [undefined, '', 'device lost'] as const;

  for (const preference of preferences) {
    for (const hasGpu of [false, true]) {
      for (const hasAdapter of [false, true]) {
        for (const webgpuReady of [false, true]) {
          for (const error of errors) {
            const backend = decideRendererBackend({
              preference,
              hasGpu,
              hasAdapter,
              webgpuReady,
              error,
            }).backend;
            const shouldUseWebGpu =
              preference !== 'webgl' && hasGpu && hasAdapter && webgpuReady && !error;
            assert.equal(backend, shouldUseWebGpu ? 'webgpu' : 'webgl');
          }
        }
      }
    }
  }
});

test('auto mode skips the WebGPU probe on mobile, but an explicit webgpu request still probes', () => {
  assert.equal(shouldSkipWebGpuProbe('auto', true), true);
  assert.equal(shouldSkipWebGpuProbe('webgpu', true), false);
  assert.equal(shouldSkipWebGpuProbe('webgl', true), false);
  assert.equal(shouldSkipWebGpuProbe('auto', false), false);
});

test('decideRendererBackend falls back to WebGL when the user asks for it', () => {
  assert.deepEqual(
    decideRendererBackend({
      preference: 'webgl',
      hasGpu: true,
      hasAdapter: true,
      webgpuReady: true,
    }),
    { backend: 'webgl', reason: 'WebGL requested by renderer preference' }
  );
});

test('decideRendererBackend falls back to WebGL when WebGPU is unavailable', () => {
  assert.deepEqual(
    decideRendererBackend({
      preference: 'auto',
      hasGpu: false,
      hasAdapter: false,
      webgpuReady: false,
    }),
    { backend: 'webgl', reason: 'navigator.gpu unavailable' }
  );
  assert.deepEqual(
    decideRendererBackend({
      preference: 'webgpu',
      hasGpu: true,
      hasAdapter: false,
      webgpuReady: false,
    }),
    { backend: 'webgl', reason: 'no WebGPU adapter' }
  );
});

test('decideRendererBackend falls back to WebGL when init fails or three downgrades', () => {
  assert.deepEqual(
    decideRendererBackend({
      preference: 'webgpu',
      hasGpu: true,
      hasAdapter: true,
      webgpuReady: false,
      error: 'device lost',
    }),
    { backend: 'webgl', reason: 'WebGPU init failed: device lost' }
  );
  assert.deepEqual(
    decideRendererBackend({
      preference: 'auto',
      hasGpu: true,
      hasAdapter: true,
      webgpuReady: false,
    }),
    { backend: 'webgl', reason: 'WebGPURenderer fell back to WebGL2' }
  );
});

test('boot shares one adapter probe and a remount requests a fresh adapter', async () => {
  const { warmWebGPU, takeWebGPUProbe } = await import('./webgpuProbe.ts');
  let requests = 0;
  const gpu = {
    requestAdapter: async () => {
      requests++;
      return null;
    },
  };
  const previous = Object.getOwnPropertyDescriptor(navigator, 'gpu');
  const dpr = Object.getOwnPropertyDescriptor(globalThis, 'devicePixelRatio');
  const device = Object.getOwnPropertyDescriptor(globalThis, 'GPUDevice');
  Object.defineProperty(globalThis, 'devicePixelRatio', { value: 3, configurable: true });
  Object.defineProperty(globalThis, 'GPUDevice', {
    value: { prototype: { adapterInfo: {} } },
    configurable: true,
  });
  Object.defineProperty(navigator, 'gpu', { value: gpu, configurable: true });
  try {
    withWindow('?renderer=webgl', {}, () => warmWebGPU());
    assert.equal(requests, 0);
    withWindow('?renderer=webgpu', {}, () => {
      warmWebGPU();
      warmWebGPU();
    });
    assert.equal(requests, 1);
    assert.equal((await takeWebGPUProbe(gpu))[0], null);
    assert.equal(requests, 1);
    await takeWebGPUProbe(gpu);
    assert.equal(requests, 2);
  } finally {
    if (device) Object.defineProperty(globalThis, 'GPUDevice', device);
    else Reflect.deleteProperty(globalThis, 'GPUDevice');
    if (dpr) Object.defineProperty(globalThis, 'devicePixelRatio', dpr);
    else Reflect.deleteProperty(globalThis, 'devicePixelRatio');
    if (previous) Object.defineProperty(navigator, 'gpu', previous);
    else Reflect.deleteProperty(navigator, 'gpu');
  }
});
