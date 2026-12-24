import { Camera, CaretLeft, CaretRight, CaretUp, Heart, Images, Info } from '@phosphor-icons/react';
import { AnimatePresence, m } from 'motion/react';
import { ambientAudio } from '../audio/ambientAudio';
import { LANDMARKS } from '../data/landmarks';
import { smallButtonClass } from '../lib/landmarkCardModel';
import { getCompactContentMotion, type SwitchDirection } from '../lib/landmarkCardMotion';
import { DURATION, EASE_SMOOTH_OUT, PRESS_SCALE, SPRING } from '../lib/motion';
import { useLandmarkSwitchSpring } from './useLandmarkSwitchSpring';

interface LandmarkCardCompactProps {
  landmark: { c: string; k: string; f: string };
  index: number;
  direction?: SwitchDirection;
  progressPct: number;
  isFavorite: boolean;
  reducedMotion: boolean;
  onOpenPostcard: () => void;
  onOpenGallery: () => void;
  onToggleFavorite: () => void;
  onOpenInfo: () => void;
  onPrev: () => void;
  onNext: () => void;
  onToggleCompact: () => void;
}

/**
 * Compact card strip: the icon-only early-return branch of `LandmarkCard`,
 * extracted unchanged so the main component stays within its lint limits.
 */
