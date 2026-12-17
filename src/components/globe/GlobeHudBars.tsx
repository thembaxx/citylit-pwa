import {
  ArrowLeft,
  CloudLightning,
  Compass,
  DotsThree,
  MapTrifold,
  X,
} from '@phosphor-icons/react';
import { m } from 'motion/react';
import { ambientAudio } from '../../audio/ambientAudio';
import { PROVINCES } from '../../data/landmarks';
import { PRESS_SCALE, SPRING } from '../../lib/motion';
import { Menu, type MenuItem } from '../ui/Menu';

export function GlobeTopBar({
  stormFrontsVisible,
  reducedMotion,
  menuItems,
  onToggleStormFronts,
  onResetView,
  onOpenPlaces,
  onBackToLandmarks,
  onClose,
}: {
  stormFrontsVisible: boolean;
  reducedMotion: boolean;
  menuItems: MenuItem[];
  onToggleStormFronts?: () => void;
  onResetView: () => void;
  onOpenPlaces: () => void;
  onBackToLandmarks: () => void;
  onClose: () => void;
}) {
  return (
    <div className="absolute inset-x-4 top-[calc(14px+env(safe-area-inset-top,0px))] flex items-center justify-between gap-2">
      <div className="min-w-0 drop-shadow-[0_1px_8px_rgba(0,0,0,0.85)] font-serif-display italic text-[19px] sm:text-[22px] text-[#f3efe6] leading-tight truncate">
        South Africa
      </div>

      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 pointer-events-auto">
        <m.button
          type="button"
          whileHover={reducedMotion ? undefined : { y: -1, scale: 1.02 }}
          whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
          transition={SPRING.snappy}
          onClick={onBackToLandmarks}
          aria-label="Back to landmarks"
          title="Back to the landmark diorama"
          className="h-9 sm:h-10 px-2.5 sm:px-3.5 rounded-full inline-flex items-center gap-1.5 bg-[#121319]/95 border border-white/15 text-[12.5px] sm:text-[13px] font-medium text-[#f3efe6] hover:border-[#e8b04a] hover:text-[#e8b04a] transition-colors cursor-pointer shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e8b04a]"
        >
          <ArrowLeft size={16} weight="bold" />
          <span className="hidden sm:inline">Landmarks</span>
        </m.button>

        <m.button
          type="button"
          whileHover={reducedMotion ? undefined : { y: -1, scale: 1.02 }}
          whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
          transition={SPRING.snappy}
          onClick={onOpenPlaces}
          aria-label="Open 3D Places diorama archipelago"
          title="Explore 3D Geological Places"
          className="h-9 sm:h-10 px-2.5 sm:px-3.5 rounded-full inline-flex items-center gap-1.5 bg-[#121319]/95 border border-white/15 text-[12.5px] sm:text-[13px] font-medium text-[#f3efe6] hover:border-[#e8b04a] hover:text-[#e8b04a] transition-colors cursor-pointer shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e8b04a]"
        >
          <MapTrifold size={16} weight="bold" />
          <span className="hidden sm:inline">Places</span>
        </m.button>

        {onToggleStormFronts && (
          <m.button
            type="button"
            whileHover={reducedMotion ? undefined : { y: -1, scale: 1.02 }}
            whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
            transition={SPRING.snappy}
            onClick={() => {
              ambientAudio.playUi('toggle');
              onToggleStormFronts();
            }}
            aria-pressed={stormFrontsVisible}
            aria-label="Toggle 3D storm fronts on the globe"
            title="Toggle 3D radar storm fronts"
            className={`hidden sm:inline-flex h-10 px-3.5 rounded-full items-center gap-1.5 border text-[13px] font-medium transition-colors cursor-pointer shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400 ${
              stormFrontsVisible
                ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                : 'bg-[#121319]/95 border-white/15 text-[#f3efe6] hover:border-sky-400 hover:text-sky-200'
            }`}
          >
            <CloudLightning size={16} weight={stormFrontsVisible ? 'fill' : 'regular'} />
            <span>Storms</span>
          </m.button>
        )}

        <m.button
          type="button"
          whileHover={reducedMotion ? undefined : { y: -1, scale: 1.04 }}
          whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
          transition={SPRING.snappy}
          onClick={() => {
            ambientAudio.playUi('tap', { intensity: 0.72 });
            onResetView();
          }}
          aria-label="Reset globe view"
          title="Reset globe view"
          className="hidden sm:grid w-10 h-10 rounded-full place-items-center bg-[#121319]/95 border border-white/15 text-[#f3efe6] hover:border-[#e8b04a] hover:text-[#e8b04a] transition-colors cursor-pointer shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e8b04a]"
        >
          <Compass size={18} />
        </m.button>

        <m.button
          type="button"
          whileHover={reducedMotion ? undefined : { y: -1, scale: 1.04 }}
          whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
          transition={SPRING.snappy}
          onClick={onClose}
          aria-label="Close 3D globe"
          className="w-9 h-9 sm:w-10 sm:h-10 rounded-full grid place-items-center bg-[#121319]/95 border border-white/15 text-[#f3efe6] hover:border-[#e8b04a] hover:text-[#e8b04a] transition-colors cursor-pointer shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e8b04a]"
        >
          <X size={18} />
        </m.button>

        <Menu
          ariaLabel="Globe actions"
          reducedMotion={reducedMotion}
          items={menuItems}
          trigger={
            <m.button
              type="button"
              whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
              aria-label="More globe actions"
              title="More actions"
              className="sm:hidden w-9 h-9 rounded-full grid place-items-center bg-[#121319]/95 border border-white/15 text-[#f3efe6] hover:border-[#e8b04a] hover:text-[#e8b04a] transition-colors cursor-pointer shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e8b04a]"
            >
              <DotsThree size={17} weight="bold" />
            </m.button>
          }
        />
      </div>
    </div>
  );
}

export function GlobeProvinceBar({
  activeProvince,
  reducedMotion,
  onSelectProvince,
}: {
  activeProvince: string;
  reducedMotion: boolean;
  onSelectProvince: (province: string) => void;
}) {
  return (
    <div className="absolute inset-x-0 bottom-[calc(14px+env(safe-area-inset-bottom,0px))] px-3.5 flex items-center gap-2 overflow-x-auto no-scrollbar pointer-events-auto">
      {['All', ...PROVINCES].map((pv) => {
        const active = activeProvince === pv;
        return (
          <m.button
            key={pv}
            type="button"
            whileTap={reducedMotion ? undefined : { scale: 0.97 }}
            transition={SPRING.snappy}
            aria-pressed={active}
            onClick={() => {
              ambientAudio.playUi('tab');
              onSelectProvince(pv);
            }}
            className={`province-pill relative shrink-0 whitespace-nowrap rounded-full px-3.5 py-1.5 text-[12.5px] bg-[#121319]/95 border cursor-pointer focus-visible:outline-2 focus-visible:outline-[#e8b04a] ${
              active
                ? 'border-[#e8b04a] text-[#e8b04a]'
                : 'border-white/15 text-[#f3efe6] hover:border-[#e8b04a]'
            }`}
          >
            {active &&
              (reducedMotion ? (
                <span className="absolute inset-0 rounded-full bg-[#e8b04a]/15" />
              ) : (
                <m.span
                  layoutId="globe-province-pill"
                  className="absolute inset-0 rounded-full border border-[#e8b04a] bg-[#e8b04a]/15"
                  transition={SPRING.snappy}
                />
              ))}
            <span className="relative z-10">{pv}</span>
          </m.button>
        );
      })}
    </div>
  );
}
