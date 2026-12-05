import { CloudFog, Lightning, Meteor, Moon, Snowflake, Sparkle, Sun } from '@phosphor-icons/react';
import { AnimatePresence, m } from 'motion/react';
import { SPRING } from '../../lib/motion';
import type {
  SkyEvent,
  SkyEventKind,
  WeatherMoment,
  WeatherMomentKind,
} from '../../types/citylit';

const SKY_EVENT_ICON: Record<SkyEventKind, typeof Sun> = {
  'meteor-shower': Meteor,
  'solar-eclipse': Sun,
  'lunar-eclipse': Moon,
  comet: Sparkle,
};

const WEATHER_MOMENT_ICON: Record<WeatherMomentKind, typeof Sun> = {
  'highveld-lightning': Lightning,
  'drakensberg-snow': Snowflake,
  'cape-point-mist': CloudFog,
};

export function WeatherSkyEventCard({
  skyEvent,
  reducedMotion,
}: {
  skyEvent: SkyEvent | null;
  reducedMotion?: boolean;
}) {
  return (
    <AnimatePresence mode="wait" initial={false}>
      {skyEvent ? (
        <m.div
          key={skyEvent.id}
          initial={reducedMotion ? false : { opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
          transition={reducedMotion ? { duration: 0 } : SPRING.snappy}
          className="px-2.5 py-2 rounded-lg border border-[#e8b04a]/35 bg-[#e8b04a]/10"
        >
          <div className="flex items-center gap-2">
            {(() => {
              const Icon = SKY_EVENT_ICON[skyEvent.kind];
              return <Icon size={16} weight="fill" className="text-[#e8b04a] shrink-0" />;
            })()}
            <div className="min-w-0">
              <div className="text-[12px] font-semibold text-[#f3efe6] truncate">
                {skyEvent.title}
              </div>
              <div className="text-[10px] font-mono text-[#e8b04a]">
                {skyEvent.when} · {skyEvent.cadence} · {Math.round(skyEvent.intensity * 100)}%
              </div>
            </div>
          </div>
          <p className="mt-1 text-[10.5px] leading-snug text-[#d6d1c6]">{skyEvent.detail}</p>
        </m.div>
      ) : (
        <m.div
          key="quiet-sky"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="text-[10.5px] text-[#7f7d77]"
        >
          No rare sky event on this date.
        </m.div>
      )}
    </AnimatePresence>
  );
}

export function WeatherMomentCard({ weatherMoment }: { weatherMoment: WeatherMoment | null }) {
  if (!weatherMoment) return null;
  const Icon = WEATHER_MOMENT_ICON[weatherMoment.kind];
  return (
    <div
      role="status"
      className="flex items-start gap-2 px-2.5 py-2 rounded-lg border border-sky-400/30 bg-sky-400/10"
    >
      <Icon size={15} weight="fill" className="text-sky-200 shrink-0 mt-px" />
      <span className="text-[10.5px] leading-snug text-sky-100">
        <span className="font-semibold">{weatherMoment.label}:</span> {weatherMoment.detail}
      </span>
    </div>
  );
}

export function WeatherUpcoming({ upcomingSkyEvents }: { upcomingSkyEvents: SkyEvent[] }) {
  if (upcomingSkyEvents.length === 0) return null;
  return (
    <div className="space-y-1">
      <div className="text-[10px] uppercase tracking-wider text-[#7f7d77]">Next in the sky</div>
      {upcomingSkyEvents.map((event) => {
        const Icon = SKY_EVENT_ICON[event.kind];
        return (
          <div
            key={event.id}
            className="flex items-center justify-between gap-2 px-2 py-1 rounded-lg bg-white/[0.03]"
          >
            <span className="inline-flex items-center gap-1.5 min-w-0 text-[10.5px] text-[#d6d1c6]">
              <Icon size={12} className="shrink-0 text-[#a9a69e]" />
              <span className="truncate">{event.title}</span>
            </span>
            <span className="shrink-0 font-mono text-[10px] text-[#e8b04a]">{event.when}</span>
          </div>
        );
      })}
    </div>
  );
}
