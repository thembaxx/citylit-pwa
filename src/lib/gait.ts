/**
 * Gait math.
 *
 * A sine wave on each leg looks alive but slides: the foot travels with the
 * body instead of sticking to the ground. The fix is a stance/swing split.
 * During stance the foot is planted and therefore moves backwards relative to
 * the body at exactly the travel speed; during swing it arcs forward with a
 * lift. Body heave, pitch and roll come from the same phase, so the animal
 * reads as one system instead of four independent limbs.
 */

export type GaitKind = 'walk' | 'trot' | 'canter';

export interface GaitOptions {
  /** Fraction of the cycle each foot spends planted, 0..1. */
  readonly duty?: number;
  /** Vertical bob amplitude of the body, in metres. */
  readonly heave?: number;
  /** Peak foot lift during swing, in metres. */
  readonly lift?: number;
  /** Body pitch amplitude, in radians. */
  readonly pitch?: number;
}

export interface GaitPose {
  /** Normalised phase of each leg: front-left, front-right, back-left, back-right. */
  readonly phases: readonly number[];
  /** Foot lift of each leg, 0..1 of the lift height. */
  readonly lifts: readonly number[];
  /** Fore/aft foot offset of each leg, -1..1 of half a stride. */
  readonly strides: readonly number[];
  /** Body bob in metres (positive = up). */
  readonly heave: number;
  /** Body pitch in radians (positive = nose up). */
  readonly pitch: number;
  /** Body roll in radians (positive = leaning right). */
  readonly roll: number;
  /** Head counter-rotation that keeps the head level, in radians. */
  readonly headCounter: number;
}

/** Leg order used everywhere: front-left, front-right, back-left, back-right. */
const LEG_OFFSETS: Record<GaitKind, readonly number[]> = {
  // A four-beat walk: one foot at a time, back-left leading.
  walk: [0.25, 0.75, 0.0, 0.5],
  // Diagonal pairs together.
  trot: [0.0, 0.5, 0.5, 0.0],
  // Three-beat canter, right lead.
  canter: [0.5, 0.65, 0.0, 0.35],
};

export function gaitLegOffsets(gait: GaitKind): readonly number[] {
  return LEG_OFFSETS[gait];
}

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t);
}

function fract(value: number): number {
  return value - Math.floor(value);
}

/**
 * Pose one animal at a normalised cycle phase.
 *
 * `speed` scales heave and pitch, so a standing animal does not bob and a
 * running one leans into the stride.
 */
export function gaitPose(
  gait: GaitKind,
  phase: number,
  speed = 1,
  options: GaitOptions = {}
): GaitPose {
  const duty = options.duty ?? (gait === 'canter' ? 0.4 : gait === 'trot' ? 0.5 : 0.62);
  const heaveAmp = (options.heave ?? 0.012) * speed;
  const liftAmp = options.lift ?? 1;
  const pitchAmp = (options.pitch ?? 0.035) * speed;
  const offsets = LEG_OFFSETS[gait];
  const phases = new Array<number>(4);
  const lifts = new Array<number>(4);
  const strides = new Array<number>(4);

  for (let leg = 0; leg < 4; leg++) {
    const local = fract(phase + offsets[leg]);
    phases[leg] = local;
    if (local < duty) {
      // Stance: the foot is planted, so it slides backwards relative to the
      // body at a constant rate. This is the whole point of the split.
      const u = local / duty;
      lifts[leg] = 0;
      strides[leg] = 1 - 2 * u;
    } else {
      const u = (local - duty) / (1 - duty);
      lifts[leg] = Math.sin(Math.PI * u) * liftAmp;
      strides[leg] = -1 + 2 * smoothstep(u);
    }
  }

  // Two bobs per stride: the body rises as each supporting pair passes under it.
  const heave = Math.cos(Math.PI * 2 * (phase * 2)) * heaveAmp;
  const pitch = Math.sin(Math.PI * 2 * phase) * pitchAmp;
  const roll = gait === 'trot' ? Math.sin(Math.PI * 2 * phase) * pitchAmp * 0.5 : 0;

  return {
    phases,
    lifts,
    strides,
    heave,
    pitch,
    roll,
    headCounter: -pitch * 0.65 - roll * 0.2,
  };
}

/**
 * Stride length a foot needs to avoid sliding: it is planted for `duty` of the
 * cycle, and must cover the distance the body travels in that time.
 */
export function strideLengthFor(speed: number, cycleSeconds: number, duty: number): number {
  if (speed <= 0 || duty <= 0) return 0;
  return speed * Math.max(1e-3, cycleSeconds) * Math.min(1, duty);
}
