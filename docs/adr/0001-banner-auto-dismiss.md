# ADR 0001 — transient banners are id-carrying objects

Status: accepted (2026-12)

## Context

Five HUD banners (toast, fact, note callout, stamp, cinematic key) auto-dismiss on a timer.
The first implementation stored `text` plus a separate `seq` counter and listed both in the
effect's dependency array. React Doctor flagged all five as `exhaustive-effect-dependencies`
(extra dependency) and oxlint flagged the variants that cleared state synchronously inside the
effect (`set-state-in-effect`).

## Decision

Each banner is a single state object `{ id, text }` (or `{ id, value }`). Every setter bumps
`id`, so a repeat of identical text still produces a new object identity. The dismissal effect
depends only on the object (`useEffect(..., [toast])`) and calls the setter from inside
`setTimeout`, never synchronously.

## Consequences

- One dependency per effect; no lint escapes and no stale-closure holes.
- Repeating a message re-arms its timer, which the old `seq` counter existed to guarantee.
- Persistence moved into the event handlers that change `itinerary` / `savedPlaces`; the effects
  that wrote storage on every render are gone.
