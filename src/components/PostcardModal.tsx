import { DownloadSimple, MapPin, ShareNetwork, Stamp, X } from '@phosphor-icons/react';
import { useState } from 'react';
import { m } from 'motion/react';
import { ambientAudio } from '../audio/ambientAudio';
import { PRESS_SCALE } from '../lib/motion';
import { composeVintagePostcardDataUrl } from '../lib/postcardFrame';
import type { LandmarkNote, PostcardFramingId } from '../types/citylit';
import { PostcardPhotoModeRow } from './PostcardPhotoModeRow';
import { PostcardPreview } from './PostcardPreview';
import { AdaptiveDialog } from './ui/AdaptiveDialog';

const SKY_PRESETS = [
  { label: 'Dawn', hour: 6.3 },
  { label: 'Noon', hour: 13 },
  { label: 'Dusk', hour: 17.8 },
  { label: 'Night', hour: 22 },
] as const;

const FRAMING_PRESETS: readonly { id: PostcardFramingId; label: string }[] = [
  { id: 'current', label: 'Current' },
  { id: 'hero', label: 'Hero' },
  { id: 'aerial', label: 'Aerial' },
  { id: 'low', label: 'Low' },
  { id: 'detail', label: 'Detail' },
];

interface PostcardModalProps {
  open: boolean;
  dataUrl: string;
  landmarkName: string;
  notes?: readonly LandmarkNote[];
  selectedNoteId?: string | null;
  previewHour?: number;
  framing?: PostcardFramingId;
  apertureScale?: number;
  reducedMotion?: boolean;
  onRegeneratePostcard?: (opts: {
    noteId?: string | null;
    hour?: number;
    framing?: PostcardFramingId;
    apertureScale?: number;
  }) => void;
  onShare: (exportUrl?: string) => void;
  onDownload: (exportUrl?: string) => void;
  onClose: () => void;
}

