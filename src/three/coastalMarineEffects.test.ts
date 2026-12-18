import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { computeLunarPhase } from '../lib/lunarPhase.ts';
import { computeCoastalTideOffset } from '../lib/tide.ts';
import { auditLandmarkGeometry } from './landmarkGeometryAudit.ts';

async function withMarineModule<T>(
  fn: (mod: typeof import('./coastalMarineEffects')) => T
): Promise<T> {
  const originalDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const noop = () => {};
  const ctx = {
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    font: '12px monospace',
    textBaseline: 'middle',
    textAlign: 'left',
    fillRect: noop,
    strokeRect: noop,
    fillText: noop,
    clearRect: noop,
    createImageData: (w: number, h: number) => ({
      data: new Uint8ClampedArray(w * h * 4),
      width: w,
      height: h,
    }),
    createRadialGradient: () => ({ addColorStop: noop }),
    createLinearGradient: () => ({ addColorStop: noop }),
  };
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: {
      createElement: () => ({ width: 128, height: 512, getContext: () => ctx }),
    },
  });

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
    const mod = (await vite.ssrLoadModule(
      '/src/three/coastalMarineEffects.ts'
    )) as typeof import('./coastalMarineEffects');
    return fn(mod);
  } finally {
    await vite.close();
    if (originalDocument) Object.defineProperty(globalThis, 'document', originalDocument);
    else Reflect.deleteProperty(globalThis, 'document');
  }
}

test('createCoastalTideIndicator passes geometry audit and animates slider height cleanly between low and high tides', async () => {
  await withMarineModule(({ createCoastalTideIndicator }) => {
    const indicator = createCoastalTideIndicator(0.06);
    const audit = auditLandmarkGeometry(indicator.group);
    assert.equal(audit.ok, true, audit.issues.join('\n'));

    const fullLunar = computeLunarPhase(2026, 3, 3);
    const slider = indicator.group.children.find(
      (c) => c instanceof THREE.Group && c.children.length === 2
    );
    assert.ok(slider, 'expected sliding tide collar group');

    const lowOffset = computeCoastalTideOffset(12.5, 0, 0, fullLunar.tidalRangeMultiplier);
    indicator.update({
      tideOffset: lowOffset,
      lunar: fullLunar,
      elapsed: 0,
      nightStrength: 0.8,
      moonRadiance: fullLunar.radiance,
      isStudio: false,
      dt: 0,
      motionScale: 1,
      immediate: true,
    });
    const lowSliderY = slider.position.y;

    const highOffset = computeCoastalTideOffset(6.5, 0, 0, fullLunar.tidalRangeMultiplier);
    indicator.update({
      tideOffset: highOffset,
      lunar: fullLunar,
      elapsed: 0,
      nightStrength: 0.8,
      moonRadiance: fullLunar.radiance,
      isStudio: false,
      dt: 0,
      motionScale: 1,
      immediate: true,
    });
    const highSliderY = slider.position.y;

    assert.ok(
      highSliderY > lowSliderY + 0.25,
      `expected high tide slider ${highSliderY} > low ${lowSliderY}`
    );
    indicator.dispose();
  });
});

test('findCoastalTideAnchor avoids solid terrain/buildings and anchors on open marine water', async () => {
  await withMarineModule(({ findCoastalTideAnchor }) => {
    const group = new THREE.Group();
    const seaMesh = new THREE.Mesh(
      new THREE.BoxGeometry(15.6, 0.1, 15.6),
      new THREE.MeshBasicMaterial()
    );
    seaMesh.position.y = 0.05;
    seaMesh.userData.isWaterSurface = true;
    group.add(seaMesh);

    const cliff = new THREE.Mesh(
      new THREE.BoxGeometry(2.2, 2.0, 2.2),
      new THREE.MeshBasicMaterial()
    );
    cliff.position.set(3.6, 1.0, 5.1);
    group.add(cliff);

    const anchor = findCoastalTideAnchor(group, [seaMesh]);
    assert.ok(anchor, 'expected unobstructed marine anchor');
    assert.notEqual(`${anchor.x},${anchor.z}`, '3.6,5.1');
    assert.ok(Math.abs(anchor.waterY - 0.1) < 0.05);
  });
});
