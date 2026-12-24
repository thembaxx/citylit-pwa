import { useRef, useState, type RefObject } from 'react';
import type { MotionValue } from 'motion/react';
import { animate, project, SPRING } from '../lib/motion';
import { useDrag } from '../lib/useDrag';

export type SwipePeekDirection = -1 | 0 | 1;

interface UseLandmarkCardDragOptions {
  compact: boolean;
  dragX: MotionValue<number>;
  cardMaxHeight: MotionValue<number>;
  peekHeight: RefObject<number>;
  naturalHeight: RefObject<number>;
  peekedRef: RefObject<boolean>;
  setPeeked: (next: boolean) => void;
  onDragParallax?: (dx: number) => void;
  onPrev: () => void;
  onNext: () => void;
}

/**
 * Handles horizontal swipe-to-switch (with live incoming-landmark peek state
 * and diorama parallax) plus vertical drag-to-peek on the landmark card header.
 */
export function useLandmarkCardDrag({
  compact,
  dragX,
  cardMaxHeight,
  peekHeight,
  naturalHeight,
  peekedRef,
  setPeeked,
  onDragParallax,
  onPrev,
  onNext,
}: UseLandmarkCardDragOptions) {
  const dragOrigin = useRef(0);
  const cardHeightStart = useRef(0);
  const dragAxis = useRef<'x' | 'y' | null>(null);
  const [swipePeekDir, setSwipePeekDir] = useState<SwipePeekDirection>(0);
  const peekDirRef = useRef<SwipePeekDirection>(0);

  const setPeekDir = (next: SwipePeekDirection) => {
    if (peekDirRef.current === next) return;
    peekDirRef.current = next;
    setSwipePeekDir(next);
  };

  const headerDrag = useDrag({
    onStart: () => {
      dragX.stop();
      dragOrigin.current = dragX.get();
      dragAxis.current = null;
      cardHeightStart.current = cardMaxHeight.get();
    },
    onMove: (delta) => {
      if (delta.x !== 0) {
        dragAxis.current = 'x';
        const nextX = dragOrigin.current + delta.x * 0.7;
        dragX.set(nextX);
        onDragParallax?.(nextX);
        setPeekDir(nextX < -18 ? 1 : nextX > 18 ? -1 : 0);
        return;
      }
      if (delta.y === 0) return;
      dragAxis.current = 'y';
      setPeekDir(0);
      const min = peekHeight.current;
      const max = naturalHeight.current;
      if (!min || !max || compact) return;
      cardMaxHeight.set(Math.max(min, Math.min(max, cardHeightStart.current - delta.y)));
    },
    onEnd: (velocity) => {
      const landing = dragX.get() + project(velocity.x * 0.5);
      animate(dragX, 0, { ...SPRING.card, velocity: velocity.x });
      onDragParallax?.(0);
      setPeekDir(0);
      if (dragAxis.current === 'x') {
        if (landing < -64) onNext();
        else if (landing > 64) onPrev();
        return;
      }
      if (dragAxis.current !== 'y') return;
      const min = peekHeight.current;
      const max = naturalHeight.current;
      if (!min || !max || compact) {
        cardMaxHeight.set(max);
        return;
      }
      const current = cardMaxHeight.get();
      const mid = (min + max) / 2;
      const target = velocity.y > 0.3 ? min : velocity.y < -0.3 ? max : current > mid ? max : min;
      peekedRef.current = target === min;
      setPeeked(peekedRef.current);
      animate(cardMaxHeight, target, { ...SPRING.surface, velocity: velocity.y });
    },
  });

  return { headerDrag, swipePeekDir };
}
