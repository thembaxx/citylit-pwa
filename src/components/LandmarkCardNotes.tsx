import { CloudSun, Crosshair, X } from '@phosphor-icons/react';
import { m } from 'motion/react';
import type { RefObject } from 'react';
import { ambientAudio } from '../audio/ambientAudio';
import { NOTE_CATEGORIES } from '../lib/landmarkCardModel';
import { DURATION, EASE_SMOOTH_OUT } from '../lib/motion';
import type { LandmarkNote, NoteCategory } from '../types/citylit';
import { LandmarkCardNoteItem } from './LandmarkCardNoteItem';

interface LandmarkCardNotesProps {
  landmarkName: string;
  reducedMotion: boolean;
  noteCategory: NoteCategory;
  onNoteCategoryChange: (category: NoteCategory) => void;
  onTogglePinDrop?: () => void;
  pinDropMode: boolean;
  pendingDropPos: readonly [number, number, number] | null;
  onClearPendingDrop?: () => void;
  weatherSummary?: string | null;
  draftNote: string;
  onDraftNoteChange: (value: string) => void;
  noteInputRef: RefObject<HTMLTextAreaElement | null>;
  onSubmitDraftNote: () => void;
  onCloseNotes: () => void;
  notes: readonly LandmarkNote[];
  activeNoteId?: string | null;
  editingNoteId: string | null;
  editingDraft: string;
  onEditingDraftChange: (value: string) => void;
  onBeginEdit: (note: LandmarkNote) => void;
  onSaveEdit: (noteId: string, cleanText: string) => void;
  onCancelEdit: () => void;
  onFocusNote: (noteId: string) => void;
  onDeleteNote: (noteId: string) => void;
}

/**
 * Notes drawer (composer plus saved notes), extracted unchanged from
 * `LandmarkCard`. The parent gates on the drawer being open and keeps the
 * draft, category and editing state.
 */
