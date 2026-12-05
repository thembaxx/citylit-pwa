import { useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, useDragControls } from 'motion/react';
import { useFocusTrap } from '../../lib/focusTrap';
import { Z } from '../../lib/motion';
import { SheetHandle, SheetPanel, SheetScrim, useSheetLifecycle } from './sheetParts';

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

export { SheetHandle };
