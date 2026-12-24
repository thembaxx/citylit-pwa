import { CaretLeft, CaretRight } from '@phosphor-icons/react';
import { AnimatePresence, m } from 'motion/react';
import { DURATION, EASE_SMOOTH_OUT, SPRING } from '../lib/motion';

interface LandmarkCardSwipePeekProps {
  direction: -1 | 0 | 1;
  prevName: string;
  nextName: string;
  reducedMotion: boolean;
}

/** Subtle directional pill previewing the incoming landmark during a horizontal card drag. */
export function LandmarkCardSwipePeek({
  direction,
  prevName,
  nextName,
  reducedMotion,
}: LandmarkCardSwipePeekProps) {
  const active = direction !== 0;
  const label = direction > 0 ? nextName : prevName;
  const isNext = direction > 0;

  return (
    <AnimatePresence>
      {active && (
        <m.div
          key={direction}
          aria-hidden="true"
          initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 6, scale: 0.92 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 4, scale: 0.94 }}
          transition={
            reducedMotion
              ? { duration: 0 }
              : {
                  y: SPRING.snappy,
                  scale: SPRING.snappy,
                  opacity: { duration: DURATION.micro, ease: EASE_SMOOTH_OUT },
                }
          }
          className={`pointer-events-none absolute -top-9 z-20 inline-flex items-center gap-1.5 rounded-full border border-[#e8b04a]/50 bg-[#121319]/95 px-3 py-1 text-[11px] font-medium text-[#f3efe6] shadow-lg whitespace-nowrap ${
            isNext ? 'right-3' : 'left-3'
          }`}
        >
          {!isNext && <CaretLeft size={12} weight="bold" className="text-[#e8b04a]" />}
          <span className="max-w-[180px] truncate">{label}</span>
          {isNext && <CaretRight size={12} weight="bold" className="text-[#e8b04a]" />}
        </m.div>
      )}
    </AnimatePresence>
  );
}
