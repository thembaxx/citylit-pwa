import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import { AnimatePresence, m, useMotionValue } from 'motion/react';
import { ambientAudio } from '../audio/ambientAudio';
import { LANDMARKS } from '../data/landmarks';
import { animate, EASE_SMOOTH_OUT, project, SPRING } from '../lib/motion';
import { useDrag } from '../lib/useDrag';
import { loadLandmarkMedia } from '../services/mediaService';
import type { MediaItem } from '../types/citylit';
import { GalleryCaptureBar, GalleryDeck, GalleryHeader } from './gallery/GalleryChrome';
import { GalleryViewer } from './gallery/GalleryViewer';

interface GalleryModalProps {
  open: boolean;
  index: number;
  captureFallbackShots: (index: number) => MediaItem[];
  reducedMotion?: boolean;
  onClose: () => void;
  onShare: () => void;
}

function clampIndex(next: number, count: number): number {
  if (count <= 0) return 0;
  return Math.max(0, Math.min(count - 1, next));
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

  useEffect(() => {
    ambientAudio.playUi('open');
    return () => ambientAudio.playUi('close');
  }, []);

  const clampCur = useCallback(
    (next: number) => {
      const clamped = clampIndex(next, items.length);
      setCur((prev) => {
        if (clamped !== prev) ambientAudio.playUi(clamped > prev ? 'forward' : 'backward');
        return clamped;
      });
    },
    [items.length]
  );
  const clampView = useCallback(
    (next: number) => {
      const clamped = clampIndex(next, items.length);
      setViewIndex((prev) => {
        if (clamped !== prev) ambientAudio.playUi(clamped > prev ? 'forward' : 'backward');
        return clamped;
      });
    },
    [items.length]
  );

  const onGlobalKey = useEffectEvent((e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      if (viewerOpen) {
        ambientAudio.playUi('collapse');
        setViewerOpen(false);
      } else onClose();
      return;
    }
    const delta = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!delta) return;
    if (viewerOpen) clampView(viewIndex + delta);
    else clampCur(cur + delta);
  });

  useEffect(() => {
    window.addEventListener('keydown', onGlobalKey);
    return () => window.removeEventListener('keydown', onGlobalKey);
  }, []);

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
      className="fixed inset-0 z-50 bg-[#08090d]/98 flex flex-col justify-between p-4 pt-[calc(14px+env(safe-area-inset-top,0px))] pb-[calc(18px+env(safe-area-inset-bottom,0px))]"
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
          ambientAudio.playUi('expand');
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
          onSelect={clampCur}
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
            onClose={() => {
              ambientAudio.playUi('collapse');
              setViewerOpen(false);
            }}
            onShare={onShare}
          />
        )}
      </AnimatePresence>
    </m.div>
  );
}
