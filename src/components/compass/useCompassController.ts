import { useCallback, useEffect, useRef, useState } from 'react';
import { ambientAudio } from '../../audio/ambientAudio';
import type { CitylitEngine } from '../../three/CitylitEngine';
import type { CompassState } from '../../types/citylit';
import {
  CARDINAL_TARGETS,
  COMPASS_SPRINGS,
  computeFlipOffset,
  formatBearing,
  isSpringSettled,
  pointerToDialInfo,
  shortestWrappedAngle,
  type SpringConfig,
  type SpringState,
  stepAnalyticalSpring,
} from './compassMath';

const NOOP = () => {};

function effectiveConfig(config: SpringConfig, reduce: boolean): SpringConfig {
  return reduce ? { response: Math.min(config.response, 0.22), dampingRatio: 1 } : config;
}

function setLayerRotation(el: HTMLElement | null, deg: number) {
  if (!el || !Number.isFinite(deg)) return;
  const rounded = Math.round(deg * 100) / 100;
  el.style.transform = `translate3d(0, 0, 0) rotate(${rounded}deg)`;
}

function setFaceTilt(el: HTMLElement | null, tiltDeg: number) {
  if (!el || !Number.isFinite(tiltDeg)) return;
  if (Math.abs(tiltDeg) < 0.05) {
    el.style.transform = '';
    return;
  }
  const rounded = Math.round(tiltDeg * 100) / 100;
  el.style.transform = `perspective(240px) rotateX(${rounded}deg)`;
}

