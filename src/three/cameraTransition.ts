export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

export interface CameraBounds {
  readonly minDistance: number;
  readonly maxDistance: number;
  readonly minPolarAngle: number;
  readonly maxPolarAngle: number;
  readonly minTargetX: number;
  readonly maxTargetX: number;
  readonly minTargetY: number;
  readonly maxTargetY: number;
  readonly minTargetZ: number;
  readonly maxTargetZ: number;
}

export interface SphericalCoords {
  radius: number;
  phi: number;
  theta: number;
}

const EPS = 1e-6;
const TWO_PI = Math.PI * 2;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function wrapDeltaAngle(delta: number): number {
  let d = (delta + Math.PI) % TWO_PI;
  if (d < 0) d += TWO_PI;
  return d - Math.PI;
}

function offsetToSpherical(dx: number, dy: number, dz: number, out: SphericalCoords): void {
  const radius = Math.hypot(dx, dy, dz);
  if (radius < EPS) {
    out.radius = 0;
    out.phi = 0;
    out.theta = 0;
    return;
  }
  out.radius = radius;
  out.phi = Math.acos(clamp(dy / radius, -1, 1));
  out.theta = Math.atan2(dx, dz);
}

function sphericalToOffset(s: SphericalCoords, out: Vec3Like): void {
  const sinPhiRadius = Math.sin(s.phi) * s.radius;
  out.x = sinPhiRadius * Math.sin(s.theta);
  out.y = Math.cos(s.phi) * s.radius;
  out.z = sinPhiRadius * Math.cos(s.theta);
}

const goalCurSph: SphericalCoords = { radius: 0, phi: 0, theta: 0 };
const goalTargetSph: SphericalCoords = { radius: 0, phi: 0, theta: 0 };
const offsetOut: Vec3Like = { x: 0, y: 0, z: 0 };

/**
 * Clamp a desired target and camera position to OrbitControls bounds so a
 * scripted fly-to goal is always reachable and never fights min/max distance
 * or polar limits (which previously left `hasFlyGoal` stuck indefinitely).
 */
export function clampCameraGoalToBounds(
  target: Vec3Like,
  cameraPos: Vec3Like,
  bounds: CameraBounds
): void {
  target.x = clamp(target.x, bounds.minTargetX, bounds.maxTargetX);
  target.y = clamp(target.y, bounds.minTargetY, bounds.maxTargetY);
  target.z = clamp(target.z, bounds.minTargetZ, bounds.maxTargetZ);

  offsetToSpherical(
    cameraPos.x - target.x,
    cameraPos.y - target.y,
    cameraPos.z - target.z,
    goalTargetSph
  );

  if (goalTargetSph.radius < EPS) {
    goalTargetSph.radius = bounds.minDistance;
    goalTargetSph.phi = clamp(Math.PI * 0.35, bounds.minPolarAngle, bounds.maxPolarAngle);
    goalTargetSph.theta = 0;
  } else {
    goalTargetSph.radius = clamp(goalTargetSph.radius, bounds.minDistance, bounds.maxDistance);
    goalTargetSph.phi = clamp(goalTargetSph.phi, bounds.minPolarAngle, bounds.maxPolarAngle);
  }

  sphericalToOffset(goalTargetSph, offsetOut);
  cameraPos.x = target.x + offsetOut.x;
  cameraPos.y = target.y + offsetOut.y;
  cameraPos.z = target.z + offsetOut.z;
}

/**
 * Step a camera and its orbit target toward a bounded goal using frame-rate
 * independent exponential damping in spherical coordinates (shortest-arc
 * azimuth, clamped polar angle and radius). Returns true when arrived.
 */
export function stepSphericalCameraGoal(
  cameraPos: Vec3Like,
  target: Vec3Like,
  goalCameraPos: Vec3Like,
  goalTarget: Vec3Like,
  dt: number,
  lambda: number,
  motionScale: number,
  epsilon = 0.03
): boolean {
  if (motionScale === 0) {
    target.x = goalTarget.x;
    target.y = goalTarget.y;
    target.z = goalTarget.z;
    cameraPos.x = goalCameraPos.x;
    cameraPos.y = goalCameraPos.y;
    cameraPos.z = goalCameraPos.z;
    return true;
  }

  const safeDt = Math.max(0, dt);
  const k = 1 - Math.exp(-safeDt * lambda);

  offsetToSpherical(
    cameraPos.x - target.x,
    cameraPos.y - target.y,
    cameraPos.z - target.z,
    goalCurSph
  );
  offsetToSpherical(
    goalCameraPos.x - goalTarget.x,
    goalCameraPos.y - goalTarget.y,
    goalCameraPos.z - goalTarget.z,
    goalTargetSph
  );

  target.x += (goalTarget.x - target.x) * k;
  target.y += (goalTarget.y - target.y) * k;
  target.z += (goalTarget.z - target.z) * k;

  const dTheta = wrapDeltaAngle(goalTargetSph.theta - goalCurSph.theta);
  goalCurSph.theta += dTheta * k;
  goalCurSph.phi += (goalTargetSph.phi - goalCurSph.phi) * k;
  goalCurSph.radius += (goalTargetSph.radius - goalCurSph.radius) * k;

  sphericalToOffset(goalCurSph, offsetOut);
  cameraPos.x = target.x + offsetOut.x;
  cameraPos.y = target.y + offsetOut.y;
  cameraPos.z = target.z + offsetOut.z;

  const camDist = Math.hypot(
    cameraPos.x - goalCameraPos.x,
    cameraPos.y - goalCameraPos.y,
    cameraPos.z - goalCameraPos.z
  );
  const tgtDist = Math.hypot(
    target.x - goalTarget.x,
    target.y - goalTarget.y,
    target.z - goalTarget.z
  );

  if (camDist < epsilon && tgtDist < epsilon) {
    target.x = goalTarget.x;
    target.y = goalTarget.y;
    target.z = goalTarget.z;
    cameraPos.x = goalCameraPos.x;
    cameraPos.y = goalCameraPos.y;
    cameraPos.z = goalCameraPos.z;
    return true;
  }
  return false;
}
