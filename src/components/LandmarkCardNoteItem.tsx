import { Camera, Check, Clock, MapPin, PencilSimple, Trash, X } from '@phosphor-icons/react';
import { ambientAudio } from '../audio/ambientAudio';
import { getCategoryMeta } from '../lib/landmarkCardModel';
import type { LandmarkNote } from '../types/citylit';

interface LandmarkCardNoteItemProps {
  note: LandmarkNote;
  isEditing: boolean;
  editingDraft: string;
  isHighlighted: boolean;
  onEditingDraftChange: (value: string) => void;
  onSaveEdit: (noteId: string, cleanText: string) => void;
  onCancelEdit: () => void;
  onBeginEdit: (note: LandmarkNote) => void;
  onFocusNote: (noteId: string) => void;
  onDeleteNote: (noteId: string) => void;
}

/**
 * One row of the notes drawer, extracted unchanged from `LandmarkCard`:
 * viewing a note focuses its 3D pin; editing commits on Enter or the save
 * button and cancels on Escape or the cancel button.
 */
export function LandmarkCardNoteItem({
  note,
  isEditing,
  editingDraft,
  isHighlighted,
  onEditingDraftChange,
  onSaveEdit,
  onCancelEdit,
  onBeginEdit,
  onFocusNote,
  onDeleteNote,
}: LandmarkCardNoteItemProps) {
  const catMeta = getCategoryMeta(note.category);

  const saveEditing = () => {
    const clean = editingDraft.trim();
    if (clean) onSaveEdit(note.id, clean);
  };

  return (
    <li
      className={`rounded-xl border px-2.5 py-2 transition-colors ${
        isHighlighted
          ? 'bg-[#38c793]/14 border-[#5cd6a9]/65'
          : 'bg-white/[0.035] border-white/10 hover:border-white/22'
      }`}
    >
      {isEditing ? (
        <div className="flex items-center gap-1.5">
          <input
            type="text"
            value={editingDraft}
            maxLength={240}
            onChange={(e) => onEditingDraftChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                saveEditing();
              } else if (e.key === 'Escape') {
                e.stopPropagation();
                onCancelEdit();
              }
            }}
            className="flex-1 min-w-0 rounded-lg bg-black/35 border border-[#5cd6a9]/60 px-2 py-1 text-[12px] text-[#f3efe6] focus:outline-none"
            aria-label="Edit note text"
          />
          <button
            type="button"
            onClick={saveEditing}
            aria-label="Save edited note"
            className="w-7 h-7 rounded-lg grid place-items-center bg-[#38c793]/20 text-[#5cd6a9] hover:bg-[#38c793]/35 cursor-pointer"
          >
            <Check size={14} weight="bold" />
          </button>
          <button
            type="button"
            onClick={() => {
              ambientAudio.playUi('tap', { intensity: 0.6 });
              onCancelEdit();
            }}
            aria-label="Cancel edit"
            className="w-7 h-7 rounded-lg grid place-items-center bg-white/[0.06] text-[#a9a69e] hover:text-[#f3efe6] cursor-pointer"
          >
            <X size={14} />
          </button>
        </div>
      ) : (
        <div className="flex items-start gap-2">
          <button
            type="button"
            onClick={() => {
              ambientAudio.playUi('tap', { intensity: 0.6 });
              onFocusNote(note.id);
            }}
            className="flex-1 min-w-0 text-left flex items-start gap-2 cursor-pointer group"
            title="Focus camera on 3D User Pin"
          >
            {note.category === 'photo' ? (
              <Camera
                size={14}
                weight="fill"
                style={{ color: catMeta.textColor }}
                className="shrink-0 mt-0.5 [@media(hover:hover)_and_(pointer:fine)]:group-hover:scale-110 transition-transform"
              />
            ) : note.category === 'history' ? (
              <Clock
                size={14}
                weight="fill"
                style={{ color: catMeta.textColor }}
                className="shrink-0 mt-0.5 [@media(hover:hover)_and_(pointer:fine)]:group-hover:scale-110 transition-transform"
              />
            ) : (
              <MapPin
                size={14}
                weight="fill"
                style={{ color: catMeta.textColor }}
                className="shrink-0 mt-0.5 [@media(hover:hover)_and_(pointer:fine)]:group-hover:scale-110 transition-transform"
              />
            )}
            <span className="text-[12px] leading-snug text-[#e9e4d9] break-words">{note.text}</span>
          </button>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => {
                ambientAudio.playUi('subtle', { intensity: 0.65 });
                onBeginEdit(note);
              }}
              aria-label="Edit private note"
              title="Edit"
              className="w-6 h-6 rounded-md grid place-items-center text-[#a9a69e] hover:text-[#f3efe6] hover:bg-white/[0.08] cursor-pointer"
            >
              <PencilSimple size={13} />
            </button>
            <button
              type="button"
              onClick={() => onDeleteNote(note.id)}
              aria-label="Delete private note"
              title="Delete"
              className="w-6 h-6 rounded-md grid place-items-center text-[#a9a69e] hover:text-[#ff7a8a] hover:bg-white/[0.08] cursor-pointer"
            >
              <Trash size={13} />
            </button>
          </div>
        </div>
      )}
    </li>
  );
}
