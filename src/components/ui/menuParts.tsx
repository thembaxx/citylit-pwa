import { Check, type Icon } from '@phosphor-icons/react';
import type { KeyboardEvent, RefObject } from 'react';
import { m } from 'motion/react';
import { DURATION, EASE_SMOOTH_OUT, PRESS_SCALE, Z } from '../../lib/motion';

export interface MenuItem {
  icon: Icon;
  label: string;
  /** Emoji shown instead of the Phosphor icon when a more literal glyph helps. */
  emoji?: string;
  /** Optional secondary line, used by the camera-view tray to explain each mode. */
  description?: string;
  onSelect: () => void;
  disabled?: boolean;
  danger?: boolean;
  /** Draws a check mark; used for mutually-exclusive choices such as camera views. */
  selected?: boolean;
}

export interface DropdownTokens {
  open: number;
  close: number;
  preScale: number;
  closingScale: number;
  ease: [number, number, number, number];
}

export function readDropdownTokens(): DropdownTokens {
  const fallback: DropdownTokens = {
    open: 0.25,
    close: 0.15,
    preScale: 0.97,
    closingScale: 0.99,
    ease: [EASE_SMOOTH_OUT[0], EASE_SMOOTH_OUT[1], EASE_SMOOTH_OUT[2], EASE_SMOOTH_OUT[3]],
  };
  if (typeof window === 'undefined') return fallback;
  const cs = getComputedStyle(document.documentElement);
  const number = (name: string, base: number) => {
    const raw = cs.getPropertyValue(name).trim();
    const value = Number.parseFloat(raw);
    return Number.isFinite(value) ? value : base;
  };
  const rawEase = cs.getPropertyValue('--dropdown-ease').trim();
  const parts = rawEase.match(/-?\d*\.?\d+/g)?.map(Number);
  const ease: [number, number, number, number] =
    parts && parts.length === 4
      ? [parts[0], parts[1], parts[2], parts[3]]
      : [EASE_SMOOTH_OUT[0], EASE_SMOOTH_OUT[1], EASE_SMOOTH_OUT[2], EASE_SMOOTH_OUT[3]];
  return {
    open: number('--dropdown-open-dur', 250) / 1000,
    close: number('--dropdown-close-dur', 150) / 1000,
    preScale: number('--dropdown-pre-scale', 0.97),
    closingScale: number('--dropdown-closing-scale', 0.99),
    ease,
  };
}

function MenuItemRow({
  item,
  active,
  reducedMotion,
  onSelect,
  onHover,
}: {
  item: MenuItem;
  active: boolean;
  reducedMotion: boolean;
  onSelect: () => void;
  onHover: () => void;
}) {
  const IconComponent = item.icon;
  const tone = item.disabled
    ? 'cursor-not-allowed text-[#a9a69e]/45'
    : item.danger
      ? 'text-[#ff7a8a] hover:bg-[#ff7a8a]/12'
      : 'text-[#f3efe6] hover:bg-white/[0.07]';

  return (
    <m.button
      type="button"
      role="menuitem"
      disabled={item.disabled}
      aria-disabled={item.disabled}
      aria-current={item.selected ? 'true' : undefined}
      data-selected={item.selected ? 'true' : undefined}
      onClick={onSelect}
      onMouseEnter={onHover}
      whileTap={reducedMotion || item.disabled ? undefined : { scale: PRESS_SCALE }}
      className={`flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-[13px] transition-colors sm:min-h-9 cursor-pointer ${tone} ${
        active && !item.disabled ? 'bg-white/[0.05]' : ''
      }`}
    >
      {item.emoji ? (
        <span className="w-[17px] shrink-0 text-center text-[15px]" aria-hidden="true">
          {item.emoji}
        </span>
      ) : (
        <IconComponent
          size={17}
          className={item.danger ? 'text-[#ff7a8a]' : 'text-[#e8b04a]'}
          aria-hidden="true"
        />
      )}
      <span className="min-w-0 flex-1">
        <span className="block truncate">{item.label}</span>
        {item.description && (
          <span className="block truncate text-[11px] text-[#a9a69e]">{item.description}</span>
        )}
      </span>
      {item.selected && <Check size={15} weight="bold" className="shrink-0 text-[#7dffb0]" />}
    </m.button>
  );
}

export interface MenuPopoverProps {
  menuRef: RefObject<HTMLDivElement | null>;
  menuId: string;
  ariaLabel: string;
  isPhone: boolean;
  align: 'start' | 'end';
  anchorPos: { top: number; left: number; width: number } | null;
  className: string;
  reducedMotion: boolean;
  tokens: DropdownTokens;
  items: MenuItem[];
  activeIndex: number;
  onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void;
  onSelect: (item: MenuItem) => void;
  onHoverIndex: (index: number) => void;
}

export function MenuPopover({
  menuRef,
  menuId,
  ariaLabel,
  isPhone,
  align,
  anchorPos,
  className,
  reducedMotion,
  tokens,
  items,
  activeIndex,
  onKeyDown,
  onSelect,
  onHoverIndex,
}: MenuPopoverProps) {
  const style = isPhone
    ? { zIndex: Z.menu }
    : {
        zIndex: Z.menu,
        top: anchorPos?.top ?? 0,
        left: anchorPos?.left ?? 0,
        minWidth: anchorPos?.width,
        transformOrigin: align === 'end' ? 'top right' : 'top left',
      };

  const exit = reducedMotion
    ? { opacity: 0, transition: { duration: DURATION.quick } }
    : {
        opacity: 0,
        scale: tokens.closingScale,
        y: -2,
        transition: { duration: tokens.close, ease: tokens.ease },
      };

  return (
    <m.div
      ref={menuRef}
      role="menu"
      id={menuId}
      aria-label={ariaLabel}
      tabIndex={-1}
      onKeyDown={onKeyDown}
      style={style}
      className={`pointer-events-auto fixed overflow-y-auto overscroll-contain border border-white/15 bg-[#181a22] p-1.5 text-[#f3efe6] shadow-2xl outline-none no-scrollbar ${
        isPhone
          ? 'inset-x-2 bottom-[calc(8px+env(safe-area-inset-bottom,0px))] max-h-[70dvh] rounded-2xl'
          : 'max-w-[calc(100vw-16px)] rounded-xl'
      } ${className}`}
      initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: tokens.preScale, y: -4 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={exit}
      transition={
        reducedMotion
          ? { duration: 0.2, ease: EASE_SMOOTH_OUT }
          : { duration: tokens.open, ease: tokens.ease }
      }
    >
      {items.map((item, index) => (
        <MenuItemRow
          key={item.label}
          item={item}
          active={index === activeIndex}
          reducedMotion={reducedMotion}
          onSelect={() => onSelect(item)}
          onHover={() => !item.disabled && onHoverIndex(index)}
        />
      ))}
    </m.div>
  );
}
