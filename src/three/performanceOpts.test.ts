import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { LANDMARKS } from '../data/landmarks.ts';
import { PLACE_SLICE_SPECS, SLICE_HALF } from '../data/placeSliceSpecs.ts';
import { mergeByMaterial, mergeDescendantMeshesByMaterial } from './builders/geometryMerge.ts';
import {
  applyMicroDetail,
  microDetailEnabled,
  setMicroDetailEnabled,
  setMicroDetailQuality,
} from './detailPass.ts';
import { createLazyPlacesController } from './lazyControllers.ts';
import { SMAAEdgesShader } from 'three/examples/jsm/shaders/SMAAShader.js';
import {
  configureSmaaTargets,
  createMiniaturePass,
  injectDitherIntoSmaaPass,
  MiniatureBlurShader,
} from './postfx.ts';
import {
  bakeGroupSurfaces,
  setSurfaceBakeQuality,
  surfaceBakeRayCount,
} from './surfaceBakePass.ts';

test('detailPass uses tileable DataTexture LUT and switches quality uniform', () => {
  const prevEnabled = microDetailEnabled();
  try {
    setMicroDetailEnabled(true);
    setMicroDetailQuality(0);

    const stone = new THREE.MeshStandardMaterial({ color: '#b9a484', roughness: 0.85 });
    assert.equal(applyMicroDetail(stone), true);

    const shader = {
      uniforms: {} as Record<string, { value: unknown }>,
      vertexShader: '#include <common>\nvoid main() {\n#include <begin_vertex>\n}',
      fragmentShader: '#include <common>\nvoid main() {\n#include <normal_fragment_maps>\n}',
    };
    stone.onBeforeCompile(shader as never, {} as never);

    const tex = shader.uniforms.uDetailTex?.value as THREE.DataTexture | undefined;
    assert.ok(tex && tex.isDataTexture, 'expected procedural LUT DataTexture');
    assert.equal(tex.wrapS, THREE.RepeatWrapping);
    assert.equal(tex.wrapT, THREE.RepeatWrapping);
    assert.equal(shader.uniforms.uDetailQuality?.value, 1);

    setMicroDetailQuality(1);
    assert.equal(shader.uniforms.uDetailQuality?.value, 0.5);

    setMicroDetailQuality(2);
    assert.equal(shader.uniforms.uDetailQuality?.value, 0.2);

    assert.ok(shader.fragmentShader.includes('texture2D(uDetailTex, uv)'));
    assert.ok(shader.fragmentShader.includes('uDetailQuality'));
  } finally {
    setMicroDetailQuality(0);
    setMicroDetailEnabled(prevEnabled);
  }
});

test('SMAA packs only binary edge flags and keeps fractional weights in HDR', () => {
  const edges = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
  const weights = edges.clone();
  const blend = new THREE.ShaderMaterial();
  configureSmaaTargets({
    _edgesRT: edges,
    _weightsRT: weights,
    _materialEdges: SMAAEdgesShader,
    _materialBlend: blend,
  });
  assert.equal(edges.texture.format, THREE.RGFormat);
  assert.equal(edges.texture.type, THREE.UnsignedByteType);
  assert.equal(weights.texture.type, THREE.HalfFloatType);
  assert.equal(weights.texture.format, THREE.RGBAFormat);
  assert.equal(blend.depthWrite, false);
  assert.equal(blend.depthTest, false);
  blend.dispose();
  edges.dispose();
  weights.dispose();
});

