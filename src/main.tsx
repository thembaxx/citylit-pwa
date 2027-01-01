import { warmWebGPU } from './three/renderer/webgpuProbe';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { LazyMotion } from 'motion/react';
import { App } from './App';
import { retryImport } from './lib/retryImport';
import { loadRustWasm } from './lib/rustWasmBridge';
import './index.css';
import skyHdrUrl from './assets/env/sky.hdr?url';
import { loadSkyHdr } from './lib/skyHdrLoader';

function mount() {
  const root = document.getElementById('root')!;
  const lab = new URLSearchParams(window.location.search).get('lab');

  // Dev-only creature Lab. The dynamic import keeps it out of the production
  // bundle entirely; the app's normal boot is untouched.
  if (import.meta.env.DEV && lab === 'creatures') {
    void retryImport(() => import('./lab/creaturesLab')).then((module) =>
      module.mountCreaturesLab(root)
    );
  } else {
    // Begin fetching the engine before React mounts its effects. The browser
    // shares the module with App's retryImport, which still owns initialization
    // and error recovery. No renderer or GPU context is created here.
    void import('./three/CitylitEngine').catch(() => {});
    // Both renderers use this cached decode. Start it before device setup so
    // the first scene can use the final environment without a fallback bake.
    void loadSkyHdr(skyHdrUrl).catch(() => {});
    // Probe while Three and the engine load. Device creation stays with selectRenderer.
    warmWebGPU();
    // Warm the optional Rust/Wasm kernels in parallel with UI/engine chunks.
    void loadRustWasm();
    createRoot(root).render(
      <StrictMode>
        <LazyMotion
          features={() => retryImport(() => import('./lib/motionFeatures')).then((m) => m.default)}
          strict
        >
          <App />
        </LazyMotion>
      </StrictMode>
    );
  }
}

// Vite emits the async entry in the head. Cached modules may execute before
// the parser has created the mount point on slow or streamed responses.
if (document.getElementById('root')) mount();
else document.addEventListener('DOMContentLoaded', mount, { once: true });
