# ThreeRT — optional high-fidelity tier

[ThreeRT](https://github.com/meshy-dev/ThreeRT) is a Meshy research project: a native
JS runtime with a real-time path tracer behind a three.js-style API. The engine is MIT
licensed; the native clients (macOS/iOS, Windows/Android/Steam Deck) are not. The
property that matters here: **the same scene file runs as plain three.js in any
browser**, so this is a progressive-enhancement target, not a rewrite.

## What this repo implements

A browser PWA cannot run ThreeRT's native path tracer. The app cooperates with an
optional host bridge instead:

- `src/three/cinematic/nativeHost.ts` defines the `NativeCinematicHost` interface and
  detects `window.__CITYLIT_NATIVE_HOST__`. With no host, the WebGL renderer is used
  unchanged.
- The **Cinematic lighting** toggle applies a WebGL-side high-quality preset (larger
  shadow maps, stronger AO, richer tone mapping) when no host is present. It is an
  approximation, labelled as such in the UI.
- Postcard/gallery captures ask the host for a traced still when available and
  otherwise capture the regular canvas.

The interface is the contract: read `NativeCinematicHost` rather than a copy of it.
This page previously carried a hand-written snippet that drifted from the type.

## The one rule that is not in the type

Keep the three.js scene graph identical in both renderers. Do not introduce materials
or shaders that exist in only one path; use `MeshStandardMaterial` where fidelity
matters, because that is what a path tracer understands.

## If you want real in-browser ray tracing

`three-gpu-pathtracer` (MIT, built on `three-mesh-bvh`) could back a future
"Cinematic" mode on capable desktops, keeping the current raster renderer as the
fallback for mobile and offline use. It is not bundled today: it would substantially
increase the PWA payload.

## Attribution

ThreeRT is a Meshy research project with an MIT licensed engine. OpenStreetMap-derived
imagery used by the coordinate explorer is © OpenStreetMap contributors (ODbL).
