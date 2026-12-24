import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, m, useMotionValue } from 'motion/react';
import { ambientAudio } from '../audio/ambientAudio';
import { LANDMARKS } from '../data/landmarks';
import {
  airQualityInsight,
  CAMERA_PRESETS,
  cardContentVariants,
  cardItemVariants,
  nextBearingSummary,
  typicalHumidity,
  type SlideCustom,
} from '../lib/landmarkCardModel';
import { computeSwitchDirection, type SwitchDirection } from '../lib/landmarkCardMotion';
import { resolvePlaceEditorial } from '../lib/placeEditorial';
import { animate, DURATION, EASE_SMOOTH_OUT, project, SPRING } from '../lib/motion';
import { getCoastalTideState } from '../lib/tide';
import { useDrag } from '../lib/useDrag';
import type {
  CameraPreset,
  HeritageRoute,
  LandmarkNote,
  LandmarkPassportStatus,
  NoteCategory,
  WeatherDisplayState,
} from '../types/citylit';
import { LandmarkCardActionPills } from './LandmarkCardActionPills';
import { LandmarkCardFooterRow, LandmarkCardQuickIcons } from './LandmarkCardChrome';
import { LandmarkCardRadialMenu } from './LandmarkCardRadialMenu';
import { LandmarkCardCompact } from './LandmarkCardCompact';
import {
  CoastalTideBadge,
  CutawayDepthStrip,
  PassportStampStrip,
  StargazingControlAndSky,
} from './LandmarkCardFieldStrips';
import { LandmarkCardNotes } from './LandmarkCardNotes';
import {
  LandmarkCardCameraRow,
  LandmarkCardRouteBanner,
  LandmarkCardWeatherInsight,
} from './LandmarkCardPanels';
import { useLandmarkSwitchSpring } from './useLandmarkSwitchSpring';
import type { MenuItem } from './ui/Menu';

interface LandmarkCardProps {
  index: number;
  isFavorite: boolean;
  compact: boolean;
  onToggleCompact: () => void;
  directionActive: boolean;
  cutawayActive?: boolean;
  /** Local clipping is unavailable on WebGPU; hide the Inspect control there. */
  cutawaySupported?: boolean;
  pinDropMode?: boolean;
  pendingDropPos?: readonly [number, number, number] | null;
  activeRoute?: HeritageRoute | null;
  notes: readonly LandmarkNote[];
  activeNoteId?: string | null;
  visible: boolean;
  reducedMotion?: boolean;
  onPrev: () => void;
  onNext: () => void;
  onToggleFavorite: () => void;
  onToggleDirection: () => void;
  onToggleCutaway?: () => void;
  onTogglePinDrop?: () => void;
  onClearPendingDrop?: () => void;
  onApplyCameraPreset?: (preset: CameraPreset) => void;
  onStepPin?: (dir: 1 | -1) => void;
  onNextRouteStop?: () => void;
  onPreviousRouteStop?: () => void;
  onClearRoute?: () => void;
  onAddNote: (
    text: string,
    category: NoteCategory,
    position?: readonly [number, number, number]
  ) => void;
  onUpdateNote: (noteId: string, text: string) => void;
  onDeleteNote: (noteId: string) => void;
  onFocusNote: (noteId: string) => void;
  onOpenInfo: () => void;
  onOpenGallery: () => void;
  onOpenPostcard: () => void;
  onOpenGlobe: () => void;
  onShare: () => void;
  onVibrate: () => void;
  onDragParallax?: (dx: number) => void;
  /** Current weather for the landmark, used by the Weather Insight panel. */
  weather?: WeatherDisplayState;
  cutawayDepth?: number;
  onChangeCutawayDepth?: (ratio: number) => void;
  stargazingActive?: boolean;
  onToggleStargazing?: () => void;
  activeTimeHour?: number;
  month?: number;
  calendarYear?: number;
  calendarDay?: number;
  passportStatus?: LandmarkPassportStatus;
  onSetPassportStatus?: (status: LandmarkPassportStatus) => void;
}

