import { lazy, Suspense, useState, type ReactNode } from 'react';
import { retryImport } from '../lib/retryImport';

// Secondary overlays, sheets, and modals load on first open to keep initial boot lean.
export const PassportModal = lazy(() =>
  retryImport(() => import('./PassportModal')).then(({ PassportModal: component }) => ({
    default: component,
  }))
);
export const GalleryModal = lazy(() =>
  retryImport(() => import('./GalleryModal')).then(({ GalleryModal: component }) => ({
    default: component,
  }))
);
export const GlobeOverlay = lazy(() =>
  retryImport(() => import('./GlobeOverlay')).then(({ GlobeOverlay: component }) => ({
    default: component,
  }))
);
export const InfoDrawer = lazy(() =>
  retryImport(() => import('./InfoDrawer')).then(({ InfoDrawer: component }) => ({
    default: component,
  }))
);
export const PlacesOverlay = lazy(() =>
  retryImport(() => import('./PlacesOverlay')).then(({ PlacesOverlay: component }) => ({
    default: component,
  }))
);
export const PostcardModal = lazy(() =>
  retryImport(() => import('./PostcardModal')).then(({ PostcardModal: component }) => ({
    default: component,
  }))
);
export const ScaleRulerModal = lazy(() =>
  retryImport(() => import('./ScaleRulerModal')).then(({ ScaleRulerModal: component }) => ({
    default: component,
  }))
);
export const SearchSheet = lazy(() =>
  retryImport(() => import('./SearchSheet')).then(({ SearchSheet: component }) => ({
    default: component,
  }))
);
export const SettingsModal = lazy(() =>
  retryImport(() => import('./SettingsModal')).then(({ SettingsModal: component }) => ({
    default: component,
  }))
);
export const MyCitylitSheet = lazy(() =>
  retryImport(() => import('./MyCitylitSheet')).then(({ MyCitylitSheet: component }) => ({
    default: component,
  }))
);

/**
 * Mounts lazy children on first open and keeps them mounted afterward so
 * AnimatePresence exit transitions complete smoothly without refetching.
 */
export function LazyMount({ open, children }: { open: boolean; children: ReactNode }) {
  const [loaded, setLoaded] = useState(open);
  if (open && !loaded) setLoaded(true);
  if (!open && !loaded) return null;
  return <Suspense fallback={null}>{children}</Suspense>;
}
