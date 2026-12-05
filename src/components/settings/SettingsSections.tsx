import { Eye, PawPrint, Ruler, SpeakerHigh, Waveform } from '@phosphor-icons/react';
import { ambientAudio } from '../../audio/ambientAudio';
import type {
  CitylitSettings,
  MotionSetting,
  ScaleReferenceKind,
} from '../../types/citylit';
import { PropScaleSection } from '../PropScaleSection';
import { AnimatedNumber } from '../ui/AnimatedNumber';
import { LiquidToggle } from '../ui/LiquidToggle';
import { PillNavigation } from '../ui/PillNavigation';

const MOTION_OPTIONS = [
  { value: 'auto' as const, label: 'System' },
  { value: 'reduce' as const, label: 'Reduce' },
];

const SCALE_REFERENCE_OPTIONS: Array<{ value: ScaleReferenceKind; label: string }> = [
  { value: 'person', label: 'Person' },
  { value: 'springbok', label: 'Springbok' },
  { value: 'eiffel', label: 'Eiffel' },
];

export function SceneLayersSection({
  settings,
  onUpdate,
  reducedMotion,
}: {
  settings: CitylitSettings;
  onUpdate: (next: Partial<CitylitSettings>) => void;
  reducedMotion?: boolean;
}) {
  return (
    <>
      <div className="pt-4.5 border-t border-white/10 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <div className="min-w-0">
            <span className="text-[14px] whitespace-nowrap text-[#f3efe6] inline-flex items-center gap-2">
              <Ruler size={15} className="text-[#e8b04a]" />
              Scale mode
            </span>
            <p className="mt-0.5 text-[11.5px] text-[#a9a69e]/80 m-0">
              Put a familiar silhouette beside the diorama
            </p>
          </div>
          <LiquidToggle
            label="Scale mode"
            value={settings.scaleMode ?? false}
            onChange={(scaleMode) => onUpdate({ scaleMode })}
            reducedMotion={reducedMotion}
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <span className="text-[13px] text-[#a9a69e]">Compare with</span>
          <PillNavigation<ScaleReferenceKind>
            layoutId="settings-scale-reference"
            reducedMotion={reducedMotion}
            value={settings.scaleReference ?? 'person'}
            onChange={(scaleReference) => onUpdate({ scaleReference })}
            options={SCALE_REFERENCE_OPTIONS}
            compact
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <span className="text-[14px] whitespace-nowrap text-[#f3efe6] inline-flex items-center gap-2">
            <PawPrint size={15} className="text-[#e8b04a]" />
            Wildlife layer
          </span>
          <LiquidToggle
            label="Wildlife layer"
            value={settings.wildlife ?? true}
            onChange={(wildlife) => onUpdate({ wildlife })}
            reducedMotion={reducedMotion}
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <span className="text-[14px] whitespace-nowrap text-[#f3efe6] inline-flex items-center gap-2">
            <Eye size={15} className="text-[#e8b04a]" />
            Hidden details
          </span>
          <LiquidToggle
            label="Hidden details"
            value={settings.hiddenDetails ?? true}
            onChange={(hiddenDetails) => onUpdate({ hiddenDetails })}
            reducedMotion={reducedMotion}
          />
        </div>
      </div>

      <PropScaleSection settings={settings} onUpdate={onUpdate} reducedMotion={reducedMotion} />

      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <span className="text-[14px] text-[#f3efe6] inline-flex items-center gap-2 whitespace-nowrap">
          <SpeakerHigh size={15} className="text-[#e8b04a]" />
          <span>Master volume</span>
        </span>
        <div className="flex items-center gap-2.5">
          <input
            type="range"
            min={0}
            max={100}
            value={settings.volume}
            onChange={(e) => {
              onUpdate({ volume: Number(e.target.value) });
              ambientAudio.playUi('tick');
            }}
            aria-label="Master sound volume"
            className="w-32 accent-[#e8b04a] cursor-pointer"
          />
          <AnimatedNumber
            value={settings.volume}
            suffix="%"
            className="w-9 justify-end text-[12px] text-[#a9a69e]"
            reducedMotion={reducedMotion}
          />
        </div>
      </div>
    </>
  );
}

export function AudioPreferencesSection({
  settings,
  onUpdate,
  onRequestTilt,
  reducedMotion,
}: {
  settings: CitylitSettings;
  onUpdate: (next: Partial<CitylitSettings>) => void;
  onRequestTilt: () => Promise<boolean>;
  reducedMotion?: boolean;
}) {
  return (
    <div className="pt-4.5 border-t border-white/10 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <span className="text-[14px] whitespace-nowrap text-[#f3efe6]">Haptic feedback</span>
        <LiquidToggle
          label="Haptic feedback"
          value={settings.haptics}
          onChange={(haptics) => onUpdate({ haptics })}
          reducedMotion={reducedMotion}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <span className="text-[14px] whitespace-nowrap text-[#f3efe6] inline-flex items-center gap-2">
          <Waveform size={15} className="text-[#e8b04a]" />
          Interface sounds
        </span>
        <LiquidToggle
          label="Interface sounds"
          value={settings.uiSounds}
          onChange={(uiSounds) => onUpdate({ uiSounds })}
          reducedMotion={reducedMotion}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <span className="text-[14px] whitespace-nowrap text-[#f3efe6]">Motion</span>
        <PillNavigation<MotionSetting>
          layoutId="settings-motion"
          reducedMotion={reducedMotion}
          value={settings.motion}
          onChange={(motionSetting) => onUpdate({ motion: motionSetting })}
          options={MOTION_OPTIONS}
          compact
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <span className="text-[14px] whitespace-nowrap text-[#f3efe6]">Gyroscope tilt</span>
        <LiquidToggle
          label="Gyroscope tilt"
          value={settings.tilt}
          reducedMotion={reducedMotion}
          onChange={async (tilt) => {
            if (!tilt) {
              onUpdate({ tilt: false });
              return;
            }
            const granted = await onRequestTilt();
            if (granted) onUpdate({ tilt: true });
          }}
        />
      </div>
    </div>
  );
}
