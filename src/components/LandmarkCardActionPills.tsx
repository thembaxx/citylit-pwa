import { Gauge, NavigationArrow, NotePencil, Stack } from '@phosphor-icons/react';
import { m } from 'motion/react';
import { cardItemVariants, type SlideCustom } from '../lib/landmarkCardModel';
import { PRESS_SCALE } from '../lib/motion';

interface LandmarkCardActionPillsProps {
  landmarkName: string;
  nextLandmarkName: string;
  cardinal: string;
  km: number;
  notesCount: number;
  notesOpen: boolean;
  directionActive: boolean;
  cutawayActive: boolean;
  showCutaway: boolean;
  hasWeather: boolean;
  weatherInsightOpen: boolean;
  reducedMotion: boolean;
  slideCustom: SlideCustom;
  onToggleDirection: () => void;
  onToggleNotes: () => void;
  onToggleCutaway?: () => void;
  onToggleWeatherInsight: () => void;
}

const activeGoldClass = 'bg-[#e8b04a]/16 border-[#e8b04a]/70 text-[#e8b04a]';
const idleChipClass =
  'bg-white/[0.04] border-white/12 text-[#d6d1c6] hover:border-[#e8b04a]/60 hover:text-[#e8b04a]';
const chipBaseClass =
  'h-7 px-2.5 rounded-full inline-flex items-center gap-1.5 border text-[11.5px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0';

function noteChipTone(notesOpen: boolean, notesCount: number): string {
  if (notesOpen) return 'bg-[#38c793]/18 border-[#5cd6a9]/75 text-[#5cd6a9]';
  if (notesCount > 0) {
    return 'bg-[#38c793]/10 border-[#5cd6a9]/40 text-[#9cebd0] hover:border-[#5cd6a9]/75 hover:text-[#5cd6a9]';
  }
  return 'bg-white/[0.04] border-white/12 text-[#d6d1c6] hover:border-[#5cd6a9]/65 hover:text-[#5cd6a9]';
}

function ActionChip({
  reducedMotion,
  className,
  onClick,
  ariaPressed,
  ariaExpanded,
  ariaLabel,
  title,
  children,
}: {
  reducedMotion: boolean;
  className: string;
  onClick: () => void;
  ariaPressed?: boolean;
  ariaExpanded?: boolean;
  ariaLabel: string;
  title?: string;
  children: React.ReactNode;
}) {
  return (
    <m.button
      type="button"
      whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
      onClick={onClick}
      aria-pressed={ariaPressed}
      aria-expanded={ariaExpanded}
      aria-label={ariaLabel}
      title={title}
      className={`${chipBaseClass} ${className}`}
    >
      {children}
    </m.button>
  );
}

export function LandmarkCardActionPills({
  landmarkName,
  nextLandmarkName,
  cardinal,
  km,
  notesCount,
  notesOpen,
  directionActive,
  cutawayActive,
  showCutaway,
  hasWeather,
  weatherInsightOpen,
  reducedMotion,
  slideCustom,
  onToggleDirection,
  onToggleNotes,
  onToggleCutaway,
  onToggleWeatherInsight,
}: LandmarkCardActionPillsProps) {
  const noteLabel = notesCount > 0 ? `Add Note (${notesCount})` : 'Add Note';
  const noteAria =
    notesCount > 0
      ? `Private notes for ${landmarkName} (${notesCount})`
      : `Add private note to ${landmarkName}`;
  const directionText = directionActive
    ? `${cardinal} · ${km.toLocaleString()} km → ${nextLandmarkName}`
    : `Next: ${nextLandmarkName}`;

  return (
    <m.div
      custom={slideCustom}
      variants={cardItemVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      className="mt-2.5 flex flex-wrap items-center gap-2"
    >
      <ActionChip
        reducedMotion={reducedMotion}
        className={directionActive ? activeGoldClass : idleChipClass}
        onClick={onToggleDirection}
        ariaPressed={directionActive}
        ariaLabel={`Show direction toward ${nextLandmarkName}`}
        title={`Point toward ${nextLandmarkName} (${cardinal}, ${km.toLocaleString()} km)`}
      >
        <NavigationArrow size={13} weight={directionActive ? 'fill' : 'regular'} />
        {directionActive ? 'Hide Direction' : 'Show Direction'}
      </ActionChip>
      <ActionChip
        reducedMotion={reducedMotion}
        className={`tabular-nums ${noteChipTone(notesOpen, notesCount)}`}
        onClick={onToggleNotes}
        ariaExpanded={notesOpen}
        ariaLabel={noteAria}
        title="Save a private note pinned in 3D when you revisit"
      >
        <NotePencil size={13} weight={notesOpen || notesCount > 0 ? 'fill' : 'regular'} />
        {noteLabel}
      </ActionChip>
      {showCutaway && onToggleCutaway && (
        <ActionChip
          reducedMotion={reducedMotion}
          className={cutawayActive ? activeGoldClass : idleChipClass}
          onClick={onToggleCutaway}
          ariaPressed={cutawayActive}
          ariaLabel="Inspect architectural cutaway layers"
          title="Smoothly separate upper roofs & spires to inspect structure"
        >
          <Stack size={13} weight={cutawayActive ? 'fill' : 'regular'} />
          Inspect
        </ActionChip>
      )}
      {hasWeather && (
        <ActionChip
          reducedMotion={reducedMotion}
          className={weatherInsightOpen ? activeGoldClass : idleChipClass}
          onClick={onToggleWeatherInsight}
          ariaExpanded={weatherInsightOpen}
          ariaLabel="Local weather insight: temperature, humidity and air quality"
        >
          <Gauge size={13} />
          Weather Insight
        </ActionChip>
      )}
      <span className="text-[11px] text-[#a9a69e] truncate">{directionText}</span>
    </m.div>
  );
}
