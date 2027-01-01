import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { applyMicroDetail, microDetailEnabled, setMicroDetailEnabled } from '../detailPass.ts';
import { createWebGPUCompat } from './webgpuCompat.ts';

test('live adaptation skips hidden groups but prepares LOD switches and newly visible branches', async () => {
  const compat = createWebGPUCompat(await import('three/webgpu'), await import('three/tsl'));
  const mesh = () => {
    const mat = new THREE.MeshStandardMaterial();
    applyMicroDetail(mat);
    return new THREE.Mesh(new THREE.BoxGeometry(), mat);
  };
  const hidden = mesh(),
    level = mesh(),
    warm = mesh();
  const originals = [hidden.material, level.material, warm.material];
  const group = new THREE.Group().add(hidden);
  const lod = new THREE.LOD().addLevel(mesh(), 0).addLevel(level, 10);
  group.visible = level.visible = warm.visible = false;
  const scene = new THREE.Scene().add(group, lod, warm);
  compat.adaptScene(scene, true);
  assert.equal(hidden.material, originals[0]);
  assert.notEqual(level.material, originals[1]);
  group.visible = true;
  compat.adaptScene(scene, true);
  assert.notEqual(hidden.material, originals[0]);
  assert.equal(warm.material, originals[2]);
  compat.adaptScene(scene);
  assert.notEqual(warm.material, originals[2]);
  compat.dispose();
});

test('createWebGPUCompat converts micro-detail MeshStandardMaterials to TSL node materials', async () => {
  const [webgpu, tsl] = await Promise.all([import('three/webgpu'), import('three/tsl')]);
  const prev = microDetailEnabled();
  setMicroDetailEnabled(false);

  try {
    const compat = createWebGPUCompat(webgpu, tsl);

    const sandstone = new THREE.MeshStandardMaterial({
      color: '#c2a780',
      roughness: 0.84,
      metalness: 0.04,
      vertexColors: true,
    });
    applyMicroDetail(sandstone, { scale: 3.1, albedo: 0.35, roughness: 0.45, bump: 0.14 });

    const chrome = new THREE.MeshStandardMaterial({
      color: '#cfd4d8',
      roughness: 0.12,
      metalness: 0.92,
    });
    applyMicroDetail(chrome);

    const glass = new THREE.MeshStandardMaterial({
      color: '#345566',
      transparent: true,
      opacity: 0.45,
    });
    applyMicroDetail(glass);

    const wall = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), sandstone);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(1, 0.1, 0.1), chrome);
    const pane = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 0.05), glass);
    const root = new THREE.Group();
    root.add(wall, rail, pane);

    compat.adaptScene(root);

    assert.notEqual(wall.material, sandstone);
    assert.equal(wall.material instanceof webgpu.MeshStandardNodeMaterial, true);
    const nodeMat = wall.material as unknown as InstanceType<
      typeof webgpu.MeshStandardNodeMaterial
    >;
    assert.ok(nodeMat.colorNode);
    assert.ok(nodeMat.roughnessNode);
    assert.ok(nodeMat.normalNode);
    assert.equal(nodeMat.vertexColors, true);
    assert.equal(nodeMat.color.getHexString(), sandstone.color.getHexString());

    // Glossy metal and transparent surfaces are left untouched.
    assert.equal(rail.material, chrome);
    assert.equal(pane.material, glass);

    compat.dispose();
  } finally {
    setMicroDetailEnabled(prev);
  }
});