test('injectDitherIntoSmaaPass fuses ordered dither idempotently and MiniaturePass supports inline fallback', () => {
  const blendMat = new THREE.ShaderMaterial({
    fragmentShader:
      'varying vec2 vUv;\nvoid main() {\n  gl_FragColor = SMAANeighborhoodBlendingPS( vUv, vOffset, tColor, tDiffuse );\n}',
  });

  assert.equal(injectDitherIntoSmaaPass({ _materialBlend: blendMat }), true);
  assert.ok(blendMat.fragmentShader.includes('/* citylit-dither */'));

  const once = blendMat.fragmentShader;
  assert.equal(injectDitherIntoSmaaPass({ _materialBlend: blendMat }), true);
  assert.equal(blendMat.fragmentShader, once);

  assert.equal(injectDitherIntoSmaaPass({}), false);

  const miniature = createMiniaturePass();
  assert.equal(miniature.material.depthWrite, false);
  assert.equal(miniature.material.depthTest, false);
  assert.equal(miniature.uniforms.uDither.value, 0);
  miniature.setInlineDither(true);
  assert.equal(miniature.uniforms.uDither.value, 1);
  miniature.setInlineDither(false);
  assert.equal(miniature.uniforms.uDither.value, 0);
  miniature.dispose();
});

test('setSurfaceBakeQuality lowers the proximity ray budget on lower tiers', () => {
  const before = surfaceBakeRayCount();
  try {
    setSurfaceBakeQuality(0);
    assert.equal(surfaceBakeRayCount(), 10);
    setSurfaceBakeQuality(1);
    assert.equal(surfaceBakeRayCount(), 8);
    setSurfaceBakeQuality(2);
    assert.equal(surfaceBakeRayCount(), 6);
    // Out-of-range tiers clamp instead of throwing or falling to zero rays.
    setSurfaceBakeQuality(9);
    assert.equal(surfaceBakeRayCount(), 6);
    setSurfaceBakeQuality(-4);
    assert.equal(surfaceBakeRayCount(), 10);
  } finally {
    setSurfaceBakeQuality(before === 10 ? 0 : before === 8 ? 1 : 2);
  }
});

test('createMiniaturePass keeps three from injecting a duplicate toneMappingExposure uniform', () => {
  const pass = createMiniaturePass();
  // toneMapped=true makes three inject tonemapping_pars_fragment (which declares
  // toneMappingExposure) into the screen variant only, so the pass either failed
  // with 'redefinition' or 'undeclared identifier'. The shader declares it itself.
  assert.equal(pass.material.toneMapped, false);
  const declarations =
    pass.material.fragmentShader.match(/uniform\s+float\s+toneMappingExposure\s*;/g) ?? [];
  assert.equal(declarations.length, 1, 'expected exactly one toneMappingExposure declaration');
  pass.dispose();
});

