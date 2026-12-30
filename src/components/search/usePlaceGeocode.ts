import { useEffect, useRef, useState } from 'react';
import { geocodePlace, parseCoordinateInput, type LatLon } from '../../services/osmService';

interface UsePlaceGeocodeOptions {
  open: boolean;
  query: string;
  exploring: boolean;
  onExploreCoordinates: (center: LatLon) => void;
}

export function usePlaceGeocode({
  open,
  query,
  exploring,
  onExploreCoordinates,
}: UsePlaceGeocodeOptions) {
  const [locating, setLocating] = useState(false);
  const [locationHint, setLocationHint] = useState('');
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!open) {
      abortRef.current?.abort();
      abortRef.current = null;
      return undefined;
    }
    return () => {
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, [open]);

  const exploreQuery = async () => {
    const text = query.trim();
    if (!text || exploring) return;
    abortRef.current?.abort();
    const coords = parseCoordinateInput(text);
    if (coords) {
      setLocating(false);
      setLocationHint('');
      onExploreCoordinates(coords);
      return;
    }
    const controller = new AbortController();
    abortRef.current = controller;
    setLocating(true);
    setLocationHint('');
    try {
      const found = await geocodePlace(text, controller.signal);
      if (controller.signal.aborted) return;
      if (found) onExploreCoordinates(found);
      else setLocationHint('No place found. Try “latitude, longitude”.');
    } catch {
      if (controller.signal.aborted) return;
      setLocationHint('Map search unavailable offline. Try coordinates.');
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setLocating(false);
      }
    }
  };

  return { locating, locationHint, setLocationHint, exploreQuery };
}
