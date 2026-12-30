import { useCallback, useEffect, useRef, type RefObject } from 'react';
import { retryImport } from '../lib/retryImport';
import type { LatLon, OsmPlaceData } from '../services/osmService';
import type { CitylitEngine } from '../three/CitylitEngine';

interface UseCoordinateExplorerOptions {
  engineRef: RefObject<CitylitEngine | null>;
  onStart: () => void;
  onLoaded: (center: LatLon, data: OsmPlaceData, engine: CitylitEngine) => void;
  onExploringChange: (exploring: boolean) => void;
}

/** Abort-safe loader for coordinate-explorer switches; cancels stale OSM fetches immediately. */
export function useCoordinateExplorer(options: UseCoordinateExplorerOptions) {
  const { engineRef } = options;
  const abortRef = useRef<AbortController | null>(null);
  const optionsRef = useRef(options);
  useEffect(() => {
    optionsRef.current = options;
  });

  useEffect(() => () => abortRef.current?.abort(), []);

  return useCallback(
    async (center: LatLon) => {
      if (!engineRef.current) return;
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      optionsRef.current.onExploringChange(true);
      optionsRef.current.onStart();
      try {
        const { loadOsmPlace } = await retryImport(() => import('../services/osmService'));
        if (controller.signal.aborted || !engineRef.current) return;
        const data = await loadOsmPlace(center, 400, controller.signal);
        if (controller.signal.aborted || !engineRef.current) return;
        optionsRef.current.onLoaded(center, data, engineRef.current);
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
          optionsRef.current.onExploringChange(false);
        }
      }
    },
    [engineRef]
  );
}
