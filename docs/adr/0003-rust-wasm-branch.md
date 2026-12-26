# ADR 0003: Targeted Rust/Wasm kernels on a separate Vercel branch

Status: proposed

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

Keep React and Three.js as the product and add a zero-dependency Rust crate under
`crates/citylit-wasm/` exposing a flat batched `extern "C"` typed-array ABI with
linear-memory `alloc` and `dealloc`. Wrap it in `src/lib/rustWasmBridge.ts`,
which validates the ABI version, recreates typed-array views after calls, frees
scratch allocations in `finally` blocks, and falls back transparently to JS when
no `.wasm` artifact is present.

Gate integration into hot render paths behind side-by-side numbers from
`scripts/benchmark-rust-wasm.mjs` on a dedicated `rust-wasm` branch deployed
with `vercel.json`. The Vercel build runs `scripts/build-rust-wasm.mjs` in
`--optional` mode so branches can ship a prebuilt `public/wasm/citylit_wasm.wasm`
without installing Rust during every deploy, or degrade safely to JS.

## Consequences

The main app keeps zero mandatory Rust toolchain dependency and passes existing
tests and builds unchanged. Contributors with `rustup` and
`wasm32-unknown-unknown` can test (`npm run wasm:test`), build
(`npm run wasm:build`), benchmark (`npm run wasm:bench`), and push the
`rust-wasm` branch to obtain an isolated Vercel preview URL or branch domain.
Hot paths stay on JS until real-device benchmarks justify switching them to the
bridge.