test('createWebGPUCompat converts siteAtmosphere, wildlife points, and sliceMist shaders to TSL node materials', async () => {
  const [webgpu, tsl] = await Promise.all([import('three/webgpu'), import('three/tsl')]);
  const octaves: unknown[] = [];
  const compat = createWebGPUCompat(webgpu, {
    ...tsl,
    mx_fractal_noise_float: (...args: Parameters<typeof tsl.mx_fractal_noise_float>) => {
      octaves.push(args[1]);
      return tsl.mx_fractal_noise_float(...args);
    },
  });

  const atmoMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0.25 },
      uDensity: { value: 1 },
      uWind: { value: 1 },
      uColor: { value: new THREE.Color('#dce8f6') },
      uSeed: { value: 1.1 },
      uMode: { value: 0 },
    },
  });
  atmoMat.userData.citylitCompat = 'siteAtmosphere';
  const atmoMesh = new THREE.Mesh(new THREE.CylinderGeometry(5, 5, 2, 8, 1, true), atmoMat);

  const wildlifeMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0.65 },
      uMode: { value: 1 },
      uNight: { value: 0 },
      uWind: { value: 1 },
      uPointScale: { value: 180 },
    },
  });
  wildlifeMat.userData.citylitCompat = 'atmosphereWildlife';
  const wildlifeGeo = new THREE.BufferGeometry()
    .setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3))
    .setAttribute(
      'aSeed',
      new THREE.BufferAttribute(new Float32Array([0, 1, 0.5, 0.2, 1, 2, 0.6, 0.4]), 4)
    );
  const wildlifePoints = new THREE.Points(wildlifeGeo, wildlifeMat);

  const mistMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uWind: { value: 0.7 },
      uSun: { value: 1 },
      uLit: { value: 0 },
      uTint: { value: new THREE.Color('#eef6fc') },
      uOpacity: { value: 0.45 },
      uVolSunDir: { value: new THREE.Vector3(0.4, 0.8, 0.4).normalize() },
      uVolSunColor: { value: new THREE.Color('#fff2d6') },
    },
  });
  mistMat.userData.citylitCompat = 'sliceMist';
  const mistMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mistMat);

  const root = new THREE.Group();
  compat.adaptScene(atmoMesh);
  assert.deepEqual(octaves, [3]);
  root.add(atmoMesh, wildlifePoints, mistMesh);

  compat.adaptScene(root);

  assert.equal(atmoMesh.material instanceof webgpu.MeshBasicNodeMaterial, true);
  assert.ok(
    (atmoMesh.material as unknown as InstanceType<typeof webgpu.MeshBasicNodeMaterial>).opacityNode
  );

  assert.equal(wildlifePoints.material instanceof webgpu.PointsNodeMaterial, true);
  const ptsMat = wildlifePoints.material as unknown as InstanceType<
    typeof webgpu.PointsNodeMaterial
  >;
  assert.ok(ptsMat.positionNode);
  assert.ok(ptsMat.opacityNode);

  assert.equal(mistMesh.material instanceof webgpu.MeshBasicNodeMaterial, true);
  const mistNode = mistMesh.material as unknown as InstanceType<
    typeof webgpu.MeshBasicNodeMaterial
  >;
  assert.ok(mistNode.colorNode);
  assert.ok(mistNode.opacityNode);

  atmoMat.uniforms.uOpacity.value = 0.6;
  compat.syncUniforms();
  compat.dispose();
});

test('createWebGPUCompat converts moonDisc and lunar-radiance tidal water materials', async () => {
  const [webgpu, tsl] = await Promise.all([import('three/webgpu'), import('three/tsl')]);
  const compat = createWebGPUCompat(webgpu, tsl);

  const moonMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uColor: { value: new THREE.Color('#eef4ff') },
      uEclipseColor: { value: new THREE.Color('#b84b36') },
      uOpacity: { value: 0.9 },
      uPhase: { value: 0.5 },
      uRadiance: { value: 1.0 },
      uEclipse: { value: 0 },
    },
  });
  moonMat.userData.citylitCompat = 'moonDisc';
  const moonMesh = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), moonMat);

  const waterMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uShallow: { value: new THREE.Color('#4aa8b8') },
      uDeep: { value: new THREE.Color('#133a52') },
      uTime: { value: 0 },
      uSun: { value: 0.05 },
      uTide: { value: 0.03 },
      uMoonRad: { value: 0.95 },
    },
  });
  const waterMesh = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), waterMat);

  const root = new THREE.Group();
  root.add(moonMesh, waterMesh);
  compat.adaptScene(root);

  assert.equal(moonMesh.material instanceof webgpu.MeshBasicNodeMaterial, true);
  assert.equal(waterMesh.material instanceof webgpu.MeshBasicNodeMaterial, true);
  const waterNode = waterMesh.material as unknown as InstanceType<
    typeof webgpu.MeshBasicNodeMaterial
  >;
  assert.ok(waterNode.positionNode);
  assert.ok(waterNode.colorNode);

  compat.syncUniforms();
  compat.dispose();
});

