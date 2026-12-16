import { CaretLeft, CaretRight, ShareNetwork, X } from '@phosphor-icons/react';
import { useRef } from 'react';
import { m, useMotionValue } from 'motion/react';
import { ambientAudio } from '../../audio/ambientAudio';
import { applyRubberBand, animate, PRESS_SCALE, project, SPRING } from '../../lib/motion';
import { useDrag } from '../../lib/useDrag';
import type { MediaItem } from '../../types/citylit';

export interface GalleryViewerProps {
  item: MediaItem;
  landmarkIndex: number;
  total: number;
  viewIndex: number;
  reducedMotion?: boolean;
  onNavigate: (next: number) => void;
  onClose: () => void;
  onShare: () => void;
}

export function GalleryViewer({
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
            onClick={() => {
              ambientAudio.playUi('confirm');
              onShare();
            }}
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
