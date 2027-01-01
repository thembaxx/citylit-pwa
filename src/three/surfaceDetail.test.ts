import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import * as THREE from 'three';
import { applyMicroDetail, microDetailEnabled, setMicroDetailEnabled } from './detailPass.ts';
import { bakeGroupSurfaces } from './surfaceBakePass.ts';

test('applyMicroDetail fixes triplanar Z sampling, instanced normal matrix order, and records WebGPU metadata', () => {
  const prevEnabled = microDetailEnabled();
  try {
    setMicroDetailEnabled(true);
    const stone = new THREE.MeshStandardMaterial({ color: '#b9a484', roughness: 0.85 });
    assert.equal(
      applyMicroDetail(stone, { scale: 4.2, albedo: 0.3, roughness: 0.4, bump: 0.15 }),
      true
    );
    assert.deepEqual(stone.userData.microDetailOptions, {
      scale: 4.2,
      albedo: 0.3,
      roughness: 0.4,
      bump: 0.15,
    });

    const shader = {
      uniforms: {} as Record<string, { value: number }>,
      vertexShader: '#include <common>\nvoid main() {\n#include <begin_vertex>\n}',
      fragmentShader: '#include <common>\nvoid main() {\n#include <normal_fragment_maps>\n}',
    };
    stone.onBeforeCompile(shader as never, {} as never);
    assert.ok(shader.fragmentShader.includes('dFbm(p.xyz) * w.z'));
    assert.equal(shader.fragmentShader.includes('dFbm(p.xyx)'), false);
    assert.ok(shader.vertexShader.includes('mat3(modelMatrix) * mat3(instanceMatrix)'));
    assert.ok(shader.fragmentShader.includes('cross(dpdy, wN)'));
    assert.equal(shader.fragmentShader.includes('normalize(cross(dpdx, dpdy))'), false);
    assert.ok(shader.fragmentShader.includes('dPomRaymarch'));
    assert.ok(shader.fragmentShader.includes('pomRefl = reflect(-wView, pomWorldN)'));
    assert.ok(shader.fragmentShader.includes('pomOcc'));

    // When disabled (WebGPU path), metadata is still recorded without GLSL onBeforeCompile.
    setMicroDetailEnabled(false);
    const gpuStone = new THREE.MeshStandardMaterial({ color: '#c4b89c', roughness: 0.8 });
    assert.equal(applyMicroDetail(gpuStone, { scale: 2.5 }), false);
    assert.deepEqual(gpuStone.userData.microDetailOptions, {
      scale: 2.5,
      albedo: 0.34,
      roughness: 0.5,
      bump: 0.16,
    });

    // Shiny chrome and transparent materials remain unpatched.
    const chrome = new THREE.MeshStandardMaterial({ metalness: 0.9, roughness: 0.15 });
    const glass = new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.5 });
    assert.equal(applyMicroDetail(chrome), false);
    assert.equal(applyMicroDetail(glass), false);
    assert.equal(chrome.userData.microDetailOptions, undefined);
    assert.equal(glass.userData.microDetailOptions, undefined);
  } finally {
    setMicroDetailEnabled(prevEnabled);
  }
});

test('bakeGroupSurfaces bakes proximity AO into InstancedMesh instanceColor and is idempotent', () => {
  const root = new THREE.Group();
  const stone = new THREE.MeshStandardMaterial({ color: '#b8aa90', roughness: 0.88 });

  // Ground floor + low enclosed overhang box over (-2, 1.2, 0)
  const floor = new THREE.Mesh(new THREE.BoxGeometry(10, 0.2, 10), stone);
  floor.position.set(0, -0.1, 0);
  const overhang = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.3, 2.2), stone);
  overhang.position.set(-2, 1.2, 0);
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.4, 0.3), stone);
  backWall.position.set(-2, 0.65, -0.95);
  root.add(floor, overhang, backWall);

  // Two instanced pillars: index 0 tucked under overhang, index 1 out in open courtyard
  const pillarGeo = new THREE.CylinderGeometry(0.15, 0.15, 0.9, 8);
  const pillars = new THREE.InstancedMesh(pillarGeo, stone, 2);
  pillars.setMatrixAt(0, new THREE.Matrix4().makeTranslation(-2, 0.45, -0.45));
  pillars.setMatrixAt(1, new THREE.Matrix4().makeTranslation(3.2, 0.45, 3.2));
  pillars.setColorAt(0, new THREE.Color(1, 0.8, 0.6));
  pillars.setColorAt(1, new THREE.Color(1, 0.8, 0.6));
  root.add(pillars);

  const report1 = bakeGroupSurfaces(root);
  assert.ok(report1.meshes >= 4);
  assert.equal(
    pillars.geometry,
    pillarGeo,
    'shared geometry must not be cloned on instanced meshes'
  );
  assert.equal(pillars.userData.instanceAoBaked, true);
  assert.ok(pillars.instanceColor);

  const arr = pillars.instanceColor.array as Float32Array;
  const occludedR = arr[0];
  const openR = arr[3];
  assert.ok(occludedR < openR, `expected occluded pillar (${occludedR}) < open (${openR})`);
  // Existing warm tint ratio (1 : 0.8 : 0.6) stays preserved after AO scaling
  assert.ok(Math.abs(arr[1] / arr[0] - 0.8) < 1e-4);

  // Re-running bake must not double-darken the instanced pillars
  const snapshot = Array.from(arr);
  bakeGroupSurfaces(root);
  assert.deepEqual(Array.from(pillars.instanceColor.array as Float32Array), snapshot);
});

