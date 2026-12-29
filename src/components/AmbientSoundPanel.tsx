import { CaretDown, SpeakerHigh, SpeakerSlash, X } from '@phosphor-icons/react';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { AnimatePresence, m } from 'motion/react';
import { ambientAudio } from '../audio/ambientAudio';
import {
  DURATION,
  EASE_SMOOTH_OUT,
  PRESS_SCALE,
  SPRING,
  springFromResponse,
  Z,
} from '../lib/motion';
import { retryImport } from '../lib/retryImport';
import { AnimatedNumber } from './ui/AnimatedNumber';

const SOUND_CLOSE_SPRING = springFromResponse(0.24, 0.96);
const LazyAmbientLoopToggles = lazy(() =>
  retryImport(() => import('./AmbientLoopToggles')).then((mod) => ({
    default: mod.AmbientLoopToggles,
  }))
);

export interface AmbientSoundControlsProps {
  soundOn: boolean;
  wildlifeOn?: boolean;
  coastalWindOn?: boolean;
  volume?: number;
  reducedMotion?: boolean;
  onToggleSound: () => void;
  onToggleWildlife?: (next: boolean) => void;
  onToggleCoastalWind?: (next: boolean) => void;
  onChangeVolume?: (volume: number) => void;
}

const NOOP = () => {};

function getStatusText(soundOn: boolean, wildlifeOn: boolean, coastalWindOn: boolean): string {
  if (!soundOn) return 'Muted';
  if (wildlifeOn && coastalWindOn) return 'Wildlife & coastal wind';
  if (wildlifeOn) return 'Natural wildlife';
  if (coastalWindOn) return 'Coastal wind';
  return 'Loops off';
}

function useDismissOnOutsideAndEscape(
  open: boolean,
  rootRef: React.RefObject<HTMLDivElement | null>,
  onClose: () => void
) {
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) onClose();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open, rootRef, onClose]);
}

function AmbientSoundPopover(props: {
  soundOn: boolean;
  wildlifeOn: boolean;
  coastalWindOn: boolean;
  volume: number;
  reducedMotion: boolean;
  onToggleSound: () => void;
  onToggleWildlife: (next: boolean) => void;
  onToggleCoastalWind: (next: boolean) => void;
  onChangeVolume: (volume: number) => void;
  onClose: () => void;
}) {
  const { soundOn, wildlifeOn, coastalWindOn, volume, reducedMotion } = props;
  const toggleBtnTone = soundOn
    ? 'bg-[#e8b04a]/18 border-[#e8b04a]/65 text-[#e8b04a]'
    : 'bg-white/[0.05] border-white/15 text-[#f3efe6] hover:border-[#e8b04a]/60';

  return (
    <m.div
      key="ambient-sound-popover"
      role="dialog"
      aria-label="Ambient sound controls"
      initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -10, scale: 0.94 }}
      animate={
        reducedMotion
          ? { opacity: 1, transition: { duration: 0 } }
          : {
              opacity: 1,
              y: 0,
              scale: 1,
              transition: {
                y: SPRING.card,
                scale: SPRING.card,
                opacity: { duration: DURATION.fast, ease: EASE_SMOOTH_OUT },
              },
            }
      }
      exit={
        reducedMotion
          ? { opacity: 0, transition: { duration: 0 } }
          : {
              opacity: 0,
              y: -8,
              scale: 0.95,
              transition: {
                y: SOUND_CLOSE_SPRING,
                scale: SOUND_CLOSE_SPRING,
                opacity: { duration: DURATION.quick, ease: EASE_SMOOTH_OUT },
              },
            }
      }
      style={{ zIndex: Z.menu, transformOrigin: '92% 0%' }}
      className="fixed right-[calc(1rem+env(safe-area-inset-right,0px))] top-[calc(62px+env(safe-area-inset-top,0px))] w-[min(296px,calc(100vw-32px))] rounded-2xl bg-[#121319]/95 border border-white/15 p-3.5 text-[#f3efe6] shadow-[0_18px_48px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.06)] pointer-events-auto will-change-transform"
    >
      <div className="flex items-start justify-between gap-2 pb-3 border-b border-white/10">
        <div className="min-w-0">
          <div className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[#e8b04a]">
            Ambient Soundscape
          </div>
          <div className="mt-0.5 text-[12px] text-[#a9a69e] truncate">
            {getStatusText(soundOn, wildlifeOn, coastalWindOn)}
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={props.onToggleSound}
            className={`h-7 px-2.5 rounded-full text-[11px] font-medium border cursor-pointer transition-colors ${toggleBtnTone}`}
          >
            {soundOn ? 'On' : 'Enable'}
          </button>
          <button
            type="button"
            onClick={props.onClose}
            aria-label="Close ambient sound controls"
            className="w-7 h-7 rounded-full grid place-items-center text-[#a9a69e] hover:text-[#f3efe6] hover:bg-white/[0.06] cursor-pointer transition-colors"
          >
            <X size={14} />
          </button>
        </div>
      </div>

      <div className="py-3">
        <Suspense fallback={<div className="h-[68px] rounded-xl shimmer-bg" />}>
          <LazyAmbientLoopToggles
            soundOn={soundOn}
            wildlifeOn={wildlifeOn}
            coastalWindOn={coastalWindOn}
            reducedMotion={reducedMotion}
            compact
            onToggleWildlife={props.onToggleWildlife}
            onToggleCoastalWind={props.onToggleCoastalWind}
          />
        </Suspense>
      </div>

      <div className="pt-2.5 border-t border-white/10 flex items-center justify-between gap-3">
        <span className="text-[11.5px] text-[#a9a69e] whitespace-nowrap">Volume</span>
        <div className="flex items-center gap-2 flex-1 justify-end">
          <input
            type="range"
            min={0}
            max={100}
            value={volume}
            onChange={(e) => {
              props.onChangeVolume(Number(e.target.value));
              ambientAudio.playUi('tick');
            }}
            aria-label="Ambient sound volume"
            className="w-32 accent-[#e8b04a] cursor-pointer"
          />
          <AnimatedNumber
            value={volume}
            suffix="%"
            className="w-8 justify-end text-[11.5px] text-[#a9a69e]"
            reducedMotion={reducedMotion}
          />
        </div>
      </div>
    </m.div>
  );
}

