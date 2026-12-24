import { MapPin, Sparkle, Trash, X } from '@phosphor-icons/react';
import { AnimatePresence, m } from 'motion/react';
import type { WildlifeSpot } from '../data/wildlife';
import {
  DURATION,
  EASE_SMOOTH_OUT,
  SPRING,
  springFromResponse,
  swapTransition,
  swapVariants,
} from '../lib/motion';
import type { LandmarkNote, NoteCategory } from '../types/citylit';
import { WildlifeSightingToast } from './WildlifeSightingToast';

const CALLOUT_EXIT_SPRING = springFromResponse(0.24, 0.96);

function calloutMotion(reducedMotion: boolean) {
  if (reducedMotion) {
    return {
      initial: { opacity: 0 },
      animate: { opacity: 1, transition: { duration: 0 } },
      exit: { opacity: 0, transition: { duration: 0 } },
    };
  }
  return {
    initial: { opacity: 0, y: 18, scale: 0.93 },
    animate: {
      opacity: 1,
      y: 0,
      scale: 1,
      transition: {
        y: SPRING.card,
        scale: SPRING.pop,
        opacity: { duration: DURATION.fast, ease: EASE_SMOOTH_OUT },
      },
    },
    exit: {
      opacity: 0,
      y: 10,
      scale: 0.95,
      transition: {
        y: CALLOUT_EXIT_SPRING,
        scale: CALLOUT_EXIT_SPRING,
        opacity: { duration: DURATION.quick, ease: EASE_SMOOTH_OUT },
      },
    },
  };
}

interface FieldCalloutsProps {
  wildlifeCard: { id: number; spot: WildlifeSpot; isNew: boolean } | null;
  sightedWildlifeCount: number;
  totalWildlifeCount: number;
  factText: string | null;
  activeNoteCallout: { id: number; landmarkIndex: number; noteId: string } | null;
  notesByLandmark: Readonly<Record<number, LandmarkNote[]>>;
  reducedMotion: boolean;
  onDismissWildlife: () => void;
  onDismissFact: () => void;
  onDeleteNote: (noteId: string, landmarkIndex: number) => void;
  onDismissNote: () => void;
}

const NOTE_CATEGORIES: Record<NoteCategory, { label: string; color: string; border: string }> = {
  photo: { label: 'Photo Spot Pin', color: '#e8b04a', border: 'border-[#e8b04a]/55' },
  history: { label: 'History Pin', color: '#ff7a8a', border: 'border-[#ff7a8a]/55' },
  memory: { label: 'Memory Pin', color: '#5cd6a9', border: 'border-[#5cd6a9]/55' },
};

function FactCalloutBanner({
  factText,
  reducedMotion,
  onDismiss,
}: {
  factText: string;
  reducedMotion: boolean;
  onDismiss: () => void;
}) {
  return (
    <m.div
      key="fact"
      role="status"
      {...calloutMotion(reducedMotion)}
      className="fixed left-[calc(0.875rem+env(safe-area-inset-left,0px))] bottom-[calc(var(--cl-card-h,218px)+env(safe-area-inset-bottom,0px)+26px)] z-20 w-[min(532px,calc(100vw-28px))] px-4 py-3 bg-[#121319]/95 border border-[#e8b04a]/45 rounded-2xl text-[13.5px] text-[#f3efe6] flex items-start gap-2.5 shadow-xl cursor-pointer will-change-transform"
    >
      <span className="relative shrink-0 mt-0.5 grid place-items-center">
        {!reducedMotion && (
          <m.span
            aria-hidden="true"
            initial={{ scale: 0.6, opacity: 0.7 }}
            animate={{ scale: 2.1, opacity: 0 }}
            transition={{ duration: 0.75, ease: EASE_SMOOTH_OUT }}
            className="absolute inset-0 rounded-full bg-[#e8b04a]/45 pointer-events-none"
          />
        )}
        <Sparkle size={16} weight="fill" className="relative text-[#e8b04a]" />
      </span>
      <AnimatePresence mode="wait" initial={false}>
        <m.span
          key={factText}
          variants={swapVariants}
          initial="initial"
          animate="animate"
          exit="exit"
          transition={reducedMotion ? { duration: 0 } : swapTransition}
        >
          {factText}
        </m.span>
      </AnimatePresence>
      <button
        type="button"
        aria-label="Dismiss fact"
        onClick={onDismiss}
        className="ml-auto shrink-0 rounded-full p-1 text-[#a9a69e] transition hover:text-[#f3efe6]"
      >
        <X size={13} />
      </button>
    </m.div>
  );
}

