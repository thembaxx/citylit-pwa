# ADR 0003: Targeted Rust/Wasm kernels on a separate Vercel branch

Status: accepted

## Context

The app is primarily GPU- and DOM-bound (Three.js WebGL/WebGPU shaders, shadows,
AO, textures, React UI). As recorded in `docs/adr/0002-scriptc-adoption.md`,
compiling the pure physics solver to WebAssembly reached parity at realistic
body counts near 60 and only improved solver-only time at higher counts. A full
Rust rewrite of the browser app is therefore disproportionate to the likely gain.

Instead, three pure math surfaces are clean, self-contained candidates for
targeted WebAssembly acceleration behind an optional loader:

- `src/lib/dioramaPhysics.ts` (`separateCircleAgentsXZ` and `stepPhysicsConstraints`)
- `src/three/placesSliceAssets.ts` (`fbm2` terrain heightfield sampling)
- `src/lib/globeMath.ts` and `src/three/globeScene.ts` (dot-cloud polygon rasterization and `mulberry32`)

## Decision

Keep React and Three.js as the product and ship the zero-dependency Rust crate
under `crates/citylit-wasm/` exposing a flat batched `extern "C"` typed-array
ABI (`alloc` and `dealloc`). Wrap it in `src/lib/rustWasmBridge.ts`, which
validates the ABI version, recreates typed-array views after calls, frees
scratch allocations in `finally` blocks, and falls back transparently to JS when
no `.wasm` artifact is present.

Measured against the compiled `public/wasm/citylit_wasm.wasm` (34.6 KB, ABI v1)
via `scripts/benchmark-rust-wasm.mjs`:

- `separateAgents` (180): 0.217 ms → 0.065 ms (3.31×, max diff `1.6e-7`)
- `globeDots`: 1.536 ms → 0.649 ms (2.37×, exact `0` diff)
- `fbm2Grid256`: 24.261 ms → 15.653 ms (1.55×, exact `0` diff)
- `mulberry32_65536`: 0.805 ms → 0.564 ms (1.43×, exact `0` diff)

Preload the module non-blockingly from the app entry (`main.tsx`), switch
`src/three/creatures/field.ts` to `separateCircleAgentsXZFast`, and switch
`src/three/globeScene.ts` to `generatePolyDotsFast`. Leave
`stepPhysicsConstraints` on JS because live ground re-probing after collision
resolution cannot be represented by a frozen per-step support array. Keep
`crates/citylit-wasm/target/` gitignored while committing
`public/wasm/citylit_wasm.wasm` for Vercel deploys via `vercel.json`
(`scripts/build-rust-wasm.mjs --optional`).

## Consequences

Contributors do not need Rust installed to run the app, tests, or Vercel builds,
while `rust-wasm` deploys gain faster herd separation and globe dot generation
with zero extra JS glue and a 34.6 KB precached `.wasm` payload. Real-`.wasm`
parity tests in `src/lib/rustWasmBridge.test.ts` guard against drift whenever
the crate is rebuilt (`npm run wasm:test`, `npm run wasm:build`,
`npm run wasm:bench`).