function getTriggerStyles(soundOn: boolean, open: boolean) {
  return {
    pillBorder:
      soundOn || open
        ? 'border-[#e8b04a]/85 shadow-[0_0_14px_rgba(232,176,74,0.22),inset_0_1px_0_rgba(255,255,255,0.1)]'
        : 'border-white/15 shadow-[0_6px_18px_rgba(0,0,0,0.42),inset_0_1px_0_rgba(255,255,255,0.08)] hover:border-[#e8b04a]/70',
    muteLabel: soundOn ? 'Mute ambient sound' : 'Unmute ambient sound',
    muteTone: soundOn ? 'text-[#e8b04a]' : 'text-[#f3efe6] hover:text-[#e8b04a]',
    caretTone: open ? 'text-[#e8b04a]' : 'text-[#a9a69e] hover:text-[#f3efe6]',
  };
}

export function AmbientSoundSplitControl(props: AmbientSoundControlsProps) {
  const { soundOn, reducedMotion = false, onToggleSound } = props;
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const close = () => setOpen(false);
  useDismissOnOutsideAndEscape(open, rootRef, close);

  const styles = getTriggerStyles(soundOn, open);
  const SpeakerIcon = soundOn ? SpeakerHigh : SpeakerSlash;

  return (
    <div ref={rootRef} className="relative inline-flex items-center shrink-0">
      <div
        className={`inline-flex items-center h-9 sm:h-10 rounded-full bg-[#121319]/95 border transition-colors duration-150 ${styles.pillBorder}`}
      >
        <m.button
          type="button"
          whileHover={reducedMotion ? undefined : { y: -0.5 }}
          whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
          transition={SPRING.snappy}
          onClick={onToggleSound}
          aria-label={styles.muteLabel}
          title={styles.muteLabel}
          className={`w-8 sm:w-9 h-full pl-0.5 rounded-l-full grid place-items-center cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e8b04a] ${styles.muteTone}`}
        >
          <SpeakerIcon size={17} />
        </m.button>

        <span className="w-px h-4 bg-white/15 shrink-0" aria-hidden="true" />

        <button
          type="button"
          onClick={() => {
            ambientAudio.playUi(open ? 'collapse' : 'expand', { intensity: 0.65 });
            setOpen((v) => !v);
          }}
          aria-expanded={open}
          aria-haspopup="dialog"
          aria-label="Ambient sound loops"
          title="Configure wildlife and coastal wind loops"
          className={`w-6 sm:w-7 h-full pr-0.5 rounded-r-full grid place-items-center cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e8b04a] ${styles.caretTone}`}
        >
          <m.span
            aria-hidden="true"
            animate={{ rotate: open ? 180 : 0 }}
            transition={reducedMotion ? { duration: 0 } : SPRING.snappy}
            className="grid place-items-center"
          >
            <CaretDown size={12} weight="bold" />
          </m.span>
        </button>
      </div>

      <AnimatePresence>
        {open && (
          <AmbientSoundPopover
            soundOn={soundOn}
            wildlifeOn={props.wildlifeOn ?? true}
            coastalWindOn={props.coastalWindOn ?? true}
            volume={props.volume ?? 80}
            reducedMotion={reducedMotion}
            onToggleSound={onToggleSound}
            onToggleWildlife={props.onToggleWildlife ?? NOOP}
            onToggleCoastalWind={props.onToggleCoastalWind ?? NOOP}
            onChangeVolume={props.onChangeVolume ?? NOOP}
            onClose={() => {
              ambientAudio.playUi('close', { intensity: 0.5 });
              close();
            }}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
