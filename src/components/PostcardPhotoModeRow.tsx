import { GridFour, SunHorizon } from '@phosphor-icons/react';
import { ambientAudio } from '../audio/ambientAudio';

interface PostcardPhotoModeRowProps {
  goldenHourActive: boolean;
  ruleOfThirds: boolean;
  onSelectGoldenHour: () => void;
  onToggleThirds: () => void;
}

/** One-tap Golden Hour lighting preset and rule-of-thirds composition toggle. */
export function PostcardPhotoModeRow({
  goldenHourActive,
  ruleOfThirds,
  onSelectGoldenHour,
  onToggleThirds,
}: PostcardPhotoModeRowProps) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <button
        type="button"
        aria-pressed={goldenHourActive}
        onClick={() => {
          ambientAudio.playUi('confirm', { intensity: 0.7 });
          onSelectGoldenHour();
        }}
        className={`h-7 px-3 rounded-full inline-flex items-center gap-1.5 text-[11px] font-medium border transition-colors cursor-pointer ${
          goldenHourActive
            ? 'bg-[#e8b04a] border-[#e8b04a] text-[#1a1405]'
            : 'bg-[#e8b04a]/12 border-[#e8b04a]/45 text-[#e8b04a] hover:bg-[#e8b04a]/22'
        }`}
      >
        <SunHorizon size={13} weight={goldenHourActive ? 'fill' : 'regular'} />
        Golden Hour Shot
      </button>
      <button
        type="button"
        aria-pressed={ruleOfThirds}
        onClick={() => {
          ambientAudio.playUi('tab');
          onToggleThirds();
        }}
        className={`h-7 px-2.5 rounded-full inline-flex items-center gap-1.5 text-[11px] border transition-colors cursor-pointer ${
          ruleOfThirds
            ? 'bg-white/15 border-[#e8b04a]/60 text-[#f3efe6]'
            : 'bg-white/[0.04] border-white/12 text-[#a9a69e] hover:text-[#f3efe6]'
        }`}
      >
        <GridFour size={13} />
        Thirds grid
      </button>
    </div>
  );
}