export function PostcardModal({
  open,
  dataUrl,
  landmarkName,
  notes = [],
  selectedNoteId = null,
  previewHour = 13,
  framing = 'current',
  apertureScale = 1,
  reducedMotion = false,
  onRegeneratePostcard,
  onShare,
  onDownload,
  onClose,
}: PostcardModalProps) {
  const [vintageFrame, setVintageFrame] = useState(false);
  const [ruleOfThirds, setRuleOfThirds] = useState(false);
  const goldenHourActive = Math.abs(previewHour - 17.3) < 0.6 && framing === 'hero';
  const runExport = async (cb: (exportUrl?: string) => void) => {
    const out = vintageFrame ? await composeVintagePostcardDataUrl(dataUrl, landmarkName) : dataUrl;
    cb(out);
  };
  return (
    <AdaptiveDialog
      open={open}
      onClose={onClose}
      label="3D Landmark Postcard"
      title="3D Landmark Postcard"
      reducedMotion={reducedMotion}
      bottomHeightClass="h-[86%]"
      sheetClassName="px-4 pt-4 pb-[calc(16px+env(safe-area-inset-bottom,0px))] overflow-y-auto"
    >
      <div className="flex items-center justify-between">
        <span className="font-serif-display italic text-[18px] text-[#f3efe6]">{landmarkName}</span>
        <m.button
          type="button"
          whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
          onClick={onClose}
          aria-label="Close postcard"
          className="w-8 h-8 rounded-full grid place-items-center bg-white/[0.06] border border-white/15 text-[#f3efe6] hover:border-[#e8b04a] cursor-pointer"
        >
          <X size={16} />
        </m.button>
      </div>

      <PostcardPreview
        dataUrl={dataUrl}
        landmarkName={landmarkName}
        vintageFrame={vintageFrame}
        showRuleOfThirds={ruleOfThirds}
        reducedMotion={reducedMotion}
      />

      {onRegeneratePostcard && (
        <div className="mt-3 space-y-2">
          <PostcardPhotoModeRow
            goldenHourActive={goldenHourActive}
            ruleOfThirds={ruleOfThirds}
            onSelectGoldenHour={() => {
              setRuleOfThirds(true);
              onRegeneratePostcard({ hour: 17.3, framing: 'hero', apertureScale: 1.35 });
            }}
            onToggleThirds={() => setRuleOfThirds((v) => !v)}
          />
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] uppercase tracking-[0.1em] text-[#a9a69e]">Sky Time</span>
            <div className="inline-flex items-center gap-1 p-0.5 rounded-full bg-white/[0.05] border border-white/12">
              {SKY_PRESETS.map((preset) => {
                const active = Math.abs(previewHour - preset.hour) < 1.5;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      ambientAudio.playUi('tab');
                      onRegeneratePostcard({ hour: preset.hour });
                    }}
                    className={`px-2.5 py-0.5 rounded-full text-[11px] transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#e8b04a] text-[#1a1405] font-semibold'
                        : 'text-[#a9a69e] hover:text-[#f3efe6]'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] uppercase tracking-[0.1em] text-[#a9a69e]">Framing</span>
            <div className="inline-flex flex-wrap items-center gap-1 p-0.5 rounded-full bg-white/[0.05] border border-white/12">
              {FRAMING_PRESETS.map((preset) => {
                const active = framing === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      ambientAudio.playUi('tab');
                      onRegeneratePostcard({ framing: preset.id });
                    }}
                    className={`px-2 py-0.5 rounded-full text-[11px] transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#e8b04a] text-[#1a1405] font-semibold'
                        : 'text-[#a9a69e] hover:text-[#f3efe6]'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between gap-3">
            <span className="text-[11px] uppercase tracking-[0.1em] text-[#a9a69e] shrink-0">
              Lens DOF
            </span>
            <input
              type="range"
              min={0.3}
              max={2.0}
              step={0.1}
              value={apertureScale}
              onChange={(e) => {
                ambientAudio.playUi('tick', { intensity: 0.45 });
                onRegeneratePostcard({ apertureScale: Number(e.target.value) });
              }}
              aria-label="Postcard lens aperture blur depth"
              className="flex-1 h-1 accent-[#e8b04a] cursor-pointer"
            />
            <span className="font-mono tabular-nums text-[11px] text-[#e8b04a] w-11 text-right shrink-0">
              f/{(3.2 / Math.max(0.3, apertureScale)).toFixed(1)}
            </span>
          </div>

          <div className="flex items-center justify-between gap-2 pt-0.5">
            <span className="text-[11px] uppercase tracking-[0.1em] text-[#a9a69e]">Border</span>
            <button
              type="button"
              aria-pressed={vintageFrame}
              onClick={() => {
                ambientAudio.playUi('tab');
                setVintageFrame((v) => !v);
              }}
              className={`h-6 px-2.5 rounded-full inline-flex items-center gap-1.5 text-[11px] border transition-colors cursor-pointer ${
                vintageFrame
                  ? 'bg-[#e8b04a] border-[#e8b04a] text-[#1a1405] font-semibold'
                  : 'bg-white/[0.04] border-white/12 text-[#d6d1c6] hover:border-[#e8b04a]/60'
              }`}
            >
              <Stamp size={12} weight={vintageFrame ? 'fill' : 'regular'} />
              {vintageFrame ? 'Vintage Stamp On' : 'Vintage Stamp Frame'}
            </button>
          </div>

          {notes.length > 0 && (
            <div className="space-y-1">
              <div className="text-[11px] uppercase tracking-[0.1em] text-[#a9a69e]">
                Stamp Personal Note
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    ambientAudio.playUi('tab');
                    onRegeneratePostcard({ noteId: null });
                  }}
                  className={`h-6 px-2.5 rounded-full text-[11px] border transition-colors cursor-pointer ${
                    selectedNoteId === null
                      ? 'bg-[#e8b04a]/20 border-[#e8b04a] text-[#e8b04a]'
                      : 'bg-white/[0.04] border-white/10 text-[#a9a69e] hover:text-[#f3efe6]'
                  }`}
                >
                  None
                </button>
                {notes.map((n) => {
                  const active = selectedNoteId === n.id;
                  const snippet = n.text.length > 26 ? `${n.text.slice(0, 24)}…` : n.text;
                  return (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => {
                        ambientAudio.playUi('tab');
                        onRegeneratePostcard({ noteId: n.id });
                      }}
                      className={`h-6 px-2.5 rounded-full inline-flex items-center gap-1 text-[11px] border transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#38c793]/20 border-[#5cd6a9] text-[#7de3bc]'
                          : 'bg-white/[0.04] border-white/10 text-[#d6d1c6] hover:border-white/25'
                      }`}
                    >
                      <MapPin size={10} weight="fill" />
                      <span>{snippet}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="mt-3 flex items-center gap-2">
        {[
          { label: 'Share', icon: ShareNetwork, onClick: onShare, accent: false },
          { label: 'Save PNG', icon: DownloadSimple, onClick: onDownload, accent: true },
        ].map(({ label, icon: Icon, onClick, accent }) => (
          <m.button
            key={label}
            type="button"
            whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
            onClick={() => {
              ambientAudio.playUi('confirm');
              void runExport(onClick);
            }}
            className={`flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 rounded-full text-[13px] cursor-pointer ${
              accent
                ? 'bg-[#e8b04a] text-[#1a1405] font-semibold'
                : 'bg-white/[0.06] border border-white/15 text-[#f3efe6] hover:border-[#e8b04a]'
            }`}
          >
            <Icon size={16} weight={accent ? 'bold' : 'regular'} />
            {label}
          </m.button>
        ))}
      </div>
    </AdaptiveDialog>
  );
}
