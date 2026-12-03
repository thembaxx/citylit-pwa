import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildRoadRibbonBuffers,
  computeCorneringDynamics,
  computeRoadBasis,
  computeVehicleRoadPose,
  type Vec3,
} from './roadKinematics.ts';

test('computeRoadBasis yields right-handed orthonormal frame and uphill pitch', () => {
  const level = computeRoadBasis({ x: 1, y: 0, z: 0 });
  assert.ok(Math.abs(level.forward.x - 1) < 1e-6);
  assert.ok(Math.abs(level.up.y - 1) < 1e-6);
  assert.ok(Math.abs(level.right.z - 1) < 1e-6);
  assert.ok(Math.abs(level.pitch) < 1e-6);

  const uphill = computeRoadBasis({ x: 1, y: 1, z: 0 });
  assert.ok(Math.abs(uphill.pitch - Math.PI / 4) < 1e-5);
  assert.ok(uphill.up.y > 0.7);
  // Orthogonality check
  const dotFU =
    uphill.forward.x * uphill.up.x +
    uphill.forward.y * uphill.up.y +
    uphill.forward.z * uphill.up.z;
  const dotFR =
    uphill.forward.x * uphill.right.x +
    uphill.forward.y * uphill.right.y +
    uphill.forward.z * uphill.right.z;
  assert.ok(Math.abs(dotFU) < 1e-6);
  assert.ok(Math.abs(dotFR) < 1e-6);
});

test('computeVehicleRoadPose offsets along left lane and stays aligned to sloped surface', () => {
  const { position, basis } = computeVehicleRoadPose(
    { x: 0, y: 2.0, z: 0 },
    { x: 1, y: 0.5, z: 0 },
    0.18,
    0.015
  );
  // Forward is +X, so left lane is -Z
  assert.ok(Math.abs(position.z - -0.18) < 1e-5);
  assert.ok(position.y > 2.0);
  assert.ok(basis.pitch > 0.4);
});

test('computeCorneringDynamics leans outward and steers into bend smoothly', () => {
  const rightTurn = computeCorneringDynamics(
    { x: 1, y: 0, z: 0 },
    { x: 0.9, y: 0, z: 0.435 },
    1.0
  );
  assert.ok(rightTurn.curvature > 0);
  assert.ok(rightTurn.bodyRoll < 0);
  assert.ok(rightTurn.frontSteer < 0);
});

test('buildRoadRibbonBuffers produces finite geometry with upward deck normals and grounded skirt', () => {
  const pts: Vec3[] = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    pts.push({ x: -6 + t * 12, y: 0.5 + t * 2.5, z: Math.sin(t * Math.PI) });
  }
  const buffers = buildRoadRibbonBuffers(pts, {
    halfWidth: 0.36,
    skirtBottomY: 0.18,
    capEnds: true,
  });

  assert.ok(buffers.vertexCount > 0);
  assert.ok(buffers.triangleCount > 0);
  for (let i = 0; i < buffers.positions.length; i++) {
    assert.ok(Number.isFinite(buffers.positions[i]), 'positions must be finite');
    assert.ok(Number.isFinite(buffers.normals[i]), 'normals must be finite');
    assert.ok(Number.isFinite(buffers.colors[i]), 'colors must be finite');
  }
  // Center crown vertices (k === 5) must have upward-pointing normals and match sample height + crown
  const sample0CrownIdx = 5;
  assert.ok(buffers.normals[sample0CrownIdx * 3 + 1] > 0.7);
  // Skirt foot (k === 0) must anchor at y = 0.18 when skirtBottomY = 0.18
  const sample0FootY = buffers.positions[0 * 3 + 1];
  assert.ok(Math.abs(sample0FootY - 0.18) < 1e-4);

  const tapered = buildRoadRibbonBuffers(pts, {
    halfWidth: 0.36,
    skirtDepth: 0.9,
    skirtTaperEnds: true,
    capEnds: true,
  });
  const endDrop = pts[0].y - tapered.positions[0 * 3 + 1];
  const midRing = 6 * 11;
  const midDrop = pts[6].y - tapered.positions[midRing * 3 + 1];
  assert.ok(Math.abs(endDrop - 0.08) < 1e-4, 'end skirt must taper cleanly');
  assert.ok(Math.abs(midDrop - 0.9) < 1e-4, 'interior skirt preserves full depth');
});