test('MiniatureBlurShader skips bokeh taps in sharp focal plane and uses precomputed offsets', () => {
  const frag = MiniatureBlurShader.fragmentShader;
  assert.ok(frag.includes('if (blurAmt < 0.015)'));
  assert.equal(/\bcos\s*\(|\bsin\s*\(|\bsqrt\s*\(/.test(frag), false);
});

test('bakeGroupSurfaces caches cavity field across sharedResource clones without mutating source geometry', () => {
  const sharedGeo = new THREE.BoxGeometry(1, 1.5, 1, 2, 2, 2);
  sharedGeo.userData.sharedResource = true;
  const mat = new THREE.MeshStandardMaterial({ color: '#9c8f7a', roughness: 0.82 });

  const group1 = new THREE.Group();
  const m1 = new THREE.Mesh(sharedGeo, mat);
  group1.add(m1);

  const group2 = new THREE.Group();
  const m2 = new THREE.Mesh(sharedGeo, mat);
  m2.position.set(3, 0, 0);
  group2.add(m2);

  const r1 = bakeGroupSurfaces(group1);
  const r2 = bakeGroupSurfaces(group2);

  assert.equal(r1.meshes, 1);
  assert.equal(r2.meshes, 1);
  assert.notEqual(m1.geometry, sharedGeo);
  assert.notEqual(m2.geometry, sharedGeo);
  assert.equal(sharedGeo.getAttribute('color'), undefined);

  const c1 = Array.from(m1.geometry.getAttribute('color').array as Float32Array);
  const c2 = Array.from(m2.geometry.getAttribute('color').array as Float32Array);
  assert.deepEqual(
    c1,
    c2,
    'identical isolated sharedResource clones receive identical baked vertex colors'
  );
});

test('PLACE_SLICE_SPECS and createLazyPlacesController expose metadata synchronously without scene bundle', () => {
  assert.equal(SLICE_HALF, 1.5);
  assert.equal(PLACE_SLICE_SPECS.length, 28);
  for (const spec of PLACE_SLICE_SPECS) {
    assert.ok(
      spec.landmarkIndex >= 0 && spec.landmarkIndex < LANDMARKS.length,
      `${spec.landmarkName} should map to a valid landmark`
    );
  }

  const dummyDom = {} as HTMLElement;
  const lazyPlaces = createLazyPlacesController(dummyDom, 16 / 9, false);
  assert.equal(lazyPlaces.sliceCount, 28);
  assert.equal(lazyPlaces.getCachedSliceCount(), 0);

  // Immediately queryable selection before dynamic placesScene module finishes loading
  const first = lazyPlaces.getSelectedInfo();
  assert.equal(first.sliceIndex, 0);
  assert.equal(first.landmarkIndex, PLACE_SLICE_SPECS[0].landmarkIndex);

  const next = lazyPlaces.stepSlice(1, 'All');
  assert.equal(next.sliceIndex, 1);
  assert.equal(next.landmarkIndex, PLACE_SLICE_SPECS[1].landmarkIndex);
  assert.equal(lazyPlaces.getSelectedInfo().sliceIndex, 1);

  lazyPlaces.dispose();
});

test('geometryMerge preserves indexed buffers, promotes Uint32 over 65535 verts, and handles mixed inputs', () => {
  const mat = new THREE.MeshStandardMaterial({ color: '#cccccc', roughness: 0.8 });

  // 1. All-indexed bucket stays indexed (Uint16)
  const g1 = new THREE.Group();
  const a = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat);
  const b = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat);
  b.position.set(2, 0, 0);
  g1.add(a, b);
  mergeByMaterial(g1);
  assert.equal(g1.children.length, 1);
  const m1 = (g1.children[0] as THREE.Mesh).geometry;
  assert.ok(m1.index, 'all-indexed mergeByMaterial should preserve index buffer');
  assert.ok(m1.index.array instanceof Uint16Array, 'small indexed merge should stay Uint16');
  assert.equal(m1.attributes.position.count, 48);

  // 2. Descendant merge also preserves indexed buffer
  const root = new THREE.Group();
  const subA = new THREE.Group();
  subA.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat));
  const subB = new THREE.Group();
  const meshB = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat);
  meshB.position.set(0, 2, 0);
  subB.add(meshB);
  root.add(subA, subB);
  mergeDescendantMeshesByMaterial(root);
  const mergedDesc = root.children.find((c) => c instanceof THREE.Mesh) as THREE.Mesh;
  assert.ok(mergedDesc.geometry.index, 'mergeDescendantMeshesByMaterial should stay indexed');

  // 3. Mixed indexed + non-indexed falls back cleanly to non-indexed
  const gMix = new THREE.Group();
  gMix.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat));
  gMix.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1).toNonIndexed(), mat));
  mergeByMaterial(gMix);
  assert.equal(gMix.children.length, 1);
  const mMix = (gMix.children[0] as THREE.Mesh).geometry;
  assert.equal(mMix.index, null);
  assert.equal(mMix.attributes.position.count, 72);

  // 4. All-indexed exceeding 65535 verts promotes index buffer to Uint32Array
  const big1 = new THREE.SphereGeometry(1, 200, 180);
  const big2 = new THREE.SphereGeometry(1, 200, 180);
  assert.ok(big1.attributes.position.count + big2.attributes.position.count > 65535);
  const gBig = new THREE.Group();
  gBig.add(new THREE.Mesh(big1, mat), new THREE.Mesh(big2, mat));
  mergeByMaterial(gBig);
  assert.equal(gBig.children.length, 1);
  const mBig = (gBig.children[0] as THREE.Mesh).geometry;
  assert.ok(mBig.index?.array instanceof Uint32Array, 'large indexed merge must promote to Uint32');

  big1.dispose();
  big2.dispose();
  mat.dispose();
});
