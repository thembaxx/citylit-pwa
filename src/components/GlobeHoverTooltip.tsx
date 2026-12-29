import { AnimatePresence, m } from 'motion/react';
import { LANDMARKS } from '../data/landmarks';
import { createEphemeralStore, useEphemeralStore } from '../lib/ephemeralStore';
import { DURATION, EASE_SMOOTH_OUT } from '../lib/motion';

export interface GlobeHoverState {
  index: number;
  x: number;
  y: number;
}

export const globeHoverStore = createEphemeralStore<GlobeHoverState | null>(null);

interface GlobeHoverTooltipProps {
  globeOpen: boolean;
  visited: Set<number>;
  reducedMotion: boolean;
}

export function GlobeHoverTooltip({ globeOpen, visited, reducedMotion }: GlobeHoverTooltipProps) {
  const globeHover = useEphemeralStore(globeHoverStore);

  return (
    <AnimatePresence>
      {globeOpen && globeHover && LANDMARKS[globeHover.index] && (
        <m.div
          key={globeHover.index}
          role="status"
          initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 4 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
          transition={{ duration: reducedMotion ? 0 : DURATION.micro, ease: EASE_SMOOTH_OUT }}
          className="pointer-events-none fixed z-30 max-w-[228px] -translate-y-full rounded-xl border border-white/15 bg-[#121319]/95 px-2.5 py-1.5 text-[12px] leading-tight text-[#f3efe6] shadow-xl"
          style={{
            left: Math.min(window.innerWidth - 240, Math.max(12, globeHover.x + 14)),
            top: Math.max(72, globeHover.y - 8),
          }}
        >
          <span className="font-semibold text-[#e8b04a]">{LANDMARKS[globeHover.index].k}</span>
          <span className="block text-[11px] text-white/65">
            {LANDMARKS[globeHover.index].c}
            {LANDMARKS[globeHover.index].biome ? ` · ${LANDMARKS[globeHover.index].biome}` : ''}
            {visited.has(globeHover.index) ? ' · visited' : ''}
          </span>
        </m.div>
      )}
    </AnimatePresence>
  );
}
