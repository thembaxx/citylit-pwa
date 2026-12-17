import { ArrowSquareOut, Buildings, Eye, Images, PawPrint } from '@phosphor-icons/react';
import { AnimatePresence, m } from 'motion/react';
import { LANDMARKS } from '../../data/landmarks';
import type { EasterEgg } from '../../data/easterEggs';
import type { LandmarkDetail } from '../../data/landmarkDetails';
import type { WildlifeSpot } from '../../data/wildlife';
import {
  PRESS_SCALE,
  revealItem,
  revealVariants,
  tabFadeTransition,
  tabFadeVariants,
} from '../../lib/motion';
import type { HistorySummary } from '../../services/historyService';
import type { WikiSummary } from '../../services/mediaService';
import { isAnimalActive } from '../../three/builders/animalKit';
import type { EraMorphId } from '../../types/citylit';
import { UnfoldAccordion } from '../ui/UnfoldAccordion';
import { HistoryPane } from './HistoryPane';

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
  activeEraMorph = 'contemporary',
  onChangeEraMorph,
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
  activeEraMorph?: EraMorphId;
  onChangeEraMorph?: (eraId: EraMorphId) => void;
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
              activeEraMorph={activeEraMorph}
              onChangeEraMorph={onChangeEraMorph}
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
