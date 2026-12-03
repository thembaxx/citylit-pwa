import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildLoftedBody,
  buildSculptedBlade,
  hexToRgbNorm,
  type AnimalSection,
} from './animalLoft.ts';

const TORSO: AnimalSection[] = [
  { x: -0.4, y: 0.4, z: 0, rx: 0.14, ryTop: 0.15, ryBottom: 0.14 },
  { x: 0.0, y: 0.42, z: 0, rx: 0.18, ryTop: 0.17, ryBottom: 0.22 },
  { x: 0.4, y: 0.45, z: 0, rx: 0.15, ryTop: 0.2, ryBottom: 0.16 },
];

describe('animalLoft', () => {
  it('builds a closed watertight loft with finite normals, UVs, and linear vertex colors', () => {
    const data = buildLoftedBody(TORSO, {
      spineSegments: 12,
      radialSegments: 12,
      closed: true,
      colorAt: (_u, sinUp) => (sinUp < -0.2 ? [0.95, 0.92, 0.85] : [0.55, 0.48, 0.4]),
    });

    assert.ok(data.triangles > 100);
    for (let i = 0; i < data.positions.length; i++) {
      assert.ok(Number.isFinite(data.positions[i]));
      assert.ok(Number.isFinite(data.normals[i]));
      assert.ok(Number.isFinite(data.colors[i]));
    }
    for (let i = 0; i < data.uvs.length; i++) {
      assert.ok(Number.isFinite(data.uvs[i]));
    }
    // Check unit normals
    for (let i = 0; i < data.normals.length; i += 3) {
      const nLen = Math.hypot(data.normals[i], data.normals[i + 1], data.normals[i + 2]);
      assert.ok(Math.abs(nLen - 1) < 1e-3, `normal magnitude ${nLen}`);
    }
  });

  it('produces outward-facing winding relative to section center', () => {
    const simple: AnimalSection[] = [
      { x: -0.5, y: 0, z: 0, rx: 0.2, ryTop: 0.2, ryBottom: 0.2 },
      { x: 0.5, y: 0, z: 0, rx: 0.2, ryTop: 0.2, ryBottom: 0.2 },
    ];
    const data = buildLoftedBody(simple, { spineSegments: 4, radialSegments: 10, closed: false });
    const p = data.positions;
    const idx = data.indices;
    let positiveOutward = 0;
    for (let t = 0; t < idx.length; t += 3) {
      const a = idx[t] * 3;
      const b = idx[t + 1] * 3;
      const c = idx[t + 2] * 3;
      const abx = p[b] - p[a];
      const aby = p[b + 1] - p[a + 1];
      const abz = p[b + 2] - p[a + 2];
      const acx = p[c] - p[a];
      const acy = p[c + 1] - p[a + 1];
      const acz = p[c + 2] - p[a + 2];
      const ny = abz * acx - abx * acz;
      const nz = abx * acy - aby * acx;
      const cy = (p[a + 1] + p[b + 1] + p[c + 1]) / 3;
      const cz = (p[a + 2] + p[b + 2] + p[c + 2]) / 3;
      if (ny * cy + nz * cz > 0) positiveOutward++;
    }
    assert.equal(positiveOutward, idx.length / 3);
  });

  it('bakes dorsal-ventral color contrast cleanly', () => {
    const data = buildLoftedBody(TORSO, {
      spineSegments: 6,
      radialSegments: 8,
      colorAt: (_u, sinUp) => (sinUp > 0.3 ? [0.1, 0.1, 0.12] : [0.95, 0.95, 0.92]),
    });
    let minLum = 1;
    let maxLum = 0;
    for (let i = 0; i < data.colors.length; i += 3) {
      const lum = (data.colors[i] + data.colors[i + 1] + data.colors[i + 2]) / 3;
      minLum = Math.min(minLum, lum);
      maxLum = Math.max(maxLum, lum);
    }
    assert.ok(minLum < 0.05 && maxLum > 0.8);
  });

  it('builds closed tapered blades/wings/flukes', () => {
    const blade = buildSculptedBlade(
      [
        { span: 0, sweep: 0, camber: 0, halfChord: 0.08, halfThick: 0.015 },
        { span: 0.15, sweep: -0.02, camber: 0.01, halfChord: 0.06, halfThick: 0.011 },
        { span: 0.32, sweep: -0.07, camber: -0.005, halfChord: 0.02, halfThick: 0.005 },
      ],
      { axis: 'x', baseRgb: hexToRgbNorm('#2a313a'), tipRgb: hexToRgbNorm('#46505b') }
    );
    assert.ok(blade.triangles >= 40);
    for (let i = 0; i < blade.positions.length; i++) {
      assert.ok(Number.isFinite(blade.positions[i]));
    }
  });
});
