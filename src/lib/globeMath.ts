import * as THREE from 'three';

export const GLOBE_RADIUS = 5;

/** Geographic coordinate → point on a sphere (y is up, longitude offset by 180°). */
export function latLonToVec3(lat: number, lon: number, radius = GLOBE_RADIUS): THREE.Vector3 {
  const phi = ((90 - lat) * Math.PI) / 180;
  const theta = ((lon + 180) * Math.PI) / 180;
  return new THREE.Vector3(
    -radius * Math.sin(phi) * Math.cos(theta),
    radius * Math.cos(phi),
    radius * Math.sin(phi) * Math.sin(theta)
  );
}

/** Ray-casting containment test for a flat, [lon, lat, lon, lat, …] ring. */
export function pointInPoly(x: number, y: number, poly: readonly number[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) {
    const xi = poly[i];
    const yi = poly[i + 1];
    const xj = poly[j];
    const yj = poly[j + 1];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

export const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);

export const easeInOutCubic = (t: number) =>
  t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

/** C²-continuous quintic Hermite curve (zero velocity and acceleration at endpoints). */
export const smootherstep = (t: number): number => {
  const u = THREE.MathUtils.clamp(t, 0, 1);
  return u * u * u * (u * (u * 6 - 15) + 10);
};

/**
 * Time-warped C² quintic curve. Positive `skew` accelerates earlier and extends
 * the feather-soft landing; negative `skew` holds back before sweeping in.
 */
export const shapedSmootherstep = (t: number, skew = 0): number => {
  const u = THREE.MathUtils.clamp(t, 0, 1);
  const k = THREE.MathUtils.clamp(skew, -0.85, 0.85);
  return smootherstep(u + k * u * (1 - u));
};

export interface GlobeFlightSample {
  /** Normalized progress along the great-circle angular path (0..1). */
  readonly panProgress: number;
  /** Normalized progress along the radial baseline zoom (0..1). */
  readonly zoomProgress: number;
  /** Bell-shaped mid-flight pull-back envelope (0 at endpoints, peaks mid-flight). */
  readonly arcEnvelope: number;
  /** Camera orbital radius at this instant, clamped within [minZoom, maxZoom]. */
  readonly radius: number;
  /** Subtle mid-flight FOV expansion in degrees (0 at endpoints). */
  readonly fovOffsetDeg: number;
}

/**
 * Compute natural flight duration (seconds) from spherical angular sweep and
 * zoom change, scaled with sub-linear angular weighting so regional SA hops
 * still get unhurried cinematic breathing room.
 */
export function computeGlobeFlightDuration(
  angularDistance: number,
  fromRadius: number,
  toRadius: number
): number {
  const angle = Math.max(0, angularDistance);
  const radiusDelta = Math.abs(toRadius - fromRadius);
  return THREE.MathUtils.clamp(0.75 + Math.pow(angle, 0.65) * 1.05 + radiusDelta * 0.12, 0.75, 2.3);
}

/**
 * Evaluate decoupled pan, zoom, orbital pull-back altitude arc, and lens FOV
 * breathing for a normalized flight time `t` in `[0, 1]`.
 */
export function evaluateGlobeFlight(
  fromRadius: number,
  toRadius: number,
  angularDistance: number,
  minZoom: number,
  maxZoom: number,
  t: number
): GlobeFlightSample {
  const u = THREE.MathUtils.clamp(t, 0, 1);
  if (u <= 0) {
    return {
      panProgress: 0,
      zoomProgress: 0,
      arcEnvelope: 0,
      radius: THREE.MathUtils.clamp(fromRadius, minZoom, maxZoom),
      fovOffsetDeg: 0,
    };
  }
  if (u >= 1) {
    return {
      panProgress: 1,
      zoomProgress: 1,
      arcEnvelope: 0,
      radius: THREE.MathUtils.clamp(toRadius, minZoom, maxZoom),
      fovOffsetDeg: 0,
    };
  }

  // Pan leads slightly out of departure and feathers into a slow landing;
  // vertical zoom trails slightly behind so the final descent feels vertical and composed.
  const panProgress = shapedSmootherstep(u, 0.26);
  const zoomProgress = shapedSmootherstep(u, -0.18);

  // Early-peaked C² bell curve: gain orbital altitude promptly on takeoff, then
  // descend smoothly down into the destination pin.
  const arcPhase = shapedSmootherstep(u, 0.3);
  const arcEnvelope = Math.pow(Math.sin(Math.PI * arcPhase), 1.35);

  const angle = Math.max(0, angularDistance);
  const lateralWeight = smootherstep(angle / 0.08);
  const angularClimb = Math.pow(Math.min(Math.PI, angle), 0.72) * 3.8;
  const radialBridge = Math.abs(toRadius - fromRadius) * 0.22;
  const basePeak = Math.max(fromRadius, toRadius);
  const headroom = Math.max(0, maxZoom - basePeak);
  const peakLift = Math.min(headroom, (angularClimb + radialBridge) * lateralWeight);

  const baseRadius = THREE.MathUtils.lerp(fromRadius, toRadius, zoomProgress);
  const radius = THREE.MathUtils.clamp(baseRadius + peakLift * arcEnvelope, minZoom, maxZoom);
  const fovOffsetDeg = Math.min(2.6, peakLift * 0.95) * arcEnvelope;

  return { panProgress, zoomProgress, arcEnvelope, radius, fovOffsetDeg };
}

/** Zero-allocation spherical interpolation between two unit vectors into `out`. */
export function slerpDirectionInto(
  from: THREE.Vector3,
  to: THREE.Vector3,
  t: number,
  out: THREE.Vector3
): THREE.Vector3 {
  const angle = from.angleTo(to);
  if (angle < 1e-4) {
    return out
      .copy(from)
      .lerp(to, THREE.MathUtils.clamp(t, 0, 1))
      .normalize();
  }
  const sin = Math.sin(angle);
  const a = Math.sin((1 - t) * angle) / sin;
  const b = Math.sin(t * angle) / sin;
  return out.set(from.x * a + to.x * b, from.y * a + to.y * b, from.z * a + to.z * b).normalize();
}

/** Spherical interpolation between two unit vectors, returned as a unit vector. */
export function slerpDirection(from: THREE.Vector3, to: THREE.Vector3, t: number): THREE.Vector3 {
  return slerpDirectionInto(from, to, t, new THREE.Vector3());
}

/** Deterministic PRNG so generated detail (e.g. starfield) is stable across reloads. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Fraction of a province's landmarks that have been visited (0 when none exist). */
export function provinceVisitRatio(
  provinceName: string,
  landmarks: readonly { c: string }[],
  visited: ReadonlySet<number>
): number {
  const indices: number[] = [];
  landmarks.forEach((lm, i) => {
    if (lm.c.includes(provinceName)) indices.push(i);
  });
  if (!indices.length) return 0;
  return indices.filter((i) => visited.has(i)).length / indices.length;
}
