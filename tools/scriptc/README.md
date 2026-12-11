# scriptc native builds

Optional single-file native builds of the production server and two tools, using
[scriptc](https://github.com/vercel-labs/scriptc) (pinned `0.5.2`; runtime packs pinned to
the same version). The investigation, evidence table and phase gates live in
`docs/SCRIPTC_PLAN.md`; this page is the operating manual. The Node entries remain the
default path — nothing here changes how the PWA is built or served day to day.

## Prerequisites

- Node.js 24 or later (install-time only; the built executables run without Node).
- `zig` on PATH as the linker (Windows and Linux builds). On Windows,
  `winget install --id zig.zig` works; restart the shell afterwards so PATH updates apply.
  The Wasm build script also resolves the winget install location itself.
- Dependencies installed with the lockfile. pnpm must be allowed to run scriptc's
  install script — see the `allowBuilds` entry in `pnpm-workspace.yaml`. Without it the
  `scriptc` binary is a shell stub that cannot run.

## Commands

- `pnpm scriptc:coverage` — run the coverage ledger. Adopted entries (server, tools) fail
  the run on any blocker; informational entries are measured only. Writes
  `tools/scriptc/coverage-report.json` (gitignored, regenerated per run).
- `pnpm scriptc:server` — run the native server uncompiled for parity checks.
- `pnpm scriptc:build-server` — build `dist-native/citylit-server`.
- `pnpm scriptc:build-tools` — build `dist-native/compare-metrics` and `dist-native/verify`.
- `pnpm scriptc:build-wasm` — build the physics reactor `tools/scriptc/wasm/physics.wasm`
  (gitignored) for the benchmark and loader.

## Layout

- `server.ts` — `node:http` static server with the Express surface of `server.js`
  (webmanifest content type, SPA fallback, cache header, single-range requests).
  Assets resolve from `CITYLIT_DIST`, beside the executable, the working directory, or
  the repo layout. The distribution unit is the executable **plus** a `dist/` directory.
- `compare-metrics.ts` — typed port of `scripts/compare-metrics.mjs`, byte-identical
  output (golden tests in `compare-metrics.test.ts`).
- `coverage.mjs` — the ledger runner; `harness-physics.ts` exercises the physics module
  so reached coverage measures it.
- `wasm/` — the Phase 3 spike: batched-bytes reactor entry over
  `src/lib/dioramaPhysics.ts`, its profile, host loader, and the JS-vs-Wasm benchmark.
- `fixtures/` — metrics fixtures shared by the golden tests and manual exe smokes.

## Gotchas (measured, not guessed)

- On Windows the build scripts write extension-less PE files; copy or rename to `.exe`
  before launching them by name.
- The server reads files buffered rather than streamed: scriptc cannot pipe into a
  `ServerResponse`, and its Windows runtime pack fails to link the fs-stream object.
  Precache assets are capped at 5 MB, so buffering is acceptable here.
- `scripts/verify.mjs` keeps inline literal spawn options per platform branch; a
  computed `shell` option is the one form scriptc cannot compile.
- The compare-metrics port keeps one coverage type claim (the `JSON.parse` pipeline);
  runtime validators throw on malformed shapes before any value is trusted.
- The physics spike is **not** wired into the app. Solver-only, the reactor ran at a
  median 0.73× the JS time at 300 bodies across repeated runs (one anomalous run slower)
  with bit-identical output, but parity at realistic counts (~60)
  and the app's live ground probe (re-queried after collision resolution, which a frozen
  per-step support array cannot reproduce) argue against integrating it. Numbers and
  reasoning are in the ADR; rerun `node tools/scriptc/wasm/benchmark.mjs` to re-measure.
- Compiler upgrades are re-validation events: rerun the ledger and the smokes before
  shipping new artifacts. CI records the compiler version and artifact sizes per run.
