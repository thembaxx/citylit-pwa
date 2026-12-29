import {
  BookOpenText,
  CaretLeft,
  CaretRight,
  CaretUp,
  Eye,
  GearSix,
  GlobeHemisphereEast,
  Heart,
  MagnifyingGlass,
  Mountains,
  SpeakerHigh,
  SpeakerSlash,
  SunHorizon,
} from '@phosphor-icons/react';
import { memo, useState, type ComponentType } from 'react';
import { AnimatePresence, m } from 'motion/react';
import { ambientAudio } from '../audio/ambientAudio';
import { LANDMARKS } from '../data/landmarks';
import { DURATION, EASE_SMOOTH_OUT, PRESS_SCALE, SPRING, Z } from '../lib/motion';

interface ZenHudDrawerProps {
  open: boolean;
  landmarkIndex: number;
  isFavorite: boolean;
  soundOn?: boolean;
  reducedMotion?: boolean;
  onPrev: () => void;
  onNext: () => void;
  onToggleFavorite: () => void;
  onToggleSound?: () => void;
  onOpenPlaces: () => void;
  onOpenGlobe: () => void;
  onOpenSearch: () => void;
  onToggleTod: () => void;
  onOpenMyCitylit: () => void;
  onOpenSettings: () => void;
  onExitZen: () => void;
}

interface DrawerTool {
  label: string;
  icon: ComponentType<{ size?: number; weight?: 'bold' | 'fill' | 'regular' }>;
  onClick: () => void;
}

function ZenDrawerTools({
  expanded,
  tools,
  reducedMotion,
  onSelect,
}: {
  expanded: boolean;
  tools: DrawerTool[];
  reducedMotion: boolean;
  onSelect: (action: () => void) => void;
}) {
  return (
    <AnimatePresence>
      {expanded && (
        <m.div
          key="zen-drawer-tools"
          initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 6, scale: 0.97 }}
          transition={{
            duration: reducedMotion ? 0 : DURATION.micro,
            ease: EASE_SMOOTH_OUT,
          }}
          className="pointer-events-auto flex flex-wrap items-center gap-1.5 rounded-2xl border border-white/15 bg-[#121319]/95 p-2 shadow-2xl max-w-[min(360px,calc(100vw-32px))]"
        >
          {tools.map(({ label, icon: Icon, onClick }) => (
            <button
              key={label}
              type="button"
              onClick={() => onSelect(onClick)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.06] px-2.5 py-1.5 text-[11.5px] text-[#f3efe6] hover:border-[#e8b04a] hover:text-[#e8b04a] cursor-pointer transition-colors"
            >
              <Icon size={14} />
              <span>{label}</span>
            </button>
          ))}
        </m.div>
      )}
    </AnimatePresence>
  );
}

function buildZenTools(props: {
  soundOn: boolean;
  onToggleSound?: () => void;
  onOpenPlaces: () => void;
  onOpenGlobe: () => void;
  onOpenSearch: () => void;
  onToggleTod: () => void;
  onOpenMyCitylit: () => void;
  onOpenSettings: () => void;
}): DrawerTool[] {
  const soundTool: DrawerTool[] = props.onToggleSound
    ? [
        {
          label: props.soundOn ? 'Mute' : 'Sound',
          icon: props.soundOn ? SpeakerHigh : SpeakerSlash,
          onClick: props.onToggleSound,
        },
      ]
    : [];
  return [
    ...soundTool,
    { label: 'Places', icon: Mountains, onClick: props.onOpenPlaces },
    { label: 'Globe', icon: GlobeHemisphereEast, onClick: props.onOpenGlobe },
    { label: 'Search', icon: MagnifyingGlass, onClick: props.onOpenSearch },
    { label: 'Time', icon: SunHorizon, onClick: props.onToggleTod },
    { label: 'Journal', icon: BookOpenText, onClick: props.onOpenMyCitylit },
    { label: 'Settings', icon: GearSix, onClick: props.onOpenSettings },
  ];
}

