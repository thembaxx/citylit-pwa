import { X } from '@phosphor-icons/react';
import { Compass as CompassIcon, MapPin, Tag } from '@phosphor-icons/react';
import { m } from 'motion/react';
import type { LANDMARKS } from '../../data/landmarks';
import { PRESS_SCALE, SPRING } from '../../lib/motion';

function formatCoords([lat, lon]: readonly [number, number]): string {
  const latStr = `${Math.abs(lat).toFixed(2)}°${lat < 0 ? 'S' : 'N'}`;
  const lonStr = `${Math.abs(lon).toFixed(2)}°${lon < 0 ? 'W' : 'E'}`;
  return `${latStr}, ${lonStr}`;
}

export function InfoDrawerHeader({
  lm,
  bestMonths,
  reducedMotion,
  onClose,
}: {
  lm: (typeof LANDMARKS)[number];
  bestMonths: string;
  reducedMotion: boolean;
  onClose: () => void;
}) {
  return (
    <header className="px-5 pt-5 pb-4 border-b border-white/12 flex items-start justify-between gap-3 shrink-0">
      <div className="min-w-0">
        <small className="block text-[#e8b04a] tracking-[0.14em] uppercase text-[11px]">
          {lm.c} · Landmark
        </small>
        <m.h2
          layoutId="landmark-title"
          transition={reducedMotion ? { duration: 0 } : SPRING.morph}
          className="font-serif-display italic text-[28px] leading-[1.15] text-[#f3efe6] mt-1 mb-0"
        >
          {lm.k}
        </m.h2>
        <div className="mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12px] text-[#a9a69e]">
          <span className="inline-flex items-center gap-1 tabular-nums">
            <MapPin size={13} className="text-[#e8b04a]" />
            {formatCoords(lm.coords)}
          </span>
          <span aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-1">
            <CompassIcon size={13} className="text-[#e8b04a]" />
            Best {bestMonths}
          </span>
          <span aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-1">
            <Tag size={13} className="text-[#e8b04a]" />
            {lm.tags.join(' · ')}
          </span>
        </div>
      </div>
      <m.button
        type="button"
        whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
        whileHover={{ borderColor: '#e8b04a', color: '#e8b04a' }}
        onClick={onClose}
        aria-label="Close info drawer"
        className="w-9 h-9 rounded-full grid place-items-center bg-white/[0.06] border border-white/15 text-[#f3efe6] cursor-pointer shrink-0"
      >
        <X size={17} />
      </m.button>
    </header>
  );
}
