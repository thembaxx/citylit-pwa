import { BookmarkSimple, CheckCircle, MoonStars, Waves } from '@phosphor-icons/react';
import { m } from 'motion/react';
import { ambientAudio } from '../audio/ambientAudio';
import { getVisibleConstellations } from '../lib/constellations';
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
  onChangeDepth,
}: {
  depthRatio: number;
  onChangeDepth: (ratio: number) => void;
}) {
  return (
    <div className="mt-2 flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl bg-[#e8b04a]/10 border border-[#e8b04a]/35">
      <span className="text-[10.5px] font-medium text-[#e8b04a] shrink-0">Cutaway Slice</span>
      <input
        type="range"
        min={0.15}
        max={0.88}
        step={0.02}
        value={depthRatio}
        onChange={(e) => {
          ambientAudio.playUi('tick', { intensity: 0.45 });
          onChangeDepth(Number(e.target.value));
        }}
        aria-label="Architectural cutaway slice depth"
        className="flex-1 h-1 accent-[#e8b04a] cursor-pointer"
      />
      <span className="font-mono tabular-nums text-[10.5px] text-[#f3efe6] w-9 text-right shrink-0">
        {Math.round(depthRatio * 100)}%
      </span>
    </div>
  );
}

export function CoastalTideBadge({
  biome,
  activeTimeHour,
}: {
  biome: LandmarkBiome;
  activeTimeHour: number;
}) {
  if (biome !== 'coastal') return null;
  const tide = getCoastalTideState(activeTimeHour);

  return (
    <div
      role="status"
      aria-label={`Tide state: ${tide.phase}, ${tide.heightMeters} metres, ${tide.nextExtremeLabel}`}
      className="mt-2 flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-sky-500/10 border border-sky-400/25 text-[11px]"
    >
      <span className="inline-flex items-center gap-1.5 text-sky-200 font-medium">
        <Waves size={13} weight="fill" className="text-sky-400 shrink-0" />
        <span>{tide.phase}</span>
      </span>
      <span className="font-mono tabular-nums text-[10.5px] text-[#d6d1c6]">
        {tide.heightMeters.toFixed(2)} m · {tide.percent}% · {tide.nextExtremeLabel}
      </span>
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
