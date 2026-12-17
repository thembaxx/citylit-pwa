import { Pause, Play } from '@phosphor-icons/react';
import { useId } from 'react';
import { m } from 'motion/react';
import { ambientAudio } from '../../audio/ambientAudio';
import { DURATION, EASE_SMOOTH_OUT, PRESS_SCALE, SPRING } from '../../lib/motion';
import {
  RADAR_ENCLAVE_PATHS,
  RADAR_LEGEND,
  RADAR_PROVINCE_PATHS,
  RADAR_VIEW_H,
  RADAR_VIEW_W,
  type PrecipitationRadarFrame,
} from '../../lib/precipitationRadar';

interface PrecipitationRadarPanelProps {
  frame: PrecipitationRadarFrame;
  reducedMotion?: boolean;
  forecastOffsetHours?: number;
  playbackActive?: boolean;
  onTogglePlayback?: () => void;
  onChangeOffsetHours?: (hours: number) => void;
}

const BAND_SWATCH_CLASS: Record<string, string> = {
  drizzle: 'bg-[#4db8d8]',
  light: 'bg-[#38d399]',
  moderate: 'bg-[#f5b449]',
  heavy: 'bg-[#f9734b]',
  storm: 'bg-[#ec4899]',
};

function RadarPlaybackBar({
  reducedMotion,
  forecastOffsetHours,
  playbackActive,
  onTogglePlayback,
  onChangeOffsetHours,
}: {
  reducedMotion: boolean;
  forecastOffsetHours: number;
  playbackActive: boolean;
  onTogglePlayback?: () => void;
  onChangeOffsetHours?: (hours: number) => void;
}) {
  return (
    <div className="mt-1.5 pt-1.5 border-t border-white/10 flex items-center gap-2 px-1">
      {onTogglePlayback && (
        <m.button
          type="button"
          whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
          onClick={() => {
            ambientAudio.playUi('toggle');
            onTogglePlayback();
          }}
          aria-label={playbackActive ? 'Pause radar forecast loop' : 'Play radar forecast loop'}
          title={playbackActive ? 'Pause radar loop' : 'Animate +12h radar forecast'}
          className={`h-6 px-2 rounded-full inline-flex items-center gap-1 border text-[10px] font-medium transition-colors cursor-pointer shrink-0 ${
            playbackActive
              ? 'border-sky-400/65 bg-sky-400/20 text-sky-200'
              : 'border-white/12 bg-white/[0.04] text-[#d6d1c6] hover:border-sky-400/45'
          }`}
        >
          {playbackActive ? <Pause size={10} weight="fill" /> : <Play size={10} weight="fill" />}
          <span>{playbackActive ? 'Pause' : 'Loop'}</span>
        </m.button>
      )}
      {onChangeOffsetHours && (
        <input
          type="range"
          min={0}
          max={12}
          step={1}
          value={forecastOffsetHours}
          onChange={(e) => {
            onChangeOffsetHours(Number(e.target.value));
            ambientAudio.playUi('tick', { intensity: 0.45 });
          }}
          aria-label="Radar forecast offset in hours"
          className="flex-1 h-1 accent-sky-400 cursor-pointer"
        />
      )}
      <span className="font-mono tabular-nums text-[10px] text-sky-200 w-8 text-right shrink-0">
        {forecastOffsetHours === 0 ? 'Now' : `+${forecastOffsetHours}h`}
      </span>
    </div>
  );
}

