import { ArrowsCounterClockwise, Cube, Scan } from '@phosphor-icons/react';
import { m } from 'motion/react';
import { DEFAULT_PROP_SCALES, formatPropScale, PROP_SCALE_GROUPS } from '../data/scaleFacts';
import { PRESS_SCALE } from '../lib/motion';
import type { CitylitSettings, PropScaleGroupId, PropScales } from '../types/citylit';
import { LiquidToggle } from './ui/LiquidToggle';

interface PropScaleSectionProps {
  settings: CitylitSettings;
  onUpdate: (next: Partial<CitylitSettings>) => void;
  reducedMotion?: boolean;
}

/**
 * Fine-grained calibration of the three prop families. Each slider multiplies
 * the authored model scale for that family only, so a site can be corrected
 * without touching the buildings or terrain around it.
 */
export function PropScaleSection({
  settings,
  onUpdate,
  reducedMotion = false,
}: PropScaleSectionProps) {
  const scales: PropScales = settings.propScales ?? DEFAULT_PROP_SCALES;
  const isDefault = PROP_SCALE_GROUPS.every(
    (group) => Math.abs(scales[group.id] - group.authored) < 0.001
  );

  const setGroupScale = (id: PropScaleGroupId, value: number) => {
    onUpdate({ propScales: { ...scales, [id]: value } });
  };

  return (
    <div className="pt-4.5 border-t border-white/10 space-y-3.5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <span className="inline-flex items-center gap-1.5 text-[11px] tracking-[0.14em] uppercase text-[#e8b04a]">
            <Cube size={14} />
            Model scale
          </span>
          <p className="mt-0.5 text-[11.5px] text-[#a9a69e]/80 m-0">
            Resize people, vehicles and flora independently
          </p>
        </div>
        {!isDefault && (
          <m.button
            type="button"
            whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
            onClick={() => onUpdate({ propScales: { ...DEFAULT_PROP_SCALES } })}
            aria-label="Reset prop scale calibration"
            className="inline-flex items-center gap-1 text-[11.5px] text-[#a9a69e] hover:text-[#e8b04a] transition-colors cursor-pointer shrink-0"
          >
            <ArrowsCounterClockwise size={12} />
            Reset
          </m.button>
        )}
      </div>

      <div className="space-y-3">
        {PROP_SCALE_GROUPS.map((group) => {
          const value = scales[group.id];
          const corrected = Math.abs(value - group.authored) > 0.001;
          return (
            <div key={group.id} className="space-y-1">
              <div className="flex items-center justify-between gap-3">
                <span className="text-[13.5px] text-[#f3efe6]">{group.label}</span>
                <div className="flex items-center gap-2.5 flex-1 justify-end">
                  <input
                    type="range"
                    min={group.min}
                    max={group.max}
                    step={group.step}
                    value={value}
                    onChange={(e) => setGroupScale(group.id, Number(e.target.value))}
                    aria-label={`${group.label} scale factor`}
                    className="w-32 sm:w-36 accent-[#e8b04a] cursor-pointer"
                  />
                  <span
                    className={`w-12 text-right text-[12px] tabular-nums ${
                      corrected ? 'text-[#e8b04a]' : 'text-[#a9a69e]'
                    }`}
                  >
                    {formatPropScale(value)}
                  </span>
                </div>
              </div>
              <p className="m-0 text-[11px] text-[#a9a69e]/70">{group.hint}</p>
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="min-w-0">
          <span className="text-[14px] whitespace-nowrap text-[#f3efe6] inline-flex items-center gap-2">
            <Scan size={15} className="text-[#e8b04a]" />
            Bounds debug
          </span>
          <p className="mt-0.5 text-[11.5px] text-[#a9a69e]/80 m-0">
            Wireframe boxes and live scale factors around loaded models
          </p>
        </div>
        <LiquidToggle
          label="Bounds debug"
          value={settings.debugBounds ?? false}
          onChange={(debugBounds) => onUpdate({ debugBounds })}
          reducedMotion={reducedMotion}
        />
      </div>
    </div>
  );
}
