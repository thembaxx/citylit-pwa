import { BookmarkSimple, CheckCircle, MoonStars, Waves } from '@phosphor-icons/react';
import { AnimatePresence, m } from 'motion/react';
import { ambientAudio } from '../audio/ambientAudio';
import { getCutawayLayerForDepth } from '../data/cutawayLayers';
import { getVisibleConstellations } from '../lib/constellations';
import { computeLunarPhase } from '../lib/lunarPhase';
import { PRESS_SCALE } from '../lib/motion';
import { getCoastalTideState } from '../lib/tide';
import type { LandmarkBiome, LandmarkPassportStatus } from '../types/citylit';

export function PassportStampStrip({
  status,
  reducedMotion,
  onSetStatus,
}: {
  status: LandmarkPassportStatus;
  reducedMotion?: boolean;
  onSetStatus: (next: LandmarkPassportStatus) => void;
}) {
  const nextForVisited: LandmarkPassportStatus = status === 'visited' ? 'none' : 'visited';
  const nextForWishlist: LandmarkPassportStatus = status === 'wishlist' ? 'none' : 'wishlist';

  return (
    <div className="inline-flex items-center gap-1" role="group" aria-label="Explorer stamp status">
      <m.button
        type="button"
        whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
        onClick={() => {
          ambientAudio.playUi(nextForVisited === 'visited' ? 'success' : 'toggle', {
            intensity: 0.68,
          });
          onSetStatus(nextForVisited);
        }}
        aria-pressed={status === 'visited'}
        className={`h-5 px-2 rounded-full inline-flex items-center gap-1 border text-[10px] font-medium transition-colors cursor-pointer ${
          status === 'visited'
            ? 'bg-[#38c793]/20 border-[#5cd6a9]/70 text-[#7de3bc]'
            : 'bg-white/[0.04] border-white/12 text-[#a9a69e] hover:border-[#5cd6a9]/50 hover:text-[#7de3bc]'
        }`}
      >
        <CheckCircle size={10} weight={status === 'visited' ? 'fill' : 'regular'} />
        <span>Visited</span>
      </m.button>
      <m.button
        type="button"
        whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
        onClick={() => {
          ambientAudio.playUi('toggle');
          onSetStatus(nextForWishlist);
        }}
        aria-pressed={status === 'wishlist'}
        className={`h-5 px-2 rounded-full inline-flex items-center gap-1 border text-[10px] font-medium transition-colors cursor-pointer ${
          status === 'wishlist'
            ? 'bg-[#e8b04a]/20 border-[#e8b04a]/70 text-[#e8b04a]'
            : 'bg-white/[0.04] border-white/12 text-[#a9a69e] hover:border-[#e8b04a]/50 hover:text-[#e8b04a]'
        }`}
      >
        <BookmarkSimple size={10} weight={status === 'wishlist' ? 'fill' : 'regular'} />
        <span>Wishlist</span>
      </m.button>
    </div>
  );
}