function PinnedNoteCallout({
  pinnedNote,
  landmarkIndex,
  reducedMotion,
  onDelete,
  onDismiss,
}: {
  pinnedNote: LandmarkNote;
  landmarkIndex: number;
  reducedMotion: boolean;
  onDelete: (noteId: string, landmarkIndex: number) => void;
  onDismiss: () => void;
}) {
  const catInfo = NOTE_CATEGORIES[pinnedNote.category ?? 'memory'];
  return (
    <m.div
      key={`user-note-${pinnedNote.id}`}
      role="status"
      {...calloutMotion(reducedMotion)}
      className={`fixed left-[calc(0.875rem+env(safe-area-inset-left,0px))] bottom-[calc(var(--cl-card-h,218px)+env(safe-area-inset-bottom,0px)+26px)] z-20 w-[min(532px,calc(100vw-28px))] px-4 py-3 bg-[#121319]/95 border ${catInfo.border} rounded-2xl text-[13.5px] text-[#f3efe6] flex items-start gap-2.5 shadow-xl will-change-transform`}
    >
      <span className="relative shrink-0 mt-0.5 grid place-items-center">
        {!reducedMotion && (
          <m.span
            aria-hidden="true"
            initial={{ scale: 0.6, opacity: 0.7 }}
            animate={{ scale: 2.2, opacity: 0 }}
            transition={{ duration: 0.75, ease: EASE_SMOOTH_OUT }}
            style={{ backgroundColor: catInfo.color }}
            className="absolute inset-0 rounded-full opacity-40 pointer-events-none"
          />
        )}
        <MapPin size={17} weight="fill" style={{ color: catInfo.color }} className="relative" />
      </span>
      <div className="flex-1 min-w-0">
        <div
          className="flex items-center gap-2 text-[10.5px] uppercase tracking-[0.12em] mb-0.5"
          style={{ color: catInfo.color }}
        >
          <span>{catInfo.label}</span>
          <span aria-hidden="true" className="text-white/30">
            ·
          </span>
          <span className="font-mono tabular-nums text-[#a9a69e] normal-case tracking-normal">
            {new Date(pinnedNote.createdAt).toLocaleDateString()}
          </span>
        </div>
        <p className="m-0 leading-snug break-words text-[#f3efe6]">{pinnedNote.text}</p>
      </div>
      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          onClick={() => onDelete(pinnedNote.id, landmarkIndex)}
          aria-label="Delete this private note"
          title="Delete note"
          className="w-7 h-7 rounded-lg grid place-items-center text-[#a9a69e] hover:text-[#ff7a8a] hover:bg-white/[0.08] cursor-pointer"
        >
          <Trash size={14} />
        </button>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss note callout"
          className="w-7 h-7 rounded-lg grid place-items-center text-[#a9a69e] hover:text-[#f3efe6] hover:bg-white/[0.08] cursor-pointer"
        >
          <X size={14} />
        </button>
      </div>
    </m.div>
  );
}

export function FieldCallouts({
  wildlifeCard,
  sightedWildlifeCount,
  totalWildlifeCount,
  factText,
  activeNoteCallout,
  notesByLandmark,
  reducedMotion,
  onDismissWildlife,
  onDismissFact,
  onDeleteNote,
  onDismissNote,
}: FieldCalloutsProps) {
  const pinnedNote = activeNoteCallout
    ? (notesByLandmark[activeNoteCallout.landmarkIndex] ?? []).find(
        (n) => n.id === activeNoteCallout.noteId
      )
    : undefined;

  return (
    <AnimatePresence>
      {wildlifeCard && !factText && (
        <WildlifeSightingToast
          spot={wildlifeCard.spot}
          isNew={wildlifeCard.isNew}
          sightedCount={sightedWildlifeCount}
          totalCount={totalWildlifeCount}
          reducedMotion={reducedMotion}
          onDismiss={onDismissWildlife}
        />
      )}
      {factText && (
        <FactCalloutBanner
          factText={factText}
          reducedMotion={reducedMotion}
          onDismiss={onDismissFact}
        />
      )}
      {!factText && !wildlifeCard && activeNoteCallout && pinnedNote && (
        <PinnedNoteCallout
          pinnedNote={pinnedNote}
          landmarkIndex={activeNoteCallout.landmarkIndex}
          reducedMotion={reducedMotion}
          onDelete={onDeleteNote}
          onDismiss={onDismissNote}
        />
      )}
    </AnimatePresence>
  );
}
