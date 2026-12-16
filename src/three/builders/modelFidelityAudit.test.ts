import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { auditLandmarkGeometry } from '../landmarkGeometryAudit.ts';

function installMockDom() {
  const originalDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const noop = () => {};
  const createContext = () => ({
    createImageData: (w: number, h: number) => ({
      data: new Uint8ClampedArray(w * h * 4),
      width: w,
      height: h,
    }),
    getImageData: (_x: number, _y: number, w: number, h: number) => ({
      data: new Uint8ClampedArray(w * h * 4),
      width: w,
      height: h,
    }),
    putImageData: noop,
    drawImage: noop,
    fillRect: noop,
    fillText: noop,
    strokeRect: noop,
    beginPath: noop,
    closePath: noop,
    arc: noop,
    ellipse: noop,
    quadraticCurveTo: noop,
    bezierCurveTo: noop,
    rect: noop,
    save: noop,
    restore: noop,
    translate: noop,
    rotate: noop,
    scale: noop,
    setTransform: noop,
    moveTo: noop,
    lineTo: noop,
    stroke: noop,
    fill: noop,
    clearRect: noop,
    createRadialGradient: () => ({ addColorStop: noop }),
    createLinearGradient: () => ({ addColorStop: noop }),
  });
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: {
      createElement: () => {
        const canvas = { width: 256, height: 256, getContext: undefined as unknown };
        canvas.getContext = () => createContext();
        return canvas;
      },
    },
  });
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { devicePixelRatio: 1, location: { search: '' } },
  });
  return () => {
    if (originalDocument) Object.defineProperty(globalThis, 'document', originalDocument);
    else Reflect.deleteProperty(globalThis, 'document');
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  };
}

function meshCountAndTriangles(root: THREE.Object3D): { meshes: number; triangles: number } {
  let meshes = 0;
  let triangles = 0;
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    meshes++;
    const g = obj.geometry;
    const count = g.index ? g.index.count : g.attributes.position.count;
    const inst = obj instanceof THREE.InstancedMesh ? obj.count : 1;
    triangles += Math.round(count / 3) * inst;
  });
  return { meshes, triangles };
}

