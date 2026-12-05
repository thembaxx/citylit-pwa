import {
  ArrowUpRight,
  CheckCircle,
  GlobeHemisphereEast,
  MagnifyingGlass,
  MapPin,
} from '@phosphor-icons/react';
import { LANDMARKS } from '../../data/landmarks';
import { HERITAGE_ROUTES, routeDistanceKm } from '../../data/routes';
import type { LandmarkNote, NoteCategory } from '../../types/citylit';

const CATEGORY_COLORS: Record<NoteCategory, { label: string; color: string }> = {
  memory: { label: 'Memory', color: '#5cd6a9' },
  photo: { label: 'Photo', color: '#e8b04a' },
  history: { label: 'History', color: '#ff7a8a' },
};

export function PassportNotesTab({
  noteQuery,
  noteCategoryFilter,
  totalNotes,
  filteredNotes,
  onChangeQuery,
  onChangeCategory,
  onJumpToNote,
  onClose,
}: {
  noteQuery: string;
  noteCategoryFilter: 'all' | NoteCategory;
  totalNotes: number;
  filteredNotes: Array<{ landmarkIndex: number; note: LandmarkNote }>;
  onChangeQuery: (query: string) => void;
  onChangeCategory: (category: 'all' | NoteCategory) => void;
  onJumpToNote?: (landmarkIndex: number, noteId: string) => void;
  onClose: () => void;
}) {
  return (
    <div key="notes-tab" className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[160px]">
          <MagnifyingGlass
            size={14}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-[#a9a69e]"
          />
          <input
            type="search"
            value={noteQuery}
            onChange={(e) => onChangeQuery(e.target.value)}
            placeholder="Search notes or landmarks…"
            aria-label="Search saved field notes"
            className="w-full h-8 pl-8 pr-3 rounded-xl bg-white/[0.05] border border-white/12 text-[12px] text-[#f3efe6] placeholder:text-[#a9a69e]/70 focus:border-[#5cd6a9] focus:outline-none"
          />
        </div>
        <div className="inline-flex items-center gap-1">
          {(['all', 'memory', 'photo', 'history'] as const).map((cat) => {
            const active = noteCategoryFilter === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => onChangeCategory(cat)}
                className={`h-7 px-2.5 rounded-full text-[11px] capitalize border transition-colors cursor-pointer ${
                  active
                    ? 'bg-white/14 border-[#e8b04a] text-[#e8b04a]'
                    : 'bg-white/[0.04] border-white/10 text-[#a9a69e] hover:text-[#f3efe6]'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>
      </div>

      {filteredNotes.length === 0 ? (
        <div className="rounded-2xl bg-white/[0.03] border border-white/10 px-4 py-8 text-center text-[12.5px] text-[#a9a69e]">
          {totalNotes === 0
            ? 'No private field notes saved yet. Tap "Add Note" on any landmark to pin memories in 3D.'
            : 'No field notes match your current search.'}
        </div>
      ) : (
        <ul className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
          {filteredNotes.map(({ landmarkIndex, note }) => {
            const lm = LANDMARKS[landmarkIndex];
            const cat = CATEGORY_COLORS[note.category ?? 'memory'];
            return (
              <li
                key={note.id}
                className="rounded-xl bg-white/[0.04] border border-white/10 hover:border-white/22 px-3 py-2.5 transition-colors"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <span
                        className="inline-flex items-center gap-1 font-medium"
                        style={{ color: cat.color }}
                      >
                        <MapPin size={12} weight="fill" />
                        {cat.label}
                      </span>
                      <span className="text-[#f3efe6] font-medium truncate">{lm.k}</span>
                      <span className="font-mono tabular-nums text-[#a9a69e]">
                        {new Date(note.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                    <p className="text-[12.5px] text-[#dedad0] mt-1 mb-0 break-words leading-snug">
                      {note.text}
                    </p>
                  </div>
                  {onJumpToNote && (
                    <button
                      type="button"
                      onClick={() => {
                        onJumpToNote(landmarkIndex, note.id);
                        onClose();
                      }}
                      aria-label={`Jump to ${lm.k} note`}
                      className="shrink-0 h-7 px-2.5 rounded-full inline-flex items-center gap-1 bg-white/[0.06] border border-white/12 text-[11px] text-[#f3efe6] hover:border-[#5cd6a9] hover:text-[#5cd6a9] transition-colors cursor-pointer"
                    >
                      <span>Focus</span>
                      <ArrowUpRight size={12} weight="bold" />
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export function PassportRoutesTab({
  activeRouteId,
  visited,
  onSelectRoute,
  onViewRouteOnGlobe,
  onClose,
}: {
  activeRouteId: string | null;
  visited: ReadonlySet<number>;
  onSelectRoute?: (routeId: string | null) => void;
  onViewRouteOnGlobe?: (routeId: string) => void;
  onClose: () => void;
}) {
  return (
    <div key="routes-tab" className="space-y-2.5 max-h-[340px] overflow-y-auto pr-1">
      {HERITAGE_ROUTES.map((route) => {
        const isActive = activeRouteId === route.id;
        const visitedCount = route.stopIndices.filter((s) => visited.has(s)).length;
        const distKm = routeDistanceKm(route.stopIndices);
        return (
          <div
            key={route.id}
            className={`rounded-2xl border p-3.5 transition-colors ${
              isActive
                ? 'bg-white/[0.08] border-[#e8b04a]/70'
                : 'bg-white/[0.035] border-white/10 hover:border-white/22'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: route.color }}
                  />
                  <h3 className="text-[14px] font-semibold text-[#f3efe6] m-0 truncate">
                    {route.name}
                  </h3>
                </div>
                <p className="text-[12px] text-[#a9a69e] mt-1 mb-0 leading-snug">
                  {route.subtitle}
                </p>
              </div>
              <div className="text-right shrink-0 font-mono tabular-nums">
                <div className="text-[11.5px] text-[#f3efe6]">
                  {visitedCount}/{route.stopIndices.length} stops
                </div>
                <div className="text-[10.5px] text-[#a9a69e]">{distKm.toLocaleString()} km</div>
              </div>
            </div>

            <div className="mt-2.5 flex flex-wrap gap-1">
              {route.stopIndices.map((stopIdx) => {
                const lm = LANDMARKS[stopIdx];
                const done = visited.has(stopIdx);
                return (
                  <span
                    key={stopIdx}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] border ${
                      done
                        ? 'bg-[#e8b04a]/12 border-[#e8b04a]/45 text-[#f3efe6]'
                        : 'bg-white/[0.03] border-white/10 text-[#a9a69e]'
                    }`}
                  >
                    {done && <CheckCircle size={11} weight="fill" className="text-[#e8b04a]" />}
                    {lm?.k}
                  </span>
                );
              })}
            </div>

            <div className="mt-3 flex items-center gap-2">
              {onSelectRoute && (
                <button
                  type="button"
                  onClick={() => {
                    onSelectRoute(isActive ? null : route.id);
                    onClose();
                  }}
                  className={`h-7 px-3 rounded-full text-[11.5px] font-semibold transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-white/15 border border-white/20 text-[#f3efe6]'
                      : 'bg-[#e8b04a] text-[#1a1405] hover:bg-[#f2be5d]'
                  }`}
                >
                  {isActive ? 'Stop Route' : 'Follow Route'}
                </button>
              )}
              {onViewRouteOnGlobe && (
                <button
                  type="button"
                  onClick={() => {
                    onViewRouteOnGlobe(route.id);
                    onClose();
                  }}
                  className="h-7 px-3 rounded-full inline-flex items-center gap-1.5 bg-white/[0.06] border border-white/15 text-[11.5px] text-[#f3efe6] hover:border-[#e8b04a] hover:text-[#e8b04a] transition-colors cursor-pointer"
                >
                  <GlobeHemisphereEast size={13} />
                  <span>View on Globe</span>
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
