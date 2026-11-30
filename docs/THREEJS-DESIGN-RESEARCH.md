# Three.js website research — 3D model presentation and motion

**Audience:** model / 3D presentation design
**Scope:** official Three.js website, examples, manual, API docs, and editor. This is a design research note, not a technical audit of this repository.
**Source policy:** observations below are from official Three.js pages; recommendations are my design interpretation of those observations. Each observation and recommendation is sourced inline.

## Executive takeaways

1. **Design for a readable silhouette first, then surface detail.** Three.js examples span simple primitives through complete, named glTF assets and material test scenes. Build model quality in readable layers rather than adding fine details before the overall form reads. [Examples catalog](https://threejs.org/examples/), [GLTFLoader example](https://threejs.org/examples/webgl_loader_gltf.html)
2. **Treat the model as a small presentation, not an isolated mesh.** The GLTFLoader example identifies an HDRI environment; the Three.js manual presents roughness and metalness as key physically based material parameters and explains how they affect appearance. Give the model a deliberate lighting/environment setup and material hierarchy. [GLTFLoader example](https://threejs.org/examples/webgl_loader_gltf.html), [Materials manual](https://threejs.org/manual/#materials)
3. **Use motion to demonstrate form and tell state changes.** The official animation example exposes skeletal visibility, pause/step, walk/idle/run crossfades, blend weights, and time scale rather than relying on one uncontrolled loop. [Skeletal animation blending example](https://threejs.org/examples/webgl_animation_skinning_blending.html)
4. **Make model interaction legible and forgiving.** Three.js documents raycast picking, emissive selection feedback, and touch input. Pair selection with a clear response and a way to recover/reset the camera or state. [Picking manual](https://threejs.org/manual/#picking)
5. **Keep discovery shallow even when the library is deep.** The home page directs visitors to examples, documentation, and the TSL guide; examples and docs each have their own searchable side navigation. Preserve that split between browseable visual inspiration and reference lookup. [Home](https://threejs.org/), [Examples](https://threejs.org/examples/), [Docs](https://threejs.org/docs/), [Manual](https://threejs.org/manual/)

## What I observed on the official site

### 1. Visual design and navigation

- The home page uses a persistent left rail with the Three.js wordmark/version and grouped destinations for Learn, Tools, Community, Code, Resources, and Merch. The main area is a dense mosaic of linked project thumbnails, and a “submit project” action sits over the gallery. [Home](https://threejs.org/)
- The Learn group links directly to examples, documentation, and the TSL guide. The examples and docs pages retain the Three.js identity but add a section label and a left-side search/navigation area. [Home](https://threejs.org/), [Examples](https://threejs.org/examples/), [Docs](https://threejs.org/docs/)
- The examples index uses a searchable, vertically scrolling, thumbnail-led list. Its labels group technical topics such as animation/keyframes, skinning/blending, camera, geometry, materials, and loaders; a scene area prompts visitors to select an example before one is active. [Examples](https://threejs.org/examples/)
- The API reference has a search field and a long category-based index (including Animation, Cameras, Geometries, Materials, and Loaders); it is optimized for reference lookup rather than visual browsing. The manual is a separate destination with its own search and sections such as Getting Started, Next Steps, Fundamentals, Optimization, Solutions, WebGPU, and WebXR. [Docs](https://threejs.org/docs/), [Manual](https://threejs.org/manual/)
- The editor is a different, tool-oriented layout: a large central viewport, scene/project/settings tabs, a hierarchy panel, camera and render-mode selectors (realistic, solid, normals, wireframe), transform tools, visible object/vertex/triangle/render-time counters, and an animation time-scale control. [Editor](https://threejs.org/editor/)

### 2. 3D model presentation and examples

- The GLTFLoader example is a dedicated live viewer. Its page label credits the “Royal Esplanade” HDRI environment, and its model selector includes individual assets such as Avocado, Duck, DamagedHelmet, FlightHelmet, Fox, Lantern, and ToyCar alongside material-test grids, animated examples, and larger scenes such as Sponza and VirtualCity. [GLTFLoader example](https://threejs.org/examples/webgl_loader_gltf.html)
- The examples catalog offers both outcome-like asset examples (for example, animation / skinning / blending) and narrowly technical demonstrations (for example, geometry, clipping, and texture). The same interface therefore supports both visual browsing and feature exploration. [Examples](https://threejs.org/examples/)
- The manual recommends glTF/GLB where possible because the format targets runtime delivery and supports meshes, materials, textures, skins, skeletons, morph targets, animations, lights, and cameras. It also suggests troubleshooting scale and lighting when a loaded asset appears missing or wrong. [Loading 3D Models](https://threejs.org/manual/#loading-3d-models)
- The Materials manual distinguishes basic, Lambert, Phong, Standard, and Physical materials, explains roughness and metalness, and notes the tradeoff between richer appearance and GPU cost. It describes `MeshPhysicalMaterial` clearcoat as an added gloss layer. [Materials](https://threejs.org/manual/#materials)

### 3. Motion and interaction

- The Animation System manual lists animated properties including bones, morph targets, material values, visibility, and transforms. It describes fades, crossfades, warping, independently controlled weights/time scales, and synchronization. [Animation System](https://threejs.org/manual/#animation-system)
- The skeletal animation example exposes separate controls for showing the model and skeleton; activating/deactivating all clips; pause/continue and single-step; walk/idle/run crossfades; default/custom transition duration; blend weights; and general speed. [Skeletal animation blending example](https://threejs.org/examples/webgl_animation_skinning_blending.html)
- The Picking manual defines picking as identifying an object clicked or touched. Its example uses a raycaster and changes the selected object’s emissive color; it also discusses touch input and the cost of checking many triangles, motivating bounding-volume checks. [Picking](https://threejs.org/manual/#picking)
- The Post Processing manual describes a render-to-target pipeline followed by ordered effect passes. It names depth of field, bloom, film grain, and anti-aliasing as possible effects and says the output pass handles sRGB conversion and tone mapping. [How to use Post Processing](https://threejs.org/manual/#how-to-use-post-processing)

### 4. Documentation and maker workflow

- The Manual and API docs are distinct but cross-linked from their headers; the manual groups articles by learning progression and the API reference groups class-level reference by namespace/category. [Manual](https://threejs.org/manual/), [Docs](https://threejs.org/docs/)
- The Manual’s model-loading guide recommends validating an asset in another viewer and checking console/network errors, scale, lighting, and texture paths when an asset is distorted, miscolored, dark, or missing. [Loading 3D Models](https://threejs.org/manual/#loading-3d-models)
- The editor gives users inspectable render modes and basic scene metrics, while the manual separately documents materials, cameras, lights, shadows, post-processing, picking, and optimization. [Editor](https://threejs.org/editor/), [Manual](https://threejs.org/manual/)

## Prioritized recommendations for improving 3D models and their presentation

These are design recommendations inferred from the cited Three.js practices; they are not claims that Three.js prescribes this art direction.

### P0 — Make the model read immediately

**Recommendation:** Establish a three-tier detail hierarchy: (1) a distinctive outer silhouette and large massing; (2) a few high-contrast signature features; (3) restrained close-up details. Review each asset at its smallest intended presentation size and temporarily hide tier 3. If tier 1 and 2 do not identify the subject, refine proportions and feature placement before adding more geometry. The examples catalog’s thumbnail-led index and its range from simple assets to full scenes make compact visual recognition especially relevant. [Examples](https://threejs.org/examples/), [GLTFLoader example](https://threejs.org/examples/webgl_loader_gltf.html)

**Model review check:** a small thumbnail, a neutral silhouette render, and a three-quarter view should each preserve the subject’s identity. Treat this as an art-direction test, not a Three.js API requirement.

### P0 — Create a consistent “hero” presentation setup

**Recommendation:** Give each featured model a stable default three-quarter camera, comfortable breathing room, and a predictable framing/reset action. Use a considered environment and a soft key/fill/rim-light balance so that shape and surface response are visible without making the environment compete with the subject. The official model viewer identifies an HDRI environment, and the materials guide emphasizes that PBR appearance depends on roughness/metalness rather than color alone. [GLTFLoader example](https://threejs.org/examples/webgl_loader_gltf.html), [Materials](https://threejs.org/manual/#materials), [Cameras](https://threejs.org/manual/#cameras), [Lights](https://threejs.org/manual/#lights)

**Practical:** validate the exact same model under one neutral “readability” setup and one authored “mood” setup. Keep the neutral setup available as a diagnostic; avoid using dramatic lighting to conceal weak shape design.

### P0 — Improve material separation, not just material richness

**Recommendation:** Audit material families at a glance: matte/rough versus polished, dielectric versus metallic, opaque versus translucent, emissive versus reflective. Reserve high-gloss/clearcoat and bright emissive accents for intentional focal points. Use a neutral material-preview state to catch surfaces that collapse into one value or read as plastic. The manual explicitly distinguishes roughness from metalness, explains clearcoat, and notes that more sophisticated materials cost more GPU time. [Materials](https://threejs.org/manual/#materials)

### P1 — Let the camera reveal form before adding more geometry

**Recommendation:** Use a subtle, user-interruptible idle camera drift or slow orbit only when it exposes depth or a hidden side of the model. Keep the hero orientation stable enough for comparison, and let direct drag/orbit take precedence immediately. Provide a reset-to-hero-view action after exploration. The official examples catalog separates camera and interaction examples, and the editor provides a camera control, supporting camera choice as a first-class part of 3D inspection. [Examples](https://threejs.org/examples/), [Editor](https://threejs.org/editor/), [Cameras](https://threejs.org/manual/#cameras)

### P1 — Motion should communicate model state

**Recommendation:** Prefer a few meaningful, authored motions (a small mechanical cycle, environmental movement, or a character action) over constant motion on every part. For state transitions, crossfade between clips and tune transition duration and blend weights; let users pause or slow playback when motion is part of the inspection task. The Animation System supports clip fading/crossfading and adjustable weights/time scale, and the skeletal blending example makes those controls explicit. [Animation System](https://threejs.org/manual/#animation-system), [Skeletal animation blending example](https://threejs.org/examples/webgl_animation_skinning_blending.html)

**Motion quality bar:** movement should reinforce material, scale, weight, or function; stop or settle naturally when the user takes control; and remain understandable with reduced motion or a paused state. The cited Three.js pages establish animation capabilities, while these interaction rules are design guidance.

### P1 — Make selection and close inspection feel intentional

**Recommendation:** Let users tap/click a meaningful model feature, provide a restrained highlight (emissive tint, outline, or localized label), and reveal a short annotation without losing the full model context. On touch, make targets generous and keep camera drag distinct from feature selection. The Picking manual demonstrates raycast selection, emissive feedback, and touch input; it also warns about the cost of naive triangle-by-triangle checks in larger scenes. [Picking](https://threejs.org/manual/#picking)

### P2 — Use post-processing selectively

**Recommendation:** Treat depth of field, bloom, grain, and antialiasing as optional finishing tools. Keep silhouettes and identifying details in focus; do not let blur or bloom hide geometry or flatten material differences. Provide a clean diagnostic view if a stylized grade makes the model hard to judge. The manual describes these effects as ordered post-processing passes, not as required treatment. [How to use Post Processing](https://threejs.org/manual/#how-to-use-post-processing)

### P2 — Make quality scalable and inspectable

**Recommendation:** Define a preferred “hero” quality and a lower-cost fallback. Use the simplest material and geometry that preserve the intended read on each device; add expensive surface features only where they are visible and valuable. When a model is difficult to diagnose, inspect solid/normals/wireframe modes and use geometry/render metrics before revising the art. The material guide explicitly describes a speed-versus-realism range, while the editor surfaces render modes and scene counts. [Materials](https://threejs.org/manual/#materials), [Editor](https://threejs.org/editor/), [Optimization topics](https://threejs.org/manual/#optimization)

### P2 — Keep the documentation and inspiration paths distinct

**Recommendation:** Present visual examples as browseable cards grouped by outcome (“characters,” “architecture,” “materials,” “motion,” “interaction”), then link each card to focused API/manual guidance. Keep a search-first reference route for technical detail. Three.js itself separates a thumbnail-heavy examples catalog from category-based docs/manual navigation, which is a strong pattern for supporting both discovery and implementation. [Examples](https://threejs.org/examples/), [Docs](https://threejs.org/docs/), [Manual](https://threejs.org/manual/)

## Suggested first-pass design review

For each model, capture the same compact review set:

1. **Hero frame:** default camera, readable silhouette, authored lighting/environment.
2. **Neutral frame:** simple lighting and restrained material response for diagnosing form.
3. **Material check:** a small set of representative surfaces under the same light.
4. **Motion check:** still/idle plus one meaningful action or state transition, with pause and speed control where relevant.
5. **Interaction check:** one clear selection target, visible feedback, and a reliable return to the hero view.

This checklist combines the official site’s model-viewer approach with its documented material, animation, picking, and post-processing systems. [GLTFLoader example](https://threejs.org/examples/webgl_loader_gltf.html), [Materials](https://threejs.org/manual/#materials), [Animation System](https://threejs.org/manual/#animation-system), [Picking](https://threejs.org/manual/#picking), [Post Processing](https://threejs.org/manual/#how-to-use-post-processing)

## Applying this to CityLit’s existing dioramas

These are project-specific interpretations after comparing the Three.js references with CityLit’s existing model and lighting structure; they are not observations about Three.js itself.

- **Protect the miniature identity; refine signature shapes first.** CityLit’s landmark builders are intentionally procedural dioramas, not interchangeable product assets. Chapman’s Peak already has a custom warped cliff with geological color bands, road/parapet, and rockfall fencing; Augrabies has a canyon slot, river, foam, and plume. Those signature forms are more valuable than adding another layer of small props. Review their silhouettes from the real isometric camera and at contact-sheet scale; prioritize any detail that strengthens the defining profile or place identity. See [`landmarksB.ts`](../src/three/builders/landmarksB.ts).
- **Test materials under CityLit’s actual lighting moods before changing albedo.** The scene has authored shadow, rim, biome bounce, and time-of-day lighting in [`lightingRig.ts`](../src/three/lightingRig.ts). A surface that looks too pale or too dark in one capture may be a lighting/context issue, not a model-color issue. A temporary neutral inspection preset should complement—not replace—the authored day/night presentation, and material edits should be checked against both.
- **Make motion composition-aware.** Existing landmark detail already includes localized animation (e.g. Augrabies water and spray). Preserve those place-specific cues, but check whether particles, water, lights, and any camera transition compete for attention at once. For each diorama, name the primary ambient movement and reduce secondary motion when the landmark is first revealed or when the user is inspecting it. Coordinate this with the active scene-transition behavior in [`CitylitEngine.ts`](../src/three/CitylitEngine.ts), while retaining reduced-motion support.
- **Use focused diagnostic modes for internal review, not more consumer controls.** The Three.js editor’s solid/normals/wireframe modes are a useful QA precedent. For CityLit, an internal or development-only way to inspect a landmark’s flat silhouette, normals, and material response can catch weak forms and color/lighting interactions without exposing technical toggles in the main experience. Validate those checks in the real diorama camera and the smallest supported viewport.

A sensible first comparison set would be one geological landmark (Augrabies), one road/architecture hybrid (Chapman’s Peak), and one dense built environment. Improve one readable issue per model before considering broader material or animation changes.

## Official pages reviewed

- [Three.js home](https://threejs.org/)
- [Examples index](https://threejs.org/examples/)
- [GLTFLoader example](https://threejs.org/examples/webgl_loader_gltf.html)
- [Skeletal animation blending example](https://threejs.org/examples/webgl_animation_skinning_blending.html)
- [Three.js editor](https://threejs.org/editor/)
- [API docs](https://threejs.org/docs/)
- [Manual](https://threejs.org/manual/)
- [Loading 3D Models](https://threejs.org/manual/#loading-3d-models)
- [Animation System](https://threejs.org/manual/#animation-system)
- [Materials](https://threejs.org/manual/#materials)
- [Picking](https://threejs.org/manual/#picking)
- [How to use Post Processing](https://threejs.org/manual/#how-to-use-post-processing)
- [Cameras](https://threejs.org/manual/#cameras)
- [Lights](https://threejs.org/manual/#lights)
- [Optimization topics](https://threejs.org/manual/#optimization)
