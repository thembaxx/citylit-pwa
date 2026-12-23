import type { RefObject } from 'react';
import { DIAL_CENTER, DIAL_TICKS } from './compassMath';

/**
 * Layered dial built with HTML GPU-composited wrappers rather than mutating SVG
 * transform attributes, avoiding iOS WebKit's SVG transform-box origin quirk
 * and keeping 120Hz ProMotion rotation on the Metal compositor.
 */
export function CompassDialSvg({
  faceRef,
  hoverMarkerRef,
  nextBearingRef,
  roseRef,
  needleRef,
  showNextBearing,
}: {
  faceRef: RefObject<HTMLDivElement | null>;
  hoverMarkerRef: RefObject<HTMLDivElement | null>;
  nextBearingRef: RefObject<HTMLDivElement | null>;
  roseRef: RefObject<HTMLDivElement | null>;
  needleRef: RefObject<HTMLDivElement | null>;
  showNextBearing: boolean;
}) {
  const C = DIAL_CENTER;
  return (
    <div ref={faceRef} className="compass__face" aria-hidden="true">
      {/* Static bezel, ticks, and cardinal labels */}
      <svg className="compass__svg" viewBox="0 0 60 60" fill="none">
        <circle cx={C} cy={C} r="27" stroke="rgba(255,255,255,0.2)" strokeWidth="1" />
        <circle
          cx={C}
          cy={C}
          r="20.5"
          stroke="rgba(255,255,255,0.08)"
          strokeWidth="0.9"
          strokeDasharray="2 2.4"
        />
        <circle cx={C} cy={C} r="13" stroke="rgba(232,176,74,0.16)" strokeWidth="0.8" />

        {DIAL_TICKS.map((t, i) => (
          <line
            key={i}
            x1={t.x1}
            y1={t.y1}
            x2={t.x2}
            y2={t.y2}
            stroke={
              t.cardinal
                ? 'rgba(232,176,74,0.85)'
                : t.intercardinal
                  ? 'rgba(255,255,255,0.34)'
                  : 'rgba(255,255,255,0.14)'
            }
            strokeWidth={t.cardinal ? 1.5 : t.intercardinal ? 1.0 : 0.7}
            strokeLinecap="round"
          />
        ))}

        <text
          x={C}
          y="14"
          textAnchor="middle"
          dominantBaseline="central"
          fontSize="8"
          fontWeight="700"
          fill="#e8b04a"
        >
          N
        </text>
        <text
          x="46"
          y={C}
          textAnchor="middle"
          dominantBaseline="central"
          fontSize="7"
          fontWeight="600"
          fill="rgba(255,255,255,0.58)"
        >
          E
        </text>
        <text
          x={C}
          y="46"
          textAnchor="middle"
          dominantBaseline="central"
          fontSize="7"
          fontWeight="600"
          fill="rgba(255,255,255,0.58)"
        >
          S
        </text>
        <text
          x="14"
          y={C}
          textAnchor="middle"
          dominantBaseline="central"
          fontSize="7"
          fontWeight="600"
          fill="rgba(255,255,255,0.58)"
        >
          W
        </text>
      </svg>

      {/* Inner floating compass rose (trails slightly behind the magnetic needle) */}
      <div ref={roseRef} className="compass__layer">
        <svg className="compass__svg" viewBox="0 0 60 60" fill="none">
          <circle
            cx={C}
            cy={C}
            r="11.2"
            stroke="rgba(232,176,74,0.22)"
            strokeWidth="0.7"
            strokeDasharray="1.2 2.8"
          />
          {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => {
            const rad = ((deg - 90) * Math.PI) / 180;
            const r1 = deg % 90 === 0 ? 10.0 : 10.6;
            const r2 = 12.6;
            return (
              <line
                key={deg}
                x1={C + Math.cos(rad) * r1}
                y1={C + Math.sin(rad) * r1}
                x2={C + Math.cos(rad) * r2}
                y2={C + Math.sin(rad) * r2}
                stroke={deg === 0 ? 'rgba(246,199,104,0.9)' : 'rgba(255,255,255,0.24)'}
                strokeWidth={deg === 0 ? 1.2 : 0.75}
                strokeLinecap="round"
              />
            );
          })}
        </svg>
      </div>

      {/* Hover / tap target marker */}
      <div
        ref={hoverMarkerRef}
        className="compass__layer"
        style={{ opacity: 0, transition: 'opacity 120ms ease-out' }}
      >
        <svg className="compass__svg" viewBox="0 0 60 60" fill="none">
          <line
            x1={C}
            y1={C - 26}
            x2={C}
            y2={C - 15}
            stroke="#ffd784"
            strokeWidth="1.3"
            strokeLinecap="round"
          />
          <polygon points={`${C},4.4 ${C - 2.2},8.4 ${C + 2.2},8.4`} fill="#ffd784" />
          <circle cx={C} cy={C - 20.5} r="1.05" fill="#ffd784" />
        </svg>
      </div>

      {/* Geographic bearing indicator toward next landmark */}
      <div
        ref={nextBearingRef}
        className="compass__layer"
        style={{ opacity: showNextBearing ? 1 : 0 }}
      >
        <svg className="compass__svg" viewBox="0 0 60 60" fill="none">
          <polygon points={`${C},3.5 ${C - 2.6},7.5 ${C + 2.6},7.5`} fill="#5cd6a9" />
        </svg>
      </div>

      {/* Magnetic needle */}
      <div ref={needleRef} className="compass__layer">
        <svg className="compass__svg" viewBox="0 0 60 60" fill="none">
          <line
            x1={C}
            y1="15.5"
            x2={C}
            y2="44.5"
            stroke="rgba(255,255,255,0.12)"
            strokeWidth="0.8"
          />
          <polygon points={`${C},15 26.8,${C} ${C},${C - 1.2}`} fill="#f6c768" />
          <polygon points={`${C},15 ${C},${C - 1.2} 33.2,${C}`} fill="#d8962c" />
          <polygon points={`${C},45 26.8,${C} 33.2,${C}`} fill="#798399" />
          <circle cx={C} cy={C} r="2.8" fill="#121319" stroke="#e8b04a" strokeWidth="1.1" />
          <circle cx={C} cy={C} r="1" fill="#f6efe6" />
        </svg>
      </div>
    </div>
  );
}
