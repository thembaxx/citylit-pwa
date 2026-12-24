import { useEffect, useLayoutEffect, useRef } from 'react';
import { useMotionValue, type MotionValue } from 'motion/react';
import {
  CARD_SWITCH_OPACITY_TRANSITION,
  CARD_SWITCH_REST_POSE,
  CARD_SWITCH_SPRING,
  getCardSwitchEnterPose,
  type SwitchDirection,
} from '../lib/landmarkCardMotion';
import { animate } from '../lib/motion';

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

export interface LandmarkSwitchSpringStyle {
  x: MotionValue<number>;
  y: MotionValue<number>;
  scale: MotionValue<number>;
  opacity: MotionValue<number>;
}

/**
 * Drives a GPU-composited spring enter animation on the landmark card shell
 * whenever `index` changes, without remounting the card or breaking `layoutId`.
 * Runs before paint (`useLayoutEffect`) to prevent a 1-frame flash at rest.
 */
export function useLandmarkSwitchSpring(
  index: number,
  direction: SwitchDirection,
  reducedMotion: boolean,
  active: boolean
): LandmarkSwitchSpringStyle {
  const x = useMotionValue(CARD_SWITCH_REST_POSE.x);
  const y = useMotionValue(CARD_SWITCH_REST_POSE.y);
  const scale = useMotionValue(CARD_SWITCH_REST_POSE.scale);
  const opacity = useMotionValue(CARD_SWITCH_REST_POSE.opacity);
  const lastIndexRef = useRef(index);

  useIsomorphicLayoutEffect(() => {
    if (!active || reducedMotion) {
      x.set(CARD_SWITCH_REST_POSE.x);
      y.set(CARD_SWITCH_REST_POSE.y);
      scale.set(CARD_SWITCH_REST_POSE.scale);
      opacity.set(CARD_SWITCH_REST_POSE.opacity);
      lastIndexRef.current = index;
      return undefined;
    }

    if (index === lastIndexRef.current) return undefined;
    lastIndexRef.current = index;

    const enter = getCardSwitchEnterPose(direction, false);
    x.set(enter.x);
    y.set(enter.y);
    scale.set(enter.scale);
    opacity.set(enter.opacity);

    const animX = animate(x, CARD_SWITCH_REST_POSE.x, CARD_SWITCH_SPRING);
    const animY = animate(y, CARD_SWITCH_REST_POSE.y, CARD_SWITCH_SPRING);
    const animScale = animate(scale, CARD_SWITCH_REST_POSE.scale, CARD_SWITCH_SPRING);
    const animOpacity = animate(
      opacity,
      CARD_SWITCH_REST_POSE.opacity,
      CARD_SWITCH_OPACITY_TRANSITION
    );

    return () => {
      animX.stop();
      animY.stop();
      animScale.stop();
      animOpacity.stop();
    };
  }, [active, direction, index, opacity, reducedMotion, scale, x, y]);

  return { x, y, scale, opacity };
}
