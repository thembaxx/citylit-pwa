import { ClockCounterClockwise, Info } from '@phosphor-icons/react';
import { useEffect, useState } from 'react';
import { EASTER_EGGS } from '../data/easterEggs';
import { LANDMARK_DETAILS } from '../data/landmarkDetails';
import { LANDMARKS } from '../data/landmarks';
import { WILDLIFE } from '../data/wildlife';
import { COMPACT_BREAKPOINT_PX } from '../lib/motion';
import { useMediaQuery, useSideDrawerLayout } from '../lib/useMediaQuery';
import { loadHistorySummary, type HistorySummary } from '../services/historyService';
import { loadWikipediaSummary, type WikiSummary } from '../services/mediaService';
import type { EraMorphId } from '../types/citylit';
import { InfoDrawerHeader } from './info-drawer/InfoDrawerHeader';
import { InfoDrawerBody, type InfoDrawerTab } from './info-drawer/InfoDrawerPanes';
import { PillNavigation, type PillOption } from './ui/PillNavigation';
import { Sheet } from './ui/Sheet';

interface InfoDrawerProps {
  open: boolean;
  index: number;
  bestMonths: string;
  month?: number;
  activeEraMorph?: EraMorphId;
  onChangeEraMorph?: (eraId: EraMorphId) => void;
  reducedMotion?: boolean;
  onWildlifeFact?: (fact: string) => void;
  onClose: () => void;
  onOpenGallery: () => void;
}

const INFO_TABS: PillOption<InfoDrawerTab>[] = [
  {
    value: 'info',
    label: (
      <span className="inline-flex items-center gap-1">
        <Info size={13} /> Info
      </span>
    ),
  },
  {
    value: 'history',
    label: (
      <span className="inline-flex items-center gap-1">
        <ClockCounterClockwise size={13} /> History
      </span>
    ),
  },
];

export function InfoDrawer({
  open,
  index,
  bestMonths,
  month,
  activeEraMorph = 'contemporary',
  onChangeEraMorph,
  reducedMotion = false,
  onWildlifeFact,
  onClose,
  onOpenGallery,
}: InfoDrawerProps) {
  const [tabState, setTabState] = useState<{ index: number; tab: InfoDrawerTab }>({
    index,
    tab: 'info',
  });
  const [wikiSummary, setWikiSummary] = useState<WikiSummary | null>(null);
  const [historyState, setHistoryState] = useState<{
    index: number;
    data: HistorySummary | null;
    loading: boolean;
  }>({ index, data: null, loading: false });
  const [hintForIndex, setHintForIndex] = useState<number | null>(null);
  const [sheetExpanded, setSheetExpanded] = useState(false);

  const activeTab = tabState.index === index ? tabState.tab : 'info';
  const compactShell = useMediaQuery(`(max-width: ${COMPACT_BREAKPOINT_PX}px)`);
  const sideDrawer = useSideDrawerLayout(768);
  const history = historyState.index === index ? historyState.data : null;
  const historyLoading = historyState.index === index && historyState.loading;

  const handleClose = () => {
    setSheetExpanded(false);
    onClose();
  };

  const selectTab = (tab: InfoDrawerTab) => {
    setTabState({ index, tab });
    if (tab === 'history' && (historyState.index !== index || !historyState.data)) {
      setHistoryState({ index, data: null, loading: true });
    }
  };

  useEffect(() => {
    if (!open) return undefined;
    let cancelled = false;
    loadWikipediaSummary(index)
      .then((res) => {
        if (!cancelled) setWikiSummary(res);
      })
      .catch(() => {
        // History falls back to curated context when the article is unavailable.
      });
    return () => {
      cancelled = true;
    };
  }, [index, open]);

  useEffect(() => {
    if (!open || activeTab !== 'history') return undefined;
    let cancelled = false;
    loadHistorySummary(index)
      .then((res) => {
        if (!cancelled) setHistoryState({ index, data: res, loading: false });
      })
      .catch(() => {
        if (!cancelled) setHistoryState({ index, data: null, loading: false });
      });
    return () => {
      cancelled = true;
    };
  }, [index, open, activeTab]);

  const lm = LANDMARKS[index];
  const detail = LANDMARK_DETAILS[lm.k];
  const wildlifeHere = WILDLIFE.filter((spot) => spot.siteKey === lm.k);
  const eggHere = EASTER_EGGS[lm.k];

  return (
    <Sheet
      open={open}
      onClose={handleClose}
      side={compactShell ? 'bottom' : 'right'}
      reducedMotion={reducedMotion}
      label={`${lm.k} historical and architectural info`}
      safeAreaKey={sideDrawer ? 'info-drawer' : undefined}
      safeAreaSide={sideDrawer ? 'right' : undefined}
      bottomHeightClass={open && sheetExpanded ? 'h-[88%]' : 'h-[64%]'}
      onExpand={() => setSheetExpanded(true)}
      onCollapse={() => setSheetExpanded(false)}
      className={
        compactShell
          ? 'pt-1 pb-[env(safe-area-inset-bottom,0px)]'
          : 'pt-[env(safe-area-inset-top,0px)] pb-[env(safe-area-inset-bottom,0px)] md:max-w-[540px] lg:max-w-[580px]'
      }
    >
      <InfoDrawerHeader
        lm={lm}
        bestMonths={bestMonths}
        reducedMotion={reducedMotion}
        onClose={handleClose}
      />

      <div className="px-5 pt-4 pb-3 border-b border-white/10 shrink-0">
        <PillNavigation
          options={INFO_TABS}
          value={activeTab}
          onChange={selectTab}
          layoutId="info-drawer-tab"
          reducedMotion={reducedMotion}
          compact
          className="w-full justify-start"
        />
      </div>

      <InfoDrawerBody
        activeTab={activeTab}
        lm={lm}
        detail={detail}
        wildlifeHere={wildlifeHere}
        eggHere={eggHere}
        wikiSummary={wikiSummary}
        history={history}
        historyLoading={historyLoading}
        showEggHint={hintForIndex === index}
        month={month}
        activeEraMorph={activeEraMorph}
        onChangeEraMorph={onChangeEraMorph}
        reducedMotion={reducedMotion}
        onOpenGallery={onOpenGallery}
        onWildlifeFact={onWildlifeFact}
        onToggleEggHint={() => setHintForIndex((v) => (v === index ? null : index))}
      />
    </Sheet>
  );
}
