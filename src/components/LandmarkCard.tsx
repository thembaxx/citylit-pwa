import {
  ArrowSquareOut,
  BookmarkSimple,
  Camera,
  CaretDown,
  CaretLeft,
  CaretRight,
  Gauge,
  GlobeHemisphereEast,
  Heart,
  Images,
  Info,
  NavigationArrow,
  NotePencil,
  ShareNetwork,
  Stack,
  Tag,
} from '@phosphor-icons/react';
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
  smallButtonClass,
  typicalHumidity,
  type SlideCustom,
} from '../lib/landmarkCardModel';
import { resolvePlaceEditorial } from '../lib/placeEditorial';
import { animate, DURATION, EASE_SMOOTH_OUT, PRESS_SCALE, project, SPRING } from '../lib/motion';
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
  const [{ current: trackedIndex, dir: direction }, setNavState] = useState({
    current: index,
    dir: 1,
  });
  if (index !== trackedIndex) {
    const count = LANDMARKS.length;
    let nextDir = index > trackedIndex ? 1 : -1;
    if (trackedIndex === count - 1 && index === 0) nextDir = 1;
    else if (trackedIndex === 0 && index === count - 1) nextDir = -1;
    setNavState({ current: index, dir: nextDir });
    setActivePreset('default');
    setDraftNote('');
    setNoteCategory('memory');
    setEditingNoteId(null);
    setEditingDraft('');
  }
  const slideCustom: SlideCustom = { dir: direction, reduced: reducedMotion };
  const cardWrapRef = useRef<HTMLDivElement>(null);
  const cardShellRef = useRef<HTMLDivElement>(null);
  const cardTitleRef = useRef<HTMLDivElement>(null);
  const noteInputRef = useRef<HTMLTextAreaElement>(null);
  const holdTimer = useRef<number | null>(null);
  const dragX = useMotionValue(0);
  const dragOrigin = useRef(0);
  // Vertical drag collapses the card to its title strip and back.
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
        const h = el.offsetHeight; // read first
        if (h === lastHeight) return;
        lastHeight = h;
        root.style.setProperty('--cl-card-h', `${h}px`); // then write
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

  // Content signature: the card has to be measured again whenever its
  // content changes height.
  const isNight = Boolean(weather?.night) || activeTimeHour < 6 || activeTimeHour >= 19;
  const cardContentKey = `${index}|${notes.length}|${notesOpen ? 1 : 0}|${
    weatherInsightOpen ? 1 : 0
  }|${cutawayActive ? 1 : 0}|${isNight ? 1 : 0}|${stargazingActive ? 1 : 0}`;

  // Measure the card so a vertical drag can collapse it to its title strip.
  // The shell is the scroll container, so its scroll height is the content
  // height; the natural height is that value capped by the viewport.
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
    // Late pass: fonts, images and the WebGPU warm-up all change the height.
    const late = window.setTimeout(measure, 400);
    window.addEventListener('resize', measure);
    measuredKey.current = cardContentKey;
    return () => {
      window.clearTimeout(late);
      window.removeEventListener('resize', measure);
    };
  }, [visible, cardContentKey, cardMaxHeight]);

  // Drag the title strip: sideways switches landmark, vertically collapses
  // the card to its title strip. Velocity decides a flick.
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
      // Dragging down shrinks the card towards its title strip.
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
      // Snap: down collapses to the title strip, up opens the card again.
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

  const radialActions = [
    {
      label: isFavorite ? 'Saved' : 'Save',
      icon: isFavorite ? BookmarkSimple : Heart,
      onClick: onToggleFavorite,
      posClass: '-translate-x-1/2 -translate-y-[84px]',
    },
    {
      label: 'Details',
      icon: Info,
      onClick: onOpenInfo,
      posClass: 'translate-x-[50px] -translate-y-[66px]',
    },
    {
      label: 'Photos',
      icon: Images,
      onClick: onOpenGallery,
      posClass: 'translate-x-[68px] -translate-y-1/2',
    },
    {
      label: 'Postcard',
      icon: Camera,
      onClick: onOpenPostcard,
      posClass: 'translate-x-[38px] translate-y-[42px]',
    },
    {
      label: 'Globe',
      icon: GlobeHemisphereEast,
      onClick: onOpenGlobe,
      posClass: '-translate-x-[108px] -translate-y-1/2',
    },
    {
      label: 'Share',
      icon: ShareNetwork,
      onClick: () => {
        ambientAudio.playUi('confirm');
        onShare();
      },
      posClass: '-translate-x-[86px] -translate-y-[66px]',
    },
  ];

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

  return (
    <AnimatePresence initial={false}>
      <m.div
        key="card-full"
        ref={cardWrapRef}
        exit={
          reducedMotion
            ? { opacity: 0, transition: { duration: 0 } }
            : { opacity: 0, transition: { duration: DURATION.quick, ease: EASE_SMOOTH_OUT } }
        }
        className="fixed left-[var(--cl-stage-inset)] bottom-0 z-10 w-full max-w-[560px] landscape:max-w-[380px] md:max-w-[490px] md:landscape:max-w-[490px] lg:max-w-[560px] lg:landscape:max-w-[560px] pl-[calc(0.875rem+env(safe-area-inset-left,0px))] pr-[calc(0.875rem+env(safe-area-inset-right,0px))] pb-[calc(14px+env(safe-area-inset-bottom,0px))] pointer-events-none"
      >
        <m.div
          ref={cardShellRef}
          layoutId="landmark-card-shell"
          layout={!reducedMotion}
          initial={reducedMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={
            reducedMotion
              ? { opacity: 0, transition: { duration: 0 } }
              : { opacity: 0, transition: { duration: DURATION.quick, ease: EASE_SMOOTH_OUT } }
          }
          transition={
            reducedMotion
              ? { duration: 0 }
              : {
                  layout: SPRING.morph,
                  opacity: { duration: DURATION.quick, ease: EASE_SMOOTH_OUT },
                }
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
            {/* Card contents re-animate with a staggered fade when the
                landmark switches (see cardContentVariants / cardItemVariants). */}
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

                <m.div
                  custom={slideCustom}
                  variants={cardItemVariants}
                  initial="initial"
                  animate="animate"
                  exit="exit"
                  className="mt-2.5 flex flex-wrap items-center gap-2"
                >
                  <m.button
                    type="button"
                    whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
                    onClick={onToggleDirection}
                    aria-pressed={directionActive}
                    aria-label={`Show direction toward ${nextLm.k}`}
                    title={`Point toward ${nextLm.k} (${cardinal}, ${km.toLocaleString()} km)`}
                    className={`h-7 px-2.5 rounded-full inline-flex items-center gap-1.5 border text-[11.5px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      directionActive
                        ? 'bg-[#e8b04a]/16 border-[#e8b04a]/70 text-[#e8b04a]'
                        : 'bg-white/[0.04] border-white/12 text-[#d6d1c6] hover:border-[#e8b04a]/60 hover:text-[#e8b04a]'
                    }`}
                  >
                    <NavigationArrow size={13} weight={directionActive ? 'fill' : 'regular'} />
                    {directionActive ? 'Hide Direction' : 'Show Direction'}
                  </m.button>
                  <m.button
                    type="button"
                    whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
                    onClick={() =>
                      setNotesOpen((v) => {
                        ambientAudio.playUi(v ? 'collapse' : 'expand');
                        return !v;
                      })
                    }
                    aria-expanded={notesOpen}
                    aria-label={
                      notes.length > 0
                        ? `Private notes for ${lm.k} (${notes.length})`
                        : `Add private note to ${lm.k}`
                    }
                    title="Save a private note pinned in 3D when you revisit"
                    className={`h-7 px-2.5 rounded-full inline-flex items-center gap-1.5 border text-[11.5px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 tabular-nums ${
                      notesOpen
                        ? 'bg-[#38c793]/18 border-[#5cd6a9]/75 text-[#5cd6a9]'
                        : notes.length > 0
                          ? 'bg-[#38c793]/10 border-[#5cd6a9]/40 text-[#9cebd0] hover:border-[#5cd6a9]/75 hover:text-[#5cd6a9]'
                          : 'bg-white/[0.04] border-white/12 text-[#d6d1c6] hover:border-[#5cd6a9]/65 hover:text-[#5cd6a9]'
                    }`}
                  >
                    <NotePencil
                      size={13}
                      weight={notesOpen || notes.length > 0 ? 'fill' : 'regular'}
                    />
                    {notes.length > 0 ? `Add Note (${notes.length})` : 'Add Note'}
                  </m.button>
                  {onToggleCutaway && cutawaySupported && (
                    <m.button
                      type="button"
                      whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
                      onClick={onToggleCutaway}
                      aria-pressed={cutawayActive}
                      aria-label="Inspect architectural cutaway layers"
                      title="Smoothly separate upper roofs & spires to inspect structure"
                      className={`h-7 px-2.5 rounded-full inline-flex items-center gap-1.5 border text-[11.5px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        cutawayActive
                          ? 'bg-[#e8b04a]/16 border-[#e8b04a]/70 text-[#e8b04a]'
                          : 'bg-white/[0.04] border-white/12 text-[#d6d1c6] hover:border-[#e8b04a]/60 hover:text-[#e8b04a]'
                      }`}
                    >
                      <Stack size={13} weight={cutawayActive ? 'fill' : 'regular'} />
                      Inspect
                    </m.button>
                  )}
                  {weather && (
                    <m.button
                      type="button"
                      whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
                      onClick={() => {
                        setWeatherInsightOpen((v) => {
                          ambientAudio.playUi(v ? 'collapse' : 'expand');
                          return !v;
                        });
                      }}
                      aria-expanded={weatherInsightOpen}
                      aria-label="Local weather insight: temperature, humidity and air quality"
                      className={`h-7 px-2.5 rounded-full inline-flex items-center gap-1.5 border text-[11.5px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        weatherInsightOpen
                          ? 'bg-[#e8b04a]/16 border-[#e8b04a]/70 text-[#e8b04a]'
                          : 'bg-white/[0.04] border-white/12 text-[#d6d1c6] hover:border-[#e8b04a]/60 hover:text-[#e8b04a]'
                      }`}
                    >
                      <Gauge size={13} />
                      Weather Insight
                    </m.button>
                  )}
                  <span className="text-[11px] text-[#a9a69e] truncate">
                    {directionActive
                      ? `${cardinal} · ${km.toLocaleString()} km → ${nextLm.k}`
                      : `Next: ${nextLm.k}`}
                  </span>
                </m.div>
              </m.div>
            </AnimatePresence>
            <div className="flex items-center gap-1.5 shrink-0">
              {[
                {
                  label: 'Create 3D postcard',
                  icon: Camera,
                  onClick: onOpenPostcard,
                  active: false,
                },
                {
                  label: 'Landmark photo gallery',
                  icon: Images,
                  onClick: onOpenGallery,
                  active: false,
                },
                {
                  label: isFavorite ? 'Remove from favorites' : 'Save favorite',
                  icon: Heart,
                  onClick: onToggleFavorite,
                  active: isFavorite,
                },
              ].map(({ label, icon: Icon, onClick, active }) => (
                <m.button
                  key={label}
                  type="button"
                  whileHover={reducedMotion ? undefined : { y: -1, scale: 1.04 }}
                  whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
                  transition={SPRING.snappy}
                  onClick={onClick}
                  aria-label={label}
                  title={label}
                  className={`${smallButtonClass} ${active ? 'border-[#ff6b81] text-[#ff6b81] bg-[#ff6b81]/10' : ''}`}
                >
                  <m.span
                    key={Icon === Heart ? (active ? 'fav-on' : 'fav-off') : 'static'}
                    initial={Icon === Heart && active && !reducedMotion ? { scale: 0.7 } : false}
                    animate={{ scale: 1 }}
                    transition={SPRING.pop}
                    className="grid place-items-center"
                  >
                    <Icon size={16} weight={active ? 'fill' : 'regular'} />
                  </m.span>
                </m.button>
              ))}
            </div>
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
              {editorial && (
                <m.div
                  custom={slideCustom}
                  variants={cardItemVariants}
                  initial="initial"
                  animate="animate"
                  exit="exit"
                  className="flex flex-wrap items-center gap-x-3 gap-y-0.5 mt-2 text-[10px] text-[#a9a69e]"
                >
                  <span className="inline-flex items-center gap-1 min-w-0">
                    <Tag size={10} className="shrink-0" />
                    <span className="truncate">
                      Marker positions are illustrative, not survey-accurate
                    </span>
                  </span>
                  {editorial.sources.map((source) => (
                    <a
                      key={source.label}
                      href={source.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[#e8b04a] hover:underline"
                    >
                      {source.label}
                      <ArrowSquareOut size={10} />
                    </a>
                  ))}
                </m.div>
              )}

              <m.div
                custom={slideCustom}
                variants={cardItemVariants}
                initial="initial"
                animate="animate"
                exit="exit"
                className="flex items-center gap-2.5 mt-3 landscape:mt-2 [@media(max-height:700px)]:mt-2"
              >
                <m.button
                  type="button"
                  whileHover={reducedMotion ? undefined : { y: -1, scale: 1.02 }}
                  whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
                  transition={SPRING.snappy}
                  onClick={onOpenInfo}
                  aria-label="Landmark historical and architectural details"
                  className="h-9 px-3 rounded-full inline-flex items-center gap-1.5 bg-white/[0.06] border border-white/15 text-[12px] font-medium text-[#f3efe6] hover:border-[#e8b04a] hover:text-[#e8b04a] transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e8b04a]"
                >
                  <Info size={15} />
                  Details
                </m.button>
                <m.button
                  type="button"
                  whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
                  transition={SPRING.snappy}
                  aria-expanded={showExploreControls}
                  onClick={() => {
                    ambientAudio.playUi(showExploreControls ? 'collapse' : 'expand');
                    setExploreOpen((v) => !v);
                  }}
                  aria-label="Toggle camera presets and pins"
                  className={`h-9 px-2.5 rounded-full inline-flex items-center gap-1 border text-[11.5px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e8b04a] ${
                    showExploreControls
                      ? 'bg-[#e8b04a]/16 border-[#e8b04a]/65 text-[#e8b04a]'
                      : 'bg-white/[0.04] border-white/12 text-[#c8c4bc] hover:border-[#e8b04a]/55 hover:text-[#e8b04a]'
                  }`}
                >
                  Explore
                </m.button>
                <m.button
                  type="button"
                  whileHover={reducedMotion ? undefined : { scale: 1.05 }}
                  whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
                  transition={SPRING.snappy}
                  onClick={() => {
                    ambientAudio.playUi('backward');
                    onPrev();
                  }}
                  aria-label="Previous landmark"
                  className={smallButtonClass}
                >
                  <CaretLeft size={16} />
                </m.button>
                <div className="flex-1 h-[3px] rounded-full bg-white/15 overflow-hidden">
                  <m.div
                    className="h-full w-full origin-left bg-[#e8b04a]"
                    initial={false}
                    animate={{ scaleX: progressPct / 100 }}
                    transition={{ duration: reducedMotion ? 0 : 0.25, ease: EASE_SMOOTH_OUT }}
                  />
                </div>
                <span className="text-[11px] font-mono tabular-nums text-[#a9a69e]">
                  {index + 1}/{LANDMARKS.length}
                </span>
                <m.button
                  type="button"
                  whileHover={reducedMotion ? undefined : { scale: 1.05 }}
                  whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
                  transition={SPRING.snappy}
                  onClick={() => {
                    ambientAudio.playUi('forward');
                    onNext();
                  }}
                  aria-label="Next landmark"
                  className={smallButtonClass}
                >
                  <CaretRight size={16} />
                </m.button>
                <m.button
                  type="button"
                  whileHover={reducedMotion ? undefined : { scale: 1.05 }}
                  whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
                  transition={SPRING.snappy}
                  onClick={onToggleCompact}
                  aria-label="Compact controls"
                  title="Compact controls"
                  className={`${smallButtonClass} border-[#e8b04a]/55 text-[#e8b04a]`}
                >
                  <CaretDown size={15} weight="bold" />
                </m.button>
              </m.div>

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

      <AnimatePresence key="radial-actions">
        {radialPos && (
          <m.div
            key="radial-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            onClick={() => setRadialPos(null)}
            className="fixed inset-0 z-40 bg-black/50"
          >
            <div className="fixed w-0 h-0" style={{ left: radialPos.x, top: radialPos.y }}>
              {radialActions.map((act, idx) => {
                const Icon = act.icon;
                return (
                  <m.button
                    key={act.label}
                    type="button"
                    style={{ transformOrigin: 'bottom right' }}
                    initial={{ opacity: 0, scale: 0.92, x: 0, y: 0 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.92 }}
                    transition={{ ...SPRING.pop, delay: reducedMotion ? 0 : idx * 0.03 }}
                    onClick={(e) => {
                      e.stopPropagation();
                      setRadialPos(null);
                      act.onClick();
                    }}
                    title={act.label}
                    aria-label={act.label}
                    className={`absolute left-0 top-0 w-11 h-11 rounded-full grid place-items-center bg-[#181a22] border border-[#e8b04a]/60 text-[#f3efe6] hover:bg-[#e8b04a] hover:text-[#1a1405] shadow-xl cursor-pointer ${act.posClass}`}
                  >
                    <Icon size={18} />
                  </m.button>
                );
              })}
            </div>
          </m.div>
        )}
      </AnimatePresence>
    </AnimatePresence>
  );
});
