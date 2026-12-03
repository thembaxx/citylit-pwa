import { CaretLeft, CaretRight, Play, ShareNetwork, X } from '@phosphor-icons/react';
import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import { AnimatePresence, m, useMotionValue, type MotionValue } from 'motion/react';
import { LANDMARKS } from '../data/landmarks';
import { loadLandmarkMedia } from '../services/mediaService';
import type { MediaItem } from '../types/citylit';
import {
  animate,
  applyRubberBand,
  EASE_SMOOTH_OUT,
  PRESS_SCALE,
  project,
  SPRING,
} from '../lib/motion';
import { useDrag } from '../lib/useDrag';

interface GalleryModalProps {
  open: boolean;
  index: number;
  captureFallbackShots: (index: number) => MediaItem[];
  reducedMotion?: boolean;
  onClose: () => void;
  onShare: () => void;
}

export function GalleryModal({
  open,
  index,
  captureFallbackShots,
  reducedMotion = false,
  onClose,
  onShare,
}: GalleryModalProps) {
  if (!open) return null;
  return (
    <GalleryDialog
      key={index}
      index={index}
      captureFallbackShots={captureFallbackShots}
      reducedMotion={reducedMotion}
      onClose={onClose}
      onShare={onShare}
    />
  );
}

function GalleryDialog({
  index,
  captureFallbackShots,
  reducedMotion,
  onClose,
  onShare,
}: Omit<GalleryModalProps, 'open'>) {
  const [items, setItems] = useState<MediaItem[]>([]);
  const [cur, setCur] = useState(0);
  const [loading, setLoading] = useState(true);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [viewIndex, setViewIndex] = useState(0);
  const [usingFallback, setUsingFallback] = useState(false);
  const stageX = useMotionValue(0);
  const dragOrigin = useRef(0);

  useEffect(() => {
    let cancelled = false;
    const commit = (media: MediaItem[], fallback: boolean) => {
      if (cancelled) return;
      setItems(media);
      setUsingFallback(fallback);
      setLoading(false);
    };
    loadLandmarkMedia(index)
      .then((media) => commit(media, false))
      .catch(() => commit(captureFallbackShots(index), true));
    return () => {
      cancelled = true;
    };
  }, [index, captureFallbackShots]);

  const clampCur = useCallback(
    (next: number) => setCur(clampIndex(next, items.length)),
    [items.length]
  );
  const clampView = useCallback(
    (next: number) => setViewIndex(clampIndex(next, items.length)),
    [items.length]
  );

  // Effect event keeps the listener subscribed once while still reading the
  // latest viewer state on every key press.
  const onGlobalKey = useEffectEvent((e: KeyboardEvent) => {
    applyGalleryKey(e, viewerOpen, {
      cur,
      viewIndex,
      close: onClose,
      setCur: clampCur,
      setView: clampView,
      closeViewer: () => setViewerOpen(false),
    });
  });

  useEffect(() => {
    window.addEventListener('keydown', onGlobalKey);
    return () => window.removeEventListener('keydown', onGlobalKey);
  }, []);

  // Flick the deck horizontally; release velocity carries the m.
  const deckDrag = useDrag({
    lockAxis: 'x',
    onStart: () => {
      stageX.stop();
      dragOrigin.current = stageX.get();
    },
    onMove: (delta) => stageX.set(dragOrigin.current + delta.x * 0.8),
    onEnd: (velocity) => {
      const landing = stageX.get() + project(velocity.x * 0.6);
      if (Math.abs(landing) > 60) clampCur(cur + (landing < 0 ? 1 : -1));
      animate(stageX, 0, { ...SPRING.surface, velocity: velocity.x });
    },
  });

  const lm = LANDMARKS[index];
  const activeItem = items[cur];
  const fullItem = items[viewIndex];

  return (
    <m.div
      role="dialog"
      aria-label={`${lm.k} photo gallery`}
      initial={reducedMotion ? { opacity: 0 } : { opacity: 0, filter: 'blur(3px)' }}
      animate={{ opacity: 1, filter: 'blur(0px)' }}
      exit={{ opacity: 0 }}
      transition={{ duration: reducedMotion ? 0 : 0.35, ease: EASE_SMOOTH_OUT }}
      className="fixed inset-0 z-50 bg-[#08090d]/98 backdrop-blur-sm flex flex-col justify-between p-4 pt-[calc(14px+env(safe-area-inset-top,0px))] pb-[calc(18px+env(safe-area-inset-bottom,0px))]"
    >
      <GalleryHeader
        landmarkTitle={lm.k}
        landmarkCity={lm.c}
        loading={loading}
        usingFallback={usingFallback}
        count={items.length}
        reducedMotion={reducedMotion}
        onClose={onClose}
      />

      <GalleryDeck
        items={items}
        cur={cur}
        loading={loading}
        reducedMotion={reducedMotion}
        deckDrag={deckDrag}
        stageX={stageX}
        onSelect={clampCur}
        onEnlarge={(idx) => {
          setViewIndex(idx);
          setViewerOpen(true);
        }}
      />
      {!loading && activeItem && (
        <GalleryCaptureBar
          item={activeItem}
          items={items}
          cur={cur}
          reducedMotion={reducedMotion}
          onStep={clampCur}
          onSelect={setCur}
        />
      )}

      <AnimatePresence>
        {viewerOpen && (
          <GalleryViewer
            item={fullItem}
            landmarkIndex={index}
            total={items.length}
            viewIndex={viewIndex}
            reducedMotion={reducedMotion}
            onNavigate={clampView}
            onClose={() => setViewerOpen(false)}
            onShare={onShare}
          />
        )}
      </AnimatePresence>
    </m.div>
  );
}

