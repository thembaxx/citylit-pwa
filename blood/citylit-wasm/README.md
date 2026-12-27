# citylit-wasm-blood

Zero-dependency Blood (`v0.0.25`) port of the freestanding `citylit-wasm` compute kernels (`crates/citylit-wasm/`):

- `separate_circle_agents_xz` — mirrors `separateCircleAgentsXZ` in `src/lib/dioramaPhysics.ts`
- `step_physics_batch` — mirrors `stepPhysicsConstraints` in `src/lib/dioramaPhysics.ts`
- `fill_fbm2_grid` — mirrors `fbm2` in `src/three/placesSliceAssets.ts`
- `generate_poly_dots` — mirrors `buildDotPositions` in `src/three/globeScene.ts` and `pointInPoly` / `latLonToVec3` in `src/lib/globeMath.ts`
- `mulberry32_fill` — mirrors `mulberry32` in `src/lib/globeMath.ts`

Compiled with `blood build citylit.wasm.root --target wasm32-unknown-unknown --emit cdylib` to `public/wasm/citylit_wasm_blood.wasm` with zero host imports (`caps: []`). Uses Blood's built-in freestanding `blood_alloc(len, align)` and `blood_free(ptr, len)` runtime exports.

## Build and test

Requires Blood `0.0.25`, Clang 16+, and `wasm-ld`:

```sh
blood check
blood test
blood build citylit.wasm.root --target wasm32-unknown-unknown --emit cdylib -o ../../public/wasm/citylit_wasm_blood.wasm
```

Parity against JS and Rust is tested by `src/lib/bloodWasmParity.test.ts` during `node --test`.
