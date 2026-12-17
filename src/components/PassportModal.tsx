import { ChartBar, Compass, Eye, NotePencil, Path, X } from '@phosphor-icons/react';
import { m } from 'motion/react';
import { useMemo, useState } from 'react';
import { EASTER_EGGS } from '../data/easterEggs';
import { LANDMARKS, PROVINCES } from '../data/landmarks';
import { HERITAGE_ROUTES } from '../data/routes';
import { DURATION, PRESS_SCALE, SPRING } from '../lib/motion';
import type { LandmarkNote, NoteCategory } from '../types/citylit';
import type { ProvinceStatRow } from './PassportStatsChart';
import { PassportNotesTab, PassportRoutesTab } from './passport/PassportTabsNotesRoutes';
import {
  PassportHiddenTab,
  PassportStampsTab,
  PassportStatsTab,
} from './passport/PassportTabsPrimary';
import { AdaptiveDialog } from './ui/AdaptiveDialog';
import { PillNavigation, type PillOption } from './ui/PillNavigation';

type PassportTab = 'stamps' | 'stats' | 'hidden' | 'notes' | 'routes';

const PASSPORT_TABS: PillOption<PassportTab>[] = [
  {
    value: 'stamps',
    label: (
      <>
        <Compass size={14} weight="bold" />
        <span>Stamps</span>
      </>
    ),
    ariaLabel: 'Stamps view',
  },
  {
    value: 'stats',
    label: (
      <>
        <ChartBar size={14} weight="bold" />
        <span>Stats</span>
      </>
    ),
    ariaLabel: 'Discovery stats chart',
  },
  {
    value: 'hidden',
    label: (
      <>
        <Eye size={14} weight="bold" />
        <span>Hidden</span>
      </>
    ),
    ariaLabel: 'Hidden details found',
  },
  {
    value: 'notes',
    label: (
      <>
        <NotePencil size={14} weight="bold" />
        <span>Notes</span>
      </>
    ),
    ariaLabel: 'Field notes journal',
  },
  {
    value: 'routes',
    label: (
      <>
        <Path size={14} weight="bold" />
        <span>Routes</span>
      </>
    ),
    ariaLabel: 'Heritage exploration routes',
  },
];

const EMPTY_EGGS: ReadonlySet<string> = new Set<string>();
const EMPTY_NOTES: Record<number, LandmarkNote[]> = {};

interface PassportModalProps {
  open: boolean;
  visited: Set<number>;
  foundEggs?: ReadonlySet<string>;
  sightedWildlifeCount?: number;
  totalWildlifeCount?: number;
  notesByLandmark?: Record<number, LandmarkNote[]>;
  activeRouteId?: string | null;
  reducedMotion?: boolean;
  onClose: () => void;
  onResetPassport: () => void;
  onResetEggs?: () => void;
  onOpenRuler?: () => void;
  onJumpToNote?: (landmarkIndex: number, noteId: string) => void;
  onSelectRoute?: (routeId: string | null) => void;
  onViewRouteOnGlobe?: (routeId: string) => void;
}

