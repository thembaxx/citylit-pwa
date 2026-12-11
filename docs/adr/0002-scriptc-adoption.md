# ADR 0002: scriptc for the server, tools, and a physics spike

Status: accepted

## Context

scriptc 0.5.2 compiles TypeScript and JavaScript to native executables and
WebAssembly reactors; it is experimental and pre-1.0. `docs/SCRIPTC_PLAN.md`
records the local investigation. Three measured facts drove this decision:
the browser entry is not analyzable (298 `SC0001` errors; the DOM library is
excluded by design), the Express server entry is refused (`SC2013`, no own
declarations), and pure typed modules plus the small Node scripts compile
fully statically. A single-file executable that serves `dist/` without Node
is useful for kiosk and classroom installs; a faster browser is not
something scriptc can offer this repository.

## Decision

Adopt scriptc for three Node programs, gated by the coverage ledger in
`tools/scriptc/`: a `node:http` production server (parity-tested against the
Express surface), a typed port of the metrics comparison tool (golden-tested
for identical output), and the verify script after inlining its spawn
options as literals. The Node entries stay canonical and remain the fallback.
Pin the compiler and every runtime pack to `0.5.2`, install `zig` in CI, and
treat upgrades as re-validation. Build the physics Wasm reactor spike and
benchmark it, but do not integrate it into the app: solver-only it reached
a median 0.73× the JS time at 300 bodies across repeated runs (one
anomalous run slower), with bit-identical output, yet parity at
realistic counts near 60 bodies, and the app re-probes ground height after
collision resolution in a way a frozen per-step support array cannot
reproduce faithfully.

## Consequences

Distribution gains a Node-free unit — the executable plus the `dist/`
directory — at the cost of a second server implementation held honest by
parity tests and a second metrics tool held by golden tests. The server
buffers files instead of streaming them because scriptc cannot pipe into a
`ServerResponse` and the Windows runtime pack fails to link its fs-stream
object. Pre-1.0 churn is contained by the pin and the ledger; revisit this
record when scriptc reaches 1.0 or when body counts grow enough to reopen
the physics spike, whose loader and benchmark remain under
`tools/scriptc/wasm/`.
