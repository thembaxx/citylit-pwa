import { useEffect, useRef } from 'react';
import { AnimatePresence, m } from 'motion/react';
import { ambientAudio } from '../audio/ambientAudio';
import { DURATION, EASE_SMOOTH_OUT, SPRING } from '../lib/motion';
import { resolveTheme } from '../lib/theme';
import type { ThemeSetting } from '../types/citylit';

interface AudioVisualizerBarProps {
  active: boolean;
  theme: ThemeSetting;
  reducedMotion?: boolean;
}

const BAND_COUNT = 16;
const BAR_COUNT = BAND_COUNT * 2 - 1; // 31 symmetric bars radiating from center bass to high wings
const PALETTE_STEPS = 32;

const LIGHT_PALETTE = Array.from({ length: PALETTE_STEPS }, (_, idx) => {
  const energy = idx / (PALETTE_STEPS - 1);
  const alpha = 0.28 + energy * 0.62;
  const r = Math.round(28 + energy * 164);
  const g = Math.round(35 + energy * 88);
  const b = Math.round(48 - energy * 24);
  return `rgba(${r},${g},${b},${alpha.toFixed(3)})`;
});

const DARK_PALETTE = Array.from({ length: PALETTE_STEPS }, (_, idx) => {
  const energy = idx / (PALETTE_STEPS - 1);
  const alpha = 0.28 + energy * 0.62;
  const r = Math.round(232 + energy * 14);
  const g = Math.round(176 + energy * 52);
  const b = Math.round(74 + energy * 102);
  return `rgba(${r},${g},${b},${alpha.toFixed(3)})`;
});

export function AudioVisualizerBar({
  active,
  theme,
  reducedMotion = false,
}: AudioVisualizerBarProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!active) return undefined;
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    const rawBands = new Float32Array(BAND_COUNT);
    const smoothBands = new Float32Array(BAND_COUNT);
    const bandVelocities = new Float32Array(BAND_COUNT);

    let cssW = canvas.clientWidth || 186;
    let cssH = canvas.clientHeight || 11;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      cssW = canvas.clientWidth || 186;
      cssH = canvas.clientHeight || 11;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.round(cssW * dpr));
      canvas.height = Math.max(1, Math.round(cssH * dpr));
    };

    resize();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    ro?.observe(canvas);

    let rafId = 0;
    let pollTimer = 0;
    let lastTime = performance.now();
    let lastDrawTime = 0;
    let paintedSilent = false;
    let disposed = false;
    const resolvedTheme = resolveTheme(theme);
    const palette = resolvedTheme !== 'dark' ? LIGHT_PALETTE : DARK_PALETTE;
    const baselineColor =
      resolvedTheme !== 'dark' ? 'rgba(28, 35, 48, 0.14)' : 'rgba(243, 239, 230, 0.14)';

    const clearPoll = () => {
      if (pollTimer) {
        window.clearTimeout(pollTimer);
        pollTimer = 0;
      }
    };

    const wake = () => {
      if (disposed || document.hidden || rafId) return;
      clearPoll();
      lastTime = performance.now();
      rafId = window.requestAnimationFrame(draw);
    };

    const scheduleSilentPoll = () => {
      if (disposed || document.hidden || pollTimer || !ambientAudio.isEnabled()) return;
      pollTimer = window.setTimeout(() => {
        pollTimer = 0;
        wake();
      }, 250);
    };

    const draw = (now: number) => {
      rafId = 0;
      if (disposed || document.hidden) return;

      const dt = Math.min(0.1, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      // Throttle visual cadence under reduced motion while still reflecting active levels
      if (reducedMotion && now - lastDrawTime < 140) {
        rafId = window.requestAnimationFrame(draw);
        return;
      }
      lastDrawTime = now;

      ambientAudio.sampleFrequencyBars(rawBands);

      const stiffness = reducedMotion ? 90 : 210;
      const damping = reducedMotion ? 22 : 20;
      const stepDt = Math.min(0.032, dt);

      let maxEnergy = 0;
      for (let i = 0; i < BAND_COUNT; i++) {
        const target = rawBands[i];
        const disp = smoothBands[i] - target;
        const accel = -stiffness * disp - damping * bandVelocities[i];
        bandVelocities[i] += accel * stepDt;
        const next = Math.max(0, Math.min(1, smoothBands[i] + bandVelocities[i] * stepDt));
        smoothBands[i] = next;
        if (next > maxEnergy) maxEnergy = next;
        if (target > maxEnergy) maxEnergy = target;
      }

      if (maxEnergy < 0.003) {
        if (paintedSilent) {
          scheduleSilentPoll();
          return;
        }
        paintedSilent = true;
      } else {
        paintedSilent = false;
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cssW, cssH);

      // Ultra-subtle hairline baseline across the visualizer span
      ctx.fillStyle = baselineColor;
      ctx.fillRect(0, cssH - 1, cssW, 1);

      const barWidth = 2;
      const step = (cssW - barWidth) / Math.max(1, BAR_COUNT - 1);
      const centerIdx = BAND_COUNT - 1;
      const minH = 1.5;
      const maxH = Math.max(minH, cssH - 1.5);

      for (let i = 0; i < BAR_COUNT; i++) {
        const bandIdx = Math.abs(i - centerIdx);
        const energy = smoothBands[bandIdx];
        const h = minH + energy * (maxH - minH);
        const x = i * step;
        const y = cssH - h;
        const palIdx = Math.min(
          PALETTE_STEPS - 1,
          Math.max(0, Math.round(energy * (PALETTE_STEPS - 1)))
        );
        ctx.fillStyle = palette[palIdx];
        ctx.beginPath();
        ctx.roundRect(x, y, barWidth, h, 1);
        ctx.fill();
      }

      if (maxEnergy < 0.003) {
        scheduleSilentPoll();
        return;
      }
      rafId = window.requestAnimationFrame(draw);
    };

    const onVisibility = () => {
      if (document.hidden) {
        clearPoll();
        if (rafId) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
        }
        return;
      }
      wake();
    };

    const unsubAudio = ambientAudio.subscribeState(wake);
    document.addEventListener('visibilitychange', onVisibility);
    wake();

    return () => {
      disposed = true;
      unsubAudio();
      document.removeEventListener('visibilitychange', onVisibility);
      clearPoll();
      if (rafId) window.cancelAnimationFrame(rafId);
      ro?.disconnect();
    };
  }, [active, theme, reducedMotion]);

  return (
    <AnimatePresence>
      {active && (
        <m.div
          key="audio-visualizer"
          aria-hidden="true"
          initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 6, scaleX: 0.85 }}
          animate={{ opacity: 1, y: 0, scaleX: 1 }}
          exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 6, scaleX: 0.9 }}
          transition={
            reducedMotion
              ? { duration: 0 }
              : {
                  y: SPRING.card,
                  scaleX: SPRING.card,
                  opacity: { duration: DURATION.fast, ease: EASE_SMOOTH_OUT },
                }
          }
          className="fixed left-1/2 -translate-x-1/2 bottom-[calc(3px+env(safe-area-inset-bottom,0px))] z-20 pointer-events-none select-none"
        >
          <canvas ref={canvasRef} className="block w-[164px] sm:w-[208px] h-[11px]" />
        </m.div>
      )}
    </AnimatePresence>
  );
}
