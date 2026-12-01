# High-impact Three.js landmark quality improvements

**Goal:** improve landmark readability and authored finish without losing the low-poly/isometric miniature style or exceeding the current performance envelope. Recommendations below combine a scoped read of the existing builder/renderer code with first-party Three.js references.

## Existing foundations

- Landmark-specific procedural builders live in [`landmarksA.ts`](../src/three/builders/landmarksA.ts) and [`landmarksB.ts`](../src/three/builders/landmarksB.ts); reusable facade and diorama details live in [`dioramaKit.ts`](../src/three/builders/dioramaKit.ts).
- [`primitives.ts`](../src/three/builders/primitives.ts) already provides cached rounded boxes/material presets, bump/normal/roughness surface details, per-material mesh merging, and instanced helpers. `CB()` scales rounded-box segments with part size; `mergeByMaterial()` batches compatible meshes.
- The facade kit includes recessed windows, cornices, door surrounds, and shopfronts, explicitly designed to reuse cached resources and merge geometry.
- [`lightingRig.ts`](../src/three/lightingRig.ts) already uses a tuned directional shadow light with a fitted orthographic frustum, plus non-shadow-casting fill/rim/bounce lighting. Its 4096² map is already high resolution; more resolution is unlikely to be the best first quality investment.
- [`landmarkGeometryAudit.ts`](../src/three/landmarkGeometryAudit.ts) can catch malformed geometry and enforce triangle budgets, including instance counts. [`benchmark-performance.mjs`](../scripts/benchmark-performance.mjs) measures repeatable idle render cost and landmark-switch/build latency across desktop/mobile profiles and renderers.

## Prioritized recommendations

### 1. Spend geometry on the identity-bearing silhouette (highest impact)

Review landmarks at the app's actual isometric camera and smallest display size. Identify the one or two features that make each site recognizable, then improve their outline, proportions, and large-scale depth before adding small props or surface noise. Prefer a few purposeful, angular planes and profile changes over uniform subdivision; retain controlled facets and the handcrafted diorama scale.

