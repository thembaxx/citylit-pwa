import {
  ArrowSquareOut,
  Camera,
  CaretDown,
  CaretLeft,
  CaretRight,
  Heart,
  Images,
  Info,
  Tag,
} from '@phosphor-icons/react';
import { m } from 'motion/react';
import { ambientAudio } from '../audio/ambientAudio';
import { cardItemVariants, smallButtonClass, type SlideCustom } from '../lib/landmarkCardModel';
import { EASE_SMOOTH_OUT, PRESS_SCALE, SPRING } from '../lib/motion';
import type { PlaceEditorial } from '../lib/placeEditorial';

interface LandmarkCardQuickIconsProps {
  isFavorite: boolean;
  reducedMotion: boolean;
  onOpenPostcard: () => void;
  onOpenGallery: () => void;
  onToggleFavorite: () => void;
}

export function LandmarkCardQuickIcons({
  isFavorite,
  reducedMotion,
  onOpenPostcard,
  onOpenGallery,
  onToggleFavorite,
}: LandmarkCardQuickIconsProps) {
  const buttons = [
    {
      label: 'Create 3D postcard',
      icon: Camera,
      onClick: onOpenPostcard,
      active: false,
    },
    {
      label: 'Landmark photo gallery',
      icon: Images,
      onClick: onOpenGallery,
      active: false,
    },
    {
      label: isFavorite ? 'Remove from favorites' : 'Save favorite',
      icon: Heart,
      onClick: onToggleFavorite,
      active: isFavorite,
    },
  ];

  return (
    <div className="flex items-center gap-1.5 shrink-0">
      {buttons.map(({ label, icon: Icon, onClick, active }) => (
        <m.button
          key={label}
          type="button"
          whileHover={reducedMotion ? undefined : { y: -1, scale: 1.04 }}
          whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
          transition={SPRING.snappy}
          onClick={onClick}
          aria-label={label}
          title={label}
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
  );
}

interface LandmarkCardFooterRowProps {
  index: number;
  totalCount: number;
  progressPct: number;
  editorial: PlaceEditorial | null;
  slideCustom: SlideCustom;
  showExploreControls: boolean;
  reducedMotion: boolean;
  onOpenInfo: () => void;
  onToggleExplore: () => void;
  onPrev: () => void;
  onNext: () => void;
  onToggleCompact: () => void;
}

export function LandmarkCardFooterRow({
  index,
  totalCount,
  progressPct,
  editorial,
  slideCustom,
  showExploreControls,
  reducedMotion,
  onOpenInfo,
  onToggleExplore,
  onPrev,
  onNext,
  onToggleCompact,
}: LandmarkCardFooterRowProps) {
  return (
    <>
      {editorial && (
        <m.div
          custom={slideCustom}
          variants={cardItemVariants}
          initial="initial"
          animate="animate"
          exit="exit"
          className="flex flex-wrap items-center gap-x-3 gap-y-0.5 mt-2 text-[10px] text-[#a9a69e]"
        >
          <span className="inline-flex items-center gap-1 min-w-0">
            <Tag size={10} className="shrink-0" />
            <span className="truncate">Marker positions are illustrative, not survey-accurate</span>
          </span>
          {editorial.sources.map((source) => (
            <a
              key={source.label}
              href={source.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[#e8b04a] hover:underline"
            >
              {source.label}
              <ArrowSquareOut size={10} />
            </a>
          ))}
        </m.div>
      )}

      <m.div
        custom={slideCustom}
        variants={cardItemVariants}
        initial="initial"
        animate="animate"
        exit="exit"
        className="flex items-center gap-2.5 mt-3 landscape:mt-2 [@media(max-height:700px)]:mt-2"
      >
        <m.button
          type="button"
          whileHover={reducedMotion ? undefined : { y: -1, scale: 1.02 }}
          whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
          transition={SPRING.snappy}
          onClick={onOpenInfo}
          aria-label="Landmark historical and architectural details"
          className="h-9 px-3 rounded-full inline-flex items-center gap-1.5 bg-white/[0.06] border border-white/15 text-[12px] font-medium text-[#f3efe6] hover:border-[#e8b04a] hover:text-[#e8b04a] transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e8b04a]"
        >
          <Info size={15} />
          Details
        </m.button>
        <m.button
          type="button"
          whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
          transition={SPRING.snappy}
          aria-expanded={showExploreControls}
          onClick={onToggleExplore}
          aria-label="Toggle camera presets and pins"
          className={`h-9 px-2.5 rounded-full inline-flex items-center gap-1 border text-[11.5px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e8b04a] ${
            showExploreControls
              ? 'bg-[#e8b04a]/16 border-[#e8b04a]/65 text-[#e8b04a]'
              : 'bg-white/[0.04] border-white/12 text-[#c8c4bc] hover:border-[#e8b04a]/55 hover:text-[#e8b04a]'
          }`}
        >
          Explore
        </m.button>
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
          className={smallButtonClass}
        >
          <CaretLeft size={16} />
        </m.button>
        <div className="flex-1 h-[3px] rounded-full bg-white/15 overflow-hidden">
          <m.div
            className="h-full w-full origin-left bg-[#e8b04a]"
            initial={false}
            animate={{ scaleX: progressPct / 100 }}
            transition={{ duration: reducedMotion ? 0 : 0.25, ease: EASE_SMOOTH_OUT }}
          />
        </div>
        <span className="text-[11px] font-mono tabular-nums text-[#a9a69e]">
          {index + 1}/{totalCount}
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
          className={smallButtonClass}
        >
          <CaretRight size={16} />
        </m.button>
        <m.button
          type="button"
          whileHover={reducedMotion ? undefined : { scale: 1.05 }}
          whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
          transition={SPRING.snappy}
          onClick={onToggleCompact}
          aria-label="Compact controls"
          title="Compact controls"
          className={`${smallButtonClass} border-[#e8b04a]/55 text-[#e8b04a]`}
        >
          <CaretDown size={15} weight="bold" />
        </m.button>
      </m.div>
    </>
  );
}
