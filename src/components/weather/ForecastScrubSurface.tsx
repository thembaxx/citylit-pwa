import { useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, m } from 'motion/react';
import { ambientAudio } from '../../audio/ambientAudio';
import { resolveSlotHour } from '../../lib/forecastChart';
import { SPRING } from '../../lib/motion';
import type { ForecastSlot } from '../../types/citylit';

interface ForecastScrubSurfaceProps {
  slots: ForecastSlot[];
  activeTimeHour?: number;
  reducedMotion: boolean;
  onHoverIndex: (index: number | null) => void;
  onSelectHour?: (hour: number) => void;
  children: ReactNode;
}

/**
 * Pointer-scrubbing surface wrapping the forecast curve so dragging sideways
 * smoothly previews sky time across the day with tactile tick detents.
 */
export function ForecastScrubSurface({
  slots,
  activeTimeHour,
  reducedMotion,
  onHoverIndex,
  onSelectHour,
  children,
}: ForecastScrubSurfaceProps) {
  const scrubRef = useRef<HTMLDivElement>(null);
  const lastHourRef = useRef<number | null>(null);
  const [scrubbing, setScrubbing] = useState(false);
  const [scrubLabel, setScrubLabel] = useState<string | null>(null);

  const applyPointer = (clientX: number) => {
    const el = scrubRef.current;
    if (!el || slots.length === 0) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const slotIdx = Math.min(slots.length - 1, Math.round(ratio * (slots.length - 1)));
    const firstHour = resolveSlotHour(slots[0], activeTimeHour ?? 12);
    const lastHourRaw = resolveSlotHour(slots[slots.length - 1], activeTimeHour ?? 12);
    const span = lastHourRaw >= firstHour ? lastHourRaw - firstHour : lastHourRaw + 24 - firstHour;
    const hour = (((firstHour + span * ratio) % 24) + 24) % 24;
    const hh = Math.floor(hour);
    const mm = Math.round((hour - hh) * 2) * 30;
    const normH = mm === 60 ? (hh + 1) % 24 : hh;
    const normM = mm === 60 ? 0 : mm;
    onHoverIndex(slotIdx);
    setScrubLabel(`${String(normH).padStart(2, '0')}:${String(normM).padStart(2, '0')}`);
    const snapped = normH + normM / 60;
    if (lastHourRef.current !== snapped) {
      lastHourRef.current = snapped;
      ambientAudio.playUi('tick', { intensity: 0.35 });
      ambientAudio.haptic('tick');
      onSelectHour?.(snapped);
    }
  };

  const endScrub = () => {
    setScrubbing(false);
    setScrubLabel(null);
    onHoverIndex(null);
    lastHourRef.current = null;
  };

  return (
    <div
      ref={scrubRef}
      onPointerDown={(e) => {
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        e.currentTarget.setPointerCapture(e.pointerId);
        setScrubbing(true);
        applyPointer(e.clientX);
      }}
      onPointerMove={(e) => {
        if (scrubbing) applyPointer(e.clientX);
      }}
      onPointerUp={endScrub}
      onPointerCancel={endScrub}
      className="relative touch-none select-none cursor-ew-resize"
      title="Drag sideways to scrub sky time"
    >
      <AnimatePresence>
        {scrubbing && scrubLabel && (
          <m.div
            key="scrub-pill"
            initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 4, scale: 0.92 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 2, scale: 0.94 }}
            transition={reducedMotion ? { duration: 0 } : SPRING.snappy}
            className="pointer-events-none absolute -top-2 right-1 z-10 rounded-full border border-[#e8b04a]/60 bg-[#121319]/95 px-2 py-0.5 font-mono text-[9.5px] tabular-nums text-[#e8b04a] shadow-md"
          >
            {scrubLabel} · Release to jump
          </m.div>
        )}
      </AnimatePresence>
      {children}
    </div>
  );
}