export const ZenHudDrawer = memo(function ZenHudDrawer({
  open,
  landmarkIndex,
  isFavorite,
  soundOn = false,
  reducedMotion = false,
  onPrev,
  onNext,
  onToggleFavorite,
  onToggleSound,
  onOpenPlaces,
  onOpenGlobe,
  onOpenSearch,
  onToggleTod,
  onOpenMyCitylit,
  onOpenSettings,
  onExitZen,
}: ZenHudDrawerProps) {
  const [expanded, setExpanded] = useState(false);
  const landmark = LANDMARKS[landmarkIndex] ?? LANDMARKS[0];
  const tap = reducedMotion ? undefined : { scale: PRESS_SCALE };
  const favTone = isFavorite
    ? 'text-[#e8b04a] bg-[#e8b04a]/15'
    : 'text-[#f3efe6] hover:text-[#e8b04a]';
  const expandTone = expanded
    ? 'bg-[#e8b04a]/20 text-[#e8b04a] rotate-180'
    : 'text-[#f3efe6] hover:text-[#e8b04a]';

  const tools = buildZenTools({
    soundOn,
    onToggleSound,
    onOpenPlaces,
    onOpenGlobe,
    onOpenSearch,
    onToggleTod,
    onOpenMyCitylit,
    onOpenSettings,
  });

  const runTool = (action: () => void) => {
    ambientAudio.playUi('tap', { intensity: 0.65 });
    setExpanded(false);
    action();
  };

  return (
    <AnimatePresence>
      {open && (
        <m.div
          key="zen-hud-drawer"
          initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 14, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.96 }}
          transition={{ duration: reducedMotion ? 0 : DURATION.fast, ease: EASE_SMOOTH_OUT }}
          style={{ zIndex: Z.hud }}
          className="fixed left-[calc(1rem+env(safe-area-inset-left,0px))] bottom-[calc(16px+env(safe-area-inset-bottom,0px))] max-w-[calc(100vw-32px)] flex flex-col items-start gap-2 pointer-events-none"
        >
          <ZenDrawerTools
            expanded={expanded}
            tools={tools}
            reducedMotion={reducedMotion}
            onSelect={runTool}
          />

          <div className="pointer-events-auto flex items-center gap-1 rounded-full border border-white/15 bg-[#121319]/94 px-2 py-1.5 shadow-2xl">
            <m.button
              type="button"
              whileTap={tap}
              transition={SPRING.snappy}
              onClick={onPrev}
              aria-label="Previous landmark"
              className="w-8 h-8 rounded-full grid place-items-center text-[#f3efe6] hover:text-[#e8b04a] hover:bg-white/[0.06] cursor-pointer"
            >
              <CaretLeft size={15} weight="bold" />
            </m.button>

            <div className="px-1.5 min-w-0 max-w-[165px] sm:max-w-[230px]">
              <div className="font-serif-display italic text-[15px] leading-tight text-[#f3efe6] truncate">
                {landmark.k}
              </div>
              <div className="text-[10px] tracking-[0.06em] uppercase text-[#a9a69e] truncate">
                {landmark.c}
              </div>
            </div>

            <m.button
              type="button"
              whileTap={tap}
              transition={SPRING.snappy}
              onClick={onNext}
              aria-label="Next landmark"
              className="w-8 h-8 rounded-full grid place-items-center text-[#f3efe6] hover:text-[#e8b04a] hover:bg-white/[0.06] cursor-pointer"
            >
              <CaretRight size={15} weight="bold" />
            </m.button>

            <div className="w-px h-5 bg-white/15 mx-0.5" aria-hidden="true" />

            <button
              type="button"
              onClick={onToggleFavorite}
              aria-label={isFavorite ? 'Remove favorite' : 'Favorite landmark'}
              className={`w-8 h-8 rounded-full grid place-items-center cursor-pointer transition-colors ${favTone}`}
            >
              <Heart size={15} weight={isFavorite ? 'fill' : 'regular'} />
            </button>

            <button
              type="button"
              onClick={() => {
                ambientAudio.playUi('tap', { intensity: 0.6 });
                setExpanded((v) => !v);
              }}
              aria-expanded={expanded}
              aria-label={expanded ? 'Collapse quick drawer' : 'Expand quick drawer'}
              title="Quick tools"
              className={`w-8 h-8 rounded-full grid place-items-center cursor-pointer transition-transform ${expandTone}`}
            >
              <CaretUp size={15} weight="bold" />
            </button>

            <button
              type="button"
              onClick={() => {
                setExpanded(false);
                onExitZen();
              }}
              aria-label="Exit Zen canvas mode"
              title="Exit Zen mode (Z)"
              className="h-8 px-2.5 rounded-full inline-flex items-center gap-1 border border-[#e8b04a]/50 bg-[#e8b04a]/15 text-[11.5px] font-medium text-[#e8b04a] hover:bg-[#e8b04a]/25 cursor-pointer"
            >
              <Eye size={14} />
              <span className="hidden sm:inline">Show HUD</span>
            </button>
          </div>
        </m.div>
      )}
    </AnimatePresence>
  );
});
