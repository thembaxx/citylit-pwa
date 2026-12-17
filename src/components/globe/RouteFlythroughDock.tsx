import { AirplaneTilt, Pause, Play, Stop } from '@phosphor-icons/react';
import { m } from 'motion/react';
import { useMemo } from 'react';
import { ambientAudio } from '../../audio/ambientAudio';
import { LANDMARKS } from '../../data/landmarks';
import { HERITAGE_ROUTES } from '../../data/routes';
import { PRESS_SCALE } from '../../lib/motion';
import { computeRouteElevationProfile } from '../../lib/routeFlythrough';

export interface RouteFlythroughTelemetry {
  active: boolean;
  playing: boolean;
  progress01: number;
  activeStopIndex: number;
  distanceKm: number;
  totalKm: number;
  elevationM: number;
}

interface RouteFlythroughDockProps {
  selectedRouteId: string;
  flythroughState: RouteFlythroughTelemetry;
  reducedMotion?: boolean;
  onSelectRouteId: (routeId: string) => void;
  onStartFlythrough: (routeId: string) => void;
  onTogglePlay: () => void;
  onSeek: (progress01: number) => void;
  onStop: () => void;
}

const SPARK_W = 240;
const SPARK_H = 34;

export function RouteFlythroughDock({
  selectedRouteId,
  flythroughState,
  reducedMotion = false,
  onSelectRouteId,
  onStartFlythrough,
  onTogglePlay,
  onSeek,
  onStop,
}: RouteFlythroughDockProps) {
  const activeRoute = useMemo(
    () => HERITAGE_ROUTES.find((r) => r.id === selectedRouteId) ?? HERITAGE_ROUTES[0],
    [selectedRouteId]
  );

  const profile = useMemo(
    () => computeRouteElevationProfile(activeRoute.stopIndices),
    [activeRoute]
  );

  const sparkline = useMemo(() => {
    const stops = profile.stops;
    if (stops.length < 2) return { line: '', area: '', cursorX: 0, cursorY: SPARK_H * 0.5 };
    const spanKm = Math.max(1, profile.totalKm);
    const minE = profile.minElevationM;
    const spanE = Math.max(80, profile.maxElevationM - minE);
    const pts = stops.map((s) => {
      const x = (s.cumulativeKm / spanKm) * SPARK_W;
      const y = SPARK_H - 4 - ((s.elevationM - minE) / spanE) * (SPARK_H - 9);
      return { x, y };
    });
    const line = pts
      .map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(' ');
    const area = `${line} L${SPARK_W} ${SPARK_H} L0 ${SPARK_H} Z`;
    const cursorX = Math.max(0, Math.min(SPARK_W, flythroughState.progress01 * SPARK_W));
    const cursorY = SPARK_H - 4 - ((flythroughState.elevationM - minE) / spanE) * (SPARK_H - 9);
    return {
      line,
      area,
      cursorX,
      cursorY: Math.max(3, Math.min(SPARK_H - 3, cursorY)),
    };
  }, [profile, flythroughState.progress01, flythroughState.elevationM]);

  const stopName = LANDMARKS[flythroughState.activeStopIndex]?.k ?? activeRoute.name;

  return (
    <div className="absolute left-3.5 bottom-[calc(62px+env(safe-area-inset-bottom,0px))] z-20 w-[min(340px,calc(100vw-28px))] rounded-2xl bg-[#121319]/92 border border-white/15 px-3 py-2.5 shadow-xl pointer-events-auto">
      {!flythroughState.active ? (
        <div className="flex items-center gap-2">
          <AirplaneTilt size={15} className="text-[#e8b04a] shrink-0" weight="fill" />
          <select
            value={activeRoute.id}
            onChange={(e) => {
              ambientAudio.playUi('tab');
              onSelectRouteId(e.target.value);
            }}
            aria-label="Choose heritage route for 3D globe flythrough"
            className="min-w-0 flex-1 bg-white/[0.05] border border-white/12 rounded-lg px-2 py-1 text-[11.5px] text-[#f3efe6] cursor-pointer focus:outline-none focus:border-[#e8b04a]"
          >
            {HERITAGE_ROUTES.map((route) => (
              <option key={route.id} value={route.id} className="bg-[#121319] text-[#f3efe6]">
                {route.name} ({route.stopIndices.length} stops)
              </option>
            ))}
          </select>
          <m.button
            type="button"
            whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
            onClick={() => {
              ambientAudio.playUi('confirm');
              onStartFlythrough(activeRoute.id);
            }}
            className="h-7 px-3 rounded-full bg-[#e8b04a] text-[#1a1405] text-[11.5px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
          >
            <Play size={11} weight="fill" />
            Fly Route
          </m.button>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[10px] uppercase tracking-[0.12em] text-[#e8b04a] truncate">
                {activeRoute.name}
              </div>
              <div className="text-[12.5px] font-medium text-[#f3efe6] truncate">{stopName}</div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <m.button
                type="button"
                whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
                onClick={() => {
                  ambientAudio.playUi('toggle');
                  onTogglePlay();
                }}
                aria-label={flythroughState.playing ? 'Pause flythrough' : 'Resume flythrough'}
                className="w-7 h-7 rounded-full grid place-items-center bg-[#e8b04a]/18 border border-[#e8b04a]/60 text-[#e8b04a] cursor-pointer"
              >
                {flythroughState.playing ? (
                  <Pause size={12} weight="fill" />
                ) : (
                  <Play size={12} weight="fill" />
                )}
              </m.button>
              <m.button
                type="button"
                whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
                onClick={() => {
                  ambientAudio.playUi('close');
                  onStop();
                }}
                aria-label="Stop flythrough"
                className="w-7 h-7 rounded-full grid place-items-center bg-white/[0.06] border border-white/12 text-[#d6d1c6] hover:text-[#ff7a8a] cursor-pointer"
              >
                <Stop size={12} weight="fill" />
              </m.button>
            </div>
          </div>

          <svg
            viewBox={`0 0 ${SPARK_W} ${SPARK_H}`}
            className="w-full h-8 block rounded-md bg-white/[0.03]"
            aria-hidden="true"
          >
            {sparkline.area && <path d={sparkline.area} fill="rgba(232, 176, 74, 0.14)" />}
            {sparkline.line && (
              <path
                d={sparkline.line}
                fill="none"
                stroke={activeRoute.color}
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
            <line
              x1={sparkline.cursorX}
              y1={0}
              x2={sparkline.cursorX}
              y2={SPARK_H}
              stroke="rgba(243, 239, 230, 0.35)"
              strokeWidth="1"
              strokeDasharray="2 2"
            />
            <circle
              cx={sparkline.cursorX}
              cy={sparkline.cursorY}
              r={3}
              fill="#f3efe6"
              stroke={activeRoute.color}
              strokeWidth="1.5"
            />
          </svg>

          <div className="flex items-center gap-2">
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={flythroughState.progress01}
              onChange={(e) => onSeek(Number(e.target.value))}
              aria-label="Route flythrough progress"
              className="flex-1 h-1 accent-[#e8b04a] cursor-pointer"
            />
            <span className="font-mono tabular-nums text-[10px] text-[#a9a69e] shrink-0">
              {flythroughState.distanceKm}/{flythroughState.totalKm} km ·{' '}
              {flythroughState.elevationM} m
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
