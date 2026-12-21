import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useMotionValue, useSpring } from 'motion/react';
import { ambientAudio } from '../../audio/ambientAudio';
import { noBounce, SPRING } from '../../lib/motion';
import type { CitylitEngine } from '../../three/CitylitEngine';
import type { CompassState } from '../../types/citylit';
import {
  CARDINAL_TARGETS,
  DIAL_CENTER,
  formatBearing,
  pointerToDialInfo,
  shortestWrappedAngle,
} from './compassMath';

const NOOP = () => {};

function setRotateAttr(el: SVGGElement | null, deg: number) {
  if (!el || !Number.isFinite(deg)) return;
  const wanted = `rotate(${deg.toFixed(2)} ${DIAL_CENTER} ${DIAL_CENTER})`;
  if (el.getAttribute('transform') !== wanted) el.setAttribute('transform', wanted);
}

export function useCompassController({
  getEngine,
  visible,
  reduce,
  coarsePointer,
  onResetCamera,
}: {
  getEngine: () => CitylitEngine | null;
  visible: boolean;
  reduce: boolean;
  coarsePointer: boolean;
  onResetCamera?: () => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const dialRef = useRef<HTMLButtonElement>(null);
  const roseRef = useRef<SVGGElement>(null);
  const needleRef = useRef<SVGGElement>(null);
  const nextBearingRef = useRef<SVGGElement>(null);
  const hoverMarkerRef = useRef<SVGGElement>(null);
  const faceHintRef = useRef<HTMLSpanElement>(null);
  const bearingTextRef = useRef<HTMLSpanElement>(null);
  const cardinalTextRef = useRef<HTMLSpanElement>(null);
  const tiltTextRef = useRef<HTMLSpanElement>(null);

  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [readoutPinned, setReadoutPinned] = useState(false);
  const [resetPulseSeq, setResetPulseSeq] = useState(0);
  const [mode, setMode] = useState<CompassState['mode']>('diorama');
  const [activeCardinal, setActiveCardinal] = useState<'N' | 'E' | 'S' | 'W' | null>(null);

  const lastReadoutRef = useRef({ bearing: -1, tilt: Number.NaN, mode: '', active: '' });
  const showReadout = hovered || focused || dragging || readoutPinned;
  const showReadoutRef = useRef(showReadout);

  useEffect(() => {
    showReadoutRef.current = showReadout;
    if (showReadout) {
      lastReadoutRef.current = { bearing: -1, tilt: Number.NaN, mode: '', active: '' };
    }
  }, [showReadout]);

  const dragSession = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    lastX: number;
    lastAngle: number | null;
    moved: boolean;
  } | null>(null);

  const compassSpring = useMemo(
    () => (reduce ? noBounce(SPRING.compass) : SPRING.compass),
    [reduce]
  );
  const hoverSpring = useMemo(() => (reduce ? noBounce(SPRING.snappy) : SPRING.snappy), [reduce]);

  const heading = useMotionValue(0);
  const angle = useSpring(heading, compassSpring);
  const hoverHeading = useMotionValue(0);
  const hoverAngle = useSpring(hoverHeading, hoverSpring);
  const latestNextOffsetRef = useRef<number | null>(null);
  const didInitNeedleRef = useRef(false);
  const didInitHoverRef = useRef(false);

  useEffect(() => {
    return angle.on('change', (deg) => {
      setRotateAttr(needleRef.current, deg);
      setRotateAttr(roseRef.current, deg);
      if (latestNextOffsetRef.current !== null) {
        setRotateAttr(nextBearingRef.current, deg + latestNextOffsetRef.current);
      }
    });
  }, [angle]);

  useEffect(() => {
    return hoverAngle.on('change', (deg) => {
      setRotateAttr(hoverMarkerRef.current, deg);
    });
  }, [hoverAngle]);

  useEffect(() => {
    if (!visible) {
      didInitNeedleRef.current = false;
      didInitHoverRef.current = false;
      return NOOP;
    }
    let raf = 0;
    let disposed = false;
    let lastTelemetryPush = 0;
    let lastNextOffset: number | null = null;
    let lastNextAngle = Number.NaN;

    const pushTelemetry = (state: CompassState) => {
      const rounded = ((Math.round(state.bearingDeg) % 360) + 360) % 360;
      const last = lastReadoutRef.current;
      if (last.bearing !== rounded) {
        last.bearing = rounded;
        const { padded, cardinal } = formatBearing(rounded);
        if (bearingTextRef.current) bearingTextRef.current.textContent = `${padded}°`;
        if (cardinalTextRef.current) cardinalTextRef.current.textContent = cardinal;
        dialRef.current?.setAttribute(
          'aria-label',
          `Reset camera to default landmark orientation. Current heading ${padded}° ${cardinal}. Drag bezel or use Left/Right arrows to orbit.`
        );
      }
      if (last.tilt !== state.tiltDeg || last.mode !== state.mode) {
        last.tilt = state.tiltDeg;
        last.mode = state.mode;
        if (tiltTextRef.current) {
          tiltTextRef.current.textContent =
            state.mode === 'globe' ? 'POLE' : `${state.tiltDeg}° TILT`;
        }
        setMode(state.mode);
      }
      const nextActive =
        state.mode === 'globe'
          ? null
          : (CARDINAL_TARGETS.find((c) => Math.abs(((rounded - c.deg + 540) % 360) - 180) < 12)
              ?.label ?? null);
      if (last.active !== (nextActive ?? '')) {
        last.active = nextActive ?? '';
        setActiveCardinal(nextActive);
      }
    };

    const tick = (now: number) => {
      if (disposed || document.hidden) {
        raf = 0;
        return;
      }
      const e = getEngine();
      if (e) {
        const state = e.getCompassState();
        latestNextOffsetRef.current = state.nextBearingDeg;
        const current = heading.get();
        const target = shortestWrappedAngle(current, state.needleDeg);
        if (!didInitNeedleRef.current) {
          didInitNeedleRef.current = true;
          heading.jump(target);
          angle.jump(target);
          setRotateAttr(needleRef.current, target);
          setRotateAttr(roseRef.current, target);
        } else if (Math.abs(target - current) > 0.02) {
          heading.set(target);
        }
        if (state.nextBearingDeg !== null) {
          const curAngle = angle.get();
          const offsetChanged =
            lastNextOffset === null || Math.abs(state.nextBearingDeg - lastNextOffset) > 0.02;
          const angleChanged =
            Number.isNaN(lastNextAngle) || Math.abs(curAngle - lastNextAngle) > 0.02;
          if (offsetChanged || angleChanged) {
            lastNextOffset = state.nextBearingDeg;
            lastNextAngle = curAngle;
            setRotateAttr(nextBearingRef.current, curAngle + state.nextBearingDeg);
          }
        } else {
          lastNextOffset = null;
        }
        if (showReadoutRef.current && now - lastTelemetryPush >= 48) {
          lastTelemetryPush = now;
          pushTelemetry(state);
        }
      }
      raf = requestAnimationFrame(tick);
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        if (raf) {
          cancelAnimationFrame(raf);
          raf = 0;
        }
      } else if (!raf && !disposed) {
        raf = requestAnimationFrame(tick);
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    if (!document.hidden) raf = requestAnimationFrame(tick);
    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', onVisibilityChange);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [visible, getEngine, heading, angle]);

  useEffect(() => {
    const el = rootRef.current;
    if (!el || !visible) return undefined;
    const onWheel = (e: WheelEvent) => {
      const engine = getEngine();
      const dir = Math.sign(e.deltaY);
      if (!engine || !dir) return;
      e.preventDefault();
      ambientAudio.playUi('tick');
      engine.rotateCameraAzimuth((dir * Math.PI) / 18);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [getEngine, visible]);

  const snapToHeading = useCallback(
    (deg: number) => {
      const e = getEngine();
      if (!e) return;
      ambientAudio.playUi('tap', { intensity: 0.7 });
      ambientAudio.vibrate(8);
      e.snapCompassHeading(deg);
    },
    [getEngine]
  );

  const resetCameraOrientation = useCallback(() => {
    const e = getEngine();
    if (!e) return;
    ambientAudio.playUi('tap', { intensity: 0.78 });
    ambientAudio.vibrate(10);
    e.resetToDefaultOrientation();
    setResetPulseSeq((s) => s + 1);
    onResetCamera?.();
  }, [getEngine, onResetCamera]);

  const updateHoverMarker = useCallback(
    (bearing: number | null) => {
      const marker = hoverMarkerRef.current;
      if (marker) {
        if (bearing === null) {
          marker.style.opacity = '0';
          didInitHoverRef.current = false;
        } else {
          const targetHover = didInitHoverRef.current
            ? shortestWrappedAngle(hoverHeading.get(), bearing)
            : bearing;
          if (!didInitHoverRef.current) {
            didInitHoverRef.current = true;
            hoverHeading.jump(targetHover);
            hoverAngle.jump(targetHover);
            setRotateAttr(marker, targetHover);
          } else {
            hoverHeading.set(targetHover);
          }
          marker.style.opacity = '1';
        }
      }
      const hint = faceHintRef.current;
      if (hint) {
        if (bearing === null) {
          hint.textContent = '';
          hint.classList.add('hidden');
        } else {
          const { padded, cardinal } = formatBearing(bearing);
          hint.textContent = `Face ${padded}° ${cardinal}`;
          hint.classList.remove('hidden');
        }
      }
    },
    [hoverHeading, hoverAngle]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    const info = pointerToDialInfo(dialRef.current, e.clientX, e.clientY);
    if (!info || !dialRef.current) return;
    dialRef.current.setPointerCapture(e.pointerId);
    dragSession.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastAngle: info.radial > 10 ? Math.atan2(info.ry, info.rx) : null,
      moved: false,
    };
    setDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const sess = dragSession.current;
    const info = pointerToDialInfo(dialRef.current, e.clientX, e.clientY);
    if (!info) return;
    if (!sess) {
      updateHoverMarker(info.radial > 11 ? info.bearing : null);
      return;
    }
    if (sess.pointerId !== e.pointerId) return;
    if (Math.hypot(e.clientX - sess.startX, e.clientY - sess.startY) >= 4) sess.moved = true;
    if (!sess.moved) return;

    const engine = getEngine();
    if (!engine) return;
    let deltaRad: number;
    if (info.radial > 11 && sess.lastAngle !== null) {
      const nextAngle = Math.atan2(info.ry, info.rx);
      deltaRad =
        Math.atan2(Math.sin(nextAngle - sess.lastAngle), Math.cos(nextAngle - sess.lastAngle)) *
        1.15;
      sess.lastAngle = nextAngle;
    } else {
      deltaRad = (e.clientX - sess.lastX) * 0.015;
      sess.lastAngle = info.radial > 11 ? Math.atan2(info.ry, info.rx) : null;
    }
    sess.lastX = e.clientX;
    if (Math.abs(deltaRad) > 1e-4) engine.rotateCameraAzimuth(deltaRad);
  };

  const finishDrag = (e: React.PointerEvent<HTMLButtonElement>, cancelled = false) => {
    const sess = dragSession.current;
    if (!sess || sess.pointerId !== e.pointerId) return;
    if (dialRef.current?.hasPointerCapture(e.pointerId)) {
      dialRef.current.releasePointerCapture(e.pointerId);
    }
    dragSession.current = null;
    setDragging(false);
    if (cancelled || sess.moved) return;

    const info = pointerToDialInfo(dialRef.current, e.clientX, e.clientY);
    if (info && info.radial > 11) {
      snapToHeading(info.bearing);
      updateHoverMarker(info.bearing);
    } else if (coarsePointer) {
      setReadoutPinned((p) => !p);
    } else {
      resetCameraOrientation();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    const engine = getEngine();
    if (!engine) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      e.stopPropagation();
      ambientAudio.playUi('tick');
      engine.rotateCameraAzimuth((e.key === 'ArrowRight' ? 1 : -1) * (Math.PI / 12));
    } else if (e.key === 'Enter' || e.key === ' ' || e.key.toLowerCase() === 'r') {
      e.preventDefault();
      e.stopPropagation();
      resetCameraOrientation();
    } else if (e.key.toLowerCase() === 'n') {
      e.preventDefault();
      e.stopPropagation();
      snapToHeading(0);
    }
  };

  return {
    rootRef,
    dialRef,
    roseRef,
    needleRef,
    nextBearingRef,
    hoverMarkerRef,
    faceHintRef,
    bearingTextRef,
    cardinalTextRef,
    tiltTextRef,
    dragging,
    resetPulseSeq,
    mode,
    activeCardinal,
    showReadout,
    setHovered,
    setFocused,
    updateHoverMarker,
    snapToHeading,
    resetCameraOrientation,
    handlePointerDown,
    handlePointerMove,
    finishDrag,
    handleKeyDown,
  };
}
