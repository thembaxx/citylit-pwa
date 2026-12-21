import {
  ArrowsCounterClockwise,
  Bird,
  BookmarkSimple,
  Car,
  Plus,
  SlidersHorizontal,
  Wind,
  X,
} from '@phosphor-icons/react';
import { useState } from 'react';
import { m } from 'motion/react';
import { ambientAudio } from '../../audio/ambientAudio';
import { PRESS_SCALE } from '../../lib/motion';
import type {
  AmbientMixerPreset,
  AmbientMixerSettings,
  CitylitSettings,
} from '../../types/citylit';
import { AmbientLoopToggles } from '../AmbientLoopToggles';
import { AnimatedNumber } from '../ui/AnimatedNumber';

const DEFAULT_MIXER: AmbientMixerSettings = { wind: 80, birds: 75, traffic: 40 };
const PRESETS_STORAGE_KEY = 'cl-mp';

const BUILTIN_MIXER_PRESETS: readonly AmbientMixerPreset[] = [
  {
    id: 'rainy-city',
    name: 'Rainy City',
    mixer: { wind: 65, birds: 15, traffic: 85 },
    builtIn: true,
  },
  {
    id: 'quiet-nature',
    name: 'Quiet Nature',
    mixer: { wind: 55, birds: 90, traffic: 0 },
    builtIn: true,
  },
  {
    id: 'coastal-gale',
    name: 'Coastal Gale',
    mixer: { wind: 100, birds: 45, traffic: 10 },
    builtIn: true,
  },
];

const MIXER_CHANNELS: Array<{
  key: keyof AmbientMixerSettings;
  label: string;
  icon: typeof Wind;
}> = [
  { key: 'wind', label: 'Wind', icon: Wind },
  { key: 'birds', label: 'Birds', icon: Bird },
  { key: 'traffic', label: 'Traffic', icon: Car },
];

function readCustomPresets(): AmbientMixerPreset[] {
  try {
    const raw = localStorage.getItem(PRESETS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is AmbientMixerPreset =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as AmbientMixerPreset).id === 'string' &&
        typeof (item as AmbientMixerPreset).name === 'string' &&
        typeof (item as AmbientMixerPreset).mixer?.wind === 'number' &&
        typeof (item as AmbientMixerPreset).mixer?.birds === 'number' &&
        typeof (item as AmbientMixerPreset).mixer?.traffic === 'number'
    );
  } catch {
    return [];
  }
}

function writeCustomPresets(presets: AmbientMixerPreset[]): void {
  try {
    localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(presets));
  } catch {
    // Ignore storage failures
  }
}

