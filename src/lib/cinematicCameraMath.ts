/**
 * Pure spline waypoint planning and camera collision vector validation math.
 *
 * Keeps spline choreography, ray-vs-AABB sightline checks, and floor clearance
 * clamps completely deterministic and unit-testable outside Three.js/DOM.
 */
import type { AabbBox } from './dioramaPhysics';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface CinematicWaypointConfig {
  readonly bounds: AabbBox;
  readonly heroCenter: Vec3;
  readonly baseDistance: number;
  readonly aspect: number;
  readonly compactViewport: boolean;
}

export interface CameraCollisionConfig {
  /** Minimum world-Y allowed for the camera (prevents under-plinth flying geometry views). */
  readonly minFloorY: number;
  readonly minTargetDistance: number;
  readonly maxTargetDistance: number;
  /** Padding around obstacle bounding boxes so the near plane never clips geometry. */
  readonly clearanceRadius: number;
  readonly maxElevationY: number;
}

/**
 * Construct a closed loop of sweeping orbital camera waypoints and gentle
 * counter-balanced look-at target waypoints around the landmark diorama bounds.
 */
export function buildCinematicWaypoints(
  config: CinematicWaypointConfig,
  count = 10
): { cameraPoints: Vec3[]; targetPoints: Vec3[] } {
  const { bounds, heroCenter, baseDistance, aspect, compactViewport } = config;
  const spanX = Math.max(2, bounds.maxX - bounds.minX);
  const spanY = Math.max(1, bounds.maxY - bounds.minY);
  const spanZ = Math.max(2, bounds.maxZ - bounds.minZ);
  const footprintRadius = Math.hypot(spanX * 0.5, spanZ * 0.5);

  const aspectBoost = aspect < 0.85 ? 1.14 : compactViewport ? 1.08 : 1.0;
  const orbitRadius = Math.max(baseDistance * aspectBoost, footprintRadius * 1.48 + 1.8, 8.0);
  const baseElevation = Math.max(bounds.minY + 2.4, heroCenter.y + Math.min(4.8, spanY * 0.55 + 1.8));
  const targetOffsetSpan = Math.min(0.45, Math.max(0.18, footprintRadius * 0.045));

  const n = Math.max(6, count);
  const cameraPoints: Vec3[] = [];
  const targetPoints: Vec3[] = [];

  for (let i = 0; i < n; i++) {
    const phase = (i / n) * Math.PI * 2;
    // Start near the classic front-right hero angle (~0.72 rad) and sweep 360°.
    const angle = 0.72 + phase;
    // Gentle elliptical breathing + dramatic crane rise on opposite ridge pass.
    const radialWave = 1 + 0.08 * Math.sin(phase * 2 - 0.5) - 0.05 * Math.cos(phase * 3);
    const radius = orbitRadius * radialWave;

    const craneLift =
      Math.sin(phase - 0.4) * Math.min(3.4, orbitRadius * 0.16) +
      Math.cos(phase * 2 + 0.2) * Math.min(1.4, spanY * 0.18);
    const py = Math.max(bounds.minY + 1.45, baseElevation + craneLift);

    cameraPoints.push({
      x: heroCenter.x + Math.sin(angle) * radius,
      y: py,
      z: heroCenter.z + Math.cos(angle) * radius,
    });

    targetPoints.push({
      x: heroCenter.x + Math.cos(angle + 0.4) * targetOffsetSpan,
      y: heroCenter.y + Math.sin(phase * 2) * (targetOffsetSpan * 0.4),
      z: heroCenter.z + Math.sin(angle + 0.4) * targetOffsetSpan,
    });
  }

  return { cameraPoints, targetPoints };
}

/**
 * Slab intersection for ray segment `origin + dir * t` with `t in [0, maxLen]`.
 * Assumes `dir` is unit length. Returns entry `t` (clamped >= 0) if hit, else null.
 */