interface GalleryViewerProps {
  item: MediaItem;
  landmarkIndex: number;
  total: number;
  viewIndex: number;
  reducedMotion?: boolean;
  onNavigate: (next: number) => void;
  onClose: () => void;
  onShare: () => void;
}

// Fullscreen viewer: pulling down dismisses, sideways arrows page through media.
function GalleryViewer({
  item,
  landmarkIndex,
  total,
  viewIndex,
  reducedMotion,
  onNavigate,
  onClose,
  onShare,
}: GalleryViewerProps) {
  const viewerY = useMotionValue(0);
  const viewerOrigin = useRef(0);

  const viewerDrag = useDrag({
    lockAxis: 'y',
    onStart: () => {
      viewerY.stop();
      viewerOrigin.current = viewerY.get();
    },
    onMove: (delta) => {
      const y = viewerOrigin.current + delta.y;
      viewerY.set(y > 0 ? y : -applyRubberBand(-y, 0, 0, 240));
    },
    onEnd: (velocity) => {
      const landing = viewerY.get() + project(velocity.y * 0.7);
      if (landing > 120) onClose();
      animate(viewerY, 0, { ...SPRING.surface, velocity: velocity.y });
    },
  });

  return (
    <m.div
      key="viewer"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: reducedMotion ? 0 : 0.25 }}
      className="fixed inset-0 z-60 bg-[#050609] flex flex-col justify-between p-4 pt-[calc(14px+env(safe-area-inset-top,0px))] pb-[calc(18px+env(safe-area-inset-bottom,0px))]"
    >
      <m.div
        {...viewerDrag}
        style={{ y: viewerY }}
        className="flex items-center justify-between gap-2 touch-none"
      >
        <span className="text-[13px] font-mono tabular-nums text-[#a9a69e]">
          {viewIndex + 1} / {total}
        </span>
        <div className="flex items-center gap-2">
          <m.button
            type="button"
            whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
            onClick={onShare}
            aria-label="Share landmark"
            className="w-10 h-10 rounded-full grid place-items-center bg-[#181a22] border border-white/15 text-[#f3efe6] hover:border-[#e8b04a] cursor-pointer"
          >
            <ShareNetwork size={18} />
          </m.button>
          <m.button
            type="button"
            whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
            onClick={onClose}
            aria-label="Close fullscreen photo"
            className="w-10 h-10 rounded-full grid place-items-center bg-[#181a22] border border-white/15 text-[#f3efe6] hover:border-[#e8b04a] cursor-pointer"
          >
            <X size={18} />
          </m.button>
        </div>
      </m.div>

      <div className="flex items-center justify-center">
        <m.div
          layoutId={`gallery-${landmarkIndex}-${viewIndex}`}
          transition={reducedMotion ? { duration: 0 } : SPRING.morph}
          className="max-w-full flex items-center justify-center"
        >
          {item.v ? (
            <video
              src={item.full}
              controls
              muted
              autoPlay
              playsInline
              className="max-w-full max-h-[70dvh] rounded-xl"
            />
          ) : (
            <img
              src={item.full || item.src}
              alt={item.cap}
              className="max-w-full max-h-[70dvh] object-contain rounded-xl"
            />
          )}
        </m.div>
      </div>

      <div className="flex items-center justify-between gap-3 max-w-2xl mx-auto w-full">
        <m.button
          type="button"
          whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
          onClick={() => onNavigate(viewIndex - 1)}
          disabled={viewIndex === 0}
          aria-label="Previous image"
          className="w-10 h-10 rounded-full grid place-items-center bg-[#181a22] border border-white/15 text-[#f3efe6] disabled:opacity-35 cursor-pointer shrink-0"
        >
          <CaretLeft size={18} />
        </m.button>
        <div className="text-center min-w-0">
          <p className="text-[13px] text-[#f3efe6] line-clamp-2 m-0">{item.cap}</p>
          {item.page && (
            <a
              href={item.page}
              target="_blank"
              rel="noreferrer"
              className="text-[11px] text-[#e8b04a] underline"
            >
              Source & license ({item.lic || 'Commons'})
            </a>
          )}
        </div>
        <m.button
          type="button"
          whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
          onClick={() => onNavigate(viewIndex + 1)}
          disabled={viewIndex === total - 1}
          aria-label="Next image"
          className="w-10 h-10 rounded-full grid place-items-center bg-[#181a22] border border-white/15 text-[#f3efe6] disabled:opacity-35 cursor-pointer shrink-0"
        >
          <CaretRight size={18} />
        </m.button>
      </div>
    </m.div>
  );
}

