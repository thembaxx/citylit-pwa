import { lazy, Suspense } from 'react';

// Recharts is the heaviest dependency in the bundle, so its primitives are
// loaded on demand rather than at module evaluation time.
const Bar = lazy(() => import('recharts').then((mod) => ({ default: mod.Bar })));
const BarChart = lazy(() => import('recharts').then((mod) => ({ default: mod.BarChart })));
const CartesianGrid = lazy(() =>
  import('recharts').then((mod) => ({ default: mod.CartesianGrid }))
);
const ResponsiveContainer = lazy(() =>
  import('recharts').then((mod) => ({ default: mod.ResponsiveContainer }))
);
const Tooltip = lazy(() => import('recharts').then((mod) => ({ default: mod.Tooltip })));
const XAxis = lazy(() => import('recharts').then((mod) => ({ default: mod.XAxis })));
const YAxis = lazy(() => import('recharts').then((mod) => ({ default: mod.YAxis })));

export interface ProvinceStatRow {
  province: string;
  visited: number;
  remaining: number;
  total: number;
}

interface StatsTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: ProvinceStatRow }>;
}

function StatsTooltip({ active, payload }: StatsTooltipProps) {
  const row = payload?.[0]?.payload;
  if (!active || !row) return null;
  return (
    <div className="rounded-xl bg-[#181a24] border border-white/15 px-3 py-2 shadow-xl text-[12px]">
      <div className="font-medium text-[#f3efe6]">{row.province}</div>
      <div className="mt-1 flex items-center gap-3 font-mono tabular-nums text-[11px]">
        <span className="text-[#e8b04a]">{row.visited} visited</span>
        <span className="text-[#a9a69e]">{row.remaining} left</span>
      </div>
    </div>
  );
}

interface PassportStatsChartProps {
  data: ProvinceStatRow[];
  reducedMotion: boolean;
}

export default function PassportStatsChart({ data, reducedMotion }: PassportStatsChartProps) {
  return (
    <Suspense fallback={<div className="w-full h-full shimmer-bg rounded-xl" />}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          layout="vertical"
          margin={{ top: 4, right: 12, left: 0, bottom: 0 }}
          barSize={14}
        >
          <CartesianGrid stroke="rgba(255,255,255,0.07)" strokeDasharray="3 3" horizontal={false} />
          <XAxis
            type="number"
            allowDecimals={false}
            tick={{ fill: '#a9a69e', fontSize: 11 }}
            axisLine={{ stroke: 'rgba(255,255,255,0.12)' }}
            tickLine={false}
          />
          <YAxis
            type="category"
            dataKey="province"
            width={106}
            tick={{ fill: '#f3efe6', fontSize: 11 }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip cursor={{ fill: 'rgba(255,255,255,0.04)' }} content={<StatsTooltip />} />
          <Bar
            dataKey="visited"
            stackId="province"
            fill="#e8b04a"
            radius={[4, 0, 0, 4]}
            isAnimationActive={!reducedMotion}
          />
          <Bar
            dataKey="remaining"
            stackId="province"
            fill="rgba(255,255,255,0.12)"
            radius={[0, 4, 4, 0]}
            isAnimationActive={!reducedMotion}
          />
        </BarChart>
      </ResponsiveContainer>
    </Suspense>
  );
}
