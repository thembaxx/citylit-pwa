import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { AabbBox } from './dioramaPhysics.ts';
import {
  buildCinematicWaypoints,
  findClosestSplineParameter,
  intersectSegmentAabb,
  validateCameraCollisionVector,
  type CameraCollisionConfig,
  type Vec3,
} from './cinematicCameraMath.ts';

describe('cinematicCameraMath', () => {
  const sampleBounds: AabbBox = {
    minX: -6.5,
    minY: -0.4,
    minZ: -6.5,
    maxX: 6.5,
    maxY: 5.2,
    maxZ: 6.5,
  };

  it('builds orbital spline waypoints safely outside the diorama footprint', () => {
    const { cameraPoints, targetPoints } = buildCinematicWaypoints(
      {
        bounds: sampleBounds,
        heroCenter: { x: 0, y: 1.5, z: 0 },
        baseDistance: 16,
        aspect: 16 / 9,
        compactViewport: false,
      },
      10
    );

    assert.equal(cameraPoints.length, 10);
    assert.equal(targetPoints.length, 10);
    for (const pt of cameraPoints) {
      const radial = Math.hypot(pt.x, pt.z);
      assert.ok(radial > 12, `expected radial clearance > 12, got ${radial}`);
      assert.ok(pt.y > sampleBounds.minY + 1.0);
    }

    const portrait = buildCinematicWaypoints(
      {
        bounds: sampleBounds,
        heroCenter: { x: 0, y: 1.5, z: 0 },
        baseDistance: 16,
        aspect: 0.46,
        compactViewport: true,
      },
      10
    );
    const avgPortraitDist =
      portrait.cameraPoints.reduce((acc, p) => acc + Math.hypot(p.x, p.z), 0) /
      portrait.cameraPoints.length;
    const avgDesktopDist =
      cameraPoints.reduce((acc, p) => acc + Math.hypot(p.x, p.z), 0) / cameraPoints.length;
    assert.ok(avgPortraitDist > avgDesktopDist);
  });

  it('detects ray segment intersections against bounding boxes cleanly', () => {
    const box: AabbBox = { minX: 4, minY: 0, minZ: -1, maxX: 6, maxY: 4, maxZ: 1 };
    const hitT = intersectSegmentAabb({ x: 0, y: 1, z: 0 }, { x: 1, y: 0, z: 0 }, 10, box);
    assert.ok(hitT !== null && Math.abs(hitT - 4) < 1e-5);

    const miss = intersectSegmentAabb({ x: 0, y: 6, z: 0 }, { x: 1, y: 0, z: 0 }, 10, box);
    assert.equal(miss, null);
  });

  it('validates camera collision vectors against obstacles and floor bounds', () => {
    const config: CameraCollisionConfig = {
      minFloorY: 0.9,
      minTargetDistance: 6.5,
      maxTargetDistance: 36,
      clearanceRadius: 0.75,
      maxElevationY: 26,
    };
    const out: Vec3 = { x: 0, y: 0, z: 0 };
    const spire: AabbBox = { minX: 9, minY: 0, minZ: -1.5, maxX: 12, maxY: 6.5, maxZ: 1.5 };

    // Inside obstacle & below floor -> must push out and lift above floor
    validateCameraCollisionVector(
      { x: 0, y: 1.5, z: 0 },
      { x: 10.5, y: 0.2, z: 0 },
      [spire],
      config,
      out
    );
    assert.ok(out.y >= config.minFloorY);
    const insideX =
      out.x > spire.minX - config.clearanceRadius && out.x < spire.maxX + config.clearanceRadius;
    const insideY =
      out.y > spire.minY - config.clearanceRadius && out.y < spire.maxY + config.clearanceRadius;
    const insideZ =
      out.z > spire.minZ - config.clearanceRadius && out.z < spire.maxZ + config.clearanceRadius;
    assert.equal(insideX && insideY && insideZ, false);

    // Peripheral sightline blocker -> lifts/clears camera view ray
    const outerRidge: AabbBox = { minX: 9, minY: 0, minZ: -2, maxX: 11, maxY: 3.4, maxZ: 2 };
    validateCameraCollisionVector(
      { x: 0, y: 1.5, z: 0 },
      { x: 15, y: 2.2, z: 0 },
      [outerRidge],
      config,
      out
    );
    assert.ok(out.y >= outerRidge.maxY + config.clearanceRadius || Math.hypot(out.x, out.z) < 9.5);
  });

  it('finds the closest spline starting parameter for smooth engagement', () => {
    const pts: Vec3[] = [
      { x: 10, y: 3, z: 0 },
      { x: 0, y: 3, z: 10 },
      { x: -10, y: 3, z: 0 },
      { x: 0, y: 3, z: -10 },
    ];
    assert.equal(findClosestSplineParameter(pts, { x: -9, y: 4, z: 1 }), 0.5);
  });
});