test('createWebGPUCompat converts coastalBreaker and coastalSpray shaders to TSL node materials', async () => {
  const [webgpu, tsl] = await Promise.all([import('three/webgpu'), import('three/tsl')]);
  const compat = createWebGPUCompat(webgpu, tsl);

  const breakerGeo = new THREE.BufferGeometry()
    .setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3))
    .setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 0.5, 1]), 2))
    .setAttribute('aShoreDir', new THREE.BufferAttribute(new Float32Array([1, 0, 1, 0, 1, 0]), 2))
    .setAttribute(
      'aBreakerSeed',
      new THREE.BufferAttribute(new Float32Array([0.2, 0, 0.8, 0.2, 0, 0.8, 0.2, 0, 0.8]), 3)
    );
  const breakerMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uTide: { value: 0.02 },
      uTideNorm: { value: 0.8 },
      uTidalRange: { value: 1.15 },
      uWind: { value: 1.4 },
      uSun: { value: 1 },
      uHor: { value: 0.1 },
      uMoonRad: { value: 0.85 },
      uRain: { value: 0 },
      uOpacity: { value: 1 },
    },
  });
  breakerMat.userData.citylitCompat = 'coastalBreaker';
  const breakerMesh = new THREE.Mesh(breakerGeo, breakerMat);

  const sprayGeo = new THREE.BufferGeometry()
    .setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3))
    .setAttribute(
      'aSprayData',
      new THREE.BufferAttribute(new Float32Array([0.1, 0.4, 0.7, 0.6, 0.5, 0.5, 0.9, 0.8]), 4)
    )
    .setAttribute('aShoreDir', new THREE.BufferAttribute(new Float32Array([1, 0, 0, 1]), 2));
  const sprayMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uTide: { value: 0.02 },
      uTideNorm: { value: 0.8 },
      uTidalRange: { value: 1.15 },
      uWind: { value: 1.4 },
      uWindDir: { value: new THREE.Vector2(0.8, 0.6) },
      uSun: { value: 1 },
      uHor: { value: 0.1 },
      uMoonRad: { value: 0.85 },
      uOpacity: { value: 1 },
      uPointScale: { value: 190 },
    },
  });
  sprayMat.userData.citylitCompat = 'coastalSpray';
  const sprayPoints = new THREE.Points(sprayGeo, sprayMat);

  const root = new THREE.Group();
  root.add(breakerMesh, sprayPoints);
  compat.adaptScene(root);

  assert.equal(breakerMesh.material instanceof webgpu.MeshBasicNodeMaterial, true);
  const breakerNode = breakerMesh.material as unknown as InstanceType<
    typeof webgpu.MeshBasicNodeMaterial
  >;
  assert.ok(breakerNode.positionNode);
  assert.ok(breakerNode.colorNode);
  assert.ok(breakerNode.opacityNode);

  assert.equal(sprayPoints.material instanceof webgpu.PointsNodeMaterial, true);
  const sprayNode = sprayPoints.material as unknown as InstanceType<
    typeof webgpu.PointsNodeMaterial
  >;
  assert.ok(sprayNode.positionNode);
  assert.ok(sprayNode.colorNode);
  assert.ok(sprayNode.opacityNode);
  assert.ok(sprayNode.sizeNode);

  breakerMat.uniforms.uTideNorm.value = 0.95;
  (sprayMat.uniforms.uWindDir.value as THREE.Vector2).set(-0.6, 0.8);
  compat.syncUniforms();
  compat.dispose();
});

