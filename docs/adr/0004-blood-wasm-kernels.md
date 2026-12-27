# ADR 0004: Blood/Wasm compute kernels as the primary WebAssembly backend

Status: accepted

## Context

`citylit-pwa` is a browser 3D/DOM application built on Three.js (WebGL/WebGPU
shaders, N8AO, procedural canvas textures), React 19, Web Audio ambient sound,
and a Workbox PWA service worker. Rewriting the full browser app in Blood
(`anomalyco/blood`, pre-alpha `v0.0.25`) is not feasible without dropping the
3D engine and PWA surface, as `ui.web` only targets 2D quad/label surfaces.

The freestanding compute layer in `crates/citylit-wasm/` (`noise`, `globe`,
`physics`, ABI v1) has zero DOM or GPU dependencies and compiles cleanly with
Blood to `wasm32-unknown-unknown` with zero host imports and SIMD128 enabled.

## Decision

Keep the Three.js/React/Web Audio/PWA app in TypeScript and adopt
`blood/citylit-wasm/` (`public/wasm/citylit_wasm_blood.wasm`, compiled with
Blood `v0.0.25 --release --opt 3 --lto full`, `caps: []`) as the **primary**
WebAssembly backend in `src/lib/rustWasmBridge.ts`, with transparent fallback to
`public/wasm/citylit_wasm.wasm` (Rust) and pure JS.

Key Blood properties brought into the app:

- **Zero-copy streaming exports** (`generate_poly_dots`, `step_physics_batch`,
  `fill_fbm2_grid`, `mulberry32_fill`, `separate_circle_agents_xz`) write
  directly into wasm linear memory with no temporary output allocations.
- **Typed-effect seams & live promotion**: `WasmFetchService` injects fetching
  deterministically in tests; `onWasmReady` promotes early JS creature arenas in
  `src/three/creatures/field.ts` into Blood linear memory on completion.
- **Property-based verification**: `blood/citylit-wasm/properties_tests.blood`
  checks kernel invariants via `std.Tape` under `blood test --engine vm`.
- **Leaner offline precache**: `vite.config.ts` precaches the smaller Blood
  module and excludes the unused Rust fallback from the Workbox precache.

Measured via `scripts/benchmark-rust-wasm.mjs` (median ms, zero host imports):

- Artifact size: Blood `28,281 B` raw / `11,763 B` gz vs Rust `35,459 B` / `15,356 B` (**20.2% smaller raw, 23.4% smaller gzipped**)
- `separateAgents` (180): `0.188 ms` → `0.067 ms` (`2.82×`)
- `fbm2Grid256`: `23.473 ms` → `16.340 ms` (`1.44×`, faster than Rust `16.700 ms`)
- `mulberry32_65536`: `0.793 ms` → `0.202 ms` (`3.93×`, faster than Rust `0.634 ms`)
- `globeDots`: `1.426 ms` → `0.798 ms` (`1.79×`)

## Consequences

Contributors do not need Blood installed to run or build the PWA. Rebuilds pin
Blood `v0.0.25`, run `blood check && blood test` plus
`src/lib/bloodWasmParity.test.ts` before replacing the committed `.wasm`
artifact.
