import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { createServer } from 'vite';

test('places museum pedestal builds landmark-grade sub-assemblies, grounds flush, and frames focus trim outside the slice', async () => {
  const vite = await createServer({
    configFile: false,
    optimizeDeps: { noDiscovery: true, entries: [] },
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: 'custom',
    logLevel: 'error',
  });
  try {
    const mod = (await vite.ssrLoadModule('/src/three/placesPedestal.ts')) as {
      buildPlacesPedestal: (opts: {
        half?: number;
        baseY?: number;
        title: string;
        subtitle: string;
        strataTopColor: string;
        strataBottomColor: string;
        landmarkName?: string;
      }) => {
        group: THREE.Group;
        focusTrimGeo: THREE.BufferGeometry;
        focusTrimY: number;
        materials: THREE.Material[];
        disposables: Array<{ dispose: () => void }>;
      };
      PLACES_PEDESTAL_BOTTOM_Y: number;
      PLACES_PEDESTAL_SKIRT_TOP_Y: number;
    };
    const { SLICE_HALF } = (await vite.ssrLoadModule('/src/data/placeSliceSpecs.ts')) as {
      SLICE_HALF: number;
    };
    const { PILOT_PLINTH_SPECS } = (await vite.ssrLoadModule('/src/lib/plinthProfiles.ts')) as {
      PILOT_PLINTH_SPECS: Record<string, { strata: { plateFrameColor: string } }>;
    };

    const a = mod.buildPlacesPedestal({
      title: 'Boulders Beach',
      subtitle: 'Granite boulder cove & African penguin boardwalk',
      strataTopColor: '#d7be8c',
      strataBottomColor: '#766149',
      landmarkName: 'Boulders Beach',
    });
    const b = mod.buildPlacesPedestal({
      title: 'Coordinate Explorer',
      subtitle: '33°55′S · 18°25′E   ·   OpenStreetMap',
      strataTopColor: '#7f725b',
      strataBottomColor: '#423a32',
    });

    // Required architectural sub-assemblies matching landmark plinths
    for (const name of [
      'places-plinth-skirt',
      'places-plinth-trim-molding',
      'places-plinth-underside',
      'places-plinth-underside-panel',
      'places-plinth-underside-frame',
      'places-plinth-underside-ribs',
      'places-plinth-nameplate',
    ]) {
      assert.ok(a.group.getObjectByName(name), `missing pedestal part: ${name}`);
    }

    // Every pedestal mesh is tagged as stand geometry and excluded from prop ground raycasts
    let meshCount = 0;
    a.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        meshCount++;
        assert.equal(obj.userData.standGeometry, true, `${obj.name} missing standGeometry`);
        assert.equal(obj.userData.noGroundHit, true, `${obj.name} missing noGroundHit`);
      }
    });
    assert.ok(meshCount >= 7, `expected composite pedestal meshes, got ${meshCount}`);

    // Exact grounding envelope: isolation feet match PLACES_PEDESTAL_BOTTOM_Y, skirt meets top seam
    const box = new THREE.Box3().setFromObject(a.group);
    assert.ok(
      Math.abs(box.min.y - mod.PLACES_PEDESTAL_BOTTOM_Y) < 0.008,
      `pedestal min.y=${box.min.y} expected ~${mod.PLACES_PEDESTAL_BOTTOM_Y}`
    );
    assert.ok(
      box.max.y <= mod.PLACES_PEDESTAL_SKIRT_TOP_Y + 0.02,
      `pedestal max.y=${box.max.y} protrudes above cutaway seam`
    );

    // Focus trim wraps strictly outside SLICE_HALF (never buried inside like the old RingGeometry)
    a.focusTrimGeo.computeBoundingBox();
    const trimBox = a.focusTrimGeo.boundingBox!;
    assert.ok(
      trimBox.max.x > SLICE_HALF && trimBox.min.x < -SLICE_HALF,
      `focusTrimGeo X bounds [${trimBox.min.x}, ${trimBox.max.x}] must wrap ±${SLICE_HALF}`
    );
    assert.ok(
      trimBox.max.z > SLICE_HALF && trimBox.min.z < -SLICE_HALF,
      `focusTrimGeo Z bounds [${trimBox.min.z}, ${trimBox.max.z}] must wrap ±${SLICE_HALF}`
    );
    // Verify inner hole has no vertices inside the terrain block
    const pos = a.focusTrimGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const dist = Math.max(Math.abs(pos.getX(i)), Math.abs(pos.getZ(i)));
      assert.ok(dist > SLICE_HALF, `focus trim vertex inside slice at max|x,z|=${dist}`);
    }

    // Pilot sites inherit their landmark nameplate frame brass hue
    const trimMesh = a.group.getObjectByName('places-plinth-trim-molding') as THREE.Mesh;
    const trimMat = trimMesh.material as THREE.MeshPhysicalMaterial;
    assert.equal(
      `#${trimMat.color.getHexString()}`,
      PILOT_PLINTH_SPECS['Boulders Beach'].strata.plateFrameColor.toLowerCase()
    );

    // Shared static geometries are reused & flagged; materials stay distinct per slice
    assert.equal(a.focusTrimGeo, b.focusTrimGeo);
    assert.equal(a.focusTrimGeo.userData.sharedResource, true);
    assert.equal(
      (a.group.getObjectByName('places-plinth-trim-molding') as THREE.Mesh).geometry,
      (b.group.getObjectByName('places-plinth-trim-molding') as THREE.Mesh).geometry
    );
    assert.notEqual(
      (a.group.getObjectByName('places-plinth-trim-molding') as THREE.Mesh).material,
      (b.group.getObjectByName('places-plinth-trim-molding') as THREE.Mesh).material
    );

    // Clean disposal
    a.materials.forEach((m) => m.dispose());
    a.disposables.forEach((d) => d.dispose());
    b.materials.forEach((m) => m.dispose());
    b.disposables.forEach((d) => d.dispose());
  } finally {
    await vite.close();
  }
});
