import { useCallback, useMemo, type Dispatch, type RefObject, type SetStateAction } from 'react';
import { ambientAudio } from '../audio/ambientAudio';
import type { MyCitylitTab } from '../components/MyCitylitSheet';
import type { CitylitEngine } from '../three/CitylitEngine';
import type { CameraPreset, CitylitSettings, NoteCategory } from '../types/citylit';

interface ChromeCallbacksDeps {
  displayIndex: number;
  engineRef: RefObject<CitylitEngine | null>;
  setSettings: Dispatch<SetStateAction<CitylitSettings>>;
  setTodOpen: Dispatch<SetStateAction<boolean>>;
  setInstantOpen: Dispatch<SetStateAction<boolean>>;
  setSearchOpen: Dispatch<SetStateAction<boolean>>;
  setMyCitylitTab: Dispatch<SetStateAction<MyCitylitTab>>;
  setMyCitylitOpen: Dispatch<SetStateAction<boolean>>;
  setCompact: Dispatch<SetStateAction<boolean>>;
  setShowDirection: Dispatch<SetStateAction<boolean>>;
  setCutawayActive: Dispatch<SetStateAction<boolean>>;
  setPinDropMode: Dispatch<SetStateAction<boolean>>;
  setPendingDropPos: Dispatch<SetStateAction<[number, number, number] | null>>;
  setInfoOpen: Dispatch<SetStateAction<boolean>>;
  setGalleryOpen: Dispatch<SetStateAction<boolean>>;
  showToast: (msg: string) => void;
  selectLandmark: (idx: number) => void;
  toggleFavorite: (idx: number) => void;
  handleStepPin: (dir: 1 | -1, targetIndex: number) => void;
  stepRouteStop: (dir: 1 | -1, fromIndex: number) => void;
  handleSelectRoute: (routeId: string | null) => void;
  handleAddNote: (
    text: string,
    category: NoteCategory,
    position?: readonly [number, number, number],
    targetIndex?: number
  ) => void;
  handleUpdateNote: (noteId: string, text: string, targetIndex: number) => void;
  handleDeleteNote: (noteId: string, targetIndex: number) => void;
  handleFocusNote: (noteId: string, targetIndex: number) => void;
  handleOpenPostcard: (targetIndex: number) => void;
  shareCurrentLandmark: (targetIndex: number) => void;
}