export function PassportModal({
  open,
  visited,
  foundEggs = EMPTY_EGGS,
  sightedWildlifeCount = 0,
  totalWildlifeCount = 0,
  notesByLandmark = EMPTY_NOTES,
  activeRouteId = null,
  reducedMotion = false,
  onClose,
  onResetPassport,
  onResetEggs,
  onOpenRuler,
  onJumpToNote,
  onSelectRoute,
  onViewRouteOnGlobe,
}: PassportModalProps) {
  const [activeTab, setActiveTab] = useState<PassportTab>('stamps');
  const [noteQuery, setNoteQuery] = useState('');
  const [noteCategoryFilter, setNoteCategoryFilter] = useState<'all' | NoteCategory>('all');

  const provinces = useMemo(() => PROVINCES.filter((p) => p !== 'All'), []);
  const eggRows = useMemo(
    () =>
      LANDMARKS.map((lm, index) => ({ lm, index, egg: EASTER_EGGS[lm.k] })).filter((row) =>
        Boolean(row.egg)
      ),
    []
  );

  const provinceStats = useMemo<ProvinceStatRow[]>(() => {
    return provinces.map((pv) => {
      const list = LANDMARKS.map((lm, j) => ({ lm, j })).filter((x) => x.lm.c.endsWith(pv));
      const got = list.filter((x) => visited.has(x.j)).length;
      return {
        province: pv,
        visited: got,
        remaining: Math.max(0, list.length - got),
        total: list.length,
      };
    });
  }, [provinces, visited]);

  const unexploredProvinces = useMemo(
    () => provinceStats.filter((row) => row.visited === 0).map((row) => row.province),
    [provinceStats]
  );

  const flatNotes = useMemo(() => {
    const entries: Array<{ landmarkIndex: number; note: LandmarkNote }> = [];
    for (const [key, list] of Object.entries(notesByLandmark)) {
      const lmIdx = Number(key);
      if (!Number.isInteger(lmIdx) || !LANDMARKS[lmIdx]) continue;
      for (const note of list) entries.push({ landmarkIndex: lmIdx, note });
    }
    entries.sort((a, b) => b.note.createdAt - a.note.createdAt);
    return entries;
  }, [notesByLandmark]);

  const filteredNotes = useMemo(() => {
    const q = noteQuery.trim().toLowerCase();
    return flatNotes.filter(({ landmarkIndex, note }) => {
      const cat = note.category ?? 'memory';
      if (noteCategoryFilter !== 'all' && cat !== noteCategoryFilter) return false;
      if (!q) return true;
      const lm = LANDMARKS[landmarkIndex];
      return (
        note.text.toLowerCase().includes(q) ||
        lm.k.toLowerCase().includes(q) ||
        lm.c.toLowerCase().includes(q)
      );
    });
  }, [flatNotes, noteQuery, noteCategoryFilter]);

  const tabCountLabel =
    activeTab === 'hidden'
      ? `${foundEggs.size}/${LANDMARKS.length} found`
      : activeTab === 'notes'
        ? `${flatNotes.length} note${flatNotes.length === 1 ? '' : 's'}`
        : activeTab === 'routes'
          ? `${HERITAGE_ROUTES.length} curated trails`
          : `${provinces.length - unexploredProvinces.length}/${provinces.length} provinces`;

  return (
    <AdaptiveDialog
      open={open}
      onClose={onClose}
      label="Explorer Passport"
      title="Explorer Passport"
      reducedMotion={reducedMotion}
      bottomHeightClass="h-[88%]"
      modalClassName="max-w-lg"
      sheetClassName="px-4 pt-4 pb-[calc(16px+env(safe-area-inset-bottom,0px))] overflow-y-auto"
    >
      <div className="space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <small className="text-[#e8b04a] tracking-[0.12em] uppercase text-[11px]">
              South Africa
            </small>
            <h2 className="font-serif-display italic text-[26px] text-[#f3efe6] m-0">
              Explorer Passport
            </h2>
          </div>
          <m.button
            type="button"
            whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
            onClick={onClose}
            aria-label="Close passport"
            className="w-9 h-9 rounded-full grid place-items-center bg-white/[0.06] border border-white/15 text-[#f3efe6] hover:border-[#e8b04a] cursor-pointer"
          >
            <X size={17} />
          </m.button>
        </div>

        <div className="flex items-start justify-between gap-3 px-4 py-3.5 rounded-2xl bg-[#e8b04a]/10 border border-[#e8b04a]/30">
          <div>
            <div className="text-[20px] font-semibold text-[#f3efe6] font-mono tabular-nums">
              {visited.size} / {LANDMARKS.length} Stamped
            </div>
            <div className="text-[12px] text-[#a9a69e] mt-1 leading-relaxed">
              {visited.size === LANDMARKS.length
                ? `All ${provinces.length} provinces completed!`
                : 'Spend 3 seconds at a landmark to stamp your passport.'}
            </div>
          </div>
          <m.div
            key={visited.size}
            initial={reducedMotion ? false : { scale: 0.94, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={SPRING.pop}
            className="text-[22px] font-serif-display italic text-[#e8b04a]"
          >
            {Math.round((visited.size / LANDMARKS.length) * 100)}%
          </m.div>
        </div>

        <div className="px-4 py-2.5 rounded-xl bg-white/[0.03] border border-white/10 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[12.5px] text-[#f3efe6]">
              Hidden details{' '}
              <span className="font-mono tabular-nums text-[#e8b04a]">
                {foundEggs.size}/{LANDMARKS.length}
              </span>
            </div>
            <div className="text-[11px] text-[#a9a69e] mt-0.5">
              Tiny props, one per diorama. Find them in the 3D scene.
            </div>
          </div>
          <div className="w-20 h-1.5 rounded-full bg-white/10 overflow-hidden shrink-0">
            <m.div
              className="h-full w-full origin-left bg-[#7dffb0]"
              initial={reducedMotion ? false : { scaleX: 0 }}
              animate={{ scaleX: foundEggs.size / Math.max(1, LANDMARKS.length) }}
              transition={reducedMotion ? { duration: 0 } : { duration: DURATION.emphasis }}
            />
          </div>
        </div>

        {totalWildlifeCount > 0 && (
          <div className="px-4 py-2.5 rounded-xl bg-white/[0.03] border border-white/10 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[12.5px] text-[#f3efe6]">
                Wildlife sightings{' '}
                <span className="font-mono tabular-nums text-[#e8b04a]">
                  {sightedWildlifeCount}/{totalWildlifeCount}
                </span>
              </div>
              <div className="text-[11px] text-[#a9a69e] mt-0.5">
                Tap creatures in the 3D dioramas to log species sightings.
              </div>
            </div>
            <div className="w-20 h-1.5 rounded-full bg-white/10 overflow-hidden shrink-0">
              <m.div
                className="h-full w-full origin-left bg-[#e8b04a]"
                initial={reducedMotion ? false : { scaleX: 0 }}
                animate={{ scaleX: sightedWildlifeCount / Math.max(1, totalWildlifeCount) }}
                transition={reducedMotion ? { duration: 0 } : { duration: DURATION.emphasis }}
              />
            </div>
          </div>
        )}

        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0 flex-1 overflow-x-auto no-scrollbar">
            <PillNavigation
              options={PASSPORT_TABS}
              value={activeTab}
              onChange={setActiveTab}
              layoutId="passport-tab-pill"
              reducedMotion={reducedMotion}
              compact
            />
          </div>
          <span className="text-[11px] font-mono tabular-nums text-[#a9a69e]">{tabCountLabel}</span>
        </div>

        {activeTab === 'stamps' && (
          <PassportStampsTab provinceStats={provinceStats} reducedMotion={reducedMotion} />
        )}
        {activeTab === 'stats' && (
          <PassportStatsTab
            provinceStats={provinceStats}
            unexploredProvinces={unexploredProvinces}
            totalVisited={visited.size}
            totalCount={LANDMARKS.length}
            provinceCount={provinces.length}
            reducedMotion={reducedMotion}
            onOpenRuler={onOpenRuler}
          />
        )}
        {activeTab === 'hidden' && (
          <PassportHiddenTab
            eggRows={eggRows}
            foundEggs={foundEggs}
            visited={visited}
            onResetEggs={onResetEggs}
          />
        )}
        {activeTab === 'notes' && (
          <PassportNotesTab
            noteQuery={noteQuery}
            noteCategoryFilter={noteCategoryFilter}
            totalNotes={flatNotes.length}
            filteredNotes={filteredNotes}
            onChangeQuery={setNoteQuery}
            onChangeCategory={setNoteCategoryFilter}
            onJumpToNote={onJumpToNote}
            onClose={onClose}
          />
        )}
        {activeTab === 'routes' && (
          <PassportRoutesTab
            activeRouteId={activeRouteId}
            visited={visited}
            onSelectRoute={onSelectRoute}
            onViewRouteOnGlobe={onViewRouteOnGlobe}
            onClose={onClose}
          />
        )}

        <div className="flex justify-end pt-3.5 border-t border-white/10">
          <button
            type="button"
            onClick={onResetPassport}
            className="text-[12px] text-[#a9a69e] hover:text-[#ff6b81] cursor-pointer"
          >
            Reset passport stamps
          </button>
        </div>
      </div>
    </AdaptiveDialog>
  );
}
