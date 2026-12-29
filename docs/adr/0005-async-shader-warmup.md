# ADR 0005: Warm shader programs off the frame before drawing

Status: accepted

## Context

Profiling the production preview on an Intel Iris Xe iGPU (`ANGLE` / D3D11)
showed most main-thread time inside
`getProgramParameter(ACTIVE_UNIFORMS)` during `WebGLProgram.getUniforms()` on
first draw. Each unlinked program blocks for about a second, so a landmark
or shared scene object could freeze the first frame for many seconds. The
Rust/Blood Wasm kernels from ADR 0003 and ADR 0004 cover pure math only; they
do not touch driver shader linking, so they are not the bottleneck.

Three program-cache mismatches made this worse: warm-up compiled screen-space
programs while the composer draws into a linear HalfFloat target, hero frames
rendered before the shared scene was warm, and cutaway added `clippingPlanes`
after warm-up, forcing every clipped material to compile again on first draw.
Background thumbnail fills also rendered every landmark on the main thread
shortly after boot.

## Decision

Keep the Three.js app in TypeScript and treat shader linking as the
performance boundary:

- Compile and poll `program.isReady()` asynchronously while the hero target is
  the composer read buffer, then build uniform caches in small slices.
- Attach the cutaway clip plane before warm-up, including for prewarmed
  groups, so clipped variants compile once.
- Gate hero frames until the active landmark and shared scene programs are
  ready; boot waits behind the splash instead of freezing the first frame.
- Skip programs whose GL handle was released during warm-up, and include only
  each warm-up's own targets so stale entries cannot stall later warms.
- Allow transition prewarm for the pending landmark, and run thumbnail
  generation only during a long idle period with sliced bakes and shader-gated
  draws.

## Consequences

On the test machine the worst frame stall dropped from about 12.8 s to 33 ms
and idle frames run at 60 fps. Boot time to interactive is about 15 s on this
iGPU because the required programs still link during startup; switches that
hit cached or already-warmed programs complete quickly. New shader variants
still cost real link time on slow drivers. A Rust, Go or Wasm rewrite would
not change that cost, so further work should reduce unique program variants
or shader size rather than move JavaScript work.
