import { Hourglass, SquaresFour } from '@phosphor-icons/react';
import { m } from 'motion/react';
import { PRESS_SCALE, SPRING } from '../lib/motion';

export type BrowseView = 'grid' | 'eras';

interface BrowseViewToggleProps {
  view: BrowseView;
  reducedMotion: boolean;
  onChange: (view: BrowseView) => void;
}

const VIEWS = [
  { id: 'grid', label: 'Grid', icon: SquaresFour, title: 'Show landmark grid' },
  { id: 'eras', label: 'Eras', icon: Hourglass, title: 'Browse landmarks by era' },
] as const;

/**
 * Compact two-way switch between the atlas grid and the chronological era
 * timeline. One shared motion pill slides between the options.
 */
export function BrowseViewToggle({ view, reducedMotion, onChange }: BrowseViewToggleProps) {
  return (
    <div
      role="group"
      aria-label="Browse view"
      className="inline-flex shrink-0 items-center rounded-full border border-white/12 bg-white/[0.03] p-0.5"
    >
      {VIEWS.map((option) => {
        const active = view === option.id;
        const Icon = option.icon;
        return (
          <m.button
            key={option.id}
            type="button"
            onClick={() => onChange(option.id)}
            whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
            transition={SPRING.snappy}
            aria-pressed={active}
            title={option.title}
            className={`relative inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-1 text-[11px] leading-none transition-colors focus-visible:outline-2 focus-visible:outline-[#e8b04a] ${
              active ? 'text-[#e8b04a]' : 'text-[#f3efe6]/80 hover:text-[#f3efe6]'
            }`}
          >
            {active &&
              (reducedMotion ? (
                <span
                  aria-hidden="true"
                  className="absolute inset-0 rounded-full border border-[#e8b04a]/40 bg-[#e8b04a]/15"
                />
              ) : (
                <m.span
                  layoutId="browse-view-pill"
                  transition={SPRING.snappy}
                  aria-hidden="true"
                  className="absolute inset-0 rounded-full border border-[#e8b04a]/40 bg-[#e8b04a]/15"
                />
              ))}
            <Icon size={11} weight="bold" className="relative z-10" aria-hidden="true" />
            <span className="relative z-10">{option.label}</span>
          </m.button>
        );
      })}
    </div>
  );
}