test('strata, water, sky, botanical, cascade, and window shaders wire PBR normals and reflections', () => {
  const placesShadersSrc = readFileSync(new URL('./placesShaders.ts', import.meta.url), 'utf8');
  assert.ok(
    placesShadersSrc.includes("replace('#include <normal_fragment_maps>', STRATA_NORMAL_FRAGMENT)")
  );
  assert.ok(
    placesShadersSrc.includes(
      "replace('#include <roughnessmap_fragment>', STRATA_ROUGHNESS_FRAGMENT)"
    )
  );
  assert.ok(placesShadersSrc.includes('uWaterY = env.waterLevel'));
  assert.ok(placesShadersSrc.includes("Object.hasOwn(mat, 'onBeforeCompile')"));

  const strataSrc = readFileSync(new URL('./shaders/strata.glsl.ts', import.meta.url), 'utf8');
  assert.ok(strataSrc.includes('plStrataRelief'));
  assert.ok(strataSrc.includes('plTopRelief'));
  assert.ok(strataSrc.includes('plCliffRelief'));
  assert.ok(strataSrc.includes('plShoreWetness'));
  assert.ok(strataSrc.includes('STRATA_NORMAL_FRAGMENT'));
  assert.ok(strataSrc.includes('mineralRough'));
  assert.ok(strataSrc.includes('#include <normal_fragment_maps>'));
  assert.ok(strataSrc.includes('#include <roughnessmap_fragment>'));
  assert.ok(strataSrc.includes('strataRefl = reflect(-wV, pertWorldN)'));
  assert.ok(strataSrc.includes('topRefl = reflect(-wV, pertTopN)'));
  assert.ok(strataSrc.includes('tvH'));

  const waterSrc = readFileSync(new URL('./shaders/water.glsl.ts', import.meta.url), 'utf8');
  assert.ok(waterSrc.includes('fresnelSchlick'));
  assert.ok(waterSrc.includes('reflect(-V, N)'));
  assert.ok(waterSrc.includes('sssForward'));
  assert.ok(waterSrc.includes('wallSpec'));
  assert.ok(waterSrc.includes('vWorldNorm'));

  const shadersSrc = readFileSync(new URL('./shaders.ts', import.meta.url), 'utf8');
  assert.ok(shadersSrc.includes('reflect(-wV,wWaterN)'));
  assert.ok(shadersSrc.includes('wReflCloud'));
  assert.ok(shadersSrc.includes('wSss'));
  assert.ok(shadersSrc.includes('leafPerturb'));
  assert.ok(shadersSrc.includes('skyPaneRefl'));
  assert.ok(shadersSrc.includes('nonPerturbedNormal'));
  assert.ok(shadersSrc.includes('roughnessFactor=mix(roughnessFactor,0.035'));

  const engineSrc = readFileSync(new URL('./CitylitEngine.ts', import.meta.url), 'utf8');
  assert.ok(engineSrc.includes('skyFbm'));
  assert.ok(engineSrc.includes('groundSunBias'));

  const webgpuSrc = readFileSync(new URL('./renderer/webgpuCompat.ts', import.meta.url), 'utf8');
  assert.ok(webgpuSrc.includes('skyClouds'));
  assert.ok(webgpuSrc.includes('horBelt'));
  assert.ok(webgpuSrc.includes('tryHeroClouds'));

  const plinthSrc = readFileSync(new URL('./builders/plinthKit.ts', import.meta.url), 'utf8');
  assert.ok(plinthSrc.includes('heroStrataRelief'));
  assert.ok(plinthSrc.includes('reflect(-V, N)'));
  assert.ok(plinthSrc.includes('heroRefl = reflect(-wV, pertWorldN)'));

  const cloudSrc = readFileSync(new URL('./shaders/cloud.glsl.ts', import.meta.url), 'utf8');
  assert.ok(cloudSrc.includes('silverLining'));

  const postfxSrc = readFileSync(new URL('./postfx.ts', import.meta.url), 'utf8');
  assert.ok(postfxSrc.includes('rayJitter'));
});
