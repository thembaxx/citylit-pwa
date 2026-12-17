import { PawPrint, X } from '@phosphor-icons/react';
import { m } from 'motion/react';
import type { WildlifeSpot } from '../data/wildlife';
import { toastVariants } from '../lib/motion';

interface WildlifeSightingToastProps {
  spot: WildlifeSpot;
  isNew: boolean;
  sightedCount: number;
  totalCount: number;
  reducedMotion?: boolean;
  onDismiss: () => void;
}

export function WildlifeSightingToast({
  spot,
  isNew,
  sightedCount,
  totalCount,
  reducedMotion = false,
  onDismiss,
}: WildlifeSightingToastProps) {
  return (
    <m.div
      key={`wildlife-${spot.id}`}
      role="status"
      variants={toastVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      transition={reducedMotion ? { duration: 0 } : undefined}
      className="fixed left-[calc(0.875rem+env(safe-area-inset-left,0px))] bottom-[calc(var(--cl-card-h,218px)+env(safe-area-inset-bottom,0px)+26px)] z-20 w-[min(532px,calc(100vw-28px))] px-4 py-3 bg-[#121319]/95 border border-[#5cd6a9]/55 rounded-2xl text-[13px] text-[#f3efe6] flex items-start gap-3 shadow-xl"
    >
      <div className="w-8 h-8 rounded-full grid place-items-center bg-[#38c793]/18 border border-[#5cd6a9]/50 text-[#7de3bc] shrink-0 mt-0.5">
        <PawPrint size={16} weight="fill" />
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] uppercase tracking-[0.11em] text-[#7de3bc] mb-0.5">
          <span>{isNew ? 'New Wildlife Sighting' : 'Field Guide Sighting'}</span>
          <span aria-hidden="true" className="text-white/30">
            ·
          </span>
          <span className="font-mono tabular-nums text-[#a9a69e] normal-case tracking-normal">
            {sightedCount}/{totalCount} species logged
          </span>
        </div>
        <div className="font-semibold text-[#f3efe6]">{spot.label}</div>
        <p className="m-0 mt-0.5 text-[12.5px] leading-snug text-[#d6d1c6]">{spot.fact}</p>
      </div>
      <button
        type="button"
        aria-label="Dismiss wildlife sighting card"
        onClick={onDismiss}
        className="w-7 h-7 rounded-lg grid place-items-center text-[#a9a69e] hover:text-[#f3efe6] hover:bg-white/[0.08] cursor-pointer shrink-0"
      >
        <X size={14} />
      </button>
    </m.div>
  );
}