export function useChromeCallbacks(deps: ChromeCallbacksDeps) {
  const {
    displayIndex,
    engineRef,
    setSettings,
    setTodOpen,
    setInstantOpen,
    setSearchOpen,
    setMyCitylitTab,
    setMyCitylitOpen,
    setCompact,
    setShowDirection,
    setCutawayActive,
    setPinDropMode,
    setPendingDropPos,
    setInfoOpen,
    setGalleryOpen,
    showToast,
    selectLandmark,
    toggleFavorite,
    handleStepPin,
    stepRouteStop,
    handleSelectRoute,
    handleAddNote,
    handleUpdateNote,
    handleDeleteNote,
    handleFocusNote,
    handleOpenPostcard,
    shareCurrentLandmark,
  } = deps;

  const onToggleScale = useCallback(() => {
    ambientAudio.playUi('toggle');
    setSettings((prev) => ({ ...prev, scaleMode: !prev.scaleMode }));
  }, [setSettings]);

  const onToggleTod = useCallback(() => {
    setTodOpen((v) => {
      ambientAudio.playUi(v ? 'close' : 'open');
      return !v;
    });
  }, [setTodOpen]);

  const onOpenSearch = useCallback(() => {
    setInstantOpen(false);
    setSearchOpen(true);
  }, [setInstantOpen, setSearchOpen]);

  const onOpenMyCitylit = useCallback(() => {
    setMyCitylitTab('plan');
    setMyCitylitOpen(true);
  }, [setMyCitylitTab, setMyCitylitOpen]);

  const onToggleCompact = useCallback(() => {
    ambientAudio.playUi('toggle');
    setCompact((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('cl-compact', next ? '1' : '0');
      } catch {
        // Ignore storage failures.
      }
      return next;
    });
  }, [setCompact]);

  const onPrev = useCallback(
    () => selectLandmark(displayIndex - 1),
    [selectLandmark, displayIndex]
  );
  const onNext = useCallback(
    () => selectLandmark(displayIndex + 1),
    [selectLandmark, displayIndex]
  );
  const onToggleFavorite = useCallback(
    () => toggleFavorite(displayIndex),
    [toggleFavorite, displayIndex]
  );
  const onToggleDirection = useCallback(() => {
    ambientAudio.playUi('toggle');
    setShowDirection((v) => !v);
  }, [setShowDirection]);

  const onToggleCutaway = useCallback(() => {
    ambientAudio.playUi('toggle');
    setCutawayActive((v) => !v);
  }, [setCutawayActive]);

  const onTogglePinDrop = useCallback(() => {
    setPinDropMode((prev) => {
      const next = !prev;
      engineRef.current?.setPinDropMode(next);
      ambientAudio.playUi('toggle');
      if (next) showToast('Tap anywhere on the 3D landmark to anchor pin');
      return next;
    });
  }, [engineRef, setPinDropMode, showToast]);

  const onClearPendingDrop = useCallback(() => setPendingDropPos(null), [setPendingDropPos]);

  const onApplyCameraPreset = useCallback(
    (preset: CameraPreset) => {
      ambientAudio.playUi('tap', { intensity: 0.7 });
      engineRef.current?.applyCameraPreset(preset);
    },
    [engineRef]
  );

  const onStepPin = useCallback(
    (dir: 1 | -1) => handleStepPin(dir, displayIndex),
    [handleStepPin, displayIndex]
  );
  const onNextRouteStop = useCallback(
    () => stepRouteStop(1, displayIndex),
    [stepRouteStop, displayIndex]
  );
  const onPreviousRouteStop = useCallback(
    () => stepRouteStop(-1, displayIndex),
    [stepRouteStop, displayIndex]
  );
  const onClearRoute = useCallback(() => handleSelectRoute(null), [handleSelectRoute]);

  const onAddNote = useCallback(
    (text: string, category: NoteCategory, position?: readonly [number, number, number]) =>
      handleAddNote(text, category, position, displayIndex),
    [handleAddNote, displayIndex]
  );
  const onUpdateNote = useCallback(
    (noteId: string, text: string) => handleUpdateNote(noteId, text, displayIndex),
    [handleUpdateNote, displayIndex]
  );
  const onDeleteNote = useCallback(
    (noteId: string) => handleDeleteNote(noteId, displayIndex),
    [handleDeleteNote, displayIndex]
  );
  const onFocusNote = useCallback(
    (noteId: string) => handleFocusNote(noteId, displayIndex),
    [handleFocusNote, displayIndex]
  );
  const onOpenInfo = useCallback(() => setInfoOpen(true), [setInfoOpen]);
  const onOpenGallery = useCallback(() => setGalleryOpen(true), [setGalleryOpen]);
  const onOpenPostcard = useCallback(
    () => handleOpenPostcard(displayIndex),
    [handleOpenPostcard, displayIndex]
  );
  const onShare = useCallback(
    () => shareCurrentLandmark(displayIndex),
    [shareCurrentLandmark, displayIndex]
  );
  const onVibrate = useCallback(() => {
    ambientAudio.playUi('expand');
    ambientAudio.vibrate(18);
  }, []);
  const onDragParallax = useCallback(
    (dx: number) => engineRef.current?.setCardDragParallax(dx),
    [engineRef]
  );

  const topBarCallbacks = useMemo(
    () => ({ onToggleScale, onToggleTod, onOpenSearch, onOpenMyCitylit }),
    [onToggleScale, onToggleTod, onOpenSearch, onOpenMyCitylit]
  );

  const cardCallbacks = useMemo(
    () => ({
      onToggleCompact,
      onPrev,
      onNext,
      onToggleFavorite,
      onToggleDirection,
      onToggleCutaway,
      onTogglePinDrop,
      onClearPendingDrop,
      onApplyCameraPreset,
      onStepPin,
      onNextRouteStop,
      onPreviousRouteStop,
      onClearRoute,
      onAddNote,
      onUpdateNote,
      onDeleteNote,
      onFocusNote,
      onOpenInfo,
      onOpenGallery,
      onOpenPostcard,
      onShare,
      onVibrate,
      onDragParallax,
    }),
    [
      onToggleCompact,
      onPrev,
      onNext,
      onToggleFavorite,
      onToggleDirection,
      onToggleCutaway,
      onTogglePinDrop,
      onClearPendingDrop,
      onApplyCameraPreset,
      onStepPin,
      onNextRouteStop,
      onPreviousRouteStop,
      onClearRoute,
      onAddNote,
      onUpdateNote,
      onDeleteNote,
      onFocusNote,
      onOpenInfo,
      onOpenGallery,
      onOpenPostcard,
      onShare,
      onVibrate,
      onDragParallax,
    ]
  );

  return { topBarCallbacks, cardCallbacks };
}
