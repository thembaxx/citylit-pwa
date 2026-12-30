# ADR 0006: Hash the sky HDR, decode it off the main thread, pre-upload textures

Status: accepted

## Context

Boot still had several main-thread costs that landed on the first frames:

- `public/assets/env/sky.hdr` was a 1024x512 RGBE file (1.4 MB) served from an
  unhashed path, so the `/assets/(.*)` immutable cache rule could not apply and
  Workbox precached the full file.
- Three's `HDRLoader` parsed RGBE, converted to half-floats and then the engine
  walked every pixel on the main thread to apply the >3.0 luminance knee before
  PMREM generation, all in one task.
- Procedural texture cache records were stored as PNG data URLs, so hydrating
  them decoded PNGs on the main thread and persisting them ran a synchronous
  `toDataURL('image/png')` encode.
- Landmark textures were uploaded lazily by the first visible draw, stalling the
  reveal frame.
- `public/assets/models/gemsbok.glb` was an unused 200 KB build artifact.

## Decision

- Downsample the sky to 512x256 RGBE via `scripts/optimize-sky-hdr.mjs`, move it
  to `src/assets/env/sky.hdr` and import it with `?url` so Vite emits a
  content-hashed `/assets/sky-<hash>.hdr`. Delete the old public copy and the
  unused gemsbok GLB. The hashed output is safe for the existing immutable
  `/assets/(.*)` rule in `vercel.json` and `server.js`.
- Parse RGBE and apply the luminance knee in a small Web Worker
  (`src/lib/hdrCodec.ts` + `src/lib/hdrWorker.ts`) that returns transferable
  half-float pixels, with a main-thread fallback. Build the `DataTexture` on the
  main thread and defer `pmrem.fromEquirectangular` to a later macrotask.
- Add `SceneRenderer.initTexture(texture)` (WebGL delegates to
  `WebGLRenderer.initTexture`, WebGPU is a no-op) and upload each landmark
  group's unique textures in short timer slices before `shadersReady` reveals
  it.
- Store procedural canvas cache entries as raw RGBA pixels and hydrate with
  `putImageData`; bump the cache version so old PNG records are treated stale.
- Leave the WebGPU shadow-map wrapper as-is and document that three's WebGPU
  `shadowMap` config has no `autoUpdate`/`needsUpdate`, so static-shadow
  freezing remains WebGL-only.

## Consequences

The precached HDR drops from 1.4 MB to about 380 KB and is fetched with an
immutable hashed URL. HDR parsing no longer blocks the boot task, and texture
upload work is spread across tasks before landmark reveal. The procedural cache
avoids synchronous PNG codecs and stores ~4 bytes per pixel instead of base64
PNG text, at the cost of one cache-version migration. The worker adds a small
worker chunk and a fallback path for environments without module workers.
