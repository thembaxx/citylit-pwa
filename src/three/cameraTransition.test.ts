import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clampCameraGoalToBounds,
  stepSphericalCameraGoal,
  type CameraBounds,
} from './cameraTransition.ts';

const PLACES_BOUNDS: CameraBounds = {
  minDistance: 3.2,
  maxDistance: 13.5,
  minPolarAngle: 0.22,
  maxPolarAngle: Math.PI * 0.485,
  minTargetX: -1.8,
  maxTargetX: 1.8,
  minTargetY: 0.2,
  maxTargetY: 2.0,
  minTargetZ: -1.8,
  maxTargetZ: 1.8,
};

test('clampCameraGoalToBounds pushes edge hotspot goals out to minDistance so fly-to never stalls', () => {
  // Mirrors placesScene focusHighlight for an edge hotspot (focus[0] > 0.65):
  // offset (-1.4, 1.05, 2.15) has length ~2.77 < minDistance 3.2.
  const target = { x: 1.0, y: 0.6, z: 0.8 };
  const cam = { x: target.x - 1.4, y: target.y + 1.05, z: target.z + 2.15 };
  const before = Math.hypot(cam.x - target.x, cam.y - target.y, cam.z - target.z);
  assert.ok(before < PLACES_BOUNDS.minDistance);

  clampCameraGoalToBounds(target, cam, PLACES_BOUNDS);
  const after = Math.hypot(cam.x - target.x, cam.y - target.y, cam.z - target.z);
  assert.ok(Math.abs(after - PLACES_BOUNDS.minDistance) < 1e-6);
});

test('clampCameraGoalToBounds clamps target coordinates, maxDistance, and polar angles', () => {
  const target = { x: 4.5, y: -1.0, z: -3.2 };
  const cam = { x: 4.5, y: -5.0, z: 40.0 };

  clampCameraGoalToBounds(target, cam, PLACES_BOUNDS);

  assert.equal(target.x, 1.8);
  assert.equal(target.y, 0.2);
  assert.equal(target.z, -1.8);

  const dx = cam.x - target.x;
  const dy = cam.y - target.y;
  const dz = cam.z - target.z;
  const dist = Math.hypot(dx, dy, dz);
  const phi = Math.acos(dy / dist);

  assert.ok(Math.abs(dist - PLACES_BOUNDS.maxDistance) < 1e-6);
  assert.ok(phi <= PLACES_BOUNDS.maxPolarAngle + 1e-6);
  assert.ok(phi >= PLACES_BOUNDS.minPolarAngle - 1e-6);
});

test('stepSphericalCameraGoal preserves orbit radius on 180-degree swing instead of cutting through origin', () => {
  const target = { x: 0, y: 0.6, z: 0 };
  const goalTarget = { x: 0, y: 0.6, z: 0 };
  const cam = { x: 0, y: 2.6, z: 6.0 };
  const goalCam = { x: 0, y: 2.6, z: -6.0 };
  const startRadius = Math.hypot(cam.x - target.x, cam.y - target.y, cam.z - target.z);

  for (let i = 0; i < 6; i++) {
    stepSphericalCameraGoal(cam, target, goalCam, goalTarget, 0.05, 5.0, 1);
    const radius = Math.hypot(cam.x - target.x, cam.y - target.y, cam.z - target.z);
    assert.ok(
      Math.abs(radius - startRadius) < 1e-5,
      `expected orbit radius ${startRadius}, got ${radius}`
    );
  }
});

test('stepSphericalCameraGoal wraps azimuth along the shortest arc across +/-PI', () => {
  const target = { x: 0, y: 0, z: 0 };
  const goalTarget = { x: 0, y: 0, z: 0 };
  const r = 6;
  const a1 = (170 * Math.PI) / 180;
  const a2 = (-170 * Math.PI) / 180;
  const cam = { x: r * Math.sin(a1), y: 2, z: r * Math.cos(a1) };
  const goalCam = { x: r * Math.sin(a2), y: 2, z: r * Math.cos(a2) };

  stepSphericalCameraGoal(cam, target, goalCam, goalTarget, 0.1, 5.0, 1);
  // Crossing +180/-180 should keep z negative, never swinging through +z (0 deg).
  assert.ok(cam.z < -5.5, `expected camera to cross behind origin, got z=${cam.z}`);
});

test('stepSphericalCameraGoal snaps immediately when motionScale is 0 and converges under motion', () => {
  const target = { x: 0, y: 0.6, z: 0 };
  const goalTarget = { x: 0.5, y: 0.9, z: -0.4 };
  const cam = { x: 4, y: 3, z: 5 };
  const goalCam = { x: -2, y: 2, z: 6 };

  assert.equal(stepSphericalCameraGoal(cam, target, goalCam, goalTarget, 0.016, 5.0, 0), true);
  assert.deepEqual(cam, goalCam);
  assert.deepEqual(target, goalTarget);

  const cam2 = { x: 4, y: 3, z: 5 };
  const target2 = { x: 0, y: 0.6, z: 0 };
  let arrived = false;
  for (let i = 0; i < 120 && !arrived; i++) {
    arrived = stepSphericalCameraGoal(cam2, target2, goalCam, goalTarget, 1 / 60, 5.0, 1);
  }
  assert.equal(arrived, true);
  assert.deepEqual(cam2, goalCam);
  assert.deepEqual(target2, goalTarget);
});
