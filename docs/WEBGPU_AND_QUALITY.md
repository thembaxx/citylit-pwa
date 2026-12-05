# Renderer selection & measured quality

`CitylitEngine` selects a backend and `src/three/renderer/SceneRenderer.ts` is the
facade. The `?renderer=` override, the stored `settings.renderer` preference, the
adapter probe and the rejection of three's silent WebGL2 fallback are code; read
them there rather than a prose copy.

The `auto` benchmark's warm-up count, sample count, clamps and tier thresholds live
in `DEFAULT_BENCHMARK_CONFIG` (`src/lib/qualityBenchmark.ts`), with the decisions
pinned by `src/lib/qualityBenchmark.test.ts`. Read the constants instead of copying
numbers into this page: the copies that used to be here had already drifted.

What the constants cannot say:

- **WebGL is the fidelity reference.** The WebGPU path converts GLSL through
  `webgpuCompat.ts` and runs a TSL post chain; remaining custom GLSL effects are
  approximations until ported. Do not regress the WebGL path to reach parity.
- `auto` measures rather than guessing from the device, but explicit `high` /
  `balanced` / `low` always win and software renderers stay at `low`.
- The compact/full card choice is user state (`cl-compact`); the mobile default
  applies only when nothing is stored.

`pnpm qa:renderers` captures both backends into `qa-renderers/` with a JSON report;
point it at a running server with `QA_URL` and add `--headed` to watch.