test('createWebGPUCompat converts volumetricBeam, vesselWake, seabedCaustics, globeClouds, and globeOcean shaders', async () => {
  const [webgpu, tsl] = await Promise.all([import('three/webgpu'), import('three/tsl')]);
  const compat = createWebGPUCompat(webgpu, tsl);

  const beamMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color('#fff4b8') },
      uOpacity: { value: 0.25 },
      uSoftBottom: { value: 0.2 },
      uSoftTop: { value: 0.16 },
      uDust: { value: 0.24 },
    },
  });
  beamMat.userData.citylitCompat = 'volumetricBeam';
  const beamMesh = new THREE.Mesh(new THREE.ConeGeometry(0.4, 3, 12, 1, true), beamMat);

  const wakeMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color('#e4f7ff') },
      uOpacity: { value: 0.55 },
    },
  });
  wakeMat.userData.citylitCompat = 'vesselWake';
  const wakeMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.6), wakeMat);

  const causticMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color('#8be8ee') },
      uOpacity: { value: 0.22 },
    },
  });
  causticMat.userData.citylitCompat = 'seabedCaustics';
  const causticMesh = new THREE.Mesh(new THREE.CircleGeometry(1.5, 24), causticMat);

  const globeCloudMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uNight: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0.5, 0.7, 0.4).normalize() },
      uTint: { value: new THREE.Color('#eef5fc') },
    },
  });
  globeCloudMat.userData.citylitCompat = 'globeClouds';
  const globeCloudMesh = new THREE.Mesh(new THREE.SphereGeometry(5, 16, 12), globeCloudMat);

  const oceanMat = new THREE.ShaderMaterial({
    uniforms: {
      uNight: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0.5, 0.7, 0.4).normalize() },
      uShelfCenter: { value: new THREE.Vector3(-0.3, -0.55, 0.78).normalize() },
    },
  });
  oceanMat.userData.citylitCompat = 'globeOcean';
  const oceanMesh = new THREE.Mesh(new THREE.SphereGeometry(5, 16, 12), oceanMat);

  const root = new THREE.Group();
  root.add(beamMesh, wakeMesh, causticMesh, globeCloudMesh, oceanMesh);
  compat.adaptScene(root);

  for (const mesh of [beamMesh, wakeMesh, causticMesh, globeCloudMesh, oceanMesh]) {
    assert.equal(mesh.material instanceof webgpu.MeshBasicNodeMaterial, true);
    const nodeMat = mesh.material as unknown as InstanceType<typeof webgpu.MeshBasicNodeMaterial>;
    assert.ok(nodeMat.colorNode);
  }

  beamMat.uniforms.uOpacity.value = 0.35;
  wakeMat.uniforms.uTime.value = 3.2;
  causticMat.uniforms.uTime.value = 2.1;
  globeCloudMat.uniforms.uTime.value = 5.4;
  compat.syncUniforms();
  compat.dispose();
});

