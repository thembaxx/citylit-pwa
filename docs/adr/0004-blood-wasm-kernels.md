# ADR 0004: Blood/Wasm compute kernels alongside the existing PWA

Status: accepted

## Context

`citylit-pwa` is primarily a browser 3D/DOM application built on Three.js
(WebGL/WebGPU shaders, N8AO, procedural canvas textures), React 19, Web Audio
ambient sound, and a Workbox PWA service worker. Rewriting the full browser app
in Blood (`anomalyco/blood`, pre-alpha `v0.0.25`) is not feasible without
dropping the 3D engine and PWA surface, as `ui.web` only targets 2D quad/label
surfaces.

The self-contained compute crate in `crates/citylit-wasm/` (`noise`, `globe`,
`physics`, ABI v1) has zero DOM or GPU dependencies and maps directly to Blood's
freestanding `wasm32-unknown-unknown` target.

## Decision

Keep the Three.js/React/Web Audio/PWA app in TypeScript and port the compute
kernels to `blood/citylit-wasm/` (`noise.blood`, `globe.blood`, `physics.blood`,
`lib.blood`), compiled with Blood `v0.0.25` to
`public/wasm/citylit_wasm_blood.wasm` with zero host imports and `caps: []`.

Measured artifact sizes against `public/wasm/citylit_wasm.wasm`:

- Blood: `28,689` bytes raw (`11,890` bytes gzipped)
- Rust: `35,459` bytes raw (`15,356` bytes gzipped) — **19.1% smaller raw, 22.6% smaller gzipped**

Keep `public/wasm/citylit_wasm.wasm` and `src/lib/rustWasmBridge.ts` untouched
as the active runtime default while validating every Blood export through
`createRustWasmAdapter` in `src/lib/bloodWasmParity.test.ts` (wrapping Blood's
built-in `blood_alloc(byteLen, 8)` / `blood_free(ptr, byteLen)` runtime
exports).

## Consequences

Contributors do not need Blood installed to develop, test, or build the PWA.
Blood's pre-alpha caveat applies: pin `v0.0.25` when rebuilding
`blood/citylit-wasm/`, run `blood check && blood test` plus
`src/lib/bloodWasmParity.test.ts` after any compiler update, and leave the
browser rendering stack in TypeScript.
