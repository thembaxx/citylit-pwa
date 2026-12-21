import {
  CornersIn,
  CornersOut,
  BookOpenText,
  EyeSlash,
  MagnifyingGlass,
  Ruler,
  SunHorizon,
} from '@phosphor-icons/react';
import { memo, type ComponentType } from 'react';
import { AnimatePresence, m } from 'motion/react';
import { ambientAudio } from '../audio/ambientAudio';
import { DURATION, EASE_SMOOTH_OUT, PRESS_SCALE, SPRING, swapTransition } from '../lib/motion';
import { resolveTheme } from '../lib/theme';
import type { ThemeSetting } from '../types/citylit';
import { AmbientSoundSplitControl } from './AmbientSoundPanel';

interface TopBarProps {
  soundOn: boolean;
  ambientWildlifeOn?: boolean;
  ambientCoastalWindOn?: boolean;
  volume?: number;
  todOpen: boolean;
  fullscreen: boolean;
  idleInFullscreen: boolean;
  globeOpen: boolean;
  theme?: ThemeSetting;
  skyIsDark?: boolean;
  scaleMode?: boolean;
  zenMode?: boolean;
  reducedMotion?: boolean;
  onToggleScale?: () => void;
  onToggleZen?: () => void;
  onToggleSound: () => void;
  onToggleAmbientWildlife?: (next: boolean) => void;
  onToggleAmbientCoastalWind?: (next: boolean) => void;
  onChangeVolume?: (volume: number) => void;
  onToggleTod: () => void;
  onToggleFullscreen: () => void;
  onOpenSearch: () => void;
  onOpenMyCitylit?: () => void;
}

interface IconButtonProps {
  label: string;
  title?: string;
  active?: boolean;
  icon: ComponentType<{ size?: number; weight?: 'bold' | 'fill' | 'regular' }>;
  accent?: boolean;
  onClick: () => void;
  reducedMotion: boolean;
}

function IconButton({
  label,
  title,
  active,
  icon: Icon,
  accent,
  onClick,
  reducedMotion,
}: IconButtonProps) {
  const buttonTone = accent
    ? 'bg-[#e8b04a] border-[#e8b04a] text-[#1a1405] shadow-[0_6px_18px_rgba(232,176,74,0.28),inset_0_1px_0_rgba(255,255,255,0.35)] hover:bg-[#f0bc5c]'
    : `bg-[#121319]/95 text-[#f3efe6] shadow-[0_6px_18px_rgba(0,0,0,0.42),inset_0_1px_0_rgba(255,255,255,0.08)] hover:border-[#e8b04a] hover:text-[#e8b04a] ${
        active
          ? 'border-[#e8b04a]/85 text-[#e8b04a] shadow-[0_0_14px_rgba(232,176,74,0.22),inset_0_1px_0_rgba(255,255,255,0.1)]'
          : 'border-white/15'
      }`;

  return (
    <m.button
      type="button"
      whileHover={reducedMotion ? undefined : { y: -1, scale: 1.04 }}
      whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
      transition={SPRING.snappy}
      onClick={onClick}
      aria-label={label}
      title={title ?? label}
      className={`w-9 h-9 sm:w-10 sm:h-10 rounded-full grid place-items-center border transition-colors duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e8b04a] ${buttonTone}`}
    >
      <AnimatePresence mode="wait" initial={false}>
        <m.span
          key={label + String(active)}
          initial={
            reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.92, filter: 'blur(2px)' }
          }
          animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
          exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.92, filter: 'blur(2px)' }}
          transition={reducedMotion ? { duration: 0 } : swapTransition}
          className="grid place-items-center"
        >
          <Icon size={18} weight={accent ? 'bold' : 'regular'} />
        </m.span>
      </AnimatePresence>
    </m.button>
  );
}

