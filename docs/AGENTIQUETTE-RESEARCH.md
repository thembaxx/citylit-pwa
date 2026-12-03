# Agenti-quette → citylit-pwa: research notes & proposals

Source: https://www.agentiquette.dev/ (Caleb Wu). Read: *The fundamentals*, *Moving beyond
prompting*, *Collaboration frameworks*, *Animating with AI*, *Designing with AI*, *Ethos*.

## What the guide actually teaches

The guide is not a prompt cookbook. Its thesis is that steering an agent is mostly about the
**context you build around it**, and the **harness** you run it in:

1. **Model → agent layers.** A *model* is a snapshot of an LLM; an *agent* is one copy of that
   model with its own context window. Nothing about a new chat carries over unless it is written
   down.
2. **Context is a budget.** Six inputs fill it: system instructions, the prompt, MCP servers,
   memory, skills, and the conversation itself. **Skills and MCP load on demand** — that is the
   whole point: keep the standing instructions small so the window does not rot.
3. **Context rot and sprints.** As the window fills, quality degrades (missed details, wrong
   files, more hallucination). The fix is not “a better prompt”, it is *smaller units of work*:
   sprint-sized sessions, compact deliberately, and start fresh rather than pushing a stale window.
4. **Delegation levels.** Conductor (1:1) → orchestrator (parallel subagents on disjoint work) →
   council (several independent attempts so the outcomes diverge instead of converging). Use more
   agents only when the work truly splits.
5. **Design/animation with agents.** Prototype in code, keep a screenshot/verification harness,
   prefer structured MCP data (e.g. Figma frames) over screenshots, and check agent output by
   *looking at the result*, not by trusting the diff.

## What that means for this app

citylit-pwa is an 82k-line (214 TS/TSX files) React + Three.js atlas with a long memory of decisions: SAST time,
seeded creature/habitat data, `LazyMotion strict`, deterministic terrain, and a 308-test suite.
That is exactly the kind of codebase where an agent fails not from lack of intelligence but from
**missing context** and **components too large to hold in one window**.

### Applied now (low risk, high leverage)

* **`AGENTS.md` got a project contract** (system-instructions layer): map, commands, verification
  loop, environment traps, conventions, and a size budget. This is the “rulebook read each
  session” the guide describes — and it now encodes the traps we actually hit (`npx` broken,
  CRLF formatter, `m.` under `LazyMotion strict`).
* **Verification loop documented** (`tsc` → `oxlint` → `npm test` → `oxfmt` → react-doctor scan)
  so an agent can prove a change instead of asserting it.

### Proposed next (ordered by payoff)

1. **Split the remaining 7 oversized components.** They are the remaining react-doctor advisories and,
   practically, the files an agent cannot read without burning most of a window.
   Target: <300 lines per component (App.tsx is 2.4k, LandmarkCard 1.3k). `InfoDrawer` and `SettingsModal` are already
   split (149-line shell + `InfoDrawerHeader` / `InfoDrawerBody` / `InfoPane` / `HistoryPane`;
   88-line `SettingsModal` + `SettingsPanel` / `AtmosphereSection` / `AudioSection`).
   Suggested seams: `LandmarkCard` → `LandmarkCompactCard` + `LandmarkDetailBody`;
   `App` → `useAtlasSettings`, `useItinerary`, `HeaderBar`, `SceneHud`;
   `Compass` → `CompassDial` (SVG art) + `CompassReadout`.
2. **Turn the recurring jobs into skills** (`/add-landmark`, `/qa-capture`, `/motion-pass`).
   Keep `AGENTS.md` small and let these load on demand — the guide's “skills, not a bigger rulebook”.
3. **Ratchet the QA scripts.** `scripts/run-qa-capture.mjs`, `smoke-browser.mjs` and
   `compare-renderers.mjs` already screenshot the app; add a check that fails when the
   react-doctor warning count or any component's line count regresses. Context-independent proof.
4. **Sprint-sized plans.** Write each refactor as a single `plans/<topic>.md` with its own
   acceptance check (see existing `plans/`), so work can be handed to a fresh agent without
   re-reading the whole repo.
5. **Council for atmosphere variants.** The guide's council pattern fits the art-direction work:
   ask for 3 independent palette/scenery directions grounded in the *real* constraints (SAST
   light, biome colours from `src/lib/biomePalette.ts`) instead of one convergent attempt.
6. **Memory as ADRs.** Keep a short `docs/adr/` for decisions that future sessions keep
   relitigating: `pinDropMode` persistence (stored value wins over viewport), `domMax` vs
   `domAnimation`, GLSL `smoothstep` edge ordering.
7. **Product idea — a “field guide” first-run.** The *Ethos* chapter argues that illustrated,
   non-intimidating explanations lower the barrier to starting. The atlas has the material for a
   3–4 card, illustrated onboarding (“drag to orbit”, “tap a plinth”, “scrub the sky”) that maps
   directly onto the gestures users must learn before the 3D scene pays off.

## Not worth copying

* Heavy MCP/IDE wiring for its own sake — the repo has no Figma source of truth; the
  screenshot harness already covers verification.
* Multi-agent orchestration on files that overlap. The guide is explicit that two cooks stirring
  the same pot is slower.
