import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { auditLandmarkGeometry } from './landmarkGeometryAudit.ts';

async function withSurfModule<T>(
  fn: (mod: typeof import('./coastalSurfEffects')) => T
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
    const mod = (await vite.ssrLoadModule(
      '/src/three/coastalSurfEffects.ts'
    )) as typeof import('./coastalSurfEffects');
    return fn(mod);
  } finally {
    await vite.close();
  }
}

test('findCoastalShorelineSites detects water cells bordering headland terrain with onshore normals', async () => {
  await withSurfModule(({ findCoastalShorelineSites }) => {
    const group = new THREE.Group();
    const sea = new THREE.Mesh(
      new THREE.BoxGeometry(15.6, 0.1, 15.6),
      new THREE.MeshBasicMaterial()
    );
    sea.position.y = 0.05;
    sea.userData.isWaterSurface = true;
    group.add(sea);

    const headland = new THREE.Mesh(
      new THREE.CylinderGeometry(2.2, 2.8, 1.4, 16),
      new THREE.MeshBasicMaterial()
    );
    headland.position.set(0, 0.7, 0);
    group.add(headland);

    const sites = findCoastalShorelineSites(group, [sea], 8);
    assert.ok(sites.length >= 4, `expected >= 4 shoreline sites, got ${sites.length}`);
    for (const s of sites) {
      // Onshore vector points inward from water toward origin cliff (x, z near 0)
      const dotTowardHeadland = s.shoreInX * -s.x + s.shoreInZ * -s.z;
      assert.ok(
        dotTowardHeadland > 0,
        `expected inward shore normal toward island at (${s.x}, ${s.z})`
      );
      assert.ok(s.rockImpact >= 0.25 && s.rockImpact <= 1);
    }
  });
});

test('createCoastalSurfAndSpray builds valid breaker/spray geometry and updates tide-level uniforms cleanly', async () => {
  await withSurfModule(({ createCoastalSurfAndSpray }) => {
    const handle = createCoastalSurfAndSpray([
      { x: 3.1, z: 2.8, waterY: 0.1, shoreInX: -0.74, shoreInZ: -0.67, rockImpact: 0.85 },
      { x: -3.2, z: 2.4, waterY: 0.1, shoreInX: 0.8, shoreInZ: -0.6, rockImpact: 0.6 },
    ]);

    const audit = auditLandmarkGeometry(handle.group);
    assert.equal(audit.ok, true, audit.issues.join('\n'));
    assert.equal(handle.group.children.length, 2);

    handle.update({
      tideOffset: 0.042,
      tideNorm: 0.94,
      tidalRangeMultiplier: 1.22,
      elapsed: 4.5,
      wind: 1.4,
      windDir: new THREE.Vector2(0.8, -0.6),
      sun: 0.85,
      hor: 0.15,
      moonRadiance: 0.95,
      rain: 0,
      isStudio: false,
      pointScale: 220,
    });

    const breaker = handle.group.getObjectByName('coastal-wave-breakers') as THREE.Mesh;
    const spray = handle.group.getObjectByName('coastal-particle-spray') as THREE.Points;
    assert.ok(breaker && spray);
    assert.equal((breaker.material as THREE.ShaderMaterial).uniforms.uTideNorm.value, 0.94);
    assert.equal((spray.material as THREE.ShaderMaterial).uniforms.uTidalRange.value, 1.22);
    assert.equal((spray.material as THREE.ShaderMaterial).uniforms.uPointScale.value, 220);

    handle.update({
      tideOffset: 0,
      tideNorm: 0.5,
      tidalRangeMultiplier: 1,
      elapsed: 5,
      wind: 1,
      windDir: new THREE.Vector2(1, 0),
      sun: 1,
      hor: 0,
      moonRadiance: 0.5,
      rain: 0,
      isStudio: true,
      pointScale: 200,
    });
    assert.equal(handle.group.visible, false);

    handle.dispose();
  });
});
