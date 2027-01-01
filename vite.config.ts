import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
export default defineConfig(({ command, mode }) => {
  // Ensure Vite/Rolldown always resolve React's production CJS branch and emit
  // minified bundles even when the host shell exports NODE_ENV=development.
  if (command === 'build' && mode === 'production') {
    process.env.NODE_ENV = 'production';
  }
  const startup = new Set<string>();
  return {
  plugins: [
    {
      name: 'citylit-startup-modules',
      apply: 'build',
      buildEnd() {
        // Follow static imports only. Dynamic engine, landmark and panel
        // imports keep their own loading boundaries and service-worker keys.
        startup.clear();
        for (const id of this.getModuleIds()) {
          if (id.endsWith('/src/main.tsx')) startup.add(id);
        }
        for (const id of startup) {
          for (const dep of this.getModuleInfo(id)?.importedIds ?? []) {
            if (!dep.includes('node_modules') && !dep.startsWith('\0')) startup.add(dep);
          }
        }
      },
    },
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: [
        'icons/icon.svg',
        'icons/icon-192.png',
        'icons/icon-512.png',
        'icons/apple-touch-icon.png',
        'icons/maskable-512.png',
      ],
      manifest: {
        id: '/',
        name: 'Citylit: South African landmarks in 3D',
        short_name: 'Citylit',
        description:
          'Explore South African landmarks as interactive 3D places with weather, time of day and ambient sound.',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'any',
        background_color: '#0e0f13',
        theme_color: '#0e0f13',
        lang: 'en-ZA',
        categories: ['travel', 'education', 'entertainment'],
        icons: [
          {
            src: '/icons/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/icons/maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
        shortcuts: [
          {
            name: 'Table Mountain',
            url: '/#table-mountain',
          },
          {
            name: 'Kruger National Park',
            url: '/#kruger-national-park',
          },
          {
            name: 'Hole in the Wall',
            url: '/#hole-in-the-wall',
          },
          {
            name: 'The Big Hole',
            url: '/#the-big-hole',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,hdr,webmanifest,woff2,wasm}'],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        globIgnores: [
          '**/wasm/citylit_wasm.wasm',
          '**/assets/aistudio/**',
          '**/assets/three-webgpu-*.js',
          '**/assets/three.webgpu-*.js',
          '**/assets/three.tsl-*.js',
          '**/assets/N8AO-*.js',
        ],
        // Named-place lookups survive offline after a single successful visit.
        // Overpass/elevation responses are cached by osmService in localStorage.
        // Optional WebGPU and desktop-only N8AO chunks cache on demand so mobile
        // WebGL installs stay lean.
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/nominatim\.openstreetmap\.org\/search/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'citylit-geocode',
              expiration: { maxEntries: 40, maxAgeSeconds: 60 * 60 * 24 * 30 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            urlPattern: /\/assets\/(three-webgpu|three\.webgpu|three\.tsl|N8AO)-.*\.js$/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'citylit-optional-chunks',
              expiration: { maxEntries: 12, maxAgeSeconds: 60 * 60 * 24 * 30 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            urlPattern: /^https:\/\/(thumb|upload)\.wikimedia\.org\/wikipedia\/commons\//,
            handler: 'CacheFirst',
            options: {
              cacheName: 'citylit-landmark-photos',
              expiration: { maxEntries: 120, maxAgeSeconds: 60 * 60 * 24 * 30 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
      // A dev service worker precaches Vite's optimized dependencies. When the
      // lockfile or optimizer changes it can keep serving a stale copy of the
      // bundle alongside the current one ("Multiple instances of Three.js"),
      // which breaks the renderer with cross-version Matrix4 errors. The app
      // itself resolves a single Three.js version (pnpm-workspace.yaml pins it
      // via overrides), but the dev SW is still disabled as a precaution.
      // Production PWA behaviour is unaffected; use `pnpm preview` to test it.
      devOptions: {
        enabled: false,
      },
    }),
  ],
  build: {
    // Match tsconfig.json's ES2022 target explicitly instead of relying on the
    // Vite default, so emitted syntax stays in step with type checking.
    target: 'es2022',
    // Three.js core and its WebGPU build are each one upstream module, so they
    // cannot be split further. Both load lazily; keep the warning above them.
    chunkSizeWarningLimit: 800,
    modulePreload: {
      resolveDependencies: (_filename, deps, { hostType }) => {
        // The engine is loaded on demand by App.tsx. Vite otherwise adds its
        // chunks (including Three.js) to the HTML preload list. Runtime
        // preloading for dynamic imports stays intact.
        if (hostType === 'html') {
          return deps.filter((dep) => !/assets\/(three|CitylitEngine)-/.test(dep));
        }
        return deps;
      },
    },
    rolldownOptions: {
      output: {
        // Split the heavy WebGL engine from the UI. The engine is dynamically
        // imported from App.tsx, so these chunks load after first paint and are
        // cached independently when the UI changes.
        manualChunks(id) {
          const path = id.replace(/\\/g, '/');
          if (!path.includes('node_modules')) {
            if (startup.has(id) && /\.tsx?$/.test(path)) return 'app-shell';
            return;
          }
          if (path.includes('/@phosphor-icons/react/')) return 'icons';
          if (/\/(framer-motion|motion-dom|motion-utils|motion)\//.test(path)) return 'motion';
          // The WebGPU/TSL stack is reached only through the dynamic imports in
          // createRenderer.ts. Match it BEFORE the generic `/three/` rule:
          // folding these builds into the eager `three` chunk makes every
          // WebGL-only visitor download WebGPURenderer + NodeMaterial code.
          if (
            /\/three\/build\/three\.(webgpu|webgpu\.nodes|tsl)\.js$/.test(path) ||
            path.includes('/three/src/renderers/webgpu/') ||
            path.includes('/three/src/nodes/') ||
            path.includes('/three/examples/jsm/tsl/')
          ) {
            return 'three-webgpu';
          }
          // Keep post-processing passes in their own chunk so they do not
          // bloat the core three chunk and cache independently.
          if (path.includes('/postprocessing/')) {
            return 'three-postfx';
          }
          // Addons (controls, loaders, geometry helpers) cache separately from
          // the Three.js core module, which is a single upstream file.
          if (path.includes('/three/examples/jsm/')) {
            return 'three-addons';
          }
          if (path.includes('/three/')) {
            return 'three';
          }
          if (
            path.includes('/node_modules/react/') ||
            path.includes('/node_modules/react-dom/') ||
            path.includes('/node_modules/scheduler/')
          ) {
            return 'react';
          }
        },
      },
    },
  },
  resolve: {
    dedupe: ['react', 'react-dom', 'three'],
  },
  optimizeDeps: {
    include: [
      'react',
      'react-dom',
      'react/jsx-runtime',
      'react/jsx-dev-runtime',
      'motion/react',
      'n8ao',
      'three',
      'three/examples/jsm/controls/OrbitControls.js',
      'three/examples/jsm/environments/RoomEnvironment.js',
      'three/examples/jsm/postprocessing/EffectComposer.js',
      'three/examples/jsm/postprocessing/Pass.js',
      'three/examples/jsm/postprocessing/RenderPass.js',
      'three/examples/jsm/postprocessing/ShaderPass.js',
      'three/examples/jsm/postprocessing/SMAAPass.js',
      'three/examples/jsm/postprocessing/UnrealBloomPass.js',
      'three/examples/jsm/utils/BufferGeometryUtils.js',
    ],
  },
  server: {
    host: '0.0.0.0',
    port: 3000,
    allowedHosts: true,
  },
  preview: {
    host: '0.0.0.0',
    port: 3000,
    allowedHosts: true,
  },
  };
});
