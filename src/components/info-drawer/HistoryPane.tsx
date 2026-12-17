import { ArrowSquareOut, ClockCounterClockwise } from '@phosphor-icons/react';
import { AnimatePresence, m } from 'motion/react';
import { DURATION, EASE_SMOOTH_OUT, revealItem } from '../../lib/motion';
import type { LandmarkDetail } from '../../data/landmarkDetails';
import type { HistorySummary } from '../../services/historyService';
import type { EraMorphId } from '../../types/citylit';
import { EraMorphPanel } from './EraMorphPanel';

function CuratedContextCard({
  detail,
  isWikipedia,
  reducedMotion,
}: {
  detail: LandmarkDetail;
  isWikipedia: boolean;
  reducedMotion: boolean;
}) {
  return (
    <m.section
      variants={reducedMotion ? undefined : revealItem}
      className="rounded-xl border border-white/10 bg-white/[0.02] p-3.5 space-y-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h4 className="text-[11px] tracking-[0.14em] uppercase text-[#a9a69e] m-0">
          Curated context
        </h4>
        {detail.era && (
          <span className="text-[11px] text-[#e8b04a] tabular-nums">{detail.era}</span>
        )}
      </div>
      <p className="text-[12.5px] leading-relaxed text-[#a9a69e]/90 m-0">{detail.history}</p>
      <p className="text-[10.5px] leading-relaxed text-[#a9a69e]/70 m-0">
        {isWikipedia
          ? 'The summary above is condensed from Wikipedia; this note is our own editorial context.'
          : 'Showing curated context while the live summary is unavailable.'}
      </p>
    </m.section>
  );
}

export function HistoryPane({
  history,
  historyLoading,
  detail,
  activeEraMorph = 'contemporary',
  onChangeEraMorph,
  reducedMotion,
}: {
  history: HistorySummary | null;
  historyLoading: boolean;
  detail: LandmarkDetail | undefined;
  activeEraMorph?: EraMorphId;
  onChangeEraMorph?: (eraId: EraMorphId) => void;
  reducedMotion: boolean;
}) {
  return (
    <>
      {onChangeEraMorph && (
        <m.div variants={reducedMotion ? undefined : revealItem}>
          <EraMorphPanel
            activeEraId={activeEraMorph}
            reducedMotion={reducedMotion}
            onChangeEra={onChangeEraMorph}
          />
        </m.div>
      )}
      <m.section variants={reducedMotion ? undefined : revealItem} className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-[11px] tracking-[0.14em] uppercase text-[#e8b04a] m-0">
            <ClockCounterClockwise size={13} /> Historical significance
          </h3>
          {history?.source === 'wikipedia' && (
            <span className="text-[10px] tracking-[0.08em] uppercase text-[#a9a69e]">
              Wikipedia
            </span>
          )}
        </div>
        <AnimatePresence mode="wait" initial={false}>
          {historyLoading ? (
            <m.div
              key="history-loading"
              exit={{ opacity: 0, filter: 'blur(2px)' }}
              transition={{ duration: DURATION.fast, ease: EASE_SMOOTH_OUT }}
              className="h-20 rounded-lg shimmer-bg border border-white/10"
            />
          ) : (
            <m.p
              key="history-summary"
              initial={reducedMotion ? false : { opacity: 0, filter: 'blur(2px)' }}
              animate={{ opacity: 1, filter: 'blur(0px)' }}
              transition={
                reducedMotion ? { duration: 0 } : { duration: DURATION.slow, ease: EASE_SMOOTH_OUT }
              }
              className="text-[14px] leading-relaxed text-[#f3efe6]/90 m-0"
            >
              {history?.text || 'No historical summary is available for this landmark.'}
            </m.p>
          )}
        </AnimatePresence>
        {history?.pageUrl && (
          <a
            href={history.pageUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 text-[12px] text-[#e8b04a] hover:underline"
          >
            Read the full article
            <ArrowSquareOut size={12} />
          </a>
        )}
      </m.section>

      {detail && (
        <CuratedContextCard
          detail={detail}
          isWikipedia={history?.source === 'wikipedia'}
          reducedMotion={reducedMotion}
        />
      )}
    </>
  );
}
