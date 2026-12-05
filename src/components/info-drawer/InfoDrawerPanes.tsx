import {
  ArrowSquareOut,
  Buildings,
  ClockCounterClockwise,
  Eye,
  Images,
  PawPrint,
} from '@phosphor-icons/react';
import { AnimatePresence, m } from 'motion/react';
import { LANDMARKS } from '../../data/landmarks';
import type { EasterEgg } from '../../data/easterEggs';
import type { LandmarkDetail } from '../../data/landmarkDetails';
import type { WildlifeSpot } from '../../data/wildlife';
import {
  DURATION,
  EASE_SMOOTH_OUT,
  PRESS_SCALE,
  revealItem,
  revealVariants,
  tabFadeTransition,
  tabFadeVariants,
} from '../../lib/motion';
import type { HistorySummary } from '../../services/historyService';
import type { WikiSummary } from '../../services/mediaService';
import { isAnimalActive } from '../../three/builders/animalKit';
import { UnfoldAccordion } from '../ui/UnfoldAccordion';

export type InfoDrawerTab = 'info' | 'history';

export function InfoDrawerBody({
  activeTab,
  lm,
  detail,
  wildlifeHere,
  eggHere,
  wikiSummary,
  history,
  historyLoading,
  showEggHint,
  month,
  reducedMotion,
  onOpenGallery,
  onWildlifeFact,
  onToggleEggHint,
}: {
  activeTab: InfoDrawerTab;
  lm: (typeof LANDMARKS)[number];
  detail: LandmarkDetail | undefined;
  wildlifeHere: WildlifeSpot[];
  eggHere: EasterEgg | undefined;
  wikiSummary: WikiSummary | null;
  history: HistorySummary | null;
  historyLoading: boolean;
  showEggHint: boolean;
  month?: number;
  reducedMotion: boolean;
  onOpenGallery: () => void;
  onWildlifeFact?: (fact: string) => void;
  onToggleEggHint: () => void;
}) {
  return (
    <m.div
      variants={reducedMotion ? undefined : revealVariants}
      initial={reducedMotion ? false : 'initial'}
      animate="animate"
      className="flex-1 min-h-0 overflow-y-auto px-5 py-5 overscroll-contain"
    >
      <AnimatePresence mode="wait" initial={false}>
        <m.div
          key={activeTab}
          role="tabpanel"
          aria-label={activeTab === 'info' ? 'Info' : 'History'}
          variants={reducedMotion ? undefined : tabFadeVariants}
          initial={reducedMotion ? false : 'initial'}
          animate="animate"
          exit="exit"
          transition={reducedMotion ? { duration: 0 } : tabFadeTransition}
          className="space-y-5"
        >
          {activeTab === 'info' ? (
            <InfoPane
              lm={lm}
              detail={detail}
              wildlifeHere={wildlifeHere}
              eggHere={eggHere}
              wikiSummary={wikiSummary}
              showEggHint={showEggHint}
              month={month}
              reducedMotion={reducedMotion}
              onOpenGallery={onOpenGallery}
              onWildlifeFact={onWildlifeFact}
              onToggleEggHint={onToggleEggHint}
            />
          ) : (
            <HistoryPane
              history={history}
              historyLoading={historyLoading}
              detail={detail}
              reducedMotion={reducedMotion}
            />
          )}
        </m.div>
      </AnimatePresence>
    </m.div>
  );
}