test('upgraded props, creatures, vehicles, tunnels, and places architecture build cleanly without audit issues', async () => {
  const restoreDom = installMockDom();
  const vite = await import('vite').then(({ createServer }) =>
    createServer({
      configFile: false,
      optimizeDeps: { noDiscovery: true, entries: [] },
      server: { middlewareMode: true, hmr: false },
      appType: 'custom',
      logLevel: 'error',
    })
  );

  try {
    const propKit = (await vite.ssrLoadModule('/src/three/builders/propKit.ts')) as {
      bench: () => THREE.Group;
      crateStack: () => THREE.Group;
      cairn: (height?: number) => THREE.Group;
      pathMarker: () => THREE.Group;
      awning: (width?: number) => THREE.Group;
      flagpole: (
        g: THREE.Object3D,
        x: number,
        y: number,
        z: number,
        sc?: number,
        ry?: number,
        colour?: string
      ) => THREE.Group;
      washingLine: (
        g: THREE.Object3D,
        x: number,
        y: number,
        z: number,
        sc?: number,
        ry?: number
      ) => THREE.Group;
      taxiShelter: (
        g: THREE.Object3D,
        x: number,
        y: number,
        z: number,
        sc?: number,
        ry?: number
      ) => THREE.Group;
    };
    const primitives = (await vite.ssrLoadModule('/src/three/builders/primitives.ts')) as {
      gondola: (col: string) => THREE.Group;
      train: (col: string) => THREE.Group;
      boat: (col: string, sc?: number) => THREE.Group;
    };
    const roadKit = (await vite.ssrLoadModule('/src/three/builders/roadKit.ts')) as {
      addTunnelPortal: (g: THREE.Object3D, pt: THREE.Vector3, tan: THREE.Vector3) => THREE.Group;
      createDetailedVehicle: (
        kind: 'sedan' | 'suv' | 'bakkie' | 'safari' | 'minibus',
        col?: string,
        sc?: number,
        withLights?: boolean
      ) => THREE.Group;
    };
    const speciesMod = (await vite.ssrLoadModule('/src/three/creatures/species.ts')) as {
      getSpeciesBuild: (
        id: 'gull' | 'gemsbok' | 'meerkat' | 'bat',
        lod?: 0 | 1
      ) => {
        body: THREE.BufferGeometry;
        eyes: THREE.BufferGeometry | null;
        triangles: number;
        height: number;
        length: number;
      };
    };
    const placesKit = (await vite.ssrLoadModule('/src/three/placesDioramaKit.ts')) as {
      buildDetailedHouse: (kit: unknown, opts: unknown) => THREE.Group;
      buildCapeDutchManor: (kit: unknown, opts: unknown) => THREE.Group;
      buildXhosaRondavel: (kit: unknown, opts: unknown) => THREE.Group;
      buildNileCrocodile: (
        kit: unknown,
        skin: THREE.Material,
        ridge: THREE.Material,
        x: number,
        y: number,
        z: number,
        ry: number
      ) => THREE.Group;
      buildBaobabTree: (
        kit: unknown,
        bark: THREE.Material,
        leaf: THREE.Material,
        x: number,
        y: number,
        z: number
      ) => THREE.Group;
      buildSuspensionBridge: (kit: unknown, opts: unknown) => THREE.Group;
      buildBoardwalkSection: (
        kit: unknown,
        mat: THREE.Material,
        x: number,
        y: number,
        z: number,
        length: number
      ) => THREE.Group;
    };

    const scene = new THREE.Group();

    // 1. Props
    const cairnGroup = propKit.cairn(0.8);
    let cairnHasVertexColors = false;
    cairnGroup.traverse((o) => {
      if (o instanceof THREE.Mesh && o.geometry.getAttribute('color')) cairnHasVertexColors = true;
    });
    assert.equal(cairnHasVertexColors, true, 'cairn boulders should carry weathered vertex colors');

    const flagHolder = new THREE.Group();
    const fp = propKit.flagpole(flagHolder, 0, 0, 0, 1, 0, '#de3831');
    let flagHasColors = false;
    fp.traverse((o) => {
      if (o instanceof THREE.Mesh && o.geometry.getAttribute('color')) flagHasColors = true;
    });
    assert.equal(flagHasColors, true, 'SA flagpole banner should bake Y-pall vertex colors');

    const washHolder = new THREE.Group();
    propKit.washingLine(washHolder, 0, 0, 0);
    const shelterHolder = new THREE.Group();
    propKit.taxiShelter(shelterHolder, 0, 0, 0);
    scene.add(
      propKit.bench(),
      propKit.crateStack(),
      cairnGroup,
      propKit.pathMarker(),
      propKit.awning(1.6),
      flagHolder,
      washHolder,
      shelterHolder
    );

    // 2. Vehicles, trains, gondolas, boats, tunnel portal
    const gondolaObj = primitives.gondola('#d04e3b');
    assert.ok(
      meshCountAndTriangles(gondolaObj).meshes >= 10,
      'gondola should have multi-part cabin'
    );
    const boatObj = primitives.boat('#2b5c84', 1);
    assert.ok(
      meshCountAndTriangles(boatObj).triangles >= 80,
      'boat should have sculpted hull + cabin'
    );
    const trainObj = primitives.train('#3d6fa8');
    scene.add(gondolaObj, boatObj, trainObj);
    for (const kind of ['sedan', 'suv', 'bakkie', 'safari', 'minibus'] as const) {
      scene.add(roadKit.createDetailedVehicle(kind, '#c84b3a', 0.6, false));
    }
    const tunnelRoot = new THREE.Group();
    roadKit.addTunnelPortal(tunnelRoot, new THREE.Vector3(), new THREE.Vector3(1, 0, 0));
    assert.ok(
      meshCountAndTriangles(tunnelRoot).meshes >= 12,
      'tunnel portal should include voussoirs & pilasters'
    );
    scene.add(tunnelRoot);

    // 3. Upgraded wildlife species builds
    for (const sp of ['gull', 'gemsbok', 'meerkat', 'bat'] as const) {
      const built = speciesMod.getSpeciesBuild(sp, 0);
      assert.ok(built.body.attributes.position.count > 100, `${sp} mesh too sparse`);
      assert.ok(built.triangles >= 120, `${sp} should compose detailed triangles`);
      const m = new THREE.Mesh(built.body, new THREE.MeshStandardMaterial({ vertexColors: true }));
      scene.add(m);
      if (built.eyes) {
        scene.add(
          new THREE.Mesh(built.eyes, new THREE.MeshStandardMaterial({ vertexColors: true }))
        );
      }
    }

    // 4. Places diorama architecture & nature kit
    const matA = new THREE.MeshStandardMaterial({ color: '#d8d0c2' });
    const matB = new THREE.MeshStandardMaterial({ color: '#6b4c35' });
    const kit = {
      boxGeo: new THREE.BoxGeometry(1, 1, 1),
      cylinderGeo: new THREE.CylinderGeometry(1, 1, 1, 12),
      coneGeo: new THREE.ConeGeometry(1, 1, 8),
      sphereGeo: new THREE.SphereGeometry(1, 12, 10),
      gableRoofGeo: new THREE.BoxGeometry(1, 1, 1),
      foliageGeo: new THREE.DodecahedronGeometry(1, 0),
      localGeometries: [] as THREE.BufferGeometry[],
      localMaterials: [] as THREE.Material[],
    };
    const house = placesKit.buildDetailedHouse(kit, {
      wallMat: matA,
      roofMat: matB,
      trimMat: matA,
      winMat: matB,
      w: 0.4,
      h: 0.25,
      d: 0.3,
      x: 0,
      y: 0,
      z: 0,
      chimney: true,
      stoep: true,
    });
    assert.ok(
      meshCountAndTriangles(house).meshes >= 22,
      'detailed house should have mullions, quoins, stoep posts'
    );
    const manor = placesKit.buildCapeDutchManor(kit, {
      wallMat: matA,
      thatchMat: matB,
      trimMat: matA,
      shutterMat: matB,
      winMat: matA,
      x: 1,
      y: 0,
      z: 0,
    });
    const rondavel = placesKit.buildXhosaRondavel(kit, {
      wallMat: matA,
      trimBandMat: matB,
      thatchMat: matB,
      doorMat: matA,
      x: 2,
      y: 0,
      z: 0,
    });
    const croc = placesKit.buildNileCrocodile(kit, matA, matB, 0, 0, 1, 0);
    assert.ok(
      meshCountAndTriangles(croc).meshes >= 18,
      'crocodile should have articulated scutes & limbs'
    );
    const baobab = placesKit.buildBaobabTree(kit, matB, matA, 1, 0, 1);
    const bridge = placesKit.buildSuspensionBridge(kit, {
      steelMat: matB,
      timberMat: matA,
      cableMat: matB,
      x: 0,
      y: 0,
      z: 2,
    });
    const boardwalk = placesKit.buildBoardwalkSection(kit, matB, 2, 0, 2, 0.8);
    scene.add(house, manor, rondavel, croc, baobab, bridge, boardwalk);

    const audit = auditLandmarkGeometry(scene);
    assert.equal(audit.issues.length, 0, `unexpected audit issues: ${audit.issues.join('\n')}`);
  } finally {
    await vite.close();
    restoreDom();
  }
});
