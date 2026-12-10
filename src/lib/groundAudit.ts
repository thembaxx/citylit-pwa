/**
 * Grounding audit.
 *
 * The most visible class of bug in a hand-built diorama is a prop that floats
 * or sinks because someone typed its Y by hand. `settleVehicles` fixes the
 * common case at build time; this audit proves it worked and catches the props
 * settle never claimed.
 *
 * Kept renderer-free: the caller supplies the surface probe so the same code
 * runs against a raycaster in the engine and a stub in tests.
 */

export interface GroundSample {
  readonly label: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface GroundOffender {
  readonly label: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Signed distance above the surface; negative means buried. */
  readonly gap: number;
  /** Spread across this prop's contact points; set only for `unsupported`. */
  readonly spread?: number;
  readonly reason: 'floating' | 'buried' | 'unsupported';
}

export interface GroundingReport {
  readonly ok: boolean;
  readonly checked: number;
  readonly offenders: readonly GroundOffender[];
}

export interface GroundingOptions {
  /** Allowed clearance above the surface before a prop counts as floating. */
  readonly tolerance?: number;
  /** Allowed penetration before a prop counts as buried. */
  readonly sinkTolerance?: number;
  /**
   * Allowed spread across one prop's contact points.
   *
   * A car on a crowned road, a figure on a kerb: the four contact points of a
   * real object are never at exactly the same height, and a ray that lands on
   * a wheel arch or a railing is never exactly the thing the user sees. Measuring
   * the spread keeps that noise from being reported as a floating prop.
   */
  readonly spreadTolerance?: number;
  /**
   * Per-label override of `spreadTolerance`.
   *
   * A crowd figure can legitimately straddle a terrace step: one foot on the
   * step, one on the plaza below. A car cannot straddle anything, so its
   * contact points agreeing is a real requirement. Rather than loosen the
   * global budget and blind the audit to leaning cars, each label declares the
   * step it is allowed to stand across.
   */
  readonly spreadByLabel?: Readonly<Record<string, number>>;
}

/**
 * A prop's real points of contact, in the prop's own local space.
 *
 * Props are not anchored at their origin: a car's origin is the middle of its
 * body, a person's is the middle of their stride. Auditing or settling on the
 * origin can only ever be approximate, so every prop that stands on something
 * declares the few points that actually touch it. Four points cover the two
 * wheels of a car, the two shoes of a person or the corners of a crate.
 */
export interface GroundAnchor {
  /** Short human label used in reports, e.g. `person`, `vehicle#12`. */
  readonly label: string;
  /** Contact points in the prop's local space (usually its own Y=0 plane). */
  readonly points: readonly { readonly x: number; readonly y: number; readonly z: number }[];
}

/** Surface height directly under (x, z), or null when there is nothing there. */
export type GroundProbe = (x: number, z: number, fromY: number) => number | null;

export function auditGrounding(
  samples: readonly GroundSample[],
  probe: GroundProbe,
  options: GroundingOptions = {}
): GroundingReport {
  // A diorama prop is small (a person is ~0.25 units tall here) and its contact
  // points are approximate, so a few centimetres of clearance is invisible while
  // 10 cm is a visible hover. These thresholds are deliberately looser than a
  // millimetre-perfect contact solver would use: the audit exists to catch props
  // that read as floating, not to re-litigate the mesh.
  const tolerance = options.tolerance ?? 0.12;
  const sinkTolerance = options.sinkTolerance ?? 0.15;
  const spreadTolerance = options.spreadTolerance ?? 0.35;
  const offenders: GroundOffender[] = [];

  // Group every prop's contact points before judging any of them: one foot over
  // a kerb should not make a whole figure look airborne, and one wheel beside a
  // railing should not make a parked car look buried. A prop is judged as a
  // body, which is how the eye judges it too.
  const groups = new Map<string, { sample: GroundSample; gap: number }[]>();
  for (const sample of samples) {
    const surface = probe(sample.x, sample.z, sample.y);
    if (surface === null || !Number.isFinite(surface)) {
      offenders.push({ ...sample, gap: Number.NaN, reason: 'unsupported' });
      continue;
    }
    const list = groups.get(sample.label);
    const entry = { sample, gap: sample.y - surface };
    if (list) list.push(entry);
    else groups.set(sample.label, [entry]);
  }

  for (const entries of groups.values()) {
    const offsets = entries.map((e) => e.gap).sort((a, b) => a - b);
    const spread = offsets[offsets.length - 1] - offsets[0];
    // A prop's height is its median contact, or the average of the two middle
    // contacts when it has an even number of them: the same robust measure the
    // settle stage applies, so "settled" and "grounded" cannot disagree.
    const top = offsets.length >> 1;
    const height = offsets.length % 2 === 1 ? offsets[top] : (offsets[top - 1] + offsets[top]) / 2;
    const fullLabel = entries[0].sample.label;
    const baseLabel = fullLabel.split('#')[0];
    const spreadLimit =
      options.spreadByLabel?.[fullLabel] ?? options.spreadByLabel?.[baseLabel] ?? spreadTolerance;
    if (spread > spreadLimit) {
      // Contact points that disagree this much cannot all be on the surface the
      // prop belongs to: something between them is not the ground it stands on.
      const worst = entries.reduce((a, b) =>
        Math.abs(b.gap - height) > Math.abs(a.gap - height) ? b : a
      );
      offenders.push({ ...worst.sample, gap: worst.gap, spread, reason: 'unsupported' });
    } else if (height > tolerance) {
      offenders.push({ ...entries[0].sample, gap: height, reason: 'floating' });
    } else if (height < -sinkTolerance) {
      offenders.push({ ...entries[0].sample, gap: height, reason: 'buried' });
    }
  }
  return { ok: offenders.length === 0, checked: samples.length, offenders };
}

/**
 * The single vertical correction that best settles a set of contact points.
 *
 * The median, not the mean: one foot over a kerb, or one wheel hanging off the
 * edge of a deck, must not drag the whole prop down. With an odd number of
 * clean samples this is exactly the middle offset; with two it averages them.
 * Returns null when nothing could be measured, so the caller leaves the prop
 * where the artist put it rather than guessing.
 */
export function settleOffset(deltas: readonly number[]): number | null {
  const usable = deltas.filter((d) => Number.isFinite(d));
  if (usable.length === 0) return null;
  const sorted = [...usable].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}