export const LandmarkCard = memo(function LandmarkCard({
  index,
  isFavorite,
  compact,
  onToggleCompact,
  directionActive,
  cutawayActive = false,
  cutawaySupported = true,
  pinDropMode = false,
  pendingDropPos = null,
  activeRoute = null,
  notes,
  activeNoteId = null,
  visible,
  reducedMotion = false,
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
  onOpenGlobe,
  onShare,
  onVibrate,
  onDragParallax,
  weather,
  cutawayDepth = 0.54,
  onChangeCutawayDepth,
  stargazingActive = false,
  onToggleStargazing,
  activeTimeHour = 12,
  month = 6,
  calendarYear = 2026,
  calendarDay = 15,
  passportStatus = 'none',
  onSetPassportStatus,
}: LandmarkCardProps) {
  const editorial = useMemo(() => resolvePlaceEditorial(index), [index]);
  const [radialPos, setRadialPos] = useState<{ x: number; y: number } | null>(null);
  const [activePreset, setActivePreset] = useState<CameraPreset>('default');
  const [notesOpen, setNotesOpen] = useState(false);
  const [draftNote, setDraftNote] = useState('');
  const [noteCategory, setNoteCategory] = useState<NoteCategory>('memory');
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editingDraft, setEditingDraft] = useState('');
  const [weatherInsightOpen, setWeatherInsightOpen] = useState(false);
  const [exploreOpen, setExploreOpen] = useState(false);
  const showExploreControls =
    exploreOpen || notesOpen || weatherInsightOpen || cutawayActive || directionActive;
  const [{ current: trackedIndex, dir: direction }, setNavState] = useState<{
    current: number;
    dir: SwitchDirection;
  }>({
    current: index,
    dir: 1,
  });
  if (index !== trackedIndex) {
    const nextDir = computeSwitchDirection(trackedIndex, index, LANDMARKS.length);
    setNavState({ current: index, dir: nextDir });
    setActivePreset('default');
    setDraftNote('');
    setNoteCategory('memory');
    setEditingNoteId(null);
    setEditingDraft('');
  }
  const slideCustom: SlideCustom = { dir: direction, reduced: reducedMotion };
  const switchSpring = useLandmarkSwitchSpring(
    index,
    direction,
    reducedMotion,
    visible && !compact
  );
  const cardWrapRef = useRef<HTMLDivElement>(null);
  const cardShellRef = useRef<HTMLDivElement>(null);
  const cardTitleRef = useRef<HTMLDivElement>(null);
  const noteInputRef = useRef<HTMLTextAreaElement>(null);
  const holdTimer = useRef<number | null>(null);
  const dragX = useMotionValue(0);
  const dragOrigin = useRef(0);
  const [peeked, setPeeked] = useState(false);
  const peekedRef = useRef(false);
  const [cardHeightReady, setCardHeightReady] = useState(false);
  const cardMaxHeight = useMotionValue(0);
  const cardHeightStart = useRef(0);
  const dragAxis = useRef<'x' | 'y' | null>(null);
  const naturalHeight = useRef(0);
  const peekHeight = useRef(0);
  const measuredKey = useRef('');

  useEffect(() => {
    if (notesOpen) {
      const id = window.requestAnimationFrame(() => noteInputRef.current?.focus());
      return () => window.cancelAnimationFrame(id);
    }
    return undefined;
  }, [notesOpen]);

  // Publish the card height so fixed overlays can stack above it instead of guessing.
  useEffect(() => {
    if (!visible) return;
    const el = cardWrapRef.current;
    const root = document.documentElement;
    if (!el) {
      root.style.removeProperty('--cl-card-h');
      return;
    }
    let frame = 0;
    let lastHeight = -1;
    const sync = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const h = el.offsetHeight;
        if (h === lastHeight) return;
        lastHeight = h;
        root.style.setProperty('--cl-card-h', `${h}px`);
      });
    };
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => {
      ro.disconnect();
      cancelAnimationFrame(frame);
      root.style.removeProperty('--cl-card-h');
    };
  }, [visible]);

  const isNight = Boolean(weather?.night) || activeTimeHour < 6 || activeTimeHour >= 19;
  const cardContentKey = `${index}|${notes.length}|${notesOpen ? 1 : 0}|${
    weatherInsightOpen ? 1 : 0
  }|${cutawayActive ? 1 : 0}|${isNight ? 1 : 0}|${stargazingActive ? 1 : 0}`;

  useEffect(() => {
    if (!visible) return undefined;
    const measure = () => {
      const shell = cardShellRef.current;
      const title = cardTitleRef.current;
      if (!shell) return;
      const viewportMax = Math.max(160, window.innerHeight - 104);
      naturalHeight.current = Math.min(shell.scrollHeight, viewportMax);
      peekHeight.current = title
        ? Math.min(viewportMax, title.offsetHeight + 40)
        : naturalHeight.current;
      const target = peekedRef.current ? peekHeight.current : naturalHeight.current;
      if (cardMaxHeight.get() === 0) cardMaxHeight.set(target);
      else animate(cardMaxHeight, target, SPRING.surface);
      setCardHeightReady(true);
    };
    measure();
    const late = window.setTimeout(measure, 400);
    window.addEventListener('resize', measure);
    measuredKey.current = cardContentKey;
    return () => {
      window.clearTimeout(late);
      window.removeEventListener('resize', measure);
    };
  }, [visible, cardContentKey, cardMaxHeight]);

  const headerDrag = useDrag({
    onStart: () => {
      dragX.stop();
      dragOrigin.current = dragX.get();
      dragAxis.current = null;
      cardHeightStart.current = cardMaxHeight.get();
    },
    onMove: (delta) => {
      if (delta.x !== 0) {
        dragAxis.current = 'x';
        const nextX = dragOrigin.current + delta.x * 0.7;
        dragX.set(nextX);
        onDragParallax?.(nextX);
        return;
      }
      if (delta.y === 0) return;
      dragAxis.current = 'y';
      const min = peekHeight.current;
      const max = naturalHeight.current;
      if (!min || !max || compact) return;
      cardMaxHeight.set(Math.max(min, Math.min(max, cardHeightStart.current - delta.y)));
    },
    onEnd: (velocity) => {
      const landing = dragX.get() + project(velocity.x * 0.5);
      animate(dragX, 0, { ...SPRING.surface, velocity: velocity.x });
      onDragParallax?.(0);
      if (dragAxis.current === 'x') {
        if (landing < -64) onNext();
        else if (landing > 64) onPrev();
        return;
      }
      if (dragAxis.current !== 'y') return;
      const min = peekHeight.current;
      const max = naturalHeight.current;
      if (!min || !max || compact) {
        cardMaxHeight.set(max);
        return;
      }
      const current = cardMaxHeight.get();
      const mid = (min + max) / 2;
      const target = velocity.y > 0.3 ? min : velocity.y < -0.3 ? max : current > mid ? max : min;
      peekedRef.current = target === min;
      setPeeked(peekedRef.current);
      animate(cardMaxHeight, target, { ...SPRING.surface, velocity: velocity.y });
    },
  });

  if (!visible) return null;

  const lm = LANDMARKS[index];
  const weatherSummary = weather
    ? `[${weather.temp}°C ${weather.label}${lm.biome === 'coastal' ? ` · ${getCoastalTideState(activeTimeHour).phase}` : ''}]`
    : null;
  const insight = weather ? airQualityInsight(weather, lm.biome) : null;
  const humidityText = weather
    ? weather.live != null
      ? `${Math.round(weather.live.humidity)}%`
      : `${typicalHumidity(weather.condition)}%`
    : null;
  const nextLm = LANDMARKS[(index + 1) % LANDMARKS.length];
  const { cardinal, km } = nextBearingSummary(lm.coords, nextLm.coords);
  const progressPct = ((index + 1) / LANDMARKS.length) * 100;
  const totalInteractivePins = lm.dots.length + notes.length;
  const routeStopIdx = activeRoute ? activeRoute.stopIndices.indexOf(index) : -1;
  const routeNextIndex =
    activeRoute && activeRoute.stopIndices.length > 0
      ? activeRoute.stopIndices[(Math.max(routeStopIdx, -1) + 1) % activeRoute.stopIndices.length]
      : null;
  const routeNextLandmark = routeNextIndex === null ? null : LANDMARKS[routeNextIndex];
  const routeLegKm = routeNextLandmark
    ? nextBearingSummary(lm.coords, routeNextLandmark.coords).km
    : null;

  const clearHold = () => {
    if (holdTimer.current !== null) {
      window.clearTimeout(holdTimer.current);
      holdTimer.current = null;
    }
  };

  const openRadial = (x: number, y: number) => {
    onVibrate();
    setRadialPos({
      x: Math.min(window.innerWidth - 95, Math.max(95, x)),
      y: Math.min(window.innerHeight - 95, Math.max(95, y)),
    });
  };

  const submitDraftNote = () => {
    const clean = draftNote.trim();
    if (!clean) return;
    onAddNote(clean, noteCategory, pendingDropPos ?? undefined);
    setDraftNote('');
    onClearPendingDrop?.();
  };

  if (compact) {
    return (
      <LandmarkCardCompact
        landmark={lm}
        index={index}
        direction={direction}
        progressPct={progressPct}
        isFavorite={isFavorite}
        reducedMotion={reducedMotion}
        onOpenPostcard={onOpenPostcard}
        onOpenGallery={onOpenGallery}
        onToggleFavorite={onToggleFavorite}
        onOpenInfo={onOpenInfo}
        onPrev={onPrev}
        onNext={onNext}
        onToggleCompact={onToggleCompact}
      />
    );
  }

  const cameraMenuItems: MenuItem[] = CAMERA_PRESETS.map((preset) => ({
    icon: preset.icon,
    emoji: preset.emoji,
    label: preset.label,
    description: preset.description,
    selected: activePreset === preset.id,
    onSelect: () => {
      setActivePreset(preset.id);
      onApplyCameraPreset?.(preset.id);
    },
  }));

  const fadeTransition = reducedMotion
    ? { duration: 0 }
    : { duration: DURATION.quick, ease: EASE_SMOOTH_OUT };
  const fadeExit = { opacity: 0, transition: fadeTransition };

  return (
    <AnimatePresence initial={false}>
      <m.div
        key="card-full"
        ref={cardWrapRef}
        exit={fadeExit}
        className="fixed left-[var(--cl-stage-inset)] bottom-0 z-10 w-full max-w-[560px] landscape:max-w-[380px] md:max-w-[490px] md:landscape:max-w-[490px] lg:max-w-[560px] lg:landscape:max-w-[560px] pl-[calc(0.875rem+env(safe-area-inset-left,0px))] pr-[calc(0.875rem+env(safe-area-inset-right,0px))] pb-[calc(14px+env(safe-area-inset-bottom,0px))] pointer-events-none"
      >
        <m.div
          data-landmark-switch-stage={index}
          style={{ ...switchSpring, transformOrigin: '50% 100%' }}
          className="will-change-transform"
        >
          <m.div
            ref={cardShellRef}
            layoutId="landmark-card-shell"
            layout={!reducedMotion}
            initial={reducedMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={fadeExit}
            transition={
              reducedMotion ? fadeTransition : { layout: SPRING.morph, opacity: fadeTransition }
            }
            onContextMenu={(e) => {
              e.preventDefault();
              openRadial(e.clientX, e.clientY);
            }}
            className="relative bg-[#121319]/92 border border-white/15 squircle-card px-4 py-[18px] landscape:px-3.5 landscape:py-3.5 md:landscape:px-4 md:landscape:py-[18px] [@media(max-height:700px)]:px-3.5 [@media(max-height:700px)]:py-3.5 pointer-events-auto shadow-2xl max-h-[calc(100dvh-104px)] overflow-y-auto overscroll-contain no-scrollbar"
            data-peeked={peeked ? 'true' : undefined}
            style={cardHeightReady ? { maxHeight: cardMaxHeight } : undefined}
          >
            {activeRoute && (
              <LandmarkCardRouteBanner
                activeRoute={activeRoute}
                routeStopIdx={routeStopIdx}
                routeNextLandmarkName={routeNextLandmark?.k ?? null}
                routeLegKm={routeLegKm}
                reducedMotion={reducedMotion}
                onPreviousRouteStop={onPreviousRouteStop}
                onNextRouteStop={onNextRouteStop}
                onClearRoute={onClearRoute}
              />
            )}
            <div className="flex items-start justify-between gap-3">
              <AnimatePresence mode="wait" initial={false} custom={slideCustom}>
                <m.div
                  key={index}
                  custom={slideCustom}
                  variants={cardContentVariants}
                  initial="initial"
                  animate="animate"
                  exit="exit"
                >
                  <m.div
                    {...headerDrag}
                    ref={cardTitleRef}
                    style={{ x: dragX }}
                    variants={cardItemVariants}
                    initial="initial"
                    animate="animate"
                    exit="exit"
                    custom={slideCustom}
                    title="Drag sideways to switch landmarks · drag down to peek"
                    className="group min-w-0 flex-1 overflow-hidden cursor-grab touch-none active:cursor-grabbing"
                    onTouchStart={(e) => {
                      clearHold();
                      const t = e.touches[0];
                      holdTimer.current = window.setTimeout(
                        () => openRadial(t.clientX, t.clientY),
                        450
                      );
                    }}
                    onTouchEnd={clearHold}
                    onTouchMove={() => clearHold()}
                  >
                    <div className="mb-1 flex flex-wrap items-center gap-2">
                      <small className="block text-[#e8b04a] tracking-[0.12em] uppercase text-[11px] [@media(max-width:374px)]:text-[10px] [@media(max-width:374px)]:tracking-[0.08em]">
                        {lm.c}
                      </small>
                      <span
                        aria-hidden="true"
                        className="h-[3px] w-7 rounded-full bg-white/15 group-hover:bg-[#e8b04a]/55 transition-colors"
                      />
                      {onSetPassportStatus && (
                        <PassportStampStrip
                          status={passportStatus}
                          reducedMotion={reducedMotion}
                          onSetStatus={onSetPassportStatus}
                        />
                      )}
                    </div>
                    <m.h1
                      layoutId="landmark-title"
                      transition={reducedMotion ? { duration: 0 } : SPRING.morph}
                      className="mt-1 mb-2.5 font-serif-display italic text-[27px] landscape:text-[21px] landscape:mb-2 [@media(max-height:700px)]:text-[23px] [@media(max-height:700px)]:mb-2 leading-[1.15] text-[#f3efe6] pr-2"
                    >
                      {lm.k}
                    </m.h1>
                  </m.div>

                  <div className="overflow-hidden">
                    <m.p
                      custom={slideCustom}
                      variants={cardItemVariants}
                      initial="initial"
                      animate="animate"
                      exit="exit"
                      className="text-[13.5px] landscape:text-[12.5px] leading-relaxed text-[#a9a69e] m-0 landscape:line-clamp-2 [@media(max-height:700px)]:line-clamp-2"
                    >
                      {lm.f}
                    </m.p>
                  </div>

                  <LandmarkCardActionPills
                    landmarkName={lm.k}
                    nextLandmarkName={nextLm.k}
                    cardinal={cardinal}
                    km={km}
                    notesCount={notes.length}
                    notesOpen={notesOpen}
                    directionActive={directionActive}
                    cutawayActive={cutawayActive}
                    showCutaway={Boolean(onToggleCutaway && cutawaySupported)}
                    hasWeather={Boolean(weather)}
                    weatherInsightOpen={weatherInsightOpen}
                    reducedMotion={reducedMotion}
                    slideCustom={slideCustom}
                    onToggleDirection={onToggleDirection}
                    onToggleNotes={() =>
                      setNotesOpen((v) => {
                        ambientAudio.playUi(v ? 'collapse' : 'expand');
                        return !v;
                      })
                    }
                    onToggleCutaway={onToggleCutaway}
                    onToggleWeatherInsight={() =>
                      setWeatherInsightOpen((v) => {
                        ambientAudio.playUi(v ? 'collapse' : 'expand');
                        return !v;
                      })
                    }
                  />
                </m.div>
              </AnimatePresence>
              <LandmarkCardQuickIcons
                isFavorite={isFavorite}
                reducedMotion={reducedMotion}
                onOpenPostcard={onOpenPostcard}
                onOpenGallery={onOpenGallery}
                onToggleFavorite={onToggleFavorite}
              />
            </div>

            {cutawayActive && cutawaySupported && onChangeCutawayDepth && (
              <CutawayDepthStrip
                depthRatio={cutawayDepth}
                landmarkName={lm.k}
                reducedMotion={reducedMotion}
                onChangeDepth={onChangeCutawayDepth}
              />
            )}

            <CoastalTideBadge
              biome={lm.biome}
              activeTimeHour={activeTimeHour}
              calendarYear={calendarYear}
              month={month}
              calendarDay={calendarDay}
            />

            {onToggleStargazing && (
              <StargazingControlAndSky
                isNight={isNight}
                stargazingActive={stargazingActive}
                activeTimeHour={activeTimeHour}
                coords={lm.coords}
                month={month}
                reducedMotion={reducedMotion}
                onToggleStargazing={onToggleStargazing}
              />
            )}

            {showExploreControls && (
              <LandmarkCardCameraRow
                slideCustom={slideCustom}
                index={index}
                reducedMotion={reducedMotion}
                activePreset={activePreset}
                cameraMenuItems={cameraMenuItems}
                hasCameraMenu={onApplyCameraPreset !== undefined}
                onStepPin={onStepPin}
                totalInteractivePins={totalInteractivePins}
              />
            )}

            <AnimatePresence initial={false}>
              {notesOpen && (
                <LandmarkCardNotes
                  landmarkName={lm.k}
                  reducedMotion={reducedMotion}
                  noteCategory={noteCategory}
                  onNoteCategoryChange={setNoteCategory}
                  onTogglePinDrop={onTogglePinDrop}
                  pinDropMode={pinDropMode}
                  pendingDropPos={pendingDropPos}
                  onClearPendingDrop={onClearPendingDrop}
                  weatherSummary={weatherSummary}
                  draftNote={draftNote}
                  onDraftNoteChange={setDraftNote}
                  noteInputRef={noteInputRef}
                  onSubmitDraftNote={submitDraftNote}
                  onCloseNotes={() => setNotesOpen(false)}
                  notes={notes}
                  activeNoteId={activeNoteId}
                  editingNoteId={editingNoteId}
                  editingDraft={editingDraft}
                  onEditingDraftChange={setEditingDraft}
                  onBeginEdit={(note) => {
                    setEditingNoteId(note.id);
                    setEditingDraft(note.text);
                  }}
                  onSaveEdit={(noteId, cleanText) => {
                    onUpdateNote(noteId, cleanText);
                    setEditingNoteId(null);
                  }}
                  onCancelEdit={() => setEditingNoteId(null)}
                  onFocusNote={onFocusNote}
                  onDeleteNote={onDeleteNote}
                />
              )}
            </AnimatePresence>

            <AnimatePresence mode="wait" initial={false} custom={slideCustom}>
              <m.div
                key={index}
                custom={slideCustom}
                variants={cardContentVariants}
                initial="initial"
                animate="animate"
                exit="exit"
              >
                <LandmarkCardFooterRow
                  index={index}
                  totalCount={LANDMARKS.length}
                  progressPct={progressPct}
                  editorial={editorial}
                  slideCustom={slideCustom}
                  showExploreControls={showExploreControls}
                  reducedMotion={reducedMotion}
                  onOpenInfo={onOpenInfo}
                  onToggleExplore={() => {
                    ambientAudio.playUi(showExploreControls ? 'collapse' : 'expand');
                    setExploreOpen((v) => !v);
                  }}
                  onPrev={onPrev}
                  onNext={onNext}
                  onToggleCompact={onToggleCompact}
                />

                <AnimatePresence initial={false}>
                  {weather && weatherInsightOpen && insight && humidityText !== null && (
                    <LandmarkCardWeatherInsight
                      weather={weather}
                      insight={insight}
                      humidityText={humidityText}
                      reducedMotion={reducedMotion}
                    />
                  )}
                </AnimatePresence>
              </m.div>
            </AnimatePresence>
          </m.div>
        </m.div>
      </m.div>

      <LandmarkCardRadialMenu
        radialPos={radialPos}
        isFavorite={isFavorite}
        reducedMotion={reducedMotion}
        onClose={() => setRadialPos(null)}
        onToggleFavorite={onToggleFavorite}
        onOpenInfo={onOpenInfo}
        onOpenGallery={onOpenGallery}
        onOpenPostcard={onOpenPostcard}
        onOpenGlobe={onOpenGlobe}
        onShare={onShare}
      />
    </AnimatePresence>
  );
});
