import {
  ArrowLeft,
  Compass,
  DotsThree,
  GlobeHemisphereEast,
  SpeakerHigh,
  SpeakerSlash,
  X,
} from '@phosphor-icons/react';
import { m } from 'motion/react';
import { ambientAudio } from '../../audio/ambientAudio';
import { PRESS_SCALE, SPRING } from '../../lib/motion';
import { PLACE_SLICE_SPECS } from '../../data/placeSliceSpecs';
import { Menu, type MenuItem } from '../ui/Menu';

export function PlacesTopHeader({
  activeProvince,
  matchingCount,
  soundOn,
  reducedMotion,
  onToggleSound,
  onResetView,
  onBackToLandmarks,
  onSwitchToGlobe,
  onClose,
}: {
  activeProvince: string;
  matchingCount: number;
  soundOn: boolean;
  reducedMotion: boolean;
  onToggleSound: () => void;
  onResetView: () => void;
  onBackToLandmarks: () => void;
  onSwitchToGlobe: () => void;
  onClose: () => void;
}) {
  const headerMenuItems: MenuItem[] = [
    { icon: Compass, label: 'Reset camera view', onSelect: onResetView },
    {
      icon: soundOn ? SpeakerHigh : SpeakerSlash,
      label: soundOn ? 'Mute ambient sound' : 'Unmute ambient sound',
      onSelect: onToggleSound,
    },
    { icon: ArrowLeft, label: 'Back to landmarks', onSelect: onBackToLandmarks },
    { icon: GlobeHemisphereEast, label: 'Open 3D South Africa globe', onSelect: onSwitchToGlobe },
  ];

  return (
    <div className="absolute left-3.5 sm:left-4 top-[calc(14px+env(safe-area-inset-top,0px))] right-3.5 sm:right-4 flex items-center justify-between gap-2">
      <div className="min-w-0 drop-shadow-[0_1px_8px_rgba(0,0,0,0.85)]">
        <div className="font-serif-display italic text-[19px] sm:text-[22px] text-[#f3efe6] leading-tight whitespace-nowrap">
          South Africa
        </div>
        <div className="text-[10.5px] sm:text-[11px] uppercase tracking-[0.12em] text-[#e8b04a] mt-0.5 truncate">
          {activeProvince === 'All'
            ? `Places · ${PLACE_SLICE_SPECS.length} Slices`
            : `${activeProvince} · ${matchingCount}`}
        </div>
      </div>

      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 pointer-events-auto">
        <m.button
          type="button"
          whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
          transition={SPRING.snappy}
          onClick={onToggleSound}
          aria-label={soundOn ? 'Mute ambient sound' : 'Unmute ambient sound'}
          title="Ambient sound"
          className={`hud-lift w-9 h-9 sm:w-10 sm:h-10 rounded-full grid place-items-center bg-[#121319]/95 border cursor-pointer shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e8b04a] ${
            soundOn
              ? 'border-[#e8b04a] text-[#e8b04a]'
              : 'border-white/15 text-[#f3efe6] hover:border-[#e8b04a] hover:text-[#e8b04a]'
          }`}
        >
          {soundOn ? <SpeakerHigh size={16} /> : <SpeakerSlash size={16} />}
        </m.button>

        <m.button
          type="button"
          whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
          transition={SPRING.snappy}
          onClick={() => {
            ambientAudio.playUi('tap', { intensity: 0.72 });
            onResetView();
          }}
          aria-label="Reset camera view"
          title="Reset camera view"
          className="hud-lift hidden sm:grid w-10 h-10 rounded-full place-items-center bg-[#121319]/95 border border-white/15 text-[#f3efe6] hover:border-[#e8b04a] hover:text-[#e8b04a] cursor-pointer shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e8b04a]"
        >
          <Compass size={17} />
        </m.button>

        <m.button
          type="button"
          whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
          transition={SPRING.snappy}
          onClick={onBackToLandmarks}
          aria-label="Back to landmarks"
          title="Back to the landmark diorama"
          className="hud-lift h-9 sm:h-10 px-3 sm:px-3.5 rounded-full inline-flex items-center gap-1.5 bg-[#121319]/95 border border-white/15 text-[12.5px] sm:text-[13px] font-medium text-[#f3efe6] hover:border-[#e8b04a] hover:text-[#e8b04a] cursor-pointer shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e8b04a]"
        >
          <ArrowLeft size={15} weight="bold" />
          <span className="hidden sm:inline">Landmarks</span>
        </m.button>

        <m.button
          type="button"
          whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
          transition={SPRING.snappy}
          onClick={onSwitchToGlobe}
          aria-label="Switch to 3D South Africa globe"
          title="Switch to 3D Globe"
          className="hud-lift h-9 sm:h-10 px-3 sm:px-3.5 rounded-full inline-flex items-center gap-1.5 bg-[#121319]/95 border border-white/15 text-[12.5px] sm:text-[13px] font-medium text-[#f3efe6] hover:border-[#e8b04a] hover:text-[#e8b04a] cursor-pointer shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e8b04a]"
        >
          <GlobeHemisphereEast size={15} weight="bold" />
          <span className="hidden sm:inline">Globe</span>
        </m.button>

        <m.button
          type="button"
          whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
          transition={SPRING.snappy}
          onClick={onClose}
          aria-label="Close Places archipelago"
          className="hud-lift w-9 h-9 sm:w-10 sm:h-10 rounded-full grid place-items-center bg-[#121319]/95 border border-white/15 text-[#f3efe6] hover:border-[#e8b04a] hover:text-[#e8b04a] cursor-pointer shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e8b04a]"
        >
          <X size={17} />
        </m.button>

        <Menu
          ariaLabel="Places view actions"
          reducedMotion={reducedMotion}
          items={headerMenuItems}
          trigger={
            <m.button
              type="button"
              whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
              aria-label="More Places actions"
              title="More actions"
              className="hud-lift sm:hidden w-9 h-9 rounded-full grid place-items-center bg-[#121319]/95 border border-white/15 text-[#f3efe6] hover:border-[#e8b04a] hover:text-[#e8b04a] cursor-pointer shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e8b04a]"
            >
              <DotsThree size={17} weight="bold" />
            </m.button>
          }
        />
      </div>
    </div>
  );
}