export function intersectSegmentAabb(
  origin: Vec3,
  dir: Vec3,
  maxLen: number,
  box: AabbBox,
  pad = 0
): number | null {
  let tMin = 0;
  let tMax = maxLen;

  const minX = box.minX - pad;
  const maxX = box.maxX + pad;
  const minY = box.minY - pad;
  const maxY = box.maxY + pad;
  const minZ = box.minZ - pad;
  const maxZ = box.maxZ + pad;

  const checkAxis = (o: number, d: number, lo: number, hi: number): boolean => {
    if (Math.abs(d) < 1e-8) {
      return o >= lo && o <= hi;
    }
    let t1 = (lo - o) / d;
    let t2 = (hi - o) / d;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    if (t1 > tMin) tMin = t1;
    if (t2 < tMax) tMax = t2;
    return tMin <= tMax;
  };

  if (!checkAxis(origin.x, dir.x, minX, maxX)) return null;
  if (!checkAxis(origin.y, dir.y, minY, maxY)) return null;
  if (!checkAxis(origin.z, dir.z, minZ, maxZ)) return null;

  return tMax >= 0 && tMin <= maxLen ? Math.max(0, tMin) : null;
}

/**
 * Push a point `p` cleanly outside an inflated AABB, preferring an upward lift
 * when near the top of an architectural spire or ridge, or radial horizontal exit.
 */
function pushCameraPointOutOfBox(p: Vec3, target: Vec3, box: AabbBox, pad: number): void {
  const minX = box.minX - pad;
  const maxX = box.maxX + pad;
  const minY = box.minY - pad;
  const maxY = box.maxY + pad;
  const minZ = box.minZ - pad;
  const maxZ = box.maxZ + pad;

  if (
    p.x <= minX ||
    p.x >= maxX ||
    p.y <= minY ||
    p.y >= maxY ||
    p.z <= minZ ||
    p.z >= maxZ
  ) {
    return;
  }

  const dMinX = p.x - minX;
  const dMaxX = maxX - p.x;
  const dMaxY = maxY - p.y;
  const dMinZ = p.z - minZ;
  const dMaxZ = maxZ - p.z;

  // Prefer clearing upward over tall obstacles when relatively near their crown.
  if (dMaxY <= Math.min(dMinX, dMaxX, dMinZ, dMaxZ) * 1.35) {
    p.y = maxY + 0.08;
    return;
  }

  const outX = p.x - target.x;
  const outZ = p.z - target.z;
  const horiz = Math.hypot(outX, outZ);
  if (horiz > 1e-4) {
    // Project outward along horizontal view vector until outside X/Z faces.
    const nx = outX / horiz;
    const nz = outZ / horiz;
    const tx = nx > 1e-5 ? (maxX - p.x) / nx : nx < -1e-5 ? (minX - p.x) / nx : Infinity;
    const tz = nz > 1e-5 ? (maxZ - p.z) / nz : nz < -1e-5 ? (minZ - p.z) / nz : Infinity;
    const stepOut = Math.min(tx, tz);
    if (Number.isFinite(stepOut) && stepOut > 0 && stepOut < pad * 4) {
      p.x += nx * (stepOut + 0.08);
      p.z += nz * (stepOut + 0.08);
      return;
    }
  }

  // Fallback minimal axis push-out
  if (dMinX <= dMaxX && dMinX <= dMinZ && dMinX <= dMaxZ) p.x = minX - 0.08;
  else if (dMaxX <= dMinZ && dMaxX <= dMaxZ) p.x = maxX + 0.08;
  else if (dMinZ <= dMaxZ) p.z = minZ - 0.08;
  else p.z = maxZ + 0.08;
}

const rayDirScratch: Vec3 = { x: 0, y: 0, z: 1 };

/**
 * Validate a desired cinematic camera position against scene bounding boxes,
 * sightline blockers, and plinth floor clearance.
 * Writes the safe, collision-free position into `out` without heap allocations.
 */
