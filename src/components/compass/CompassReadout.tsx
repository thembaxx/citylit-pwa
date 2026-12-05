import type { RefObject } from 'react';
import { m } from 'motion/react';
import { DURATION, EASE_SMOOTH_OUT, PRESS_SCALE } from '../../lib/motion';
import type { CompassState } from '../../types/citylit';
import { CARDINAL_TARGETS } from './compassMath';

export function CompassReadout({
  reduce,
  mode,
  activeCardinal,
  bearingTextRef,
  cardinalTextRef,
  tiltTextRef,
  faceHintRef,
  onSnapHeading,
  onResetOrientation,
}: {
  reduce: boolean;
  mode: CompassState['mode'];
  activeCardinal: 'N' | 'E' | 'S' | 'W' | null;
  bearingTextRef: RefObject<HTMLSpanElement | null>;
  cardinalTextRef: RefObject<HTMLSpanElement | null>;
  tiltTextRef: RefObject<HTMLSpanElement | null>;
  faceHintRef: RefObject<HTMLSpanElement | null>;
  onSnapHeading: (deg: number) => void;
  onResetOrientation: () => void;
}) {
  const tapFeedback = reduce
    ? {}
    : {
        whileTap: {
          scale: PRESS_SCALE,
          transition: { duration: 0.1, ease: EASE_SMOOTH_OUT },
        },
      };

  return (
    <m.div
      initial={reduce ? { opacity: 0 } : { opacity: 0, x: -6, scale: 0.96 }}
      animate={reduce ? { opacity: 1 } : { opacity: 1, x: 0, scale: 1 }}
      exit={reduce ? { opacity: 0 } : { opacity: 0, x: -6, scale: 0.96 }}
      transition={{ duration: DURATION.quick, ease: EASE_SMOOTH_OUT }}
      style={{ transformOrigin: 'top left' }}
      className="bg-[#121319]/95 border border-white/15 rounded-xl px-2.5 py-2 shadow-xl flex flex-col gap-1.5 min-w-[122px]"
    >
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-mono tabular-nums text-[12.5px] font-semibold text-[#f3efe6]">
          <span ref={bearingTextRef}>000°</span>{' '}
          <span className="text-[#e8b04a]" ref={cardinalTextRef}>
            N
          </span>
        </span>
        <span ref={tiltTextRef} className="font-mono tabular-nums text-[10px] text-[#a9a69e]">
          22° TILT
        </span>
      </div>
      <span
        ref={faceHintRef}
        className="hidden font-mono text-[10px] tracking-wide text-[#e8b04a]"
      />

      {mode !== 'globe' ? (
        <div className="space-y-1">
          <div className="grid grid-cols-4 gap-1" role="group" aria-label="Snap camera heading">
            {CARDINAL_TARGETS.map((c) => {
              const active = activeCardinal === c.label;
              return (
                <m.button
                  key={c.label}
                  type="button"
                  {...tapFeedback}
                  onClick={(ev) => {
                    ev.stopPropagation();
                    onSnapHeading(c.deg);
                  }}
                  className={`h-6 rounded-md text-[10.5px] font-mono font-semibold border transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#e8b04a]/20 border-[#e8b04a]/75 text-[#e8b04a]'
                      : 'bg-white/[0.04] border-white/12 text-[#d6d1c6] hover:border-[#e8b04a]/60 hover:text-[#e8b04a]'
                  }`}
                >
                  {c.label}
                </m.button>
              );
            })}
          </div>
          <m.button
            type="button"
            {...tapFeedback}
            onClick={(ev) => {
              ev.stopPropagation();
              onResetOrientation();
            }}
            className="w-full h-6 rounded-md text-[10.5px] font-medium bg-[#e8b04a]/12 border border-[#e8b04a]/45 text-[#e8b04a] hover:bg-[#e8b04a]/22 transition-colors cursor-pointer"
          >
            Reset Camera
          </m.button>
        </div>
      ) : (
        <m.button
          type="button"
          {...tapFeedback}
          onClick={(ev) => {
            ev.stopPropagation();
            onResetOrientation();
          }}
          className="h-6 px-2 rounded-md text-[10.5px] font-medium bg-white/[0.05] border border-white/12 text-[#f3efe6] hover:border-[#e8b04a]/70 hover:text-[#e8b04a] transition-colors cursor-pointer"
        >
          Reset Globe View
        </m.button>
      )}
    </m.div>
  );
}
