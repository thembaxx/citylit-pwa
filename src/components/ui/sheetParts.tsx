import { X } from '@phosphor-icons/react';
import { useEffect, useRef, type ReactNode, type RefObject } from 'react';
import { m, type PanInfo, type useDragControls } from 'motion/react';
import { ambientAudio } from '../../audio/ambientAudio';
import {
  EASE_SMOOTH_OUT,
  PRESS_SCALE,
  SPRING,
  springFromResponse,
  shouldDismiss,
} from '../../lib/motion';
import { clearSafeArea, setSafeArea } from '../../lib/uiSafeArea';

const SHEET_OPEN_SPRING = SPRING.card;
const SHEET_CLOSE_SPRING = springFromResponse(0.3, 0.96);

/** Publishes the sheet footprint and runs the open/close audio + focus cycle. */
export function useSheetLifecycle(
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

export function SheetScrim({
  reducedMotion,
  onClose,
}: {
  reducedMotion: boolean;
  onClose: () => void;
}) {
  return (
    <m.div
      aria-hidden="true"
      className="absolute inset-0 bg-black/72"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: reducedMotion ? 0 : 0.2 }}
      onClick={onClose}
    />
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

function sheetMotionProps(
  instant: boolean,
  reducedMotion: boolean,
  from: { x: string } | { y: string },
  to: { x: number; y: number }
) {
  if (instant) {
    return {
      initial: { opacity: 0 },
      animate: { opacity: 1 },
      exit: { opacity: 0 },
      transition: { duration: 0 },
    };
  }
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
    animate: { ...to, transition: SHEET_OPEN_SPRING },
    exit: { ...from, transition: SHEET_CLOSE_SPRING },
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
    dragElastic: horizontal
      ? { left: 0.08, right: 0.6 }
      : { top: onExpand ? 0.58 : 0.08, bottom: 0.6 },
    dragMomentum: false,
    dragTransition: { bounceStiffness: 620, bounceDamping: 38 },
    onDragEnd: end,
    onPointerDown: horizontal
      ? (e: React.PointerEvent) => {
          if (e.pointerType !== 'mouse') controls.start(e);
        }
      : undefined,
    style: horizontal ? { touchAction: 'pan-y' as const } : undefined,
  };
}

export interface SheetPanelProps {
  label: string;
  horizontal: boolean;
  axis: 'x' | 'y';
  from: { x: string } | { y: string };
  to: { x: number; y: number };
  controls: ReturnType<typeof useDragControls>;
  panelRef: RefObject<HTMLDivElement | null>;
  instant?: boolean;
  reducedMotion?: boolean;
  showClose?: boolean;
  bottomHeightClass?: string;
  className?: string;
  panelClassName?: string;
  onClose: () => void;
  onExpand?: () => void;
  onCollapse?: () => void;
  children: ReactNode;
}

export function SheetPanel({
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
      {...sheetMotionProps(instant, reducedMotion, from, to)}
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