export function LandmarkCardCompact({
  landmark: lm,
  index,
  direction = 1,
  progressPct,
  isFavorite,
  reducedMotion,
  onOpenPostcard,
  onOpenGallery,
  onToggleFavorite,
  onOpenInfo,
  onPrev,
  onNext,
  onToggleCompact,
}: LandmarkCardCompactProps) {
  const switchSpring = useLandmarkSwitchSpring(index, direction, reducedMotion, true);
  // Same icon-only quick actions as the expanded card's top-right cluster,
  // with Details added as a fourth control.
  const compactActions = [
    {
      label: 'Create 3D postcard',
      ariaLabel: 'Create 3D postcard',
      icon: Camera,
      onClick: onOpenPostcard,
      active: false,
    },
    {
      label: 'Landmark photo gallery',
      ariaLabel: 'Landmark photo gallery',
      icon: Images,
      onClick: onOpenGallery,
      active: false,
    },
    {
      label: 'Save favorite',
      ariaLabel: isFavorite ? 'Remove from favorites' : 'Save favorite',
      icon: Heart,
      onClick: onToggleFavorite,
      active: isFavorite,
    },
    {
      label: 'Details',
      ariaLabel: 'Landmark historical and architectural details',
      icon: Info,
      onClick: onOpenInfo,
      active: false,
    },
  ];

  const contentMotion = getCompactContentMotion(direction, reducedMotion);

  return (
    <AnimatePresence initial={false}>
      <m.div
        key="card-compact"
        exit={
          reducedMotion
            ? { opacity: 0, transition: { duration: 0 } }
            : { opacity: 0, transition: { duration: DURATION.quick, ease: EASE_SMOOTH_OUT } }
        }
        className="fixed left-[var(--cl-stage-inset)] bottom-0 z-10 w-full max-w-[560px] landscape:max-w-[380px] md:max-w-[490px] lg:max-w-[560px] pl-[calc(0.875rem+env(safe-area-inset-left,0px))] pr-[calc(0.875rem+env(safe-area-inset-right,0px))] pb-[calc(14px+env(safe-area-inset-bottom,0px))] pointer-events-none"
      >
        <m.div
          data-landmark-switch-stage={index}
          style={{ ...switchSpring, transformOrigin: '50% 100%' }}
          className="will-change-transform"
        >
          <m.div
            layoutId="landmark-card-shell"
            layout={!reducedMotion}
            initial={reducedMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={
              reducedMotion
                ? { opacity: 0, transition: { duration: 0 } }
                : { opacity: 0, transition: { duration: DURATION.quick, ease: EASE_SMOOTH_OUT } }
            }
            transition={
              reducedMotion
                ? { duration: 0 }
                : {
                    layout: SPRING.morph,
                    opacity: { duration: DURATION.quick, ease: EASE_SMOOTH_OUT },
                  }
            }
            className="flex flex-col gap-2 rounded-2xl bg-[#121319]/92 border border-white/15 squircle-card px-3 py-2.5 pointer-events-auto shadow-2xl max-h-[calc(100dvh-104px)] overflow-y-auto overscroll-contain no-scrollbar"
          >
            <m.div key={index} {...contentMotion} className="flex flex-col gap-2 min-w-0">
              <div className="min-w-0">
                <small className="block text-[#e8b04a] tracking-[0.12em] uppercase text-[10.5px] truncate">
                  {lm.c}
                </small>
                <m.div
                  layoutId="landmark-title"
                  transition={reducedMotion ? { duration: 0 } : SPRING.morph}
                  className="truncate font-serif-display italic text-[19px] leading-tight text-[#f3efe6]"
                >
                  {lm.k}
                </m.div>
              </div>

              <p className="m-0 text-[13px] leading-relaxed text-[#c2beb5]">{lm.f}</p>
            </m.div>

            <div className="flex items-center justify-start gap-1.5">
              {compactActions.map(({ label, ariaLabel, icon: Icon, onClick, active }) => (
                <m.button
                  key={label}
                  type="button"
                  whileHover={reducedMotion ? undefined : { y: -1, scale: 1.04 }}
                  whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
                  transition={SPRING.snappy}
                  onClick={onClick}
                  aria-label={ariaLabel}
                  title={ariaLabel}
                  className={`${smallButtonClass} ${active ? 'border-[#ff6b81] text-[#ff6b81] bg-[#ff6b81]/10' : ''}`}
                >
                  <m.span
                    key={Icon === Heart ? (active ? 'fav-on' : 'fav-off') : 'static'}
                    initial={Icon === Heart && active && !reducedMotion ? { scale: 0.7 } : false}
                    animate={{ scale: 1 }}
                    transition={SPRING.pop}
                    className="grid place-items-center"
                  >
                    <Icon size={16} weight={active ? 'fill' : 'regular'} />
                  </m.span>
                </m.button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <m.button
                type="button"
                whileHover={reducedMotion ? undefined : { scale: 1.05 }}
                whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
                transition={SPRING.snappy}
                onClick={() => {
                  ambientAudio.playUi('backward');
                  onPrev();
                }}
                aria-label="Previous landmark"
                className={`${smallButtonClass} w-8 h-8`}
              >
                <CaretLeft size={14} />
              </m.button>
              <div className="flex-1 h-[3px] rounded-full bg-white/15 overflow-hidden">
                <m.div
                  className="h-full w-full origin-left bg-[#e8b04a]"
                  initial={false}
                  animate={{ scaleX: progressPct / 100 }}
                  transition={{ duration: reducedMotion ? 0 : 0.25, ease: EASE_SMOOTH_OUT }}
                />
              </div>
              <span className="text-[11.5px] font-mono tabular-nums text-[#c2beb5] shrink-0">
                {index + 1}/{LANDMARKS.length}
              </span>
              <m.button
                type="button"
                whileHover={reducedMotion ? undefined : { scale: 1.05 }}
                whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
                transition={SPRING.snappy}
                onClick={() => {
                  ambientAudio.playUi('forward');
                  onNext();
                }}
                aria-label="Next landmark"
                className={`${smallButtonClass} w-8 h-8`}
              >
                <CaretRight size={14} />
              </m.button>
              <m.button
                type="button"
                whileHover={reducedMotion ? undefined : { scale: 1.05 }}
                whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
                transition={SPRING.snappy}
                onClick={onToggleCompact}
                aria-label="Expand controls"
                title="Expand controls"
                className={`${smallButtonClass} w-8 h-8 border-[#e8b04a]/55 text-[#e8b04a] ml-auto`}
              >
                <CaretUp size={15} weight="bold" />
              </m.button>
            </div>
          </m.div>
        </m.div>
      </m.div>
    </AnimatePresence>
  );
}
