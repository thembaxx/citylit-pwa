# ADR 0005: Warm shader programs off the frame before drawing

Status: accepted

## Context

Profiling the production preview on an Intel Iris Xe iGPU (`ANGLE` / D3D11)
showed most main-thread time inside
`getProgramParameter(ACTIVE_UNIFORMS)` during `WebGLProgram.getUniforms()` on
first draw. Each unlinked program blocks for about a second, so a landmark
or shared scene object could freeze the first frame for many seconds. The
Rust/Wasm compute kernels from ADR 0003 and ADR 0004 cover pure math only; they
do not touch driver shader linking, so they are not the bottleneck.

Several things made this worse: warm-up compiled screen-space programs while
the composer draws into a linear HalfFloat target, hero frames rendered before
the shared scene was warm, cutaway added `clippingPlanes` after warm-up, and
the boot batch included hidden weather, night and atmosphere effects that are
not drawn yet. Rendering the procedural sky environment also linked the PMREM
helper programs one at a time in the constructor.

## Decision

Keep the Three.js app in TypeScript and treat shader linking as the
performance boundary:

- Compile and poll `program.isReady()` asynchronously while the hero target is
  the composer read buffer, then build uniform caches in small slices.
- Warm the active landmark and shared scene roots in one parallel batch, and
  use lightweight proxy objects so boot compiles only scene objects that are
  visible now. Hidden scene effects warm after the first frame, one proxy per
  timer slice.
- Pre-create the PMREM helper materials and link the sky dome and PMREM
  programs together before building the daylight environment map.
- Attach the cutaway clip plane before warm-up, including for prewarmed
  groups, so clipped variants compile once.
- Gate hero frames until the active landmark and shared scene programs are
  ready; boot waits behind the splash instead of freezing the first frame.
- Skip programs whose GL handle was released during warm-up, allow transition
  prewarm for the pending landmark, start optional landmark prewarm after the
  splash fades, and run thumbnail generation only during a long idle period
  with sliced bakes and shader-gated draws.

## Consequences

On the test machine the worst frame stall dropped from about 12.8 s to 33 ms
and idle frames run at 60 fps. The boot program count dropped from 62 to 52,
the engine became ready in about 3.1-3.4 s instead of 4.8-5.5 s, and boot to
interactive dropped from about 14.5-14.9 s to about 12.2 s on this Intel iGPU.
Hidden scene programs are added later in the background. PMREM uniform
reflection and the remaining hero programs still cost real link time. New
shader variants still cost link time on slow drivers. A Rust or Go rewrite
would not change that cost, so further work should reduce unique program
variants or shader size rather than move JavaScript work.
