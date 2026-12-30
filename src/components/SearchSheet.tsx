import { useLandmarkIntent } from './search/useLandmarkIntent';
import { Clock, DotsThree, GearSix, MapPin, Ruler, Stamp, X } from '@phosphor-icons/react';
import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, m } from 'motion/react';
import { ambientAudio } from '../audio/ambientAudio';
import { LANDMARK_TAGS, LANDMARKS } from '../data/landmarks';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { countLandmarksByTag, filterLandmarks, parseSearch } from '../lib/landmarkSearch';
import { PRESS_SCALE, SPRING, swapTransition } from '../lib/motion';
import { useSideDrawerLayout } from '../lib/useMediaQuery';
import { geocodePlace, parseCoordinateInput, type LatLon } from '../services/osmService';
import type { LandmarkTag } from '../types/citylit';
import { EraResults } from './EraResults';
import { SearchFiltersBar, SearchInstallBanner } from './search/SearchFiltersBar';
import { SearchResults } from './search/SearchResults';
import { Menu, type MenuItem } from './ui/Menu';
import { Sheet } from './ui/Sheet';

interface SearchSheetProps {
  open: boolean;
  activeIndex: number;
  thumbnails: Record<number, string>;
  visited: Set<number>;
  favorites: Set<number>;
  reducedMotion: boolean;
  instantOpen?: boolean;
  onClose: () => void;
  onSelectLandmark: (index: number) => void;
  onPrepareLandmark?: (index: number) => void;
  onSelectTime: (hour: number) => void;
  onToggleFavorite: (index: number) => void;
  onOpenPassport: () => void;
  onOpenSettings: () => void;
  onOpenRuler?: () => void;
  onExploreCoordinates: (center: LatLon) => void;
  exploring?: boolean;
  onInstalledToast: (msg: string) => void;
}