function InfoPane({
  lm,
  detail,
  wildlifeHere,
  eggHere,
  wikiSummary,
  showEggHint,
  month,
  reducedMotion,
  onOpenGallery,
  onWildlifeFact,
  onToggleEggHint,
}: {
  lm: (typeof LANDMARKS)[number];
  detail: LandmarkDetail | undefined;
  wildlifeHere: WildlifeSpot[];
  eggHere: EasterEgg | undefined;
  wikiSummary: WikiSummary | null;
  showEggHint: boolean;
  month?: number;
  reducedMotion: boolean;
  onOpenGallery: () => void;
  onWildlifeFact?: (fact: string) => void;
  onToggleEggHint: () => void;
}) {
  return (
    <>
      <m.div variants={reducedMotion ? undefined : revealItem}>
        <div className="flex items-center justify-between gap-2">
          <m.button
            type="button"
            whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
            onClick={onOpenGallery}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/[0.06] border border-white/15 text-[12px] text-[#f3efe6] hover:border-[#e8b04a] hover:text-[#e8b04a] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Images size={14} />
            Open Photos
          </m.button>
          {wikiSummary?.pageUrl && (
            <a
              href={wikiSummary.pageUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-[12px] text-[#e8b04a] hover:underline whitespace-nowrap"
            >
              Wikipedia
              <ArrowSquareOut size={13} />
            </a>
          )}
        </div>
      </m.div>

      <m.p
        variants={reducedMotion ? undefined : revealItem}
        className="text-[14px] leading-relaxed text-[#f3efe6]/90 m-0"
      >
        {lm.f}
      </m.p>

      {wildlifeHere.length > 0 && (
        <m.section variants={reducedMotion ? undefined : revealItem}>
          <h3 className="flex items-center gap-2 text-[11px] tracking-[0.14em] uppercase text-[#e8b04a] m-0 mb-2">
            <PawPrint size={13} /> Wildlife here
          </h3>
          <ul className="m-0 p-0 list-none divide-y divide-white/10 rounded-xl border border-white/10 bg-white/[0.02]">
            {wildlifeHere.map((spot) => {
              const active = isAnimalActive(month, spot.months, spot.seasons);
              return (
                <li key={spot.id} className="px-3 py-2.5">
                  <button
                    type="button"
                    onClick={() => onWildlifeFact?.(spot.fact)}
                    disabled={!active}
                    className="w-full text-left bg-transparent border-0 p-0 cursor-pointer disabled:cursor-default disabled:opacity-60"
                  >
                    <div className="text-[12.5px] text-[#f3efe6]">{spot.label}</div>
                    <div className="text-[11px] text-[#a9a69e] mt-0.5">
                      {active ? 'Tap to read its fact' : 'Out of season at this time of year'}
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </m.section>
      )}

      {eggHere && (
        <m.section variants={reducedMotion ? undefined : revealItem}>
          <button
            type="button"
            onClick={onToggleEggHint}
            className="inline-flex items-center gap-2 text-[12px] text-[#a9a69e] hover:text-[#e8b04a] transition-colors cursor-pointer bg-transparent border-0 p-0"
          >
            <Eye size={14} className="text-[#e8b04a]" />
            {showEggHint ? 'Hide the hidden-detail clue' : 'Look closer (hidden detail clue)'}
          </button>
          {showEggHint && (
            <p className="text-[12px] text-[#f3efe6]/85 leading-relaxed mt-2 mb-0">
              {eggHere.hint}
            </p>
          )}
        </m.section>
      )}

      {detail && (
        <m.div variants={reducedMotion ? undefined : revealItem}>
          <UnfoldAccordion
            reducedMotion={reducedMotion}
            defaultOpen={['architecture']}
            items={[
              {
                id: 'architecture',
                title: (
                  <span className="inline-flex items-center gap-2">
                    <Buildings size={13} /> Architecture & Form
                  </span>
                ),
                content: (
                  <div className="space-y-3">
                    <dl className="m-0 divide-y divide-white/10 text-[13px]">
                      <div className="py-2.5 flex justify-between gap-4">
                        <dt className="text-[#a9a69e] shrink-0">Style / Form</dt>
                        <dd className="m-0 text-right text-[#f3efe6]">{detail.styleOrType}</dd>
                      </div>
                      <div className="py-2.5 flex justify-between gap-4">
                        <dt className="text-[#a9a69e] shrink-0">Origin / Architect</dt>
                        <dd className="m-0 text-right text-[#f3efe6]">
                          {detail.architectOrOrigin}
                        </dd>
                      </div>
                      <div className="py-2.5 flex justify-between gap-4">
                        <dt className="text-[#a9a69e] shrink-0">Scale</dt>
                        <dd className="m-0 text-right text-[#f3efe6] tabular-nums">
                          {detail.scale}
                        </dd>
                      </div>
                    </dl>
                    <p className="m-0">{detail.architecture}</p>
                  </div>
                ),
              },
              ...(lm.dots.length
                ? [
                    {
                      id: 'pins',
                      title: '3D Pin Field Notes',
                      content: (
                        <ul className="m-0 p-0 list-none divide-y divide-white/10">
                          {lm.dots.map((dot, idx) => (
                            <li key={`${lm.k}-dot-${idx}`} className="py-2.5 text-[#f3efe6]/85">
                              {dot[3]}
                            </li>
                          ))}
                        </ul>
                      ),
                    },
                  ]
                : []),
            ]}
          />
        </m.div>
      )}
    </>
  );
}

function HistoryPane({
  history,
  historyLoading,
  detail,
  reducedMotion,
}: {
  history: HistorySummary | null;
  historyLoading: boolean;
  detail: LandmarkDetail | undefined;
  reducedMotion: boolean;
}) {
  return (
    <>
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
                reducedMotion
                  ? { duration: 0 }
                  : { duration: DURATION.slow, ease: EASE_SMOOTH_OUT }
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
            {history?.source === 'wikipedia'
              ? 'The summary above is condensed from Wikipedia; this note is our own editorial context.'
              : 'Showing curated context while the live summary is unavailable.'}
          </p>
        </m.section>
      )}
    </>
  );
}
