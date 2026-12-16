import { Camera, CaretDown, CaretLeft, Drop, Gauge, MapPin, Path, X } from '@phosphor-icons/react';
import { AnimatePresence, m } from 'motion/react';
import { ambientAudio } from '../audio/ambientAudio';
import { CAMERA_PRESETS, cardContentVariants, type SlideCustom } from '../lib/landmarkCardModel';
import { EASE_SMOOTH_OUT } from '../lib/motion';
import type { CameraPreset, HeritageRoute, WeatherDisplayState } from '../types/citylit';
import { Menu, type MenuItem } from './ui/Menu';
import { AnimatedNumber } from './ui/AnimatedNumber';

interface LandmarkCardRouteBannerProps {
  activeRoute: HeritageRoute;
  routeStopIdx: number;
  routeNextLandmarkName: string | null;
  routeLegKm: number | null;
  reducedMotion: boolean;
  onPreviousRouteStop?: () => void;
  onNextRouteStop?: () => void;
  onClearRoute?: () => void;
}

/**
 * Heritage-route banner and next-stop progress, extracted unchanged from
 * `LandmarkCard`. The parent gates on `activeRoute` being present.
 */
export function LandmarkCardRouteBanner({
  activeRoute,
  routeStopIdx,
  routeNextLandmarkName,
  routeLegKm,
  reducedMotion,
  onPreviousRouteStop,
  onNextRouteStop,
  onClearRoute,
}: LandmarkCardRouteBannerProps) {
  return (
    <>
      <div className="mb-2.5 flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-white/[0.04] border border-white/10">
        <div className="min-w-0 flex items-center gap-2 text-[11px]">
          <Path size={13} weight="bold" style={{ color: activeRoute.color }} className="shrink-0" />
          <span className="font-medium text-[#f3efe6] truncate">{activeRoute.name}</span>
          <span className="font-mono tabular-nums text-[#a9a69e] shrink-0">
            {routeStopIdx >= 0
              ? `Stop ${routeStopIdx + 1}/${activeRoute.stopIndices.length}`
              : `${activeRoute.stopIndices.length} stops`}
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {onPreviousRouteStop && (
            <button
              type="button"
              onClick={() => {
                ambientAudio.playUi('backward');
                onPreviousRouteStop();
              }}
              aria-label="Previous route stop"
              title="Previous stop"
              className="h-6 w-6 rounded-full grid place-items-center text-[#e8b04a] hover:bg-[#e8b04a]/18 transition-colors cursor-pointer"
            >
              <CaretLeft size={13} weight="bold" />
            </button>
          )}
          {onNextRouteStop && (
            <button
              type="button"
              onClick={() => {
                ambientAudio.playUi('forward');
                onNextRouteStop();
              }}
              aria-label="Next route stop"
              title="Next stop"
              className="h-6 px-2 rounded-full bg-[#e8b04a]/18 border border-[#e8b04a]/60 text-[10.5px] font-medium text-[#e8b04a] hover:bg-[#e8b04a]/28 transition-colors cursor-pointer whitespace-nowrap"
            >
              Next Stop →
            </button>
          )}
          {onClearRoute && (
            <button
              type="button"
              onClick={() => {
                ambientAudio.playUi('close');
                onClearRoute();
              }}
              aria-label="Exit heritage route"
              title="Exit route"
              className="w-6 h-6 rounded-full grid place-items-center text-[#a9a69e] hover:text-[#f3efe6] hover:bg-white/[0.08] cursor-pointer"
            >
              <X size={12} />
            </button>
          )}
        </div>
      </div>
      {routeNextLandmarkName !== null && routeLegKm !== null && (
        <div className="mb-3 px-2.5" aria-live="polite">
          <div className="mb-1 flex items-center justify-between gap-2 text-[10px]">
            <span className="text-[#a9a69e]">NEXT · {routeNextLandmarkName}</span>
            <span className="text-[#a9a69e]/75 tabular-nums">≈ {routeLegKm} km direct</span>
          </div>
          <div
            className="h-1 overflow-hidden rounded-full bg-white/10"
            role="progressbar"
            aria-label={`${activeRoute.name} progress`}
            aria-valuemin={0}
            aria-valuemax={activeRoute.stopIndices.length}
            aria-valuenow={routeStopIdx >= 0 ? routeStopIdx + 1 : 0}
          >
            <m.div
              className="h-full w-full origin-left rounded-full"
              initial={false}
              animate={{
                scaleX: Math.max(0, (routeStopIdx + 1) / activeRoute.stopIndices.length),
              }}
              transition={{ duration: reducedMotion ? 0 : 0.3, ease: EASE_SMOOTH_OUT }}
              style={{
                backgroundColor: activeRoute.color,
              }}
            />
          </div>
        </div>
      )}
    </>
  );
}

interface LandmarkCardWeatherInsightProps {
  weather: WeatherDisplayState;
  insight: { score: number; band: string; color: string };
  humidityText: string;
  reducedMotion: boolean;
}

/**
 * Weather insight drawer content, extracted unchanged from `LandmarkCard`.
 * The parent gates on `weather` being present and the drawer being open.
 */
