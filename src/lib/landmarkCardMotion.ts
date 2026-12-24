import { DURATION, EASE_SMOOTH_OUT, SPRING } from './motion.ts';

export type SwitchDirection = 1 | -1;

export interface CardSwitchPose {
  x: number;
  y: number;
  scale: number;
  opacity: number;
}

/** Shared damped spring for card shell and content location switches. */
export const CARD_SWITCH_SPRING = SPRING.card;

/** GPU-only opacity settle synced with the card's initial spring impulse. */
export const CARD_SWITCH_OPACITY_TRANSITION = {
  duration: DURATION.fast,
  ease: EASE_SMOOTH_OUT,
} as const;

export const CARD_SWITCH_OFFSETS = {
  x: 20,
  y: 12,
  scale: 0.968,
  opacity: 0.78,
} as const;

export const CARD_SWITCH_REST_POSE: Readonly<CardSwitchPose> = {
  x: 0,
  y: 0,
  scale: 1,
  opacity: 1,
};

/**
 * Shortest-path navigation direction between two landmark indices, handling
 * wrap-around from the last landmark to the first and vice versa.
 */
export function computeSwitchDirection(
  fromIndex: number,
  toIndex: number,
  count: number
): SwitchDirection {
  if (count > 1) {
    if (fromIndex === count - 1 && toIndex === 0) return 1;
    if (fromIndex === 0 && toIndex === count - 1) return -1;
  }
  return toIndex >= fromIndex ? 1 : -1;
}

/**
 * Starting pose for the card shell when switching to a new landmark.
 * Collapses strictly to the identity rest pose under reduced motion.
 */
export function getCardSwitchEnterPose(dir: SwitchDirection, reduced: boolean): CardSwitchPose {
  if (reduced) {
    return { ...CARD_SWITCH_REST_POSE };
  }
  return {
    x: dir * CARD_SWITCH_OFFSETS.x,
    y: CARD_SWITCH_OFFSETS.y,
    scale: CARD_SWITCH_OFFSETS.scale,
    opacity: CARD_SWITCH_OFFSETS.opacity,
  };
}

/**
 * Motion props for the compact card's inner text swap on location switch.
 * Extracted so the component stays clean and strictly GPU-composited.
 */
export function getCompactContentMotion(dir: SwitchDirection, reduced: boolean) {
  if (reduced) {
    return {
      initial: false as const,
      animate: { opacity: 1, x: 0, y: 0 },
      transition: { duration: 0 },
    };
  }
  return {
    initial: { opacity: 0, x: dir * 10, y: 4 },
    animate: { opacity: 1, x: 0, y: 0 },
    transition: {
      x: { ...CARD_SWITCH_SPRING },
      y: { ...CARD_SWITCH_SPRING },
      opacity: { ...CARD_SWITCH_OPACITY_TRANSITION },
    },
  };
}