export function CutawayDepthStrip({
  depthRatio,
  landmarkName = '',
  reducedMotion = false,
  onChangeDepth,
}: {
  depthRatio: number;
  landmarkName?: string;
  reducedMotion?: boolean;
  onChangeDepth: (ratio: number) => void;
}) {
  const { active, index, layers } = getCutawayLayerForDepth(landmarkName, depthRatio);
  const pct = Math.round(depthRatio * 100);

  return (
    <div className="mt-2 rounded-xl bg-[#181715]/80 border border-[#e8b04a]/35 overflow-hidden">
      <div className="flex items-center gap-2.5 px-2.5 pt-2 pb-1.5 bg-[#e8b04a]/10">
        <span className="text-[10.5px] font-medium text-[#e8b04a] shrink-0">Cutaway Slice</span>
        <div className="relative flex-1 flex items-center">
          <div className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 h-1 flex items-center">
            {layers.slice(1).map((layer) => {
              const left = ((layer.min - 0.15) / (0.88 - 0.15)) * 100;
              return (
                <span
                  key={layer.label}
                  className="absolute top-1/2 -translate-y-1/2 w-px h-2.5 bg-[#e8b04a]/60"
                  style={{ left: `${left}%` }}
                />
              );
            })}
          </div>
          <input
            type="range"
            min={0.15}
            max={0.88}
            step={0.01}
            value={depthRatio}
            onChange={(e) => {
              ambientAudio.playUi('tick', { intensity: 0.42 });
              onChangeDepth(Number(e.target.value));
            }}
            aria-label="Architectural cutaway slice depth"
            className="relative z-10 w-full h-1 accent-[#e8b04a] cursor-pointer"
          />
        </div>
        <span className="font-mono tabular-nums text-[10.5px] text-[#f3efe6] w-9 text-right shrink-0">
          {pct}%
        </span>
      </div>

      <div className="px-2.5 py-2 border-t border-[#e8b04a]/18 space-y-1.5">
        <div className="flex items-center gap-1" role="group" aria-label="Jump to cutaway layer">
          {layers.map((layer, i) => {
            const selected = i === index;
            const mid = Number(((layer.min + layer.max) * 0.5).toFixed(2));
            return (
              <button
                key={layer.label}
                type="button"
                onClick={() => {
                  ambientAudio.playUi('toggle', { intensity: 0.55 });
                  onChangeDepth(mid);
                }}
                aria-label={`Jump to ${layer.label} (${layer.rangeLabel})`}
                aria-pressed={selected}
                title={`${layer.label} (${layer.rangeLabel})`}
                className={`h-1.5 flex-1 rounded-full transition-colors cursor-pointer ${
                  selected ? 'bg-[#e8b04a]' : 'bg-white/15 hover:bg-[#e8b04a]/50'
                }`}
              />
            );
          })}
        </div>

        <AnimatePresence mode="wait" initial={false}>
          <m.div
            key={`${landmarkName}:${active.label}`}
            initial={reducedMotion ? { opacity: 1 } : { opacity: 0, y: 3 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reducedMotion ? { opacity: 1 } : { opacity: 0, y: -3 }}
            transition={{ duration: 0.18 }}
            className="space-y-0.5"
          >
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[11px] font-semibold text-[#f3efe6] truncate">
                {active.label}
              </span>
              <span className="font-mono tabular-nums text-[9.5px] text-[#e8b04a]/90 shrink-0">
                L{index + 1}/{layers.length} · {active.rangeLabel}
              </span>
            </div>
            <p className="text-[10.5px] leading-snug text-[#cbc5b8]">{active.fact}</p>
          </m.div>
        </AnimatePresence>
      </div>
    </div>
  );
}

export function CoastalTideBadge({
  biome,
  activeTimeHour,
  calendarYear = 2026,
  month = 6,
  calendarDay = 15,
}: {
  biome: LandmarkBiome;
  activeTimeHour: number;
  calendarYear?: number;
  month?: number;
  calendarDay?: number;
}) {
  if (biome !== 'coastal') return null;
  const lunar = computeLunarPhase(calendarYear, month, calendarDay);
  const tide = getCoastalTideState(activeTimeHour, lunar.tidalRangeMultiplier);
  const moonPct = Math.round(lunar.illumination * 100);
  const phaseTone =
    tide.phase === 'High Tide'
      ? 'high'
      : tide.phase === 'Rising Tide'
        ? 'rising'
        : tide.phase === 'Ebbing Tide'
          ? 'ebbing'
          : 'low';

  return (
    <div
      role="status"
      data-tide-phase={phaseTone}
      aria-label={`Tide state: ${tide.phase}, ${tide.heightMeters} metres, ${tide.tidalKind ?? ''}, ${lunar.phaseName} ${moonPct}%`}
      className="mt-2 px-2.5 py-1.5 rounded-xl bg-sky-500/10 border border-sky-400/25 text-[11px] space-y-1 tide-card"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-sky-200 font-medium">
          <span className="tide-pulse" data-phase={phaseTone} aria-hidden="true">
            <span className="tide-pulse__ring" />
            <span className="tide-pulse__dot" />
          </span>
          <Waves size={13} weight="fill" className="text-sky-400 shrink-0 tide-wave-icon" />
          <span>{tide.phase}</span>
          <span className="text-[9.5px] text-sky-300/80 uppercase tracking-wide">
            {tide.rising ? '↑' : '↓'} {tide.tidalKind}
          </span>
        </span>
        <span className="font-mono tabular-nums text-[10.5px] text-[#e8eff7]">
          {tide.heightMeters.toFixed(2)} m · {tide.percent}%
        </span>
      </div>
      <div className="relative h-1 w-full rounded-full bg-sky-950/70 overflow-hidden">
        <div
          className="relative h-full rounded-full bg-gradient-to-r from-teal-400 via-sky-300 to-indigo-300 transition-[width] duration-300 overflow-hidden"
          style={{ width: `${tide.percent}%` }}
        >
          <span className="tide-bar__sheen" data-phase={phaseTone} aria-hidden="true" />
        </div>
      </div>
      <div className="flex items-center justify-between gap-2 text-[10px] text-[#c7d3e0]">
        <span className="inline-flex items-center gap-1 truncate">
          <MoonStars size={11} weight="fill" className="text-indigo-300 shrink-0" />
          <span>
            {lunar.phaseName} · {moonPct}%
          </span>
        </span>
        <span className="font-mono tabular-nums text-[#b5c2d1] shrink-0">
          {tide.nextExtremeLabel}
        </span>
      </div>
    </div>
  );
}

export function StargazingControlAndSky({
  isNight,
  stargazingActive,
  activeTimeHour,
  coords,
  month,
  reducedMotion,
  onToggleStargazing,
}: {
  isNight: boolean;
  stargazingActive: boolean;
  activeTimeHour: number;
  coords: readonly [number, number];
  month: number;
  reducedMotion?: boolean;
  onToggleStargazing: () => void;
}) {
  const visible = stargazingActive
    ? getVisibleConstellations(activeTimeHour, coords[0], coords[1], month).slice(0, 3)
    : [];

  return (
    <div className="mt-2 space-y-1.5">
      {isNight && (
        <div className="flex items-center justify-between gap-2">
          <m.button
            type="button"
            whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
            onClick={() => {
              ambientAudio.playUi('toggle');
              onToggleStargazing();
            }}
            aria-pressed={stargazingActive}
            className={`h-7 px-2.5 rounded-full inline-flex items-center gap-1.5 border text-[11px] font-medium transition-colors cursor-pointer ${
              stargazingActive
                ? 'bg-indigo-500/20 border-indigo-400/70 text-indigo-200'
                : 'bg-white/[0.04] border-white/12 text-[#d6d1c6] hover:border-indigo-400/50 hover:text-indigo-200'
            }`}
          >
            <MoonStars size={13} weight={stargazingActive ? 'fill' : 'regular'} />
            <span>{stargazingActive ? 'Southern Sky On' : 'Stargazing Sky'}</span>
          </m.button>
          {stargazingActive && visible.length > 0 && (
            <span className="text-[10.5px] font-mono text-indigo-200/90 truncate">
              {visible.map((c) => c.name.split(' ')[0]).join(' · ')}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