function setRootFlip(el: HTMLElement | null, x: number, y: number, scale: number) {
  if (!el) return;
  if (Math.abs(x) < 0.15 && Math.abs(y) < 0.15 && Math.abs(scale - 1) < 0.002) {
    el.style.transform = '';
    return;
  }
  const rx = Math.round(x * 10) / 10;
  const ry = Math.round(y * 10) / 10;
  const rs = Math.round(scale * 1000) / 1000;
  el.style.transform = `translate3d(${rx}px, ${ry}px, 0) scale(${rs})`;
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
  const faceRef = useRef<HTMLDivElement>(null);
  const roseRef = useRef<HTMLDivElement>(null);
  const needleRef = useRef<HTMLDivElement>(null);
  const nextBearingRef = useRef<HTMLDivElement>(null);
  const hoverMarkerRef = useRef<HTMLDivElement>(null);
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
  const reduceRef = useRef(reduce);

  useEffect(() => {
    reduceRef.current = reduce;
  }, [reduce]);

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
    lastCardinal: 'N' | 'E' | 'S' | 'W' | null;
    moved: boolean;
  } | null>(null);

  // Unified analytical spring states (single rAF loop, zero duplicate Framer Motion loops).
  const needleSpringRef = useRef<SpringState>({ value: 0, velocity: 0 });
  const roseSpringRef = useRef<SpringState>({ value: 0, velocity: 0 });
  const markerSpringRef = useRef<SpringState>({ value: 0, velocity: 0 });
  const markerTargetRef = useRef<number | null>(null);
  const tiltSpringRef = useRef<SpringState>({ value: 0, velocity: 0 });
  const flipXRef = useRef<SpringState>({ value: 0, velocity: 0 });
  const flipYRef = useRef<SpringState>({ value: 0, velocity: 0 });
  const flipScaleRef = useRef<SpringState>({ value: 1, velocity: 0 });
  const lastModeRef = useRef<CompassState['mode'] | null>(null);
  const didInitNeedleRef = useRef(false);
  const didInitHoverRef = useRef(false);
  const wakeRef = useRef<((graceMs?: number) => void) | null>(null);

  useEffect(() => {
    if (!visible) {
      didInitNeedleRef.current = false;
      didInitHoverRef.current = false;
      lastModeRef.current = null;
      return NOOP;
    }

    let raf = 0;
    let disposed = false;
    let lastNow = 0;
    let lastTelemetryPush = 0;
    let lastWrittenNeedle = Number.NaN;
    let lastWrittenRose = Number.NaN;
    let lastWrittenNext = Number.NaN;
    let lastWrittenMarker = Number.NaN;
    let lastWrittenTilt = Number.NaN;
    let lastWrittenFlipKey = '';
    let lastKnownRect = rootRef.current?.getBoundingClientRect() ?? null;
    let pendingFlipFrame = 0;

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

    let activeUntil = performance.now() + 500;
    const wake = (graceMs = 350) => {
      if (disposed || document.hidden) return;
      const nextUntil = performance.now() + graceMs;
      if (nextUntil > activeUntil) activeUntil = nextUntil;
      if (!raf) {
        lastNow = 0;
        raf = requestAnimationFrame(tick);
      }
    };
    wakeRef.current = wake;

    const triggerOrientationFlip = () => {
      const el = rootRef.current;
      if (!el || reduceRef.current || pendingFlipFrame) return;
      const prevRect = lastKnownRect;
      if (!prevRect) return;
      wake(600);
      // Wait one frame for iOS Safari portrait <-> landscape layout & safe-area-inset to commit.
      pendingFlipFrame = requestAnimationFrame(() => {
        pendingFlipFrame = 0;
        const targetEl = rootRef.current;
        if (!targetEl || disposed) return;
        const savedTransform = targetEl.style.transform;
        targetEl.style.transform = '';
        const nextRect = targetEl.getBoundingClientRect();
        lastKnownRect = nextRect;
        const flip = computeFlipOffset(prevRect, nextRect);
        if (flip) {
          // Stop forwards fill-mode transform on compass-enter so inline FLIP owns the layer.
          targetEl.style.animation = 'none';
          targetEl.style.opacity = '1';
          flipXRef.current.value = flip.dx;
          flipYRef.current.value = flip.dy;
          flipScaleRef.current.value = flip.scale;
          setRootFlip(targetEl, flip.dx, flip.dy, flip.scale);
          // Subtle physical impulse on the floating dial when the phone rotates.
          needleSpringRef.current.velocity += 22;
          roseSpringRef.current.velocity -= 14;
        } else {
          targetEl.style.transform = savedTransform;
        }
        wake(600);
      });
    };

    const tick = (now: number) => {
      if (disposed || document.hidden) {
        raf = 0;
        return;
      }
      const dt = lastNow > 0 ? Math.min(0.05, Math.max(0.001, (now - lastNow) * 0.001)) : 1 / 60;
      lastNow = now;
      const isReduced = reduceRef.current;
      let needsNextFrame = now < activeUntil;

      const e = getEngine();
      if (e) {
        const state = e.getCompassState();
        const needle = needleSpringRef.current;
        const rose = roseSpringRef.current;
        const needleTarget = shortestWrappedAngle(needle.value, state.needleDeg);
        const roseTarget = shortestWrappedAngle(rose.value, state.needleDeg);

        if (!didInitNeedleRef.current) {
          didInitNeedleRef.current = true;
          needle.value = needleTarget;
          needle.velocity = 0;
          rose.value = roseTarget;
          rose.velocity = 0;
          lastModeRef.current = state.mode;
          lastWrittenNeedle = needleTarget;
          lastWrittenRose = roseTarget;
          setLayerRotation(needleRef.current, needleTarget);
          setLayerRotation(roseRef.current, roseTarget);
        } else {
          if (lastModeRef.current !== null && lastModeRef.current !== state.mode && !isReduced) {
            // Tactile detent impulse when switching between diorama, places, and globe.
            needle.velocity += 18;
          }
          lastModeRef.current = state.mode;

          stepAnalyticalSpring(
            needle,
            needleTarget,
            effectiveConfig(COMPASS_SPRINGS.needle, isReduced),
            dt
          );
          stepAnalyticalSpring(
            rose,
            roseTarget,
            effectiveConfig(COMPASS_SPRINGS.rose, isReduced),
            dt
          );

          if (isSpringSettled(needle, needleTarget)) {
            needle.value = needleTarget;
            needle.velocity = 0;
          } else {
            needsNextFrame = true;
          }
          if (isSpringSettled(rose, roseTarget)) {
            rose.value = roseTarget;
            rose.velocity = 0;
          } else {
            needsNextFrame = true;
          }

          if (
            Number.isNaN(lastWrittenNeedle) ||
            Math.abs(needle.value - lastWrittenNeedle) > 0.02
          ) {
            lastWrittenNeedle = needle.value;
            setLayerRotation(needleRef.current, needle.value);
          }
          if (Number.isNaN(lastWrittenRose) || Math.abs(rose.value - lastWrittenRose) > 0.02) {
            lastWrittenRose = rose.value;
            setLayerRotation(roseRef.current, rose.value);
          }
        }

        if (state.nextBearingDeg !== null) {
          const nextDeg = needle.value + state.nextBearingDeg;
          if (Number.isNaN(lastWrittenNext) || Math.abs(nextDeg - lastWrittenNext) > 0.02) {
            lastWrittenNext = nextDeg;
            setLayerRotation(nextBearingRef.current, nextDeg);
          }
        } else {
          lastWrittenNext = Number.NaN;
        }

        // Subtle 2.5D dial tilt tracking 3D camera pitch.
        const targetTilt = isReduced ? 0 : Math.max(-10, Math.min(10, (state.tiltDeg - 22) * 0.24));
        const tilt = tiltSpringRef.current;
        stepAnalyticalSpring(
          tilt,
          targetTilt,
          effectiveConfig(COMPASS_SPRINGS.tilt, isReduced),
          dt
        );
        if (isSpringSettled(tilt, targetTilt, 0.04, 0.08)) {
          tilt.value = targetTilt;
          tilt.velocity = 0;
        } else {
          needsNextFrame = true;
        }
        if (Number.isNaN(lastWrittenTilt) || Math.abs(tilt.value - lastWrittenTilt) > 0.05) {
          lastWrittenTilt = tilt.value;
          setFaceTilt(faceRef.current, tilt.value);
        }

        if (showReadoutRef.current && now - lastTelemetryPush >= 48) {
          lastTelemetryPush = now;
          pushTelemetry(state);
        }
      }

      // Hover / tap marker spring (integrated in the same unified rAF loop).
      if (markerTargetRef.current !== null) {
        const marker = markerSpringRef.current;
        stepAnalyticalSpring(
          marker,
          markerTargetRef.current,
          effectiveConfig(COMPASS_SPRINGS.marker, isReduced),
          dt
        );
        if (isSpringSettled(marker, markerTargetRef.current)) {
          marker.value = markerTargetRef.current;
          marker.velocity = 0;
        } else {
          needsNextFrame = true;
        }
        if (Number.isNaN(lastWrittenMarker) || Math.abs(marker.value - lastWrittenMarker) > 0.02) {
          lastWrittenMarker = marker.value;
          setLayerRotation(hoverMarkerRef.current, marker.value);
        }
      }

      // Viewport orientation-change FLIP spring settle.
      const fx = flipXRef.current;
      const fy = flipYRef.current;
      const fs = flipScaleRef.current;
      const flipActive =
        !isSpringSettled(fx, 0, 0.15, 0.5) ||
        !isSpringSettled(fy, 0, 0.15, 0.5) ||
        !isSpringSettled(fs, 1, 0.002, 0.01);
      if (flipActive) {
        needsNextFrame = true;
        const orientCfg = effectiveConfig(COMPASS_SPRINGS.orientation, isReduced);
        stepAnalyticalSpring(fx, 0, orientCfg, dt);
        stepAnalyticalSpring(fy, 0, orientCfg, dt);
        stepAnalyticalSpring(fs, 1, orientCfg, dt);
        const key = `${fx.value.toFixed(1)},${fy.value.toFixed(1)},${fs.value.toFixed(3)}`;
        if (key !== lastWrittenFlipKey) {
          lastWrittenFlipKey = key;
          setRootFlip(rootRef.current, fx.value, fy.value, fs.value);
        }
      } else if (lastWrittenFlipKey !== '') {
        fx.value = 0;
        fx.velocity = 0;
        fy.value = 0;
        fy.velocity = 0;
        fs.value = 1;
        fs.velocity = 0;
        lastWrittenFlipKey = '';
        setRootFlip(rootRef.current, 0, 0, 1);
        lastKnownRect = rootRef.current?.getBoundingClientRect() ?? lastKnownRect;
      }

      if (needsNextFrame || dragSession.current !== null) {
        raf = requestAnimationFrame(tick);
      } else {
        raf = 0;
        lastNow = 0;
      }
    };

    const onPointerWake = () => wake(650);
    const onKeyWake = () => wake(500);
    const onVisibilityChange = () => {
      if (document.hidden) {
        if (raf) {
          cancelAnimationFrame(raf);
          raf = 0;
        }
        lastNow = 0;
      } else {
        wake(450);
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('orientationchange', triggerOrientationFlip);
    window.addEventListener('resize', triggerOrientationFlip, { passive: true });
    window.visualViewport?.addEventListener('resize', triggerOrientationFlip, { passive: true });
    window.addEventListener('pointerdown', onPointerWake, { passive: true });
    window.addEventListener('pointermove', onPointerWake, { passive: true });
    window.addEventListener('wheel', onPointerWake, { passive: true });
    window.addEventListener('touchmove', onPointerWake, { passive: true });
    window.addEventListener('keydown', onKeyWake, { passive: true });
    wake(600);

    return () => {
      disposed = true;
      wakeRef.current = null;
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('orientationchange', triggerOrientationFlip);
      window.removeEventListener('resize', triggerOrientationFlip);
      window.visualViewport?.removeEventListener('resize', triggerOrientationFlip);
      window.removeEventListener('pointerdown', onPointerWake);
      window.removeEventListener('pointermove', onPointerWake);
      window.removeEventListener('wheel', onPointerWake);
      window.removeEventListener('touchmove', onPointerWake);
      window.removeEventListener('keydown', onKeyWake);
      if (pendingFlipFrame) cancelAnimationFrame(pendingFlipFrame);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [visible, getEngine]);

  useEffect(() => {
    if (showReadout) wakeRef.current?.(450);
  }, [showReadout]);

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
      const norm = ((deg % 360) + 360) % 360;
      const isTrueNorth = Math.min(norm, 360 - norm) <= 12;
      ambientAudio.playUi('tap', { intensity: isTrueNorth ? 0.85 : 0.72 });
      ambientAudio.haptic(isTrueNorth ? 'cardinalN' : 'cardinal');
      e.snapCompassHeading(deg);
      wakeRef.current?.(900);
    },
    [getEngine]
  );

  const resetCameraOrientation = useCallback(() => {
    const e = getEngine();
    if (!e) return;
    ambientAudio.playUi('tap', { intensity: 0.78 });
    ambientAudio.haptic('reset');
    e.resetToDefaultOrientation();
    setResetPulseSeq((s) => s + 1);
    wakeRef.current?.(900);
    onResetCamera?.();
  }, [getEngine, onResetCamera]);

  const updateHoverMarker = useCallback((bearing: number | null) => {
    wakeRef.current?.(450);
    const marker = hoverMarkerRef.current;
    if (marker) {
      if (bearing === null) {
        marker.style.opacity = '0';
        markerTargetRef.current = null;
        didInitHoverRef.current = false;
      } else {
        const targetHover = didInitHoverRef.current
          ? shortestWrappedAngle(markerSpringRef.current.value, bearing)
          : bearing;
        markerTargetRef.current = targetHover;
        if (!didInitHoverRef.current) {
          didInitHoverRef.current = true;
          markerSpringRef.current.value = targetHover;
          markerSpringRef.current.velocity = 0;
          setLayerRotation(marker, targetHover);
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
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    const info = pointerToDialInfo(dialRef.current, e.clientX, e.clientY);
    if (!info || !dialRef.current) return;
    dialRef.current.setPointerCapture(e.pointerId);
    const initialCardinal =
      CARDINAL_TARGETS.find((c) => Math.abs(((info.bearing - c.deg + 540) % 360) - 180) <= 9)
        ?.label ?? null;
    dragSession.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastAngle: info.radial > 10 ? Math.atan2(info.ry, info.rx) : null,
      lastCardinal: initialCardinal,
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
    if (info.radial > 11) {
      const crossed =
        CARDINAL_TARGETS.find((c) => Math.abs(((info.bearing - c.deg + 540) % 360) - 180) <= 9)
          ?.label ?? null;
      if (crossed && crossed !== sess.lastCardinal) {
        sess.lastCardinal = crossed;
        ambientAudio.playUi('tick');
        ambientAudio.haptic(crossed === 'N' ? 'cardinal' : 'tick');
      } else if (!crossed && sess.lastCardinal) {
        sess.lastCardinal = null;
      }
    }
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
    faceRef,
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
