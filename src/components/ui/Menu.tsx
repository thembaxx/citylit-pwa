import {
  cloneElement,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactElement,
} from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, m } from 'motion/react';
import { ambientAudio } from '../../audio/ambientAudio';
import { COMPACT_BREAKPOINT_PX, Z } from '../../lib/motion';
import { MenuPopover, readDropdownTokens, type MenuItem } from './menuParts';

export type { MenuItem };

type TriggerElement = ReactElement<Record<string, unknown>>;

export interface MenuProps {
  /** The button that opens the menu. onClick / aria-* / ref are merged in. */
  trigger: TriggerElement;
  items: MenuItem[];
  /** Accessible name for the menu surface itself. */
  ariaLabel?: string;
  align?: 'start' | 'end';
  reducedMotion?: boolean;
  className?: string;
}

/** Compact-shell matchMedia with live updates. Shared with the ruler. */
export function useIsPhone(query = `(max-width:${COMPACT_BREAKPOINT_PX}px)`): boolean {
  const [matches, setMatches] = useState(
    () => typeof window !== 'undefined' && window.matchMedia(query).matches
  );
  useEffect(() => {
    const mq = window.matchMedia(query);
    const onChange = () => setMatches(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [query]);
  return matches;
}

export function Menu({
  trigger,
  items,
  ariaLabel = 'Actions',
  align = 'end',
  reducedMotion = false,
  className = '',
}: MenuProps) {
  const isPhone = useIsPhone();
  const tokens = useMemo(() => readDropdownTokens(), []);
  const menuId = useId();
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [anchorPos, setAnchorPos] = useState<{ top: number; left: number; width: number } | null>(
    null
  );
  const anchorRef = useRef<HTMLElement | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const returnTo = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (open && !wasOpenRef.current) ambientAudio.playUi('open', { intensity: 0.72 });
    else if (!open && wasOpenRef.current) ambientAudio.playUi('close', { intensity: 0.72 });
    wasOpenRef.current = open;
  }, [open]);

  const enabledIndices = items.flatMap((item, i) => (item.disabled ? [] : [i]));
  const focusStateRef = useRef({ activeIndex, enabledIndices });
  useEffect(() => {
    focusStateRef.current = { activeIndex, enabledIndices };
  }, [activeIndex, enabledIndices]);

  const close = useCallback(() => setOpen(false), []);

  // Focus the first enabled item on open, return focus to the trigger on close.
  useEffect(() => {
    if (!open) return undefined;
    if (!anchorRef.current) {
      anchorRef.current = document.querySelector<HTMLElement>(
        `[data-menu-anchor="${menuId.replace(/"/g, '\\"')}"]`
      );
    }
    returnTo.current = document.activeElement as HTMLElement | null;
    const id = window.setTimeout(
      () => {
        const buttons = menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]');
        const { activeIndex: currentActive, enabledIndices: currentEnabled } =
          focusStateRef.current;
        const first = currentEnabled.includes(currentActive) ? currentActive : currentEnabled[0];
        if (first !== undefined) buttons?.[first]?.focus({ preventScroll: true });
        else menuRef.current?.focus({ preventScroll: true });
      },
      reducedMotion ? 0 : 40
    );
    return () => {
      window.clearTimeout(id);
      (returnTo.current ?? anchorRef.current)?.focus({ preventScroll: true });
    };
  }, [open, reducedMotion, menuId]);

  // Anchor the desktop popover to the trigger button.
  useEffect(() => {
    if (!open || isPhone) return undefined;
    const place = () => {
      const anchor =
        anchorRef.current ??
        document.querySelector<HTMLElement>(`[data-menu-anchor="${menuId.replace(/"/g, '\\"')}"]`);
      if (!anchor) return;
      const rect = anchor.getBoundingClientRect();
      const width = Math.max(210, Math.min(280, rect.width));
      const margin = 8;
      const rawLeft = align === 'end' ? rect.right - width : rect.left;
      const left = Math.max(margin, Math.min(rawLeft, window.innerWidth - width - margin));
      const maxTop = Math.max(margin, window.innerHeight - items.length * 46 - 32);
      setAnchorPos({ top: Math.min(rect.bottom + 6, maxTop), left, width });
    };
    place();
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [open, isPhone, align, items.length, menuId]);

  // Outside press / Escape (document level also covers the scrim).
  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (menuRef.current?.contains(target) || anchorRef.current?.contains(target)) return;
      close();
    };
    const onKeyCapture = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Tab' && event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      close();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyCapture, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyCapture, true);
    };
  }, [open, close]);

  const move = (delta: number) => {
    if (!enabledIndices.length) return;
    const position = enabledIndices.indexOf(activeIndex);
    const next =
      position === -1 ? 0 : (position + delta + enabledIndices.length) % enabledIndices.length;
    const index = enabledIndices[next];
    setActiveIndex(index);
    ambientAudio.playUi('subtle', { intensity: 0.55 });
    const buttons = menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]');
    buttons?.[index]?.focus({ preventScroll: true });
  };

  const onMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        move(1);
        break;
      case 'ArrowUp':
        event.preventDefault();
        move(-1);
        break;
      case 'Home':
        event.preventDefault();
        setActiveIndex(enabledIndices[0] ?? 0);
        break;
      case 'End':
        event.preventDefault();
        setActiveIndex(enabledIndices[enabledIndices.length - 1] ?? 0);
        break;
      case 'Tab':
        event.preventDefault();
        close();
        break;
      default:
        break;
    }
  };

  const select = (item: MenuItem) => {
    if (item.disabled) return;
    ambientAudio.playUi('tap', { intensity: 0.75 });
    close();
    item.onSelect();
  };

  const previousOnClick = trigger.props.onClick as
    | ((event: MouseEvent<HTMLElement>) => void)
    | undefined;
  const previousOnKeyDown = trigger.props.onKeyDown as
    | ((event: KeyboardEvent<HTMLElement>) => void)
    | undefined;

  const onTriggerClick = (event: MouseEvent<HTMLElement>) => {
    previousOnClick?.(event);
    if (event.defaultPrevented) return;
    setActiveIndex(enabledIndices[0] ?? 0);
    setOpen((value) => !value);
  };

  const onTriggerKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    previousOnKeyDown?.(event);
    if (event.defaultPrevented) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex(enabledIndices[0] ?? 0);
      setOpen(true);
    }
  };

  const triggerElement = cloneElement(trigger, {
    onClick: onTriggerClick,
    onKeyDown: onTriggerKeyDown,
    'aria-haspopup': 'menu',
    'aria-expanded': open,
    'aria-controls': open ? menuId : undefined,
    'data-menu-anchor': menuId,
  });

  return (
    <>
      {triggerElement}
      {createPortal(
        <AnimatePresence>
          {open && (
            <m.div
              key="menu-scrim"
              aria-hidden="true"
              style={{ zIndex: Z.menu - 1 }}
              className={`fixed inset-0 ${isPhone ? 'bg-black/45' : 'bg-transparent'}`}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: reducedMotion ? 0.2 : tokens.close, ease: tokens.ease }}
            />
          )}
          {open && (
            <MenuPopover
              key="menu-panel"
              menuRef={menuRef}
              menuId={menuId}
              ariaLabel={ariaLabel}
              isPhone={isPhone}
              align={align}
              anchorPos={open && !isPhone ? anchorPos : null}
              className={className}
              reducedMotion={reducedMotion}
              tokens={tokens}
              items={items}
              activeIndex={activeIndex}
              onKeyDown={onMenuKeyDown}
              onSelect={select}
              onHoverIndex={setActiveIndex}
            />
          )}
        </AnimatePresence>,
        document.body
      )}
    </>
  );
}
