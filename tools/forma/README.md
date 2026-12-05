# Forma — hero-asset compiler

Pure-Rust/WASM headless modeller (https://github.com/wrong-nebula/forma). Replaces the
`bpy` path in `tools/blender/` for anything that does not need Blender's sculpt tools.

## Why it is here

- ~80 ms from script to watertight GLB (the bpy gemsbok took seconds and needed a 950 MB install).
- Strict manifold verification per part: `WT=ok NM=0 B=0` in the eval report means watertight,
  non-manifold-free, boundary-free. That is exactly the failure mode behind "roads that end in the air".
- Real booleans, bevels and shells. The procedural builders fake window reveals and
  chamfers with stacked boxes; `cut()` and `bevel()` do the real thing in one pass.
- Exports glTF 2.0 with PBR materials and UVs, which is what `src/three/heroAssets.ts` loads.

## Commands

```bash
npm run assets:gemsbok      # tools/forma/gemsbok.forma -> tools/forma/gemsbok.{glb,png}
npx -y forma-3d spec        # ~355-token language reference
npx -y forma-3d eval --strict --out out.glb script.forma
```

The 4-view PNG is written next to the GLB and is the fast review loop: no browser, no GPU.

## What it is good for

Architectural and prop geometry where correctness is mechanical: arches cut through a wall,
chamfered coping stones, louvred shutters, water tanks, road furniture. These are the shapes
where hand-written BufferGeometry looks amateur because it cannot cleanly subtract.

## What it is not good for (measured, not guessed)

Organic creatures. `gemsbok.forma` builds a clean, welded, watertight antelope in 88 ms, but
the silhouette is still a lofted barrel on four tapered tubes. It is not better than the
hand-tuned procedural quadruped that already ships, so it is deliberately **not** wired into
`HERO_ASSETS` (`src/three/heroAssets.ts`). The rule there stands: an asset ships only when it
beats the procedural build.

## Gotchas

- `loft()` sections need at least three 2D points; use a small ring, not a single point, for a cap.
- Parts must **overlap** their neighbour, otherwise `add()` leaves several shells in one mesh.
- Rendered PNGs are cached by path in some viewers; write a new filename per iteration.
