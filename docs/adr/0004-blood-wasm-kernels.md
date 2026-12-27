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

- **Zero-copy streaming exports** write directly into wasm linear memory with no
  temporary output allocations (`caps: []`, zero host imports).
- **Exact-parity kernel optimizations**: separable tiled lattice evaluation for
  `fill_fbm2_grid` (`tile_w <= 128`, ~12 KB stack), inline scanline intercepts
  plus column trig lookup for `generate_poly_dots`, and hoisted `(ri, axi, azi)`
  with `max_r` broadphase reject for `separate_circle_agents_xz`.
- **Typed-effect seams & live promotion**: `WasmFetchService` injects fetching
  in tests; `onWasmReady` promotes early JS creature arenas into Blood memory.
- **Property-based verification**: `properties_tests.blood` checks invariants
  via `std.Tape` under `blood test --engine vm`.

Measured via `scripts/benchmark-rust-wasm.mjs` (zero-copy view/arena median ms):

- Size: Blood `32,963 B` raw / `13,614 B` gz vs Rust `35,459 B` / `15,356 B`
- `fbm2Grid256View`: JS `26.728` | Rust `15.516` | Blood **`0.363 ms`** (`73.6×` / `42.7×`)
- `globeDotsView`: JS `1.677` | Rust `0.523` | Blood **`0.078 ms`** (`21.4×` / `6.7×`)
- `mulberry32_65536View`: JS `0.822` | Rust `0.139` | Blood **`0.113 ms`** (`7.3×` / `1.2×`)
- `separateAgentsArena`: JS `0.186` | Rust `0.057` | Blood **`0.053 ms`** (`3.5×` / `1.1×`)

## Consequences

Contributors do not need Blood installed to run or build the PWA. Rebuilds pin
Blood `v0.0.25`, run `blood check && blood test` plus
`src/lib/bloodWasmParity.test.ts` before replacing the committed `.wasm`
artifact.
