import { X } from '@phosphor-icons/react';
import { useEffect, useRef, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, m, useDragControls, type PanInfo } from 'motion/react';
import { ambientAudio } from '../../audio/ambientAudio';
import { useFocusTrap } from '../../lib/focusTrap';
import { EASE_SMOOTH_OUT, PRESS_SCALE, SPRING, shouldDismiss, Z } from '../../lib/motion';
import { clearSafeArea, setSafeArea } from '../../lib/uiSafeArea';

/**
 * Draggable sheet, adapted from EasyUI's Sheet component.
 * Bottom sheets move only from the grab handle; horizontal sheets can be
 * swiped anywhere on touch. Both carry the release velocity into the spring.
 */
export type SheetSide = 'bottom' | 'right';

interface SheetProps {
  open: boolean;
  onClose: () => void;
  side?: SheetSide;
  reducedMotion?: boolean;
  instant?: boolean;
  className?: string;
  label: string;
  showClose?: boolean;
  /** Height utility for bottom sheets; defaults to h-[80%]. */
  bottomHeightClass?: string;
  /** Two-stage sheets: drag up past the threshold to expand. */
  onExpand?: () => void;
  /** Two-stage sheets: drag down past the threshold to collapse (before dismiss). */
  onCollapse?: () => void;
  /**
   * Publishes this sheet's footprint to the UI safe-area registry so the 3D
   * stage can frame the diorama in the remaining free space. Use a stable,
   * unique key per surface.
   */
  safeAreaKey?: string;
  /** Which edge this sheet covers. Bottom sheets occlude from the bottom. */
  safeAreaSide?: 'bottom' | 'right';
  /** Extra classes for the panel (e.g. a wider right drawer). */
  panelClassName?: string;
  children: ReactNode;
}

const SHEET_SPRING = SPRING.surface;

/** Publishes the sheet footprint and runs the open/close audio + focus cycle. */
function useSheetLifecycle(
  panelRef: RefObject<HTMLDivElement | null>,
  open: boolean,
  safeAreaKey?: string,
  safeAreaSide?: 'bottom' | 'right'
) {
  const returnTo = useRef<HTMLElement | null>(null);
  const wasOpen = useRef(false);

  useEffect(() => {
    if (!open || !safeAreaKey || !safeAreaSide) return undefined;
    const publish = () => {
      const el = panelRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (safeAreaSide === 'right') setSafeArea(safeAreaKey, { right: Math.round(rect.width) });
      else setSafeArea(safeAreaKey, { bottom: Math.round(rect.height) });
    };
    publish();
    const ro = new ResizeObserver(publish);
    if (panelRef.current) ro.observe(panelRef.current);
    return () => {
      ro.disconnect();
      clearSafeArea(safeAreaKey);
    };
  }, [open, safeAreaKey, safeAreaSide, panelRef]);

  useEffect(() => {
    if (open) ambientAudio.playUi('open');
    else if (wasOpen.current) ambientAudio.playUi('close');
    wasOpen.current = open;
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    returnTo.current = document.activeElement as HTMLElement | null;
    const focusId = window.setTimeout(() => panelRef.current?.focus({ preventScroll: true }), 60);
    return () => {
      window.clearTimeout(focusId);
      returnTo.current?.focus({ preventScroll: true });
    };
  }, [open, panelRef]);
}

interface DragEndContext {
  horizontal: boolean;
  axis: 'x' | 'y';
  onClose: () => void;
  onExpand?: () => void;
  onCollapse?: () => void;
}

function handleSheetDragEnd(_: unknown, info: PanInfo, ctx: DragEndContext) {
  const { horizontal, axis, onClose, onExpand, onCollapse } = ctx;
  if (!horizontal && onExpand && info.offset.y < -48) {
    onExpand();
    return;
  }
  if (!horizontal && onCollapse && info.offset.y > 48) {
    onCollapse();
    return;
  }
  if (shouldDismiss(info, horizontal ? 96 : 110, 520, axis)) onClose();
}

function sheetPanelClass(
  horizontal: boolean,
  bottomHeightClass: string,
  className: string,
  panelClassName: string
) {
  const shape = horizontal
    ? 'inset-y-0 right-0 w-full sm:max-w-[460px] border-l'
    : `inset-x-0 bottom-0 mx-auto w-full rounded-t-[28px] border-x border-t ${bottomHeightClass}`;
  return `pointer-events-auto absolute flex flex-col overflow-hidden bg-[#121319] text-[#f3efe6] border-white/15 shadow-2xl outline-none ${shape} ${className} ${panelClassName}`;
}

interface SheetScrimProps {
  reducedMotion: boolean;
  onClose: () => void;
}

function SheetScrim({ reducedMotion, onClose }: SheetScrimProps) {
  return (
    <m.div
      aria-hidden="true"
      className="absolute inset-0 bg-black/60 backdrop-blur-[2px]"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: reducedMotion ? 0 : 0.2 }}
      onClick={onClose}
    />
  );
}

interface SheetPanelProps extends Pick<
  SheetProps,
  | 'label'
  | 'bottomHeightClass'
  | 'className'
  | 'panelClassName'
  | 'instant'
  | 'reducedMotion'
  | 'showClose'
> {
  horizontal: boolean;
  axis: 'x' | 'y';
  from: { x: string } | { y: string };
  to: { x: number; y: number };
  controls: ReturnType<typeof useDragControls>;
  panelRef: RefObject<HTMLDivElement | null>;
  onClose: () => void;
  onExpand?: () => void;
  onCollapse?: () => void;
  children: ReactNode;
}

