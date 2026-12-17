import { ClockCounterClockwise } from '@phosphor-icons/react';
import { m } from 'motion/react';
import { ambientAudio } from '../../audio/ambientAudio';
import { ERA_MORPH_STAGES, getEraMorphStage } from '../../lib/atmosphereMoods';
import { PRESS_SCALE } from '../../lib/motion';
import type { EraMorphId } from '../../types/citylit';

interface EraMorphPanelProps {
  activeEraId: EraMorphId;
  reducedMotion?: boolean;
  onChangeEra: (eraId: EraMorphId) => void;
}

export function EraMorphPanel({
  activeEraId,
  reducedMotion = false,
  onChangeEra,
}: EraMorphPanelProps) {
  const activeStage = getEraMorphStage(activeEraId);
  const eraIndex = Math.max(
    0,
    ERA_MORPH_STAGES.findIndex((s) => s.id === activeEraId)
  );

  return (
    <section className="rounded-2xl border border-[#e8b04a]/30 bg-[#e8b04a]/[0.06] p-3.5 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] uppercase tracking-[0.12em] text-[#e8b04a]">
          <ClockCounterClockwise size={13} />
          Era Morph
        </span>
        <span className="font-mono tabular-nums text-[11px] text-[#f3efe6]">
          {activeStage.span}
        </span>
      </div>

      <input
        type="range"
        min={0}
        max={ERA_MORPH_STAGES.length - 1}
        step={1}
        value={eraIndex}
        onChange={(e) => {
          const next = ERA_MORPH_STAGES[Number(e.target.value)]?.id ?? 'contemporary';
          ambientAudio.playUi('tick');
          onChangeEra(next);
        }}
        aria-label="Morph 3D diorama historical era"
        className="w-full h-1.5 accent-[#e8b04a] cursor-pointer"
      />

      <div className="grid grid-cols-4 gap-1">
        {ERA_MORPH_STAGES.map((stage) => {
          const selected = stage.id === activeEraId;
          return (
            <m.button
              key={stage.id}
              type="button"
              whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
              onClick={() => {
                ambientAudio.playUi('tab');
                onChangeEra(stage.id);
              }}
              aria-pressed={selected}
              className={`px-1.5 py-1 rounded-lg text-[10.5px] font-medium border transition-colors cursor-pointer truncate ${
                selected
                  ? 'bg-[#e8b04a] border-[#e8b04a] text-[#1a1405]'
                  : 'bg-white/[0.04] border-white/10 text-[#d6d1c6] hover:border-[#e8b04a]/50'
              }`}
            >
              {stage.label}
            </m.button>
          );
        })}
      </div>

      <p className="m-0 text-[12px] leading-relaxed text-[#a9a69e]">{activeStage.summary}</p>
    </section>
  );
}