export function LandmarkCardNotes({
  landmarkName,
  reducedMotion,
  noteCategory,
  onNoteCategoryChange,
  onTogglePinDrop,
  pinDropMode,
  pendingDropPos,
  onClearPendingDrop,
  weatherSummary,
  draftNote,
  onDraftNoteChange,
  noteInputRef,
  onSubmitDraftNote,
  onCloseNotes,
  notes,
  activeNoteId,
  editingNoteId,
  editingDraft,
  onEditingDraftChange,
  onBeginEdit,
  onSaveEdit,
  onCancelEdit,
  onFocusNote,
  onDeleteNote,
}: LandmarkCardNotesProps) {
  const closeComposer = () => {
    ambientAudio.playUi('collapse');
    onDraftNoteChange('');
    onClearPendingDrop?.();
    onCloseNotes();
  };

  return (
    <m.div
      key="notes-drawer"
      initial={reducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
      animate={reducedMotion ? { opacity: 1 } : { opacity: 1, height: 'auto' }}
      exit={reducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
      transition={{ duration: reducedMotion ? 0 : DURATION.quick, ease: EASE_SMOOTH_OUT }}
      className="overflow-hidden"
    >
      {/* Lift the note composer by the on-screen keyboard delta so the
          focused textarea stays above the keyboard (see App.tsx). */}
      <div
        className="mt-2.5 pt-2.5 border-t border-white/12 space-y-2"
        style={{ transform: 'translateY(calc(-1 * var(--cl-kbd-inset, 0px)))' }}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSubmitDraftNote();
          }}
          className="space-y-1.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <div
              className="inline-flex items-center gap-1"
              role="radiogroup"
              aria-label="Pin category"
            >
              {NOTE_CATEGORIES.map((cat) => {
                const active = noteCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => {
                      ambientAudio.playUi('tab');
                      onNoteCategoryChange(cat.id);
                    }}
                    className={`h-6 px-2 rounded-full inline-flex items-center gap-1 text-[11px] border transition-colors cursor-pointer ${
                      active
                        ? cat.activeClass
                        : 'bg-white/[0.04] border-white/10 text-[#a9a69e] hover:text-[#f3efe6]'
                    }`}
                  >
                    <span
                      className="w-1.5 h-1.5 rounded-full"
                      style={{ backgroundColor: cat.dotColor }}
                    />
                    {cat.label}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1">
              {weatherSummary && (
                <button
                  type="button"
                  onClick={() => {
                    ambientAudio.playUi('tab');
                    const next = draftNote.trim()
                      ? `${draftNote.trim()} ${weatherSummary}`
                      : weatherSummary;
                    onDraftNoteChange(next.slice(0, 240));
                  }}
                  title="Stamp current weather conditions into this note"
                  className="h-6 px-2 rounded-full inline-flex items-center gap-1 text-[11px] border border-white/12 bg-white/[0.04] text-[#d6d1c6] hover:border-[#e8b04a]/60 hover:text-[#e8b04a] transition-colors cursor-pointer"
                >
                  <CloudSun size={12} />
                  <span>Pin Weather</span>
                </button>
              )}
              {onTogglePinDrop && (
                <button
                  type="button"
                  onClick={onTogglePinDrop}
                  aria-pressed={pinDropMode}
                  title="Tap any surface on the 3D landmark to anchor this note"
                  className={`h-6 px-2 rounded-full inline-flex items-center gap-1 text-[11px] border transition-colors cursor-pointer ${
                    pinDropMode
                      ? 'bg-[#e8b04a]/22 border-[#e8b04a] text-[#e8b04a]'
                      : pendingDropPos
                        ? 'bg-[#38c793]/16 border-[#5cd6a9]/60 text-[#5cd6a9]'
                        : 'bg-white/[0.04] border-white/12 text-[#d6d1c6] hover:border-[#e8b04a]/60 hover:text-[#e8b04a]'
                  }`}
                >
                  <Crosshair size={12} />
                  <span>
                    {pinDropMode
                      ? 'Tap 3D model…'
                      : pendingDropPos
                        ? '3D Point Locked'
                        : 'Place on 3D'}
                  </span>
                </button>
              )}
            </div>
          </div>

          {pendingDropPos && (
            <div className="flex items-center justify-between gap-2 px-2.5 py-1 rounded-lg bg-[#38c793]/10 border border-[#5cd6a9]/35 text-[10.5px] font-mono tabular-nums text-[#9cebd0]">
              <span>
                Anchored at ({pendingDropPos[0]}, {pendingDropPos[1]}, {pendingDropPos[2]})
              </span>
              {onClearPendingDrop && (
                <button
                  type="button"
                  onClick={() => {
                    ambientAudio.playUi('tap', { intensity: 0.65 });
                    onClearPendingDrop();
                  }}
                  aria-label="Clear custom 3D pin position"
                  className="text-[#a9a69e] hover:text-[#f3efe6] cursor-pointer"
                >
                  <X size={12} />
                </button>
              )}
            </div>
          )}

          <textarea
            ref={noteInputRef}
            value={draftNote}
            onChange={(e) => onDraftNoteChange(e.target.value)}
            onFocus={() => {
              window.requestAnimationFrame(() =>
                noteInputRef.current?.scrollIntoView({ block: 'nearest' })
              );
            }}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                e.preventDefault();
                onSubmitDraftNote();
              } else if (e.key === 'Escape') {
                e.stopPropagation();
                onCloseNotes();
              }
            }}
            rows={2}
            maxLength={240}
            placeholder={`Pin a private thought on ${landmarkName}…`}
            aria-label={`Private note for ${landmarkName}`}
            className="w-full rounded-xl bg-white/[0.05] border border-white/15 focus:border-[#5cd6a9] focus:outline-none px-3 py-2 text-[12.5px] leading-snug text-[#f3efe6] placeholder:text-[#a9a69e]/70 resize-none"
          />
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10.5px] font-mono tabular-nums text-[#a9a69e]">
              {draftNote.trim().length}/240 · Saved locally as 3D pin
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={closeComposer}
                className="h-7 px-2.5 rounded-lg border border-white/12 bg-white/[0.04] text-[11.5px] text-[#a9a69e] hover:text-[#f3efe6] transition-colors cursor-pointer"
              >
                Close
              </button>
              <button
                type="submit"
                disabled={draftNote.trim().length === 0}
                className="h-7 px-3 rounded-lg bg-[#38c793] text-[#0c1d16] text-[11.5px] font-semibold disabled:opacity-40 disabled:cursor-not-allowed hover:bg-[#4cd5a3] transition-colors cursor-pointer"
              >
                Pin Note
              </button>
            </div>
          </div>
        </form>

        {notes.length > 0 && (
          <ul className="space-y-1.5 max-h-[136px] overflow-y-auto pr-0.5">
            {notes.map((note) => (
              <LandmarkCardNoteItem
                key={note.id}
                note={note}
                isEditing={editingNoteId === note.id}
                editingDraft={editingDraft}
                isHighlighted={activeNoteId === note.id}
                onEditingDraftChange={onEditingDraftChange}
                onSaveEdit={onSaveEdit}
                onCancelEdit={onCancelEdit}
                onBeginEdit={onBeginEdit}
                onFocusNote={onFocusNote}
                onDeleteNote={onDeleteNote}
              />
            ))}
          </ul>
        )}
      </div>
    </m.div>
  );
}
