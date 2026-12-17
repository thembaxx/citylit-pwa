import { SunDim, SunHorizon } from '@phosphor-icons/react';
import { m } from 'motion/react';
import { ambientAudio } from '../../audio/ambientAudio';
import { shortestHourDelta, type SolarQuickPreset } from '../../lib/forecastChart';
import { SPRING } from '../../lib/motion';

export function SolarPresetRow({
  presets,
  activeTimeHour,
  baseDelay,
  reducedMotion,
  onSelectHour,
}: {
  presets: readonly SolarQuickPreset[];
  activeTimeHour?: number;
  baseDelay: number;
  reducedMotion: boolean;
  onSelectHour?: (hour: number) => void;
}) {
  return (
    <div
      role="group"
      aria-label="Solar lighting presets"
      className="grid grid-cols-2 gap-1.5 mt-1.5 pt-1.5 border-t border-white/[0.08]"
    >
      {presets.map((preset, idx) => {
        const isActive =
          typeof activeTimeHour === 'number' &&
          Number.isFinite(activeTimeHour) &&
          shortestHourDelta(activeTimeHour, preset.hour) <= 0.35;
        const isSunrise = preset.id === 'sunrise';
        const Icon = isSunrise ? SunHorizon : SunDim;
        const accentText = isSunrise ? 'text-[#f5b471]' : 'text-[#e8b04a]';
        return (
          <m.button
            key={preset.id}
            type="button"
            initial={reducedMotion ? false : { opacity: 0, y: 8, scale: 0.94 }}
            animate={{
              opacity: 1,
              y: 0,
              scale: 1,
              transition: reducedMotion
                ? { duration: 0 }
                : { ...SPRING.snappy, delay: baseDelay + idx * 0.03 },
            }}
            whileHover={reducedMotion ? undefined : { y: -1.5, scale: 1.02 }}
            whileTap={reducedMotion ? undefined : { scale: 0.96 }}
            transition={SPRING.snappy}
            aria-pressed={isActive}
            aria-label={`Jump to ${preset.label} at ${preset.timeLabel}`}
            onClick={() => {
              ambientAudio.playUi('tab');
              onSelectHour?.(preset.hour);
            }}
            className={`flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-lg border text-[10.5px] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#e8b04a] ${
              isActive
                ? 'border-[#e8b04a]/65 bg-[#e8b04a]/16 text-[#f6d58e]'
                : 'border-white/10 bg-white/[0.03] text-[#d6d1c6] hover:border-[#e8b04a]/45 hover:bg-white/[0.06]'
            }`}
          >
            <span className="inline-flex items-center gap-1 min-w-0">
              <Icon
                size={13}
                weight={isActive ? 'fill' : 'regular'}
                className={`shrink-0 ${accentText}`}
              />
              <span className="font-medium truncate">{preset.label}</span>
            </span>
            <span className="font-mono text-[9.5px] tabular-nums opacity-80 shrink-0">
              {preset.timeLabel}
            </span>
          </m.button>
        );
      })}
    </div>
  );
}
