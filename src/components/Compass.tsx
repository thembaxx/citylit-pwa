import { memo, useState } from 'react';
import { AnimatePresence, m, useReducedMotion } from 'motion/react';
import { DURATION, EASE_SMOOTH_OUT, PRESS_SCALE } from '../lib/motion';
import { useCoarsePointer } from '../lib/useMediaQuery';
import type { CitylitEngine } from '../three/CitylitEngine';
import { CompassDialSvg } from './compass/CompassDialSvg';
import { CompassReadout } from './compass/CompassReadout';
import { useCompassController } from './compass/useCompassController';

interface CompassProps {
  getEngine: () => CitylitEngine | null;
  landmarkIndex?: number;
  onResetCamera?: () => void;
  visible?: boolean;
  directionActive?: boolean;
  reducedMotion?: boolean;
}

export const Compass = memo(function Compass({
  getEngine,
  landmarkIndex = 0,
  onResetCamera,
  visible = true,
  directionActive = false,
  reducedMotion = false,
}: CompassProps) {
  const osReduce = useReducedMotion();
  const reduce = reducedMotion || Boolean(osReduce);
  const coarsePointer = useCoarsePointer();

  const [pulseState, setPulseState] = useState({ lastIdx: landmarkIndex, seq: 0 });
  if (landmarkIndex !== pulseState.lastIdx) {
    setPulseState({ lastIdx: landmarkIndex, seq: pulseState.seq + 1 });
  }

  const ctrl = useCompassController({
    getEngine,
    visible,
    reduce,
    coarsePointer,
    onResetCamera,
  });

  if (!visible) return null;

  const {
    rootRef,
    dialRef,
    faceRef,
    roseRef,
    needleRef,
    nextBearingRef,
    hoverMarkerRef,
    bearingTextRef,
    cardinalTextRef,
    tiltTextRef,
    faceHintRef,
    resetPulseSeq: resetPulse,
  } = ctrl;

  return (
    <div
      ref={rootRef}
      className={`compass${reduce ? ' compass--reduced' : ''}`}
      onMouseEnter={() => ctrl.setHovered(true)}
      onMouseLeave={() => {
        ctrl.setHovered(false);
        ctrl.updateHoverMarker(null);
      }}
    >
      <div className="relative flex items-center justify-center">
        {!reduce && pulseState.seq > 0 && (
          <m.span
            key={`lm-pulse-${pulseState.seq}`}
            aria-hidden="true"
            initial={{ scale: 0.92, opacity: 0.72 }}
            animate={{ scale: 1.45, opacity: 0 }}
            transition={{ duration: DURATION.quick, ease: EASE_SMOOTH_OUT }}
            className="pointer-events-none absolute inset-0 rounded-full border border-[#e8b04a]/80"
          />
        )}
        {!reduce && resetPulse > 0 && (
          <m.span
            key={`reset-pulse-${resetPulse}`}
            aria-hidden="true"
            initial={{ scale: 0.94, opacity: 0.6 }}
            animate={{ scale: 1.32, opacity: 0 }}
            transition={{ duration: 0.32, ease: EASE_SMOOTH_OUT }}
            className="pointer-events-none absolute inset-0 rounded-full border border-white/70"
          />
        )}
        <m.button
          ref={dialRef}
          type="button"
          whileTap={reduce ? undefined : { scale: PRESS_SCALE }}
          className="compass__dial focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e8b04a]"
          aria-label={
            coarsePointer
              ? 'Compass dial. Tap the centre for bearing controls, tap the bezel to face a heading, drag to orbit.'
              : 'Reset camera to default landmark orientation. Current heading 000° N. Drag bezel or use Left/Right arrows to orbit.'
          }
          data-dragging={ctrl.dragging ? 'true' : undefined}
          onPointerDown={ctrl.handlePointerDown}
          onPointerMove={ctrl.handlePointerMove}
          onPointerUp={(e) => ctrl.finishDrag(e, false)}
          onPointerCancel={(e) => ctrl.finishDrag(e, true)}
          onFocus={() => ctrl.setFocused(true)}
          onBlur={(e) => {
            if (
              !e.currentTarget.parentElement?.parentElement?.contains(
                e.relatedTarget as Node | null
              )
            ) {
              ctrl.setFocused(false);
            }
          }}
          onKeyDown={ctrl.handleKeyDown}
          title={
            coarsePointer
              ? 'Tap the centre for bearing controls · tap a bearing to face it · drag to orbit'
              : 'Click a bearing to face it · centre click or R resets · drag to orbit · scroll to step'
          }
        >
          <CompassDialSvg
            faceRef={faceRef}
            hoverMarkerRef={hoverMarkerRef}
            nextBearingRef={nextBearingRef}
            roseRef={roseRef}
            needleRef={needleRef}
            showNextBearing={directionActive && ctrl.mode === 'diorama'}
          />
        </m.button>
      </div>

      <AnimatePresence>
        {ctrl.showReadout && (
          <CompassReadout
            reduce={reduce}
            mode={ctrl.mode}
            activeCardinal={ctrl.activeCardinal}
            bearingTextRef={bearingTextRef}
            cardinalTextRef={cardinalTextRef}
            tiltTextRef={tiltTextRef}
            faceHintRef={faceHintRef}
            onSnapHeading={ctrl.snapToHeading}
            onResetOrientation={ctrl.resetCameraOrientation}
          />
        )}
      </AnimatePresence>
    </div>
  );
});
