import { Bird, Waves } from '@phosphor-icons/react';
import { m } from 'motion/react';
import type { ComponentType } from 'react';
import { DURATION, EASE_SMOOTH_OUT, SPRING } from '../lib/motion';
import { LiquidToggle } from './ui/LiquidToggle';

interface AmbientLoopRowProps {
  icon: ComponentType<{ size?: number; className?: string }>;
  title: string;
  description: string;
  toggleLabel: string;
  checked: boolean;
  highlighted: boolean;
  reducedMotion: boolean;
  onChange: (next: boolean) => void;
  compact?: boolean;
  staggerIndex?: number;
}

function AmbientLoopRow({
  icon: Icon,
  title,
  description,
  toggleLabel,
  checked,
  highlighted,
  reducedMotion,
  onChange,
  compact = false,
  staggerIndex = 0,
}: AmbientLoopRowProps) {
  const iconTone = highlighted
    ? 'bg-[#e8b04a]/16 border-[#e8b04a]/45 text-[#e8b04a]'
    : 'bg-white/[0.04] border-white/10 text-[#a9a69e]';

  return (
    <m.div
      initial={compact && !reducedMotion ? { opacity: 0, x: -6, y: 4 } : false}
      animate={{ opacity: 1, x: 0, y: 0 }}
      transition={
        reducedMotion
          ? { duration: 0 }
          : {
              x: { ...SPRING.card, delay: staggerIndex * 0.045 },
              y: { ...SPRING.card, delay: staggerIndex * 0.045 },
              opacity: {
                duration: DURATION.fast,
                ease: EASE_SMOOTH_OUT,
                delay: staggerIndex * 0.045,
              },
            }
      }
      className="flex items-center justify-between gap-3"
    >
      <div className="flex items-start gap-2.5 min-w-0">
        {compact ? (
          <span
            className={`mt-0.5 w-7 h-7 rounded-lg grid place-items-center border shrink-0 transition-colors ${iconTone}`}
          >
            <Icon size={15} />
          </span>
        ) : (
          <Icon size={15} className="mt-0.5 text-[#e8b04a] shrink-0" />
        )}
        <div className="min-w-0">
          <div className="text-[13px] font-medium leading-tight text-[#f3efe6]">{title}</div>
          <div className="mt-0.5 text-[11px] leading-snug text-[#a9a69e]">{description}</div>
        </div>
      </div>
      <LiquidToggle
        label={toggleLabel}
        value={checked}
        onChange={onChange}
        reducedMotion={reducedMotion}
        width={compact ? 46 : 52}
        height={compact ? 26 : 30}
      />
    </m.div>
  );
}

/** Shared toggle rows for the natural wildlife and coastal wind audio loops. */
export function AmbientLoopToggles({
  wildlifeOn,
  coastalWindOn,
  soundOn = true,
  reducedMotion = false,
  compact = false,
  onToggleWildlife,
  onToggleCoastalWind,
}: {
  wildlifeOn: boolean;
  coastalWindOn: boolean;
  soundOn?: boolean;
  reducedMotion?: boolean;
  compact?: boolean;
  onToggleWildlife: (next: boolean) => void;
  onToggleCoastalWind: (next: boolean) => void;
}) {
  return (
    <div className={compact ? 'space-y-3' : 'space-y-2.5 pb-1'}>
      <AmbientLoopRow
        icon={Bird}
        title={compact ? 'Natural Wildlife' : 'Natural wildlife loop'}
        description="Birdsong, canopy & night chorus"
        toggleLabel="Natural wildlife audio loop"
        checked={wildlifeOn}
        highlighted={soundOn && wildlifeOn}
        reducedMotion={reducedMotion}
        compact={compact}
        staggerIndex={0}
        onChange={onToggleWildlife}
      />
      <AmbientLoopRow
        icon={Waves}
        title={compact ? 'Coastal Wind' : 'Coastal wind loop'}
        description="Rolling surf & stereo sea breeze"
        toggleLabel="Coastal wind audio loop"
        checked={coastalWindOn}
        highlighted={soundOn && coastalWindOn}
        reducedMotion={reducedMotion}
        compact={compact}
        staggerIndex={1}
        onChange={onToggleCoastalWind}
      />
    </div>
  );
}