function sheetMotionProps(
  horizontal: boolean,
  instant: boolean,
  reducedMotion: boolean,
  from: { x: string } | { y: string },
  to: { x: number; y: number }
) {
  if (instant)
    return {
      initial: { opacity: 0 },
      animate: { opacity: 1 },
      exit: { opacity: 0 },
      transition: { duration: 0 },
    };
  if (reducedMotion) {
    return {
      initial: { opacity: 0 },
      animate: { opacity: 1 },
      exit: { opacity: 0 },
      transition: { duration: 0.2, ease: EASE_SMOOTH_OUT },
    };
  }
  return {
    initial: from,
    animate: to,
    exit: from,
    transition: horizontal ? SHEET_SPRING : SHEET_SPRING,
  };
}

function sheetDragProps(
  horizontal: boolean,
  axis: 'x' | 'y',
  controls: ReturnType<typeof useDragControls>,
  onExpand: (() => void) | undefined,
  end: (event: unknown, info: PanInfo) => void
) {
  return {
    drag: axis,
    dragControls: controls,
    dragListener: false,
    dragConstraints: { top: 0, left: 0, right: 0, bottom: 0 },
    dragElastic: horizontal ? { left: 0, right: 0.55 } : { top: onExpand ? 0.55 : 0, bottom: 0.55 },
    dragMomentum: false,
    dragTransition: { bounceStiffness: 700, bounceDamping: 45 },
    onDragEnd: end,
    onPointerDown: horizontal
      ? (e: React.PointerEvent) => {
          if (e.pointerType !== 'mouse') controls.start(e);
        }
      : undefined,
    style: horizontal ? { touchAction: 'pan-y' as const } : undefined,
  };
}

function SheetPanel({
  label,
  horizontal,
  axis,
  from,
  to,
  controls,
  panelRef,
  instant = false,
  reducedMotion = false,
  showClose,
  bottomHeightClass = 'h-[80%]',
  className = '',
  panelClassName = '',
  onClose,
  onExpand,
  onCollapse,
  children,
}: SheetPanelProps) {
  return (
    <m.div
      ref={panelRef}
      role="dialog"
      aria-modal="true"
      aria-label={label}
      tabIndex={-1}
      className={sheetPanelClass(horizontal, bottomHeightClass, className, panelClassName)}
      {...sheetMotionProps(horizontal, instant, reducedMotion, from, to)}
      {...sheetDragProps(horizontal, axis, controls, onExpand, (_, info) =>
        handleSheetDragEnd(_, info, { horizontal, axis, onClose, onExpand, onCollapse })
      )}
    >
      {!horizontal && <SheetHandle controls={controls} />}
      {showClose && (
        <m.button
          type="button"
          onClick={onClose}
          aria-label="Close"
          whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
          className="absolute right-3.5 top-3.5 z-10 grid size-9 place-items-center rounded-full bg-white/[0.06] border border-white/15 text-[#f3efe6] hover:border-[#e8b04a] hover:text-[#e8b04a] transition-colors cursor-pointer"
        >
          <X size={17} />
        </m.button>
      )}
      {children}
    </m.div>
  );
}

export function Sheet({
  open,
  onClose,
  side = 'bottom',
  reducedMotion = false,
  instant = false,
  className = '',
  label,
  showClose = false,
  bottomHeightClass = 'h-[80%]',
  onExpand,
  onCollapse,
  safeAreaKey,
  safeAreaSide,
  panelClassName = '',
  children,
}: SheetProps) {
  const controls = useDragControls();
  const panelRef = useRef<HTMLDivElement>(null);
  useFocusTrap(panelRef, open);
  useSheetLifecycle(panelRef, open, safeAreaKey, safeAreaSide);

  const horizontal = side === 'right';
  const from = horizontal ? { x: '100%' } : { y: '100%' };
  const to = { x: 0, y: 0 };
  const axis: 'x' | 'y' = horizontal ? 'x' : 'y';

  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0" style={{ zIndex: Z.sheet }}>
          <SheetScrim reducedMotion={reducedMotion} onClose={onClose} />
          {/* Keyboard inset wrapper: a bottom sheet with an auto-focused input
              is lifted by the visual-viewport delta so the caret stays visible.
              --cl-kbd-inset is maintained by App.tsx (0 when no keyboard). */}
          <div
            className="pointer-events-none absolute inset-0"
            style={{ transform: 'translateY(calc(-1 * var(--cl-kbd-inset, 0px)))' }}
          >
            <SheetPanel
              label={label}
              horizontal={horizontal}
              axis={axis}
              from={from}
              to={to}
              controls={controls}
              panelRef={panelRef}
              instant={instant}
              reducedMotion={reducedMotion}
              showClose={showClose}
              bottomHeightClass={bottomHeightClass}
              className={className}
              panelClassName={panelClassName}
              onClose={onClose}
              onExpand={onExpand}
              onCollapse={onCollapse}
            >
              {children}
            </SheetPanel>
          </div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
}

/** Full-width drag target for a bottom sheet, with a generous hit area. */
export function SheetHandle({ controls }: { controls: ReturnType<typeof useDragControls> }) {
  return (
    <div
      onPointerDown={(e) => controls.start(e)}
      className="flex h-7 shrink-0 cursor-grab touch-none items-center justify-center active:cursor-grabbing"
      aria-hidden="true"
    >
      <span className="h-1 w-10 rounded-full bg-white/25" />
    </div>
  );
}
