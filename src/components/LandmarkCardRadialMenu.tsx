import {
  BookmarkSimple,
  Camera,
  GlobeHemisphereEast,
  Heart,
  Images,
  Info,
  ShareNetwork,
} from '@phosphor-icons/react';
import { AnimatePresence, m } from 'motion/react';
import { ambientAudio } from '../audio/ambientAudio';
import { SPRING } from '../lib/motion';

interface LandmarkCardRadialMenuProps {
  radialPos: { x: number; y: number } | null;
  isFavorite: boolean;
  reducedMotion: boolean;
  onClose: () => void;
  onToggleFavorite: () => void;
  onOpenInfo: () => void;
  onOpenGallery: () => void;
  onOpenPostcard: () => void;
  onOpenGlobe: () => void;
  onShare: () => void;
}

export function LandmarkCardRadialMenu({
  radialPos,
  isFavorite,
  reducedMotion,
  onClose,
  onToggleFavorite,
  onOpenInfo,
  onOpenGallery,
  onOpenPostcard,
  onOpenGlobe,
  onShare,
}: LandmarkCardRadialMenuProps) {
  const actions = [
    {
      label: isFavorite ? 'Saved' : 'Save',
      icon: isFavorite ? BookmarkSimple : Heart,
      onClick: onToggleFavorite,
      posClass: '-translate-x-1/2 -translate-y-[84px]',
    },
    {
      label: 'Details',
      icon: Info,
      onClick: onOpenInfo,
      posClass: 'translate-x-[50px] -translate-y-[66px]',
    },
    {
      label: 'Photos',
      icon: Images,
      onClick: onOpenGallery,
      posClass: 'translate-x-[68px] -translate-y-1/2',
    },
    {
      label: 'Postcard',
      icon: Camera,
      onClick: onOpenPostcard,
      posClass: 'translate-x-[38px] translate-y-[42px]',
    },
    {
      label: 'Globe',
      icon: GlobeHemisphereEast,
      onClick: onOpenGlobe,
      posClass: '-translate-x-[108px] -translate-y-1/2',
    },
    {
      label: 'Share',
      icon: ShareNetwork,
      onClick: () => {
        ambientAudio.playUi('confirm');
        onShare();
      },
      posClass: '-translate-x-[86px] -translate-y-[66px]',
    },
  ];

  return (
    <AnimatePresence key="radial-actions">
      {radialPos && (
        <m.div
          key="radial-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          onClick={onClose}
          className="fixed inset-0 z-40 bg-black/50"
        >
          <div className="fixed w-0 h-0" style={{ left: radialPos.x, top: radialPos.y }}>
            {actions.map((act, idx) => {
              const Icon = act.icon;
              return (
                <m.button
                  key={act.label}
                  type="button"
                  style={{ transformOrigin: 'bottom right' }}
                  initial={{ opacity: 0, scale: 0.92, x: 0, y: 0 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.92 }}
                  transition={{ ...SPRING.pop, delay: reducedMotion ? 0 : idx * 0.03 }}
                  onClick={(e) => {
                    e.stopPropagation();
                    onClose();
                    act.onClick();
                  }}
                  title={act.label}
                  aria-label={act.label}
                  className={`absolute left-0 top-0 w-11 h-11 rounded-full grid place-items-center bg-[#181a22] border border-[#e8b04a]/60 text-[#f3efe6] hover:bg-[#e8b04a] hover:text-[#1a1405] shadow-xl cursor-pointer ${act.posClass}`}
                >
                  <Icon size={18} />
                </m.button>
              );
            })}
          </div>
        </m.div>
      )}
    </AnimatePresence>
  );
}