export function SearchSheet({
  open,
  activeIndex,
  thumbnails,
  visited,
  favorites,
  reducedMotion,
  instantOpen = false,
  onClose,
  onSelectLandmark,
  onPrepareLandmark,
  onSelectTime,
  onToggleFavorite,
  onOpenPassport,
  onOpenSettings,
  onOpenRuler,
  onExploreCoordinates,
  exploring = false,
  onInstalledToast,
}: SearchSheetProps) {
  const [query, setQuery] = useState('');
  const [locating, setLocating] = useState(false);
  const [locationHint, setLocationHint] = useState('');
  const [province, setProvince] = useState('All');
  const [selectedTag, setSelectedTag] = useState<LandmarkTag | 'All'>('All');
  const [view, setView] = useState<'grid' | 'eras'>('grid');
  const [installDismissed, setInstallDismissed] = useState(() => {
    try {
      return localStorage.getItem('cl-inst-dismissed') === '1';
    } catch {
      return false;
    }
  });
  const inputRef = useRef<HTMLInputElement>(null);
  const sideDrawer = useSideDrawerLayout(1024);
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  useEffect(() => {
    if (!open) return undefined;
    const id = window.setTimeout(() => inputRef.current?.focus(), 220);
    return () => window.clearTimeout(id);
  }, [open]);

  const parsed = parseSearch(query);
  const tagCounts = countLandmarksByTag(LANDMARKS, LANDMARK_TAGS, {
    province,
    favorites,
    tokens: parsed.tokens,
  });
  const filteredIndices = filterLandmarks(LANDMARKS, {
    province,
    tag: selectedTag,
    favorites,
    tokens: parsed.tokens,
  });
  const resultsRef = useLandmarkIntent(open, activeIndex, filteredIndices, onPrepareLandmark);
  const hasActiveFilters = province !== 'All' || selectedTag !== 'All' || query.trim() !== '';

  const resetFilters = () => {
    setQuery('');
    setProvince('All');
    setSelectedTag('All');
    setLocationHint('');
  };

  const switchView = (next: 'grid' | 'eras') => {
    if (next === view) return;
    ambientAudio.playUi('tab');
    setView(next);
    if (resultsRef.current) resultsRef.current.scrollTop = 0;
  };

  const pick = (i: number) => {
    onSelectLandmark(i);
    if (parsed.hour !== undefined) onSelectTime(parsed.hour);
    onClose();
  };

  const exploreQuery = async () => {
    const text = query.trim();
    if (!text || locating || exploring) return;
    const coords = parseCoordinateInput(text);
    if (coords) {
      setLocationHint('');
      onExploreCoordinates(coords);
      return;
    }
    setLocating(true);
    setLocationHint('');
    try {
      const found = await geocodePlace(text);
      if (found) onExploreCoordinates(found);
      else setLocationHint('No place found. Try “latitude, longitude”.');
    } catch {
      setLocationHint('Map search unavailable offline. Try coordinates.');
    } finally {
      setLocating(false);
    }
  };

  const handleInstallClick = async () => {
    if (await install()) onInstalledToast('Citylit installed for offline use');
  };

  const dismissInstall = () => {
    setInstallDismissed(true);
    try {
      localStorage.setItem('cl-inst-dismissed', '1');
    } catch {
      // Ignore storage failures
    }
  };

  const iconButton =
    'w-10 h-10 rounded-full grid place-items-center bg-white/[0.06] border border-white/15 text-[#f3efe6] hover:border-[#e8b04a] hover:text-[#e8b04a] cursor-pointer shrink-0';

  const menuItems: MenuItem[] = [
    {
      label: locating || exploring ? 'Exploring location…' : 'Explore coordinates or place',
      icon: MapPin,
      onSelect: () => void exploreQuery(),
    },
    { label: 'Explorer Passport', icon: Stamp, onSelect: onOpenPassport },
    ...(onOpenRuler
      ? [{ label: 'Compare heights on a ruler', icon: Ruler, onSelect: onOpenRuler }]
      : []),
    { label: 'Settings', icon: GearSix, onSelect: onOpenSettings },
  ];

  return (
    <Sheet
      open={open}
      onClose={onClose}
      side={sideDrawer ? 'right' : 'bottom'}
      reducedMotion={reducedMotion}
      instant={instantOpen}
      label="Browse all landmarks"
      safeAreaKey={sideDrawer ? 'search-drawer' : undefined}
      safeAreaSide={sideDrawer ? 'right' : undefined}
      panelClassName={sideDrawer ? 'lg:max-w-[680px]' : ''}
      bottomHeightClass="h-[80%]"
      className={
        sideDrawer
          ? 'px-4 pt-4 pb-[env(safe-area-inset-bottom,0px)]'
          : 'px-3.5 pt-1 pb-[calc(14px+env(safe-area-inset-bottom,0px))]'
      }
    >
      <div className="flex items-center gap-2 mb-3">
        <div className="relative flex-1 min-w-0">
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setLocationHint('');
            }}
            onFocus={() => {
              window.requestAnimationFrame(() =>
                inputRef.current?.scrollIntoView({ block: 'nearest' })
              );
            }}
            placeholder={`Search ${LANDMARKS.length} landmarks · try “sunset at Table Mountain”`}
            className="w-full bg-white/[0.06] border border-white/15 rounded-xl px-3.5 py-2 text-[15px] text-[#f3efe6] placeholder:text-[#a9a69e]/70 focus-visible:outline-2 focus-visible:outline-[#e8b04a] [&::-webkit-search-cancel-button]:hidden"
          />
          <AnimatePresence>
            {query && (
              <m.button
                type="button"
                onClick={() => {
                  ambientAudio.playUi('subtle', { intensity: 0.65 });
                  setQuery('');
                }}
                aria-label="Clear search"
                initial={
                  reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.94, filter: 'blur(2px)' }
                }
                animate={
                  reducedMotion ? { opacity: 1 } : { opacity: 1, scale: 1, filter: 'blur(0px)' }
                }
                exit={
                  reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.94, filter: 'blur(2px)' }
                }
                transition={reducedMotion ? { duration: 0 } : swapTransition}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full grid place-items-center text-[#a9a69e] hover:text-[#f3efe6] cursor-pointer"
              >
                <X size={14} />
              </m.button>
            )}
          </AnimatePresence>
        </div>
        <Menu
          ariaLabel="Search actions"
          reducedMotion={reducedMotion}
          items={menuItems}
          trigger={
            <m.button
              type="button"
              whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
              aria-label="More search actions"
              title="More actions"
              className={iconButton}
            >
              <DotsThree size={19} weight="bold" />
            </m.button>
          }
        />
        <m.button
          type="button"
          whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
          transition={SPRING.snappy}
          onClick={onClose}
          aria-label="Close search sheet"
          title="Close search"
          className={iconButton}
        >
          <X size={18} />
        </m.button>
      </div>

      <AnimatePresence initial={false}>
        {parsed.label && (
          <m.div
            initial={{ opacity: 0, y: 4, filter: 'blur(2px)' }}
            animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
            exit={{ opacity: 0, y: -4, filter: 'blur(2px)' }}
            transition={swapTransition}
            aria-live="polite"
            className="mb-3 flex items-center gap-1.5 text-[12px] text-[#e8b04a]"
          >
            <Clock size={13} weight="fill" />
            <span>
              {parsed.label}
              {parsed.place ? ` at ${parsed.place}` : ' · pick a place'}
            </span>
          </m.div>
        )}
      </AnimatePresence>

      {locationHint && (
        <p role="status" className="mb-2 text-[11.5px] text-[#e8b04a]">
          {locationHint}
        </p>
      )}

      <SearchInstallBanner
        show={!isInstalled && !installDismissed && (isInstallable || isIOS)}
        isInstallable={isInstallable}
        reducedMotion={reducedMotion}
        onInstall={() => void handleInstallClick()}
        onDismiss={dismissInstall}
      />

      <SearchFiltersBar
        province={province}
        selectedTag={selectedTag}
        tagCounts={tagCounts}
        filteredCount={filteredIndices.length}
        visitedCount={visited.size}
        hasActiveFilters={hasActiveFilters}
        view={view}
        reducedMotion={reducedMotion}
        onSelectProvince={setProvince}
        onSelectTag={setSelectedTag}
        onResetFilters={resetFilters}
        onSwitchView={switchView}
      />

      <div ref={resultsRef} className="flex-1 min-h-0 overflow-y-auto overscroll-contain pr-0.5">
        {view === 'eras' && filteredIndices.length > 0 ? (
          <EraResults
            results={filteredIndices}
            activeIndex={activeIndex}
            favorites={favorites}
            visited={visited}
            thumbnails={thumbnails}
            reducedMotion={reducedMotion}
            onPick={pick}
          />
        ) : (
          <SearchResults
            results={filteredIndices}
            activeIndex={activeIndex}
            favorites={favorites}
            visited={visited}
            thumbnails={thumbnails}
            reducedMotion={reducedMotion}
            query={query}
            selectedTag={selectedTag}
            province={province}
            hasActiveFilters={hasActiveFilters}
            onResetFilters={resetFilters}
            onExploreQuery={() => void exploreQuery()}
            onPick={pick}
            onToggleFavorite={onToggleFavorite}
          />
        )}
      </div>
    </Sheet>
  );
}
