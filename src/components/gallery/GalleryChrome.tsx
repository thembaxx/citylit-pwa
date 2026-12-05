import { CaretLeft, CaretRight, Play, X } from '@phosphor-icons/react';
import { m, type MotionValue } from 'motion/react';
import { PRESS_SCALE, SPRING } from '../../lib/motion';
import type { useDrag } from '../../lib/useDrag';
import type { MediaItem } from '../../types/citylit';

export function GalleryHeader({
  landmarkTitle,
  landmarkCity,
  loading,
  usingFallback,
  count,
  reducedMotion,
  onClose,
}: {
  landmarkTitle: string;
  landmarkCity: string;
  loading: boolean;
  usingFallback: boolean;
  count: number;
  reducedMotion?: boolean;
  onClose: () => void;
}) {
  const status = loading
    ? 'Loading photos from Wikimedia Commons…'
    : usingFallback
      ? `${landmarkCity} · Offline 3D views`
      : `${landmarkCity} · ${count} media items`;

  return (
    <div className="flex items-start justify-between gap-3">
      <div>
        <h2 className="font-serif-display italic text-[26px] leading-tight text-[#f3efe6] m-0">
          {landmarkTitle}
        </h2>
        <p className="text-[12.5px] text-[#a9a69e] mt-1.5">{status}</p>
      </div>
      <m.button
        type="button"
        whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
        onClick={onClose}
        aria-label="Close gallery"
        className="w-10 h-10 rounded-full grid place-items-center bg-[#181a22] border border-white/15 text-[#f3efe6] hover:border-[#e8b04a] hover:text-[#e8b04a] cursor-pointer shrink-0"
      >
        <X size={18} />
      </m.button>
    </div>
  );
}

function GalleryPlayBadge() {
  return (
    <span className="absolute inset-0 grid place-items-center bg-black/25">
      <span className="w-14 h-14 rounded-full bg-black/75 border border-white/25 grid place-items-center text-white">
        <Play size={22} weight="fill" />
      </span>
    </span>
  );
}

export function GalleryDeck({
  items,
  cur,
  loading,
  reducedMotion,
  deckDrag,
  stageX,
  onSelect,
  onEnlarge,
}: {
  items: MediaItem[];
  cur: number;
  loading: boolean;
  reducedMotion?: boolean;
  deckDrag: ReturnType<typeof useDrag>;
  stageX: MotionValue<number>;
  onSelect: (next: number) => void;
  onEnlarge: (index: number) => void;
}) {
  const activeItem = items[cur];

  return (
    <m.div
      {...deckDrag}
      style={{ x: stageX, perspective: 1200 }}
      className="relative flex-1 min-h-0 flex items-center justify-center overflow-hidden select-none touch-none"
    >
      {loading && (
        <div className="w-[min(74vw,380px)] aspect-[4/3] rounded-2xl shimmer-bg border border-white/10" />
      )}

      {!loading &&
        items.map((item, idx) => {
          const d = idx - cur;
          if (d === 0 || Math.abs(d) > 3) return null;
          const translateX = d * 190 - Math.sign(d) * 32;
          const translateZ = -Math.abs(d) * 140;
          const rotateY = Math.max(-44, Math.min(44, -d * 24));
          const opacity = Math.max(0.2, 1 - Math.abs(d) * 0.34);

          return (
            <m.div
              key={item.src}
              animate={{ x: translateX, z: translateZ, rotateY, scale: 0.86, opacity }}
              transition={reducedMotion ? { duration: 0 } : SPRING.morph}
              style={{ zIndex: 20 - Math.abs(d) }}
              className="absolute w-[min(74vw,410px)] aspect-[4/3]"
            >
              <m.button
                type="button"
                whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
                onClick={() => onSelect(idx)}
                aria-label={`Show ${item.cap}`}
                className="relative h-full w-full cursor-pointer overflow-hidden rounded-2xl bg-[#141721] border border-white/15 shadow-2xl"
              >
                <img
                  src={item.src}
                  alt={item.cap}
                  className="h-full w-full object-cover pointer-events-none"
                />
                {item.v && <GalleryPlayBadge />}
              </m.button>
            </m.div>
          );
        })}

      {!loading && activeItem && (
        <m.div
          layoutId="gallery-active"
          transition={reducedMotion ? { duration: 0 } : SPRING.morph}
          style={{ zIndex: 20 }}
          className="absolute w-[min(74vw,410px)] aspect-[4/3]"
        >
          <m.button
            type="button"
            whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
            onClick={() => onEnlarge(cur)}
            aria-label={`Enlarge ${activeItem.cap}`}
            className="relative h-full w-full cursor-pointer overflow-hidden rounded-2xl bg-[#141721] border border-white/15 shadow-2xl"
          >
            <img
              src={activeItem.src}
              alt={activeItem.cap}
              className="h-full w-full object-cover pointer-events-none"
            />
            {activeItem.v && <GalleryPlayBadge />}
          </m.button>
        </m.div>
      )}
    </m.div>
  );
}

export function GalleryCaptureBar({
  item,
  items,
  cur,
  reducedMotion,
  onStep,
  onSelect,
}: {
  item: MediaItem;
  items: MediaItem[];
  cur: number;
  reducedMotion?: boolean;
  onStep: (next: number) => void;
  onSelect: (index: number) => void;
}) {
  return (
    <div className="max-w-xl mx-auto w-full text-center space-y-3">
      <div className="flex items-center justify-center gap-3">
        <m.button
          type="button"
          whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
          onClick={() => onStep(cur - 1)}
          disabled={cur === 0}
          aria-label="Previous photo"
          className="w-9 h-9 rounded-full grid place-items-center bg-[#181a22] border border-white/15 text-[#f3efe6] disabled:opacity-35 hover:border-[#e8b04a] cursor-pointer"
        >
          <CaretLeft size={16} />
        </m.button>
        <div className="flex items-center gap-1.5">
          {items.map((entry, idx) => (
            <m.button
              key={entry.src}
              type="button"
              onClick={() => onSelect(idx)}
              aria-label={`Photo ${idx + 1}`}
              className="relative h-2 w-2 rounded-full bg-white/30 cursor-pointer"
            >
              {idx === cur && (
                <m.span
                  layoutId="gallery-dot"
                  className="absolute inset-0 w-5 rounded-full bg-[#e8b04a]"
                  transition={SPRING.snappy}
                />
              )}
            </m.button>
          ))}
        </div>
        <m.button
          type="button"
          whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
          onClick={() => onStep(cur + 1)}
          disabled={cur === items.length - 1}
          aria-label="Next photo"
          className="w-9 h-9 rounded-full grid place-items-center bg-[#181a22] border border-white/15 text-[#f3efe6] disabled:opacity-35 hover:border-[#e8b04a] cursor-pointer"
        >
          <CaretRight size={16} />
        </m.button>
      </div>
      <p className="text-[12.5px] text-[#f3efe6]/90 line-clamp-2 m-0">{item.cap}</p>
      <p className="text-[11px] font-mono text-[#a9a69e] m-0">
        {item.cr ? `${item.cr} · ` : ''}
        {item.lic || 'Wikimedia Commons'}
      </p>
    </div>
  );
}