interface GalleryCaptureBarProps {
  item: MediaItem;
  items: MediaItem[];
  cur: number;
  reducedMotion?: boolean;
  onStep: (next: number) => void;
  onSelect: (index: number) => void;
}

function GalleryCaptureBar({
  item,
  items,
  cur,
  reducedMotion,
  onStep,
  onSelect,
}: GalleryCaptureBarProps) {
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

function clampIndex(next: number, count: number): number {
  if (count <= 0) return 0;
  return Math.max(0, Math.min(count - 1, next));
}

interface GalleryKeyActions {
  cur: number;
  viewIndex: number;
  close: () => void;
  setCur: (next: number) => void;
  setView: (next: number) => void;
  closeViewer: () => void;
}

// One keyboard map for both deck and viewer so the listeners stay in one place.
function applyGalleryKey(e: KeyboardEvent, viewerOpen: boolean, actions: GalleryKeyActions) {
  if (e.key === 'Escape') {
    if (viewerOpen) actions.closeViewer();
    else actions.close();
    return;
  }
  const delta = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
  if (!delta) return;
  if (viewerOpen) actions.setView(actions.viewIndex + delta);
  else actions.setCur(actions.cur + delta);
}

interface GalleryHeaderProps {
  landmarkTitle: string;
  landmarkCity: string;
  loading: boolean;
  usingFallback: boolean;
  count: number;
  reducedMotion?: boolean;
  onClose: () => void;
}

function galleryStatus({
  loading,
  usingFallback,
  city,
  count,
}: {
  loading: boolean;
  usingFallback: boolean;
  city: string;
  count: number;
}) {
  if (loading) return 'Loading photos from Wikimedia Commons…';
  if (usingFallback) return `${city} · Offline 3D views`;
  return `${city} · ${count} media items`;
}

function GalleryHeader({
  landmarkTitle,
  landmarkCity,
  loading,
  usingFallback,
  count,
  reducedMotion,
  onClose,
}: GalleryHeaderProps) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div>
        <h2 className="font-serif-display italic text-[26px] leading-tight text-[#f3efe6] m-0">
          {landmarkTitle}
        </h2>
        <p className="text-[12.5px] text-[#a9a69e] mt-1.5">
          {galleryStatus({ loading, usingFallback, city: landmarkCity, count })}
        </p>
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

interface GalleryDeckProps {
  items: MediaItem[];
  cur: number;
  loading: boolean;
  reducedMotion?: boolean;
  deckDrag: ReturnType<typeof useDrag>;
  stageX: MotionValue<number>;
  onSelect: (next: number) => void;
  onEnlarge: (index: number) => void;
}

function GalleryDeck({
  items,
  cur,
  loading,
  reducedMotion,
  deckDrag,
  stageX,
  onSelect,
  onEnlarge,
}: GalleryDeckProps) {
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

function GalleryPlayBadge() {
  return (
    <span className="absolute inset-0 grid place-items-center bg-black/25">
      <span className="w-14 h-14 rounded-full bg-black/75 border border-white/25 grid place-items-center text-white">
        <Play size={22} weight="fill" />
      </span>
    </span>
  );
}