export function validateCameraCollisionVector(
  target: Vec3,
  desiredPos: Vec3,
  obstacles: readonly AabbBox[],
  config: CameraCollisionConfig,
  out: Vec3
): Vec3 {
  out.x = Number.isFinite(desiredPos.x) ? desiredPos.x : target.x + config.minTargetDistance;
  out.y = Number.isFinite(desiredPos.y)
    ? Math.min(config.maxElevationY, Math.max(config.minFloorY, desiredPos.y))
    : Math.max(config.minFloorY, target.y + 3);
  out.z = Number.isFinite(desiredPos.z) ? desiredPos.z : target.z + config.minTargetDistance;

  // 1) Clamp distance along target -> out within safe bounds.
  let dx = out.x - target.x;
  let dy = out.y - target.y;
  let dz = out.z - target.z;
  let dist = Math.hypot(dx, dy, dz);
  if (dist < 1e-4) {
    dx = 1;
    dy = 0.45;
    dz = 1;
    dist = Math.hypot(dx, dy, dz);
  }
  const clampedDist = Math.min(config.maxTargetDistance, Math.max(config.minTargetDistance, dist));
  if (Math.abs(clampedDist - dist) > 1e-4) {
    const scale = clampedDist / dist;
    out.x = target.x + dx * scale;
    out.y = Math.min(config.maxElevationY, Math.max(config.minFloorY, target.y + dy * scale));
    out.z = target.z + dz * scale;
  }

  // 2) Push camera cleanly outside any obstacle bounding box it overlaps.
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < obstacles.length; i++) {
      pushCameraPointOutOfBox(out, target, obstacles[i], config.clearanceRadius);
    }
  }

  // 3) Check sightline segment from target -> camera for peripheral blockers
  //    outside the immediate hero core (t > 0.45 * dist) so foreground rocks or
  //    outer tall trees never pass right in front of the lens.
  dx = out.x - target.x;
  dy = out.y - target.y;
  dz = out.z - target.z;
  dist = Math.hypot(dx, dy, dz);
  if (dist > 1e-4) {
    rayDirScratch.x = dx / dist;
    rayDirScratch.y = dy / dist;
    rayDirScratch.z = dz / dist;

    for (let i = 0; i < obstacles.length; i++) {
      const box = obstacles[i];
      const hitT = intersectSegmentAabb(
        target,
        rayDirScratch,
        dist,
        box,
        config.clearanceRadius * 0.5
      );
      if (hitT !== null && hitT > dist * 0.45) {
        // Lift the camera gently over the peripheral blocker rather than telescoping wildly.
        const neededLift = box.maxY + config.clearanceRadius + 0.15;
        if (neededLift > out.y && neededLift <= config.maxElevationY) {
          out.y = neededLift;
        } else if (hitT > config.minTargetDistance) {
          const pullBack = Math.max(config.minTargetDistance, hitT - 0.15);
          out.x = target.x + rayDirScratch.x * pullBack;
          out.y = Math.max(config.minFloorY, target.y + rayDirScratch.y * pullBack);
          out.z = target.z + rayDirScratch.z * pullBack;
        }
      }
    }
  }

  // Final floor + distance safety guarantee
  if (out.y < config.minFloorY) out.y = config.minFloorY;
  if (out.y > config.maxElevationY) out.y = config.maxElevationY;
  return out;
}

/**
 * Find the closest waypoint parameter `u in [0, 1)` on a closed orbital point list
 * so engaging the spline camera blends cleanly from the user's current camera position.
 */
export function findClosestSplineParameter(points: readonly Vec3[], pos: Vec3): number {
  if (points.length === 0) return 0;
  let bestIdx = 0;
  let bestDistSq = Infinity;
  for (let i = 0; i < points.length; i++) {
    const dx = points[i].x - pos.x;
    const dy = points[i].y - pos.y;
    const dz = points[i].z - pos.z;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 < bestDistSq) {
      bestDistSq = d2;
      bestIdx = i;
    }
  }
  return bestIdx / points.length;
}
