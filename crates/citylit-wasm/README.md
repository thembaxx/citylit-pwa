# citylit-wasm

Targeted, zero-dependency Rust WebAssembly kernels for `citylit-pwa`.

These kernels offload the measured CPU-bound pure math routines while keeping React, Three.js, WebGL/WebGPU shaders, audio, and PWA logic in TypeScript:

- `separate_circle_agents_xz` — mirrors `separateCircleAgentsXZ` in `src/lib/dioramaPhysics.ts`
- `step_physics_batch` — mirrors `stepPhysicsConstraints` in `src/lib/dioramaPhysics.ts` (same flat `f64` layout as `tools/scriptc/wasm/physics.ts`)
- `fill_fbm2_grid` — mirrors `fbm2` in `src/three/placesSliceAssets.ts`
- `generate_poly_dots` — mirrors `buildDotPositions` in `src/three/globeScene.ts` and `pointInPoly` / `latLonToVec3` in `src/lib/globeMath.ts`
- `mulberry32_fill` — mirrors `mulberry32` in `src/lib/globeMath.ts`

## Prerequisites

```bash
rustup target add wasm32-unknown-unknown
# Optional: binaryen for extra size reduction
cargo install wasm-opt
```

## Build, test, and benchmark

```bash
cargo test --manifest-path crates/citylit-wasm/Cargo.toml
npm run wasm:build
npm run wasm:bench
```

`npm run wasm:build` compiles `citylit_wasm.wasm` and copies it to `public/wasm/citylit_wasm.wasm`.

## Branch deployment on Vercel

```bash
git checkout -b rust-wasm
npm run wasm:build
git add crates/citylit-wasm public/wasm/citylit_wasm.wasm src/lib/rustWasmBridge.ts scripts/build-rust-wasm.mjs scripts/benchmark-rust-wasm.mjs vercel.json
git commit -m "Add optional Rust/Wasm compute kernels and Vercel config"
git push -u origin rust-wasm
```

Vercel automatically assigns the `rust-wasm` branch its own preview URL. To attach a custom subdomain, open Vercel Project Settings → Domains and assign it to the `rust-wasm` branch.

Committing `public/wasm/citylit_wasm.wasm` lets Vercel skip installing `rustup` on every deploy; `vercel.json` runs `node scripts/build-rust-wasm.mjs --optional && npm run build`, which rebuilds when `cargo` is present and otherwise ships the prebuilt `.wasm` (or cleanly falls back to JS if absent).
