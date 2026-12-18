import { useCallback, type Dispatch, type RefObject, type SetStateAction } from 'react';
import type { LandmarkCollection } from '../lib/tripPlanning';
import type { RestoreBackupResult } from '../services/appStorage';
import type { CitylitEngine } from '../three/CitylitEngine';
import type {
  CitylitSettings,
  LandmarkNote,
  LandmarkPassportStatus,
  LandmarkVisitDetails,
  SavedCustomPlace,
} from '../types/citylit';

interface UseCitylitBackupDeps {
  displayIndex: number;
  engineRef: RefObject<CitylitEngine | null>;
  setVisited: Dispatch<SetStateAction<Set<number>>>;
  setFavorites: Dispatch<SetStateAction<Set<number>>>;
  setFoundEggs: Dispatch<SetStateAction<Set<string>>>;
  setNotesByLandmark: Dispatch<SetStateAction<Record<number, LandmarkNote[]>>>;
  setSavedPlaces: Dispatch<SetStateAction<SavedCustomPlace[]>>;
  setItinerary: Dispatch<SetStateAction<number[]>>;
  setCollections: Dispatch<SetStateAction<LandmarkCollection[]>>;
  setVisitedAt: Dispatch<SetStateAction<Record<number, number>>>;
  setVisitDetails: Dispatch<SetStateAction<Record<number, LandmarkVisitDetails>>>;
  setSightedWildlifeIds: Dispatch<SetStateAction<Set<string>>>;
  setPassportStatuses: Dispatch<SetStateAction<Record<number, LandmarkPassportStatus>>>;
  setSettings: Dispatch<SetStateAction<CitylitSettings>>;
  setZenMode: Dispatch<SetStateAction<boolean>>;
  showToast: (msg: string) => void;
}

export function useCitylitBackup(deps: UseCitylitBackupDeps) {
  const {
    displayIndex,
    engineRef,
    setVisited,
    setFavorites,
    setFoundEggs,
    setNotesByLandmark,
    setSavedPlaces,
    setItinerary,
    setCollections,
    setVisitedAt,
    setVisitDetails,
    setSightedWildlifeIds,
    setPassportStatuses,
    setSettings,
    setZenMode,
    showToast,
  } = deps;

  return useCallback(
    (result: RestoreBackupResult) => {
      const { payload, summary } = result;
      const nextEggs = new Set(payload.foundEggs);
      setVisited(new Set(payload.visited));
      setFavorites(new Set(payload.favorites));
      setFoundEggs(nextEggs);
      setNotesByLandmark(payload.notesByLandmark);
      setSavedPlaces(payload.savedPlaces);
      setItinerary(payload.itinerary);
      setCollections(payload.collections);
      setVisitedAt(payload.visitDates);
      setVisitDetails(payload.visitDetails);
      setSightedWildlifeIds(new Set(payload.wildlifeSightings));
      setPassportStatuses(payload.passportStatuses);
      setSettings(payload.settings);
      setZenMode(payload.zenMode);

      const engine = engineRef.current;
      if (engine) {
        engine.setFoundEggs(nextEggs);
        engine.setUserNotes(displayIndex, payload.notesByLandmark[displayIndex] ?? []);
        engine.places.refreshVisited(new Set(payload.visited));
      }
      showToast(
        `Restored ${summary.visitedCount} stamps & ${summary.notesCount} notes from backup`
      );
    },
    [
      displayIndex,
      engineRef,
      setVisited,
      setFavorites,
      setFoundEggs,
      setNotesByLandmark,
      setSavedPlaces,
      setItinerary,
      setCollections,
      setVisitedAt,
      setVisitDetails,
      setSightedWildlifeIds,
      setPassportStatuses,
      setSettings,
      setZenMode,
      showToast,
    ]
  );
}
