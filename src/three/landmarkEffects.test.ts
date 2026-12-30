import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { LANDMARKS } from '../data/landmarks.ts';
import { computeTrailCameraFraming } from '../lib/eyeLevelCamera.ts';

async function withEffectsModules<T>(
  fn: (mods: {
    effects: typeof import('./landmarkEffects');
    cutaway: typeof import('./engine/cutaway');
  }) => T
): Promise<T> {
  const vite = await import('vite').then(({ createServer }) =>
    createServer({
      configFile: false,
      optimizeDeps: { noDiscovery: true, entries: [] },
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'custom',
      logLevel: 'error',
    })
  );
  try {
    const effects = (await vite.ssrLoadModule(
      '/src/three/landmarkEffects.ts'
    )) as typeof import('./landmarkEffects');
    const cutaway = (await vite.ssrLoadModule(
      '/src/three/engine/cutaway.ts'
    )) as typeof import('./engine/cutaway');
    return fn({ effects, cutaway });
  } finally {
    await vite.close();
  }
}

test('landmarkEffects shaders, wakes, marine life, plunge mist, and cutaway roof peek work cleanly', async () => {
  await withEffectsModules(({ effects, cutaway }) => {
    const {
      addWaterfallPlungeMist,
      createUnderwaterMarineLife,
      createVesselWake,
      createVolumetricBeamMaterial,
    } = effects;
    const { CutawayController } = cutaway;

    // 1. Volumetric beam material
    const beamMat = createVolumetricBeamMaterial({ color: '#ffe5a3', opacity: 0.28 });
    assert.equal(beamMat.userData.citylitCompat, 'volumetricBeam');
    assert.equal(beamMat.userData.noDissolve, true);
    assert.equal(beamMat.blending, THREE.AdditiveBlending);
    assert.equal(beamMat.depthWrite, false);
    assert.equal(beamMat.uniforms.uOpacity.value, 0.28);
    beamMat.dispose();

    // 2. Vessel wake
    const wake = createVesselWake({ length: 1.4, width: 0.64 });
    assert.equal(wake.material.userData.citylitCompat, 'vesselWake');
    assert.equal(wake.mesh.userData.noShadow, true);
    assert.equal(wake.mesh.userData.noGroundHit, true);

    const posAttr = wake.mesh.geometry.attributes.position;
    for (let i = 0; i < posAttr.count; i++) {
      assert.ok(posAttr.getX(i) < 0, 'wake ribbon should extend aft (-X) behind boat stern');
    }
    wake.tick(2.75);
    assert.equal(wake.material.uniforms.uTime.value, 2.75);
    wake.mesh.geometry.dispose();
    wake.material.dispose();

    // 3. Underwater marine life + seabed caustics
    const marine = createUnderwaterMarineLife({
      count: 14,
      centerX: 4.35,
      centerZ: 3.15,
      radiusX: 1.0,
      radiusZ: 1.1,
      minY: -0.34,
      maxY: 0.01,
      causticY: -0.4,
    });
    assert.equal(marine.fishMesh.count, 14);
    assert.equal(marine.fishMesh.userData.noGroundHit, true);

    const caustic = marine.group.getObjectByName('underwater-caustic-floor') as
      | THREE.Mesh
      | undefined;
    assert.ok(caustic);
    assert.equal(
      (caustic.material as THREE.ShaderMaterial).userData.citylitCompat,
      'seabedCaustics'
    );

    marine.tick(4.2);
    const m = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    for (let i = 0; i < marine.fishMesh.count; i++) {
      marine.fishMesh.getMatrixAt(i, m);
      pos.setFromMatrixPosition(m);
      assert.ok(pos.y >= -0.341 && pos.y <= 0.011, `fish ${i} y=${pos.y} outside water column`);
      assert.ok(Math.abs(pos.x - 4.35) <= 1.01, `fish ${i} x outside cove`);
      assert.ok(Math.abs(pos.z - 3.15) <= 1.11, `fish ${i} z outside cove`);
    }

    // 4. Waterfall plunge mist
    const group = new THREE.Group();
    const mesh = addWaterfallPlungeMist(group, { x: 0.1, y: 0.25, z: -3.2, height: 2.0 });
    assert.equal(mesh.parent, group);
    assert.equal(mesh.userData.noShadow, true);
    assert.equal(mesh.userData.noGroundHit, true);
    assert.equal((mesh.material as THREE.ShaderMaterial).userData.citylitCompat, 'volumetricBeam');

    // 5. Cutaway explodePart lift & reset
    const scene = new THREE.Scene();
    const controller = new CutawayController(scene);
    const archGroup = new THREE.Group();
    const roof = new THREE.Group();
    roof.position.set(0, 5, 0);
    roof.userData.explodePart = { dy: 2.0 };
    roof.add(new THREE.Mesh(new THREE.BoxGeometry(2, 1, 2), new THREE.MeshStandardMaterial()));
    archGroup.add(roof);

    const box = new THREE.Box3().setFromObject(archGroup);
    controller.prepare(archGroup, box);
    assert.equal(roof.position.y, 5);

    controller.applyAmount(0.5, true);
    assert.equal(roof.position.y, 6);

    controller.applyAmount(1.0, true);
    assert.equal(roof.position.y, 7);

    controller.reset();
    assert.equal(roof.position.y, 5);
    controller.dispose();
  });
});

test('computeTrailCameraFraming produces valid elevated trail viewports across all LANDMARKS', () => {
  for (const lm of LANDMARKS) {
    const f = computeTrailCameraFraming(lm.k, lm.biome, { x: 0, y: 0, z: 0 });
    assert.equal(f.position.length, 3);
    assert.equal(f.target.length, 3);
    for (let i = 0; i < 3; i++) {
      assert.ok(Number.isFinite(f.position[i]), `${lm.k} pos finite`);
      assert.ok(Number.isFinite(f.target[i]), `${lm.k} target finite`);
    }
    const dist = Math.hypot(
      f.position[0] - f.target[0],
      f.position[1] - f.target[1],
      f.position[2] - f.target[2]
    );
    assert.ok(dist > 2.0, `${lm.k} trail camera should stay clear of look target`);
  }
});
