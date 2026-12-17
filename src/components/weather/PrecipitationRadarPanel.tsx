import { useId } from 'react';
import { m } from 'motion/react';
import { DURATION, EASE_SMOOTH_OUT, SPRING } from '../../lib/motion';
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
}

const BAND_SWATCH_CLASS: Record<string, string> = {
  drizzle: 'bg-[#4db8d8]',
  light: 'bg-[#38d399]',
  moderate: 'bg-[#f5b449]',
  heavy: 'bg-[#f9734b]',
  storm: 'bg-[#ec4899]',
};

export function PrecipitationRadarPanel({
  frame,
  reducedMotion = false,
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
      </div>
    </m.div>
  );
}