export function AtmosphereSection({
  mixer = DEFAULT_MIXER,
  ambientWildlife = true,
  ambientCoastalWind = true,
  onUpdate,
  reducedMotion,
}: {
  mixer?: AmbientMixerSettings;
  ambientWildlife?: boolean;
  ambientCoastalWind?: boolean;
  onUpdate: (next: Partial<CitylitSettings>) => void;
  reducedMotion?: boolean;
}) {
  const [customPresets, setCustomPresets] = useState<AmbientMixerPreset[]>(readCustomPresets);
  const [presetName, setPresetName] = useState('');

  const isDefaultMixer =
    mixer.wind === DEFAULT_MIXER.wind &&
    mixer.birds === DEFAULT_MIXER.birds &&
    mixer.traffic === DEFAULT_MIXER.traffic;
  const allPresets = [...BUILTIN_MIXER_PRESETS, ...customPresets];

  const updateChannel = (channel: keyof AmbientMixerSettings, value: number) =>
    onUpdate({ mixer: { ...mixer, [channel]: value } });

  const saveCurrentPreset = () => {
    const trimmed = presetName.trim();
    if (!trimmed) return;
    const lower = trimmed.toLowerCase();
    const existingIdx = customPresets.findIndex((p) => p.name.toLowerCase() === lower);
    const next =
      existingIdx >= 0
        ? customPresets.map((p, idx) =>
            idx === existingIdx ? { ...p, name: trimmed, mixer: { ...mixer } } : p
          )
        : [...customPresets, { id: `custom-${Date.now()}`, name: trimmed, mixer: { ...mixer } }];
    setCustomPresets(next);
    writeCustomPresets(next);
    setPresetName('');
    ambientAudio.playUi('success', { intensity: 0.75 });
  };

  const deleteCustomPreset = (id: string) => {
    const next = customPresets.filter((p) => p.id !== id);
    setCustomPresets(next);
    writeCustomPresets(next);
    ambientAudio.playUi('tick');
  };

  return (
    <div className="pt-4.5 border-t border-white/10 space-y-3.5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <span className="inline-flex items-center gap-1.5 text-[11px] tracking-[0.14em] uppercase text-[#e8b04a]">
            <SlidersHorizontal size={14} />
            Ambient Atmosphere
          </span>
          <p className="mt-0.5 text-[11.5px] text-[#a9a69e]/80 m-0">
            Adjust environmental layers independently
          </p>
        </div>
        {!isDefaultMixer && (
          <m.button
            type="button"
            whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
            onClick={() => onUpdate({ mixer: { ...DEFAULT_MIXER } })}
            aria-label="Reset ambient atmosphere levels"
            className="inline-flex items-center gap-1 text-[11.5px] text-[#a9a69e] hover:text-[#e8b04a] transition-colors cursor-pointer shrink-0"
          >
            <ArrowsCounterClockwise size={12} />
            Reset
          </m.button>
        )}
      </div>

      <AmbientLoopToggles
        wildlifeOn={ambientWildlife}
        coastalWindOn={ambientCoastalWind}
        reducedMotion={reducedMotion}
        onToggleWildlife={(next) => onUpdate({ ambientWildlife: next })}
        onToggleCoastalWind={(next) => onUpdate({ ambientCoastalWind: next })}
      />

      <div className="space-y-3 pt-2 border-t border-white/8">
        {MIXER_CHANNELS.map(({ key, label, icon: Icon }) => {
          const value = mixer[key];
          const muted = value === 0;
          return (
            <div key={key} className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => updateChannel(key, muted ? DEFAULT_MIXER[key] : 0)}
                aria-label={muted ? `Unmute ${label}` : `Mute ${label}`}
                className={`inline-flex items-center gap-2 text-[13.5px] min-w-[82px] text-left transition-colors cursor-pointer ${
                  muted
                    ? 'text-[#a9a69e]/60 hover:text-[#f3efe6]'
                    : 'text-[#f3efe6] hover:text-[#e8b04a]'
                }`}
              >
                <Icon size={15} className={muted ? 'text-[#a9a69e]/50' : 'text-[#e8b04a]'} />
                {label}
              </button>
              <div className="flex items-center gap-2.5 flex-1 justify-end">
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={value}
                  onChange={(e) => {
                    updateChannel(key, Number(e.target.value));
                    ambientAudio.playUi('tick');
                  }}
                  aria-label={`${label} ambient volume`}
                  className="w-32 sm:w-36 accent-[#e8b04a] cursor-pointer"
                />
                <AnimatedNumber
                  value={value}
                  suffix="%"
                  className="w-9 justify-end text-[12px] text-[#a9a69e]"
                  reducedMotion={reducedMotion}
                />
              </div>
            </div>
          );
        })}
      </div>

      <div className="pt-3 border-t border-white/8 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] tracking-[0.12em] uppercase text-[#a9a69e]">
            <BookmarkSimple size={13} className="text-[#e8b04a]" />
            Presets
          </span>
          <span className="text-[11px] text-[#a9a69e]/70">Tap to load</span>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {allPresets.map((preset) => {
            const isActive =
              preset.mixer.wind === mixer.wind &&
              preset.mixer.birds === mixer.birds &&
              preset.mixer.traffic === mixer.traffic;
            return (
              <div
                key={preset.id}
                className={`inline-flex items-center rounded-full border text-[11.5px] transition-colors ${
                  isActive
                    ? 'bg-[#e8b04a]/16 border-[#e8b04a]/70 text-[#e8b04a]'
                    : 'bg-white/[0.04] border-white/12 text-[#f3efe6] hover:border-[#e8b04a]/50'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    ambientAudio.playUi('toggle');
                    onUpdate({ mixer: { ...preset.mixer } });
                  }}
                  title={`Wind ${preset.mixer.wind}% · Birds ${preset.mixer.birds}% · Traffic ${preset.mixer.traffic}%`}
                  className="px-2.5 py-1 cursor-pointer leading-none"
                >
                  {preset.name}
                </button>
                {!preset.builtIn && (
                  <button
                    type="button"
                    onClick={() => deleteCustomPreset(preset.id)}
                    aria-label={`Remove preset ${preset.name}`}
                    className="pr-2 pl-0.5 py-1 text-[#a9a69e] hover:text-[#f3efe6] cursor-pointer leading-none"
                  >
                    <X size={11} />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveCurrentPreset();
          }}
          className="flex items-center gap-2 pt-0.5"
        >
          <input
            type="text"
            value={presetName}
            onChange={(e) => setPresetName(e.target.value)}
            placeholder="Name custom mix…"
            maxLength={24}
            aria-label="Custom sound preset name"
            className="flex-1 min-w-0 h-8 px-3 rounded-xl bg-white/[0.05] border border-white/12 text-[12px] text-[#f3efe6] placeholder:text-[#a9a69e]/55 focus:outline-none focus:border-[#e8b04a]/70"
          />
          <button
            type="submit"
            disabled={!presetName.trim()}
            className="h-8 px-3 rounded-xl inline-flex items-center gap-1 bg-[#e8b04a]/16 border border-[#e8b04a]/45 text-[11.5px] font-medium text-[#e8b04a] hover:bg-[#e8b04a]/25 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shrink-0 transition-colors"
          >
            <Plus size={13} />
            Save
          </button>
        </form>
      </div>
    </div>
  );
}
