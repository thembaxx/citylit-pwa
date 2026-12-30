import { useEffect, useRef } from 'react';
import type { IndexedLandmark } from '../../lib/landmarkSearch';

export function useLandmarkIntent(
  open: boolean,
  activeIndex: number,
  filteredIndices: IndexedLandmark[],
  onPrepareLandmark?: (index: number) => void
) {
  const resultsRef = useRef<HTMLDivElement>(null);
  const singleMatch = filteredIndices.length === 1 ? filteredIndices[0].i : undefined;
  const prepareRef = useRef(onPrepareLandmark);
  useEffect(() => {
    prepareRef.current = onPrepareLandmark;
  }, [onPrepareLandmark]);
  useEffect(() => {
    const container = resultsRef.current;
    if (!open || !container) return;
    let timer: number | undefined;
    const cancel = () => window.clearTimeout(timer);
    const queue = (index: number) => {
      cancel();
      if (index !== activeIndex) timer = window.setTimeout(() => prepareRef.current?.(index), 150);
    };
    const preview = (event: Event) => {
      if (event instanceof PointerEvent && event.pointerType === 'touch') return;
      const button =
        event.target instanceof Element
          ? event.target.closest<HTMLElement>('[data-prepare-landmark]')
          : null;
      if (button) queue(Number(button.dataset.prepareLandmark));
    };
    if (singleMatch !== undefined) queue(singleMatch);
    container.addEventListener('pointerover', preview);
    container.addEventListener('focusin', preview);
    container.addEventListener('pointerout', cancel);
    container.addEventListener('focusout', cancel);
    return () => {
      cancel();
      container.removeEventListener('pointerover', preview);
      container.removeEventListener('focusin', preview);
      container.removeEventListener('pointerout', cancel);
      container.removeEventListener('focusout', cancel);
    };
  }, [open, activeIndex, singleMatch, resultsRef]);
  return resultsRef;
}