For shapes that do not read well as boxes, construct a small number of custom profiles (for example, a gable, arch, parapet, or distinctive roof edge) with [`Shape`](https://threejs.org/docs/pages/Shape.html), [`ShapeGeometry`](https://threejs.org/docs/pages/ShapeGeometry.html), or [`ExtrudeGeometry`](https://threejs.org/docs/pages/ExtrudeGeometry.html). Keep curve/bevel segments low and tied to projected size. For warped terrain/landmark forms, edit shared buffer attributes deliberately and ensure normals/bounds are recomputed when deformation requires it ([`BufferGeometry`](https://threejs.org/docs/pages/BufferGeometry.html)). This is an incremental extension of the repo's existing per-site geometry work, not a move to dense scanned meshes.

### 2. Add crisp, place-specific architectural cues using the existing facade kit

Use a small, consistent vocabulary—recessed openings, lintels/sills, cornice or string courses, door surrounds, roof edges, and one signature sign/ornament—where those cues distinguish the real structure. The existing `facadeWindow()`, `corniceBand()`, and `doorSurround()` helpers already encapsulate this approach and batch their pieces by material. Favor shadowed recesses, color blocks, and silhouette-changing trim over many thin floating lines, tiny greebles, or decals that disappear at isometric scale.

### 3. Tune material hierarchy and texture scale, not raw shader complexity

Keep a compact authored palette with clear value separation among the focal landmark, ground/plinth, vegetation, and water. Assign surface character intentionally (rough stone/plaster, subdued metal/glass, localized wetness); use normal/bump/roughness variation only where it survives the target view and doesn't obscure the faceted forms. The project already has cached material presets and `surfaceDetail()` maps, so first tune their strength/scale per material and reuse shared resources rather than generating bespoke maps/materials for each part.

Three.js [`MeshStandardMaterial`](https://threejs.org/docs/pages/MeshStandardMaterial.html) is a metallic-roughness PBR material and notes its higher cost than simpler materials; [`MeshPhysicalMaterial`](https://threejs.org/docs/pages/MeshPhysicalMaterial.html) documents additional per-pixel cost for enabled features such as clearcoat. Treat clearcoat/reflection as a selective wet/glass/accent treatment, not a global upgrade, and check surfaces under both representative daylight and night lighting so authored color isn't compensating for one mood only.

### 4. Preserve deliberate shadows; spend shadow budget on coverage and shape

The project already has one shadow-casting directional key and a tight, bounds-fitted frustum. Preserve that approach. Prioritize shadow coverage and bias/artifact checks around the newly added signature detail; keep fill lights shadowless. Three.js explains that shadow maps render the scene from each shadow-casting light's point of view, and that map size trades quality for computation. For this miniature, compare a slightly improved silhouette/detail pass before increasing the existing 4096 map. Inspect the shadow camera coverage and bias if contact detail is missing or self-shadowing appears ([Three.js Shadows manual](https://threejs.org/manual/pages/shadows.html), [`LightShadow`](https://threejs.org/docs/pages/LightShadow.html), [`DirectionalLight`](https://threejs.org/docs/pages/DirectionalLight.html)).

### 5. Batch repeated detail, but keep unique hero pieces editable

For repeated windows, roof units, fence posts, rocks, or vegetation, prefer shared geometry/material and `InstancedMesh` when transforms vary; the Three.js docs specifically describe it as a way to reduce draw calls for copies of the same geometry/material ([`InstancedMesh`](https://threejs.org/docs/pages/InstancedMesh.html)). For static compatible pieces, merge by material using the existing helper and Three.js [`mergeGeometries`](https://threejs.org/docs/pages/module-BufferGeometryUtils.html). Do not merge away uniquely animated, interactive, or independently transformed hero pieces. These techniques trade object/draw-call overhead against flexibility, so target measured hotspots rather than batching everything preemptively ([Optimize Lots of Objects](https://threejs.org/manual/pages/optimize-lots-of-objects.html)).

### 6. Make each visual pass measurable

Choose a small representative set spanning architecture, natural terrain, and dense props. For each candidate change, compare fixed-camera screenshots at representative day/night states and run the existing geometry audit and desktop/mobile performance benchmark. Track triangle counts (including instances), render cost, and cold landmark mount/build latency. Accept added complexity only when the visual gain is legible at actual display size and the benchmark remains within the product's target envelope. The existing benchmark is comparative—not device certification—so keep machine, browser, renderer, viewport, and quality settings identical between runs.

## Suggested implementation order

1. Pick three varied landmarks and do a thumbnail/isometric silhouette review; select one identity-bearing weakness per model.
2. Refine those large forms and one or two architectural cues with existing geometry/facade helpers; avoid broad detail proliferation.
3. Check palette, material roughness/detail scale, and shadow contact in fixed day/night views.
4. Run geometry audit and before/after desktop + mobile performance benchmarks; only batch or reduce geometry where those measurements identify a cost.
5. Expand the proven pattern to other landmarks, maintaining per-landmark identity rather than applying a uniform extra-detail pass.

## First-party Three.js references

- [`BufferGeometry`](https://threejs.org/docs/pages/BufferGeometry.html)
- [`Shape`](https://threejs.org/docs/pages/Shape.html), [`ShapeGeometry`](https://threejs.org/docs/pages/ShapeGeometry.html), [`ExtrudeGeometry`](https://threejs.org/docs/pages/ExtrudeGeometry.html)
- [`MeshStandardMaterial`](https://threejs.org/docs/pages/MeshStandardMaterial.html), [`MeshPhysicalMaterial`](https://threejs.org/docs/pages/MeshPhysicalMaterial.html)
- [`InstancedMesh`](https://threejs.org/docs/pages/InstancedMesh.html), [`BufferGeometryUtils`](https://threejs.org/docs/pages/module-BufferGeometryUtils.html), [Optimize Lots of Objects](https://threejs.org/manual/pages/optimize-lots-of-objects.html)
- [Shadows manual](https://threejs.org/manual/pages/shadows.html), [`LightShadow`](https://threejs.org/docs/pages/LightShadow.html), [`DirectionalLight`](https://threejs.org/docs/pages/DirectionalLight.html)