function TopBarHeader({
  soundOn,
  ambientWildlifeOn,
  ambientCoastalWindOn,
  volume,
  todOpen,
  theme,
  skyIsDark,
  scaleMode,
  zenMode,
  reducedMotion,
  onToggleScale,
  onToggleZen,
  onToggleSound,
  onToggleAmbientWildlife,
  onToggleAmbientCoastalWind,
  onChangeVolume,
  onToggleTod,
  onToggleFullscreen,
  onOpenSearch,
  onOpenMyCitylit,
}: Omit<TopBarProps, 'fullscreen' | 'idleInFullscreen' | 'globeOpen'> & {
  theme: ThemeSetting;
  scaleMode: boolean;
  zenMode: boolean;
  reducedMotion: boolean;
}) {
  const actions: Array<Omit<IconButtonProps, 'reducedMotion'>> = [
    { label: 'Time of day', icon: SunHorizon, active: todOpen, onClick: onToggleTod },
    ...(onToggleScale
      ? [
          {
            label: scaleMode ? 'Turn off scale mode' : 'Turn on scale mode',
            title: 'Scale mode (S)',
            icon: Ruler,
            active: scaleMode,
            onClick: onToggleScale,
          },
        ]
      : []),
    { label: 'Toggle fullscreen view', icon: CornersOut, onClick: onToggleFullscreen },
    ...(onToggleZen
      ? [
          {
            label: zenMode ? 'Exit Zen canvas mode' : 'Enter Zen canvas mode',
            title: 'Zen canvas mode (Z)',
            icon: EyeSlash,
            active: zenMode,
            onClick: onToggleZen,
          },
        ]
      : []),
    ...(onOpenMyCitylit
      ? [
          {
            label: 'Open My Citylit: itinerary and journal',
            title: 'My Citylit',
            icon: BookOpenText,
            onClick: () => {
              ambientAudio.playUi('tap', { intensity: 0.6 });
              onOpenMyCitylit();
            },
          },
        ]
      : []),
    {
      label: 'Browse all landmarks',
      title: 'Browse landmarks (/)',
      icon: MagnifyingGlass,
      accent: true,
      onClick: () => {
        ambientAudio.playUi('tap', { intensity: 0.6 });
        onOpenSearch();
      },
    },
  ];

  return (
    <m.header
      initial={reducedMotion ? false : { opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={
        reducedMotion ? { duration: 0 } : { duration: DURATION.slow, ease: EASE_SMOOTH_OUT }
      }
      className="topbar fixed inset-x-0 top-0 z-10 flex items-center justify-between pl-[calc(1rem+env(safe-area-inset-left,0px))] pr-[calc(1rem+env(safe-area-inset-right,0px))] pt-[calc(14px+env(safe-area-inset-top,0px))] pointer-events-none"
    >
      <div
        className={`font-serif-display italic text-[22px] tracking-[0.01em] select-none transition-colors duration-300 ${
          (skyIsDark ?? resolveTheme(theme) === 'dark')
            ? 'text-[#f3efe6] drop-shadow-[0_1px_12px_rgba(0,0,0,0.78)]'
            : 'text-[#16202e] drop-shadow-[0_1px_8px_rgba(255,255,255,0.55)]'
        }`}
      >
        cıtylit
      </div>
      <div className="flex items-center gap-1.5 sm:gap-2 pointer-events-auto">
        <AmbientSoundSplitControl
          soundOn={soundOn}
          wildlifeOn={ambientWildlifeOn}
          coastalWindOn={ambientCoastalWindOn}
          volume={volume}
          reducedMotion={reducedMotion}
          onToggleSound={onToggleSound}
          onToggleWildlife={onToggleAmbientWildlife}
          onToggleCoastalWind={onToggleAmbientCoastalWind}
          onChangeVolume={onChangeVolume}
        />
        {actions.map((action) => (
          <IconButton
            key={action.title ?? action.label}
            {...action}
            reducedMotion={reducedMotion}
          />
        ))}
      </div>
    </m.header>
  );
}

export const TopBar = memo(function TopBar({
  soundOn,
  ambientWildlifeOn,
  ambientCoastalWindOn,
  volume,
  todOpen,
  fullscreen,
  idleInFullscreen,
  globeOpen,
  theme = 'dark',
  skyIsDark,
  scaleMode = false,
  zenMode = false,
  reducedMotion = false,
  onToggleScale,
  onToggleZen,
  onToggleSound,
  onToggleAmbientWildlife,
  onToggleAmbientCoastalWind,
  onChangeVolume,
  onToggleTod,
  onToggleFullscreen,
  onOpenSearch,
  onOpenMyCitylit,
}: TopBarProps) {
  if (globeOpen || (zenMode && !fullscreen)) return null;
  if (fullscreen) {
    return (
      <m.button
        type="button"
        whileHover={reducedMotion ? undefined : { scale: 1.05 }}
        whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
        onClick={onToggleFullscreen}
        aria-label="Exit fullscreen"
        title="Exit fullscreen"
        // Keep the control reachable when idle: fading it out with
        // pointer-events disabled left no way to leave fullscreen without
        // first waking the UI with a pointer move (impossible on touch).
        animate={{ opacity: idleInFullscreen ? 0.45 : 0.85 }}
        transition={{ duration: reducedMotion ? 0 : 0.25 }}
        className="fixed right-[calc(1rem+env(safe-area-inset-right,0px))] top-[calc(14px+env(safe-area-inset-top,0px))] z-20 w-10 h-10 rounded-full grid place-items-center bg-[#121319]/95 border border-white/15 text-[#f3efe6] hover:border-[#e8b04a] hover:text-[#e8b04a] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e8b04a] shadow-lg"
      >
        <CornersIn size={18} />
      </m.button>
    );
  }

  return (
    <TopBarHeader
      soundOn={soundOn}
      ambientWildlifeOn={ambientWildlifeOn}
      ambientCoastalWindOn={ambientCoastalWindOn}
      volume={volume}
      todOpen={todOpen}
      theme={theme}
      skyIsDark={skyIsDark}
      scaleMode={scaleMode}
      zenMode={zenMode}
      reducedMotion={reducedMotion}
      onToggleScale={onToggleScale}
      onToggleZen={onToggleZen}
      onToggleSound={onToggleSound}
      onToggleAmbientWildlife={onToggleAmbientWildlife}
      onToggleAmbientCoastalWind={onToggleAmbientCoastalWind}
      onChangeVolume={onChangeVolume}
      onToggleTod={onToggleTod}
      onToggleFullscreen={onToggleFullscreen}
      onOpenSearch={onOpenSearch}
      onOpenMyCitylit={onOpenMyCitylit}
    />
  );
});