export function PrecipitationRadarPanel({
  frame,
  reducedMotion = false,
  forecastOffsetHours = 0,
  playbackActive = false,
  onTogglePlayback,
  onChangeOffsetHours,
}: PrecipitationRadarPanelProps) {
  const uid = useId();
  const active = frame.activeCell;

  return (
    <m.div
      key="precipitation-radar-panel"
      initial={reducedMotion ? { opacity: 0 } : { height: 0, opacity: 0, y: -6 }}
      animate={reducedMotion ? { opacity: 1 } : { height: 'auto', opacity: 1, y: 0 }}
      exit={reducedMotion ? { opacity: 0 } : { height: 0, opacity: 0, y: -4 }}
      transition={
        reducedMotion
          ? { duration: 0 }
          : {
              height: SPRING.morph,
              y: SPRING.morph,
              opacity: { duration: DURATION.fast, ease: EASE_SMOOTH_OUT },
            }
      }
      className="overflow-hidden origin-top"
    >
      <div className="mb-2 rounded-lg border border-sky-400/20 bg-[#0b0e16]/90 p-1.5">
        <div className="flex items-center justify-between gap-2 px-1 pb-1 text-[10px]">
          <span className="font-mono text-sky-200 truncate">{frame.headline}</span>
          <span className="font-mono text-[#a9a69e] shrink-0">
            {frame.windLabel ? `Wind ${frame.windLabel}` : active.name}
          </span>
        </div>

        <svg
          viewBox={`0 0 ${RADAR_VIEW_W} ${RADAR_VIEW_H}`}
          role="img"
          aria-label={`South Africa precipitation radar map centered on ${active.name}: ${frame.headline}`}
          className="w-full h-auto block rounded-md bg-[#090d15]"
        >
          <defs>
            <radialGradient id={`radar-vignette-${uid}`} cx="50%" cy="50%" r="65%">
              <stop offset="0%" stopColor="#121b2c" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#070a11" stopOpacity="0.9" />
            </radialGradient>
            <linearGradient id={`radar-sweep-${uid}`} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#38bdf8" stopOpacity="0" />
              <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.28" />
            </linearGradient>
            <clipPath id={`radar-clip-${uid}`}>
              <rect x="0" y="0" width={RADAR_VIEW_W} height={RADAR_VIEW_H} rx="6" />
            </clipPath>
          </defs>

          <g clipPath={`url(#radar-clip-${uid})`}>
            <rect
              x="0"
              y="0"
              width={RADAR_VIEW_W}
              height={RADAR_VIEW_H}
              fill={`url(#radar-vignette-${uid})`}
            />

            {/* Provincial landmass outlines */}
            <g fill="#151b28" stroke="rgba(255,255,255,0.16)" strokeWidth="0.65">
              {RADAR_PROVINCE_PATHS.map((prov) => (
                <path key={prov.name} d={prov.d} />
              ))}
            </g>

            {/* Enclave outlines (Lesotho & Eswatini) */}
            <g fill="#101520" stroke="rgba(255,255,255,0.12)" strokeWidth="0.55">
              {RADAR_ENCLAVE_PATHS.map((d, i) => (
                <path key={`enclave-${i}`} d={d} />
              ))}
            </g>

            {/* Concentric Doppler range rings around the active landmark */}
            {[26, 52, 78].map((r) => (
              <circle
                key={r}
                cx={active.x}
                cy={active.y}
                r={r}
                fill="none"
                stroke="rgba(125, 211, 252, 0.14)"
                strokeWidth="0.6"
                strokeDasharray="2 2.5"
              />
            ))}

            {/* Animated radar sweep beam */}
            {!reducedMotion && (
              <g>
                <animateTransform
                  attributeName="transform"
                  type="rotate"
                  from={`0 ${active.x} ${active.y}`}
                  to={`360 ${active.x} ${active.y}`}
                  dur="6s"
                  repeatCount="indefinite"
                />
                <path
                  d={`M ${active.x} ${active.y} L ${active.x + 84} ${active.y - 24} A 88 88 0 0 1 ${active.x + 88} ${active.y} Z`}
                  fill={`url(#radar-sweep-${uid})`}
                />
                <line
                  x1={active.x}
                  y1={active.y}
                  x2={active.x + 88}
                  y2={active.y}
                  stroke="rgba(125, 211, 252, 0.38)"
                  strokeWidth="0.8"
                />
              </g>
            )}

            {/* Feathered precipitation echo plumes */}
            {frame.cells.map((cell) =>
              cell.mmPerHour >= 0.1 ? (
                <g key={`echo-${cell.index}`}>
                  <circle
                    cx={cell.x}
                    cy={cell.y}
                    r={cell.radius}
                    fill={cell.color}
                    fillOpacity={0.22}
                  />
                  <circle
                    cx={cell.x}
                    cy={cell.y}
                    r={cell.radius * 0.56}
                    fill={cell.color}
                    fillOpacity={0.44}
                  />
                  <circle cx={cell.x} cy={cell.y} r={2.3} fill={cell.color} fillOpacity={0.92} />
                </g>
              ) : null
            )}

            {/* Active landmark station marker */}
            <circle
              cx={active.x}
              cy={active.y}
              r={5}
              fill="none"
              stroke="#e8b04a"
              strokeWidth="1.2"
            />
            <circle cx={active.x} cy={active.y} r={2.2} fill="#f3efe6" />
          </g>
        </svg>

        <div className="flex items-center justify-between gap-2 px-1 pt-1.5 text-[9.5px] text-[#a9a69e]">
          <div className="inline-flex items-center gap-2">
            {RADAR_LEGEND.map((item) => (
              <span key={item.band} className="inline-flex items-center gap-1">
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${BAND_SWATCH_CLASS[item.band] ?? 'bg-sky-400'}`}
                />
                <span>{item.label}</span>
              </span>
            ))}
          </div>
          <span className="font-mono text-[9px] text-[#7f7d77] shrink-0">mm/h</span>
        </div>

        {(onTogglePlayback || onChangeOffsetHours) && (
          <RadarPlaybackBar
            reducedMotion={reducedMotion}
            forecastOffsetHours={forecastOffsetHours}
            playbackActive={playbackActive}
            onTogglePlayback={onTogglePlayback}
            onChangeOffsetHours={onChangeOffsetHours}
          />
        )}
      </div>
    </m.div>
  );
}