export function LandmarkCardWeatherInsight({
  weather,
  insight,
  humidityText,
  reducedMotion,
}: LandmarkCardWeatherInsightProps) {
  return (
    <m.div
      key="weather-insight"
      initial={reducedMotion ? false : { opacity: 0, clipPath: 'inset(0 0 100% 0)', y: -4 }}
      animate={
        reducedMotion
          ? { opacity: 1 }
          : { opacity: 1, clipPath: 'inset(0 0 0% 0)', y: 0, filter: 'blur(0px)' }
      }
      exit={
        reducedMotion
          ? { opacity: 0 }
          : {
              opacity: 0,
              clipPath: 'inset(0 0 100% 0)',
              y: -4,
              filter: 'blur(2px)',
            }
      }
      transition={{ duration: reducedMotion ? 0 : 0.35, ease: EASE_SMOOTH_OUT }}
      className="overflow-hidden"
    >
      <div className="mt-3 pt-3 border-t border-white/10 space-y-2">
        <div className="flex items-center gap-2">
          <AnimatedNumber
            value={weather.temp}
            suffix="°C"
            className="text-[15px] font-semibold text-[#f3efe6]"
            reducedMotion={reducedMotion}
          />
          <span className="text-[11px] text-[#e8b04a] truncate">{weather.label}</span>
          <span className="ml-auto text-[10px] font-mono tabular-nums text-[#a9a69e]">
            {weather.timeText} · {weather.city}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <div className="flex items-center justify-between px-2 py-1.5 rounded-lg bg-white/[0.03]">
            <div className="inline-flex items-center gap-1.5">
              <Drop size={12} className="text-[#a9a69e] shrink-0" />
              <span className="text-[10px] text-[#a9a69e]">Humidity</span>
            </div>
            <span className="text-[11px] font-medium text-[#f3efe6]">{humidityText}</span>
          </div>
          <div className="flex items-center justify-between px-2 py-1.5 rounded-lg bg-white/[0.03]">
            <div className="inline-flex items-center gap-1.5">
              <Gauge size={12} className="text-[#a9a69e] shrink-0" />
              <span className="text-[10px] text-[#a9a69e]">Air quality</span>
            </div>
            <div className="flex items-center gap-1 text-[11px] font-medium">
              <span
                className="w-1.5 h-1.5 rounded-full shrink-0"
                style={{ backgroundColor: insight.color }}
              />
              <span className="text-[#f3efe6]">{insight.band}</span>
              <span className="ml-1 text-[10px] text-[#a9a69e]">· {insight.score}</span>
            </div>
          </div>
        </div>
        <div className="text-[10px] text-[#7f7d77]">
          {weather.live ? 'Live observation · Open-Meteo' : 'Typical · climate model'} · Air quality
          estimated
        </div>
      </div>
    </m.div>
  );
}

interface LandmarkCardCameraRowProps {
  slideCustom: SlideCustom;
  index: number;
  reducedMotion: boolean;
  activePreset: CameraPreset;
  cameraMenuItems: MenuItem[];
  hasCameraMenu: boolean;
  onStepPin?: (dir: 1 | -1) => void;
  totalInteractivePins: number;
}

/**
 * Camera-view menu and pin-cycling controls, extracted unchanged from
 * `LandmarkCard`. The parent builds `cameraMenuItems` and applies presets.
 */
export function LandmarkCardCameraRow({
  slideCustom,
  index,
  reducedMotion,
  activePreset,
  cameraMenuItems,
  hasCameraMenu,
  onStepPin,
  totalInteractivePins,
}: LandmarkCardCameraRowProps) {
  return (
    <AnimatePresence mode="wait" initial={false} custom={slideCustom}>
      {(hasCameraMenu || onStepPin) && (
        <m.div
          key={index}
          custom={slideCustom}
          variants={cardContentVariants}
          initial="initial"
          animate="animate"
          exit="exit"
          className="mt-2 flex flex-wrap items-center justify-between gap-1.5"
        >
          {hasCameraMenu && (
            <Menu
              ariaLabel="3D camera views"
              reducedMotion={reducedMotion}
              items={cameraMenuItems}
              trigger={
                <button
                  type="button"
                  aria-label={`3D camera view: ${
                    CAMERA_PRESETS.find((p) => p.id === activePreset)?.label ?? 'Default'
                  }`}
                  title="Choose 3D camera view"
                  className={`h-6 px-2.5 rounded-full inline-flex items-center gap-1 border text-[10.5px] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e8b04a] ${
                    activePreset !== 'default'
                      ? 'bg-[#e8b04a]/16 border-[#e8b04a]/65 text-[#e8b04a]'
                      : 'bg-white/[0.04] border-white/10 text-[#c8c4bc] hover:border-[#e8b04a]/65 hover:text-[#e8b04a]'
                  }`}
                >
                  <Camera size={11} />
                  <span>
                    {activePreset !== 'default'
                      ? (CAMERA_PRESETS.find((p) => p.id === activePreset)?.label ?? 'View')
                      : 'View'}
                  </span>
                  <CaretDown size={9} />
                </button>
              }
            />
          )}
          {onStepPin && totalInteractivePins > 0 && (
            <button
              type="button"
              onClick={() => {
                ambientAudio.playUi('tab');
                onStepPin(1);
              }}
              title="Cycle through 3D fact pins & personal notes (Shortcut: P)"
              aria-label={`Cycle 3D pins (${totalInteractivePins} available)`}
              className="h-6 px-2.5 rounded-full inline-flex items-center gap-1 bg-white/[0.04] border border-white/10 text-[10.5px] font-mono tabular-nums text-[#d6d1c6] hover:border-[#5cd6a9]/60 hover:text-[#5cd6a9] transition-colors cursor-pointer ml-auto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#5cd6a9]"
            >
              <MapPin size={11} weight="fill" className="text-[#e8b04a]" />
              <span>Pins ({totalInteractivePins})</span>
            </button>
          )}
        </m.div>
      )}
    </AnimatePresence>
  );
}