test('createWebGPUCompat converts dissolveDust, placesWeatherParticles, weatherSnow, and attaches organic dissolve nodes', async () => {
  const [webgpu, tsl] = await Promise.all([import('three/webgpu'), import('three/tsl')]);
  const compat = createWebGPUCompat(webgpu, tsl);

  const dy = { value: 2.5 };
  const dissolveCol = { value: new THREE.Color('#ffd98a') };
  compat.setDissolveSource(dy, dissolveCol);

  const pbrMat = new THREE.MeshStandardMaterial({
    color: '#8899aa',
    roughness: 0.72,
    metalness: 0.1,
  });
  const pbrMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), pbrMat);

  const dustMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0.8 },
      uCutY: { value: 2.5 },
      uDir: { value: -1 },
      uSpread: { value: 1 },
      uColor: { value: new THREE.Color('#e9eef5') },
      uAccent: { value: new THREE.Color('#ffd98a') },
      uPointScale: { value: 180 },
    },
  });
  dustMat.userData.citylitCompat = 'dissolveDust';
  const dustGeo = new THREE.BufferGeometry()
    .setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3))
    .setAttribute(
      'aSeed',
      new THREE.BufferAttribute(new Float32Array([0.1, 0.2, 0.3, 0.4, 0.5, 0.6]), 3)
    );
  const dustPoints = new THREE.Points(dustGeo, dustMat);

  const placesWeatherMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uRainIntensity: { value: 0.6 },
      uSnowIntensity: { value: 0.4 },
      uAlpineAmbientSnow: { value: 0.2 },
      uActiveSliceIndex: { value: 0 },
      uWindDir: { value: new THREE.Vector2(1, 0) },
      uWindStrength: { value: 0.8 },
      uPointScale: { value: 180 },
    },
  });
  placesWeatherMat.userData.citylitCompat = 'placesWeatherParticles';
  const placesWeatherGeo = new THREE.BufferGeometry()
    .setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3))
    .setAttribute('aType', new THREE.BufferAttribute(new Float32Array([0, 1]), 1))
    .setAttribute('aSeed', new THREE.BufferAttribute(new Float32Array([0.2, 0.7]), 1))
    .setAttribute('aSliceIdx', new THREE.BufferAttribute(new Float32Array([0, 1]), 1));
  const placesWeatherPoints = new THREE.Points(placesWeatherGeo, placesWeatherMat);

  const snowMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0.75 },
      uWind: { value: 0.6 },
      uColor: { value: new THREE.Color('#f2f6ff') },
    },
  });
  snowMat.userData.citylitCompat = 'weatherSnow';
  const snowGeo = new THREE.BufferGeometry()
    .setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3))
    .setAttribute('aSeed', new THREE.BufferAttribute(new Float32Array([0, 5, 0, 1, 10, 1]), 3));
  const snowPoints = new THREE.Points(snowGeo, snowMat);

  const root = new THREE.Group();
  root.add(pbrMesh, dustPoints, placesWeatherPoints, snowPoints);
  compat.adaptScene(root);

  assert.equal(pbrMesh.material instanceof webgpu.MeshStandardNodeMaterial, true);
  const pbrNode = pbrMesh.material as unknown as InstanceType<
    typeof webgpu.MeshStandardNodeMaterial
  >;
  assert.ok(pbrNode.maskNode);
  assert.ok(pbrNode.emissiveNode);

  for (const pts of [dustPoints, placesWeatherPoints, snowPoints]) {
    assert.equal(pts.material instanceof webgpu.PointsNodeMaterial, true);
    const node = pts.material as unknown as InstanceType<typeof webgpu.PointsNodeMaterial>;
    assert.ok(node.positionNode);
    assert.ok(node.colorNode);
    assert.ok(node.opacityNode);
  }

  dy.value = 1.25;
  dissolveCol.value.set('#58c4dd');
  compat.syncUniforms();
  compat.dispose();
});

test('MSAA color retention follows in-place refraction changes on cached materials', async () => {
  const compat = createWebGPUCompat(await import('three/webgpu'), await import('three/tsl'));
  const glass = new THREE.MeshPhysicalMaterial({ transparent: true });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(), [new THREE.MeshStandardMaterial(), glass]);
  assert.equal(compat.adaptScene(mesh, true), true);
  assert.equal(compat.adaptScene(mesh, true, true), false);
  glass.transmission = 0.5;
  assert.equal(compat.adaptScene(mesh, true, true), true);
  glass.transmission = 0;
  assert.equal(compat.adaptScene(mesh, true, true), false);
  compat.dispose();
});
