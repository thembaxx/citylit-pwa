# scriptc — investigation and implementation plan

[scriptc](https://github.com/vercel-labs/scriptc) is a Vercel Labs compiler that turns
TypeScript and JavaScript into native executables and WebAssembly modules, using the types
checked by the TypeScript compiler to choose a native representation for every value. The
output runs without Node.js installed. This page records what it can and cannot do for this
repository, the evidence gathered locally, and a phased plan with go/no-go gates. Nothing
here changes the Vite PWA pipeline, which stays the product.

## Verdict

- The browser app is **not** a scriptc target. DOM, Canvas, WebGL/WebGPU and audio are
  absent by design; the application supplies those bindings itself. Measured locally:
  coverage on the browser entry stops at type checking with 298 `SC0001` errors because
  scriptc excludes the DOM library. See [Evidence](#evidence) below.
- The defensible uses are narrow: **(a)** a single-file native build of the production
  static server and of small Node command-line tools, and **(b)** an optional, benchmark-
  gated spike that compiles pure math modules to a WebAssembly reactor the browser calls.
- scriptc is experimental and pre-1.0 (latest release `0.5.2`). Treat adoption as a
  timeboxed spike behind gates, not a migration. Record the eventual decision as the next
  ADR under `docs/adr/` once Phase 0 evidence exists.

## What scriptc is (primary sources)

- **Modes:** native executable (`scriptc build`), standalone WASI Preview 1 command module
  (`SCRIPTC_TARGET=wasm32-wasi`), library mode via a profile document — a static archive for
  iOS/Android or a WASI reactor module a host application calls — and precompiled objects
  for custom links. See the [CLI reference](https://scriptc.dev/docs/cli) and the
  [platform page](https://scriptc.dev/docs/platforms).
- **Type-driven, checked dynamics:** code over `any`/`unknown`/untyped JavaScript compiles
  to a slower dynamic tier, and a value that contradicts its declared type throws a
  `TypeError` at the conversion where Node.js would run on. Coverage reports these as
  type claims before anything runs ([coverage](https://scriptc.dev/docs/coverage),
  [limitations](https://scriptc.dev/docs/limitations)).
- **No JavaScript engine at runtime:** `eval`/`Function`/`vm` throw, `.node` native addons
  cannot load, and module hooks are unsupported, all by design. Native FFI to plain C ABI
  libraries is the replacement path ([limitations](https://scriptc.dev/docs/limitations)).
- **Browser contract:** a Wasm reactor needs a host-provided WASI Preview 1 adapter plus
  synchronous host callbacks; exports cross the boundary as scalars, strings and byte
  buffers only, with no promises, timers or async functions. The host owns DOM, rendering,
  media and audio ([WebAssembly modules](https://scriptc.dev/docs/wasm)).
- **npm packages** compile into the executable when they ship declarations (or an `@types`
  package) and are not webpack bundles; untyped direct dependencies need `--npm-static`.
  Packages that refuse can run in a Node island embedded in the executable, which needs a
  matching libnode pack at build time ([dependencies](https://scriptc.dev/docs/dependencies)).
- **Prerequisites:** Node.js 24 or later only to install scriptc; building executables on
  Windows requires `zig` as the linker, and cross-compilation requires the runtime pack
  matching the installed compiler version exactly ([quickstart](https://scriptc.dev/docs/quickstart),
  [platforms](https://scriptc.dev/docs/platforms)). The docs' example version literals lag
  the npm release; pin to what `scriptc --version` and the npm registry agree on.
- **Compatibility, quantified:** the upstream ledger classifies 3,663 Node.js API rows as
  2,250 supported, 656 partial, 339 not-implemented and 406 excluded by design
  ([compatibility reference](https://scriptc.dev/compatibility)). One platform gap matters
  here: the Windows runtime pack has no ICU-backed `Intl`. This repo's only `Intl` use is
  browser-side weather code, which stays JavaScript, so the gap does not block the plan.

## Evidence

Coverage spikes were run locally (Windows x64, Node v26) with scriptc `0.5.2` installed via
`npx`. Two environment facts came out of the spike and shape Phase 0: the install script
must run for the native binary to appear (dependency build scripts are blocked by default
under pnpm;
this repo already allows one such script in `pnpm-workspace.yaml`), and `zig` is not
installed on this machine, so executable builds are blocked locally while coverage and
object emission are not.

| Entry | Result | Reading |
| --- | --- | --- |
| Browser entry (the `App.tsx` component at the `src/` root) | Not analyzable: 298 `SC0001` type errors | DOM library excluded by design; a direct compile is not a matter of fixing warnings |
| `scripts/compare-metrics.mjs` | 34 of 34 statements static, 31 in the dynamic tier, 2 type claims | Compiles as-is; untyped input JSON needs runtime narrowing to be trustworthy |
| `scripts/audit-agent-text.mjs` | 32 of 32 static, 20 dynamic tier, 5 copy-semantics divergence warnings | Compiles, but record-copy divergences (`SC6001`) in the imported inventory module need a behaviour check |
| `scripts/verify.mjs` | 40 of 41 static; one `SC2020` for a non-literal `shell` option to `spawnSync` | One-line fix: branch on platform so the shell option is a literal |
| `server.js` | Own code 13 of 13 static; `express` refused (`SC2013`, no own declarations), Node island suggested | The Express server does not compile to native code; a `node:http` rewrite is the native path |
| `src/lib/globeMath.ts` (reached code) | 6,494 of 6,494 static, `three` compiled statically, 4,373 dynamic tier, 993 type claims inside the compiled `three` JavaScript | Three.js CPU code compiles, but untyped package code dominates the dynamic tier and the claim count |
| `src/lib/dioramaPhysics.ts` (full module) | 232 of 232 static, no dynamic tier | Pure typed modules are the ideal scriptc input; a reached-only run reports zero statements, so libraries need a harness entry or a full-module report |

Two classification facts from reading the tree, not from coverage: the Three.js builders
under `src/three/builders/` create canvas textures through the DOM, so they are host-bound
as written even though three.js CPU geometry compiles; and `server/memory.js` (the memory
middleware) is not mounted by `server.js` and has no caller in `src/`, so it is dead code
for planning purposes until something mounts it again.

## Candidate classification

- **Adopt candidates:** the production static server rewritten on `node:http`, and the two
  small file-based tools measured above (`scripts/compare-metrics.mjs` and the logic of
  `scripts/verify.mjs`). Both are Node programs today, which is scriptc's primary target.
- **Spike only:** pure math modules in `src/lib/` (the physics solver is the cleanest
  measured example) compiled as a Wasm reactor with a batched buffer ABI — bodies or points
  in as bytes, results out as bytes, one synchronous call per batch. Per-value exports
  would be dominated by call overhead and are not worth attempting.
- **Reject:** compiling the PWA itself; the Puppeteer/Playwright QA scripts (they drive a
  real browser, which a compiled program cannot bundle); the Three.js builders as written
  (canvas textures are host work); and linking scriptc libraries into `apps/native/`
  (library mode excludes async work, iOS builds need a macOS host, and that app's
  instructions require device or simulator validation before any migration is called done).
- **Fallback, not a plan:** running a refusing package such as Express in an embedded Node
  island. It keeps a Node runtime inside the executable and its zero-Node footprint could
  not be verified from the primary sources; prefer replacing the twelve lines of Express
  surface the server actually uses.

## Phased plan

### Phase 0 — toolchain pin and coverage ledger (about half a day)

- Add scriptc as a pinned dev dependency at the current release and allow its install
  script in `pnpm-workspace.yaml`, following the existing allow-list entry. Pin ritual:
  the runtime pack version must equal `scriptc --version` on every target used later.
- Install `zig` where executable builds will run (this machine and the CI image) and
  record the requirement next to the other host requirements.
- Add a coverage step under a new `tools/scriptc/` directory that runs coverage with
  machine-readable diagnostics for each candidate entry and stores the reports. Libraries
  get a small harness entry that calls their exports, because reached-only coverage of a
  library with no caller reports nothing.
- Exit gate: the ledger reproduces the table above from a clean install, and the next ADR
  slot records adopt-or-not per candidate with the evidence linked.

### Phase 1 — native static server (1–2 days, gated on Phase 0)

- Write the server as a typed TypeScript entry on `node:http`: static files from `dist/`,
  the `.webmanifest` content type, SPA fallback to `index.html`, `PORT` from the
  environment. Resolve the assets directory relative to the executable (with an
  environment override); a compiled binary has no module-relative source path to lean on.
- Parity-test it against the current `server.js` behaviour: status codes, content types,
  fallback, and a production build served end to end (the existing offline QA flow through
  `pnpm qa:offline` is the model). Keep the Express entry as the fallback until parity
  passes in CI.
- Build Windows and Linux executables with the matching runtime packs; record size and
  startup time beside the Node baseline. The distribution unit is the executable **plus**
  the `dist/` directory — scriptc does not embed the web assets.
- Exit gate: byte-level parity on the tested surface and a cold-start win, or stop here
  and keep `pnpm start` only.

### Phase 2 — compiled tools (about a day, gated on Phase 1)

- Port the metrics comparison to a typed entry that narrows parsed JSON through `unknown`
  instead of trusting casts, so the type-claim warnings disappear. Fix the `verify.mjs`
  shell-option blocker the same way (literal branch per platform) if a compiled verifier
  is wanted at all; its value is distribution to machines without Node, which Phase 1's
  outcome should justify first.
- Golden-output tests: the compiled tools must produce identical output to the Node
  versions on the same fixture inputs, including exit codes.
- Exit gate: identical output on fixtures, and coverage reports with no divergences on
  the adopted entries (`--fail-on=blockers` clean).

### Phase 3 — Wasm reactor spike for pure math (timeboxed, gated on a measured JS cost)

- Precondition: profile first. Only if the physics step shows up in frame-time budgets
  (the comparison tooling in `scripts/benchmark-performance.mjs` is the measuring stick)
  does this phase start; JavaScript JIT code is already fast and the reactor ABI is not
  free.
- Build a harness entry exposing one batched step function over byte buffers, with a
  profile document declaring the exports. Library mode is always static-only tier, so the
  entry must be fully typed with no dynamic tier.
- Write the browser loader: WASI Preview 1 adapter for the browser (no shipped adapter
  exists upstream, so evaluating or vendoring one is part of the spike), `_initialize`
  plus the init export, buffer views recreated after every call that may grow memory, and
  instance discard on panic.
- Exit gate: a pre-agreed frame-time improvement at identical visuals, measured by the
  same benchmark scripts the PWA already uses. Miss the gate and the spike is deleted,
  keeping only the coverage ledger.

### Phase 4 — CI and release plumbing (only for what survived)

- CI gains a coverage gate for adopted entries only, plus executable builds on the Linux
  runner with `zig` and cross-compiled Windows artifacts. The Vite/PWA job, `pnpm verify`
  and the QA scripts are untouched.
- Release notes record compiler version, runtime pack version and artifact sizes; a
  compiler upgrade re-runs the Phase 0 ledger before anything ships.

## Risks, divergences and non-goals

- **Pre-1.0 churn:** the native-object ABI "can change in any release before 1.0", release
  assets are large, and the docs' example versions already lag the registry. Pin everything
  and treat upgrades as re-validation events.
- **Behavioural divergences are real and measured:** runtime type checks throw where Node
  would not, and record conversions can copy where Node shares identity (five `SC6001`
  sites appeared in one small inventory module). Adopted entries need golden tests, not
  just green coverage.
- **Package trust:** compiled-from-JavaScript packages carry hundreds of type claims
  (993 measured through `three`). Anything beyond the spike candidates inherits that audit
  surface.
- **Non-goals:** no change to how the PWA is built or served in its default path; no
  compiled QA browser scripts; no native-app library work; no promise that the Wasm spike
  survives its gate. This page mirrors the framing of the optional-host note in
  [THREERT.md](./THREERT.md): a progressive enhancement behind the existing behaviour, never
  a rewrite of it.

## Decisions needed before Phase 1

1. Is single-file distribution (an executable serving `dist/` with no Node and no
   `node_modules`) a real requirement — kiosk, classroom or offline installs — or is this
   exploratory? Phase 1 has no user-visible benefit inside the current deploy paths.
2. Which operating systems must the executable cover, given `zig` and runtime-pack pinning
   per target?
3. Is the Phase 3 spike wanted at all, and what frame-time improvement would justify the
   loader and adapter maintenance?

## Sources

- Repository and licence: [vercel-labs/scriptc](https://github.com/vercel-labs/scriptc)
- Documentation index: [scriptc.dev/docs](https://scriptc.dev/docs)
- Quickstart, platforms, limitations, dependencies, CLI, coverage and Wasm module pages
  under [scriptc.dev/docs](https://scriptc.dev/docs/platforms)
- Local coverage evidence: `scriptc coverage` runs recorded in the table above, gathered
  with version `0.5.2` on this machine
