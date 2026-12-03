## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

When the user types `/graphify`, use the installed graphify skill or instructions before doing anything else.

Rules:
- When graphify-out/graph.json exists, run `graphify query "<question>"` before your first grep, search or source-file read for a codebase question, and put this rule in every subagent prompt that explores code. Read raw files only for lines the graph or an earlier read already located. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. When the answer is under a Markdown heading, `graphify section "<heading>"` prints that section's text, so the .md need not be opened. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- Dirty graphify-out/ files are expected after hooks or incremental updates; dirty graph files are not a reason to skip graphify. Only skip graphify if the task is about stale or incorrect graph output, or the user explicitly says not to use it.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost).
- A committed graphify-out/graph.json is rewritten whole on every build, so a large diff to it in a pull request is expected. Do not flag it as churn or suggest skipping the graph rebuild or its hooks.

---

# citylit-pwa — agent contract

Interactive 3D atlas of South African landmarks (React 19 + Vite + Tailwind 4 PWA). 214 TS/TSX
files, ~82k lines. `src/three/` is the engine, `src/components/` the HUD, `src/lib/` pure logic
with node tests next to each module.

Keep this file short. Task-specific procedures belong in a skill or a `plans/` doc, not here.

## Commands

```sh
node node_modules/typescript/bin/tsc --noEmit      # typecheck
node_modules/.bin/oxlint.cmd                        # lint
npm test                                            # node --test, 308 tests
node_modules/.bin/oxfmt.cmd src                     # format (src only)
```

React Doctor (use `node`, never `npx` — the local npx shim exits 1 with no output):

```sh
node "C:\Users\PC\AppData\Local\npm-cache\_npx\81e833f6d16d6127\node_modules\react-doctor\bin\react-doctor.js" \
  --json --json-out .rd-full.json --no-supply-chain -y <path>
```

## Verification loop

1. `tsc --noEmit`
2. `oxlint`
3. `npm test`
4. react-doctor single-file scan for every touched file; full `.` scan before finishing
5. `oxfmt src`

Report the real exit codes and output. Do not claim a check passed without running it.

## Conventions

- Motion: `import { m, AnimatePresence } from 'motion/react'`. Never `motion.*` — `LazyMotion`
  runs in strict mode and throws at runtime. `domMax` is required (`layout`, `layoutId`, `drag`).
- `AnimatePresence` must outlive its conditional child: keep the boundary mounted and put the
  condition inside it.
- No `setState` synchronously inside `useEffect`. Hydrate storage on mount, persist from the
  event handler that changed the value, and model auto-dismissing banners as `{ id, text }`
  objects so a repeat of the same message re-arms its timer through one dependency.
- Anything derivable during render is derived during render — not mirrored into state via effects.
- Use real `<button>` elements; `div role="button"` trips the a11y rules and needs full keyboard
  emulation that the shared primitives in `src/components/ui/` already provide.
- Size budget: a component stays under 300 lines and under cyclomatic/cognitive complexity 16
  (the react-doctor thresholds). Extract presentational subcomponents into the same folder.

## Environment traps

- `npx` is broken on this machine (an extensionless `npx` in `C:\Program Files\nodejs` shadows
  `npx.cmd`). Invoke binaries as `node <path>` or `node_modules/.bin/*.cmd`.
- The file-edit tool is unreliable on these large files (`old_string` misses, Win32 EIO). Read,
  splice in memory, write, then typecheck.

## Memory

- Decisions that must not be relitigated go in `docs/adr/` as one short file each (see
  `docs/AGENTIQUETTE-RESEARCH.md` for why this matters).
- Research in `docs/`, multi-step refactors in `plans/`, QA captures via `npm run qa:shots`.