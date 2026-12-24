import { GlobeHemisphereEast } from '@phosphor-icons/react';
import { AnimatePresence, m } from 'motion/react';
import { ambientAudio } from '../audio/ambientAudio';
import { getExtremeWeatherWarnings } from '../data/weatherData';
import type { AtmosphereMoodPreset } from '../lib/atmosphereMoods';
import { PRESS_SCALE } from '../lib/motion';
import { getWeatherPanelMotion } from '../lib/weatherWidgetMotion';
import type {
  AtmosphereMoodId,
  ForecastSlot,
  SkyEvent,
  WeatherDisplayState,
  WeatherMoment,
} from '../types/citylit';
import { HourlyForecast } from './HourlyForecast';
import {
  WEATHER_TIME_PRESETS,
  WeatherLiveConditions,
  WeatherMoodMixer,
  WeatherSkyCalendar,
  WeatherTimeControls,
} from './weather/WeatherControlsSection';
import {
  WeatherMomentCard,
  WeatherSkyEventCard,
  WeatherUpcoming,
} from './weather/WeatherEventsSection';
import { WeatherTrigger } from './weather/WeatherTrigger';

interface WeatherWidgetProps {
  landmarkIndex?: number;
  weather: WeatherDisplayState;
  expanded: boolean;
  month: number;
  bestMonths: string;
  forecast: ForecastSlot[];
  activeTimeHour: number;
  timeLapseActive: boolean;
  visible: boolean;
  globeOpen: boolean;
  reducedMotion?: boolean;
  skyEvent: SkyEvent | null;
  upcomingSkyEvents: SkyEvent[];
  weatherMoment: WeatherMoment | null;
  calendarDay: number;
  calendarYear: number;
  activeMoodId?: AtmosphereMoodId | null;
  onApplyAtmosphereMood?: (mood: AtmosphereMoodPreset) => void;
  onChangeCalendarDate: (year: number, month: number, day: number) => void;
  onResetCalendarDate: () => void;
  onToggleExpand: () => void;
  onSelectTimePreset: (hour: number) => void;
  onToggleTimeLapse: () => void;
  onChangeMonth: (month: number) => void;
  onTriggerRainbow: () => void;
  onToggleGlobe: () => void;
}

export function WeatherWidget({
  landmarkIndex = 0,
  weather,
  expanded,
  month,
  bestMonths,
  forecast,
  activeTimeHour,
  timeLapseActive,
  visible,
  globeOpen,
  reducedMotion = false,
  skyEvent,
  upcomingSkyEvents,
  weatherMoment,
  calendarDay,
  calendarYear,
  activeMoodId = null,
  onApplyAtmosphereMood,
  onChangeCalendarDate,
  onResetCalendarDate,
  onToggleExpand,
  onSelectTimePreset,
  onToggleTimeLapse,
  onChangeMonth,
  onTriggerRainbow,
  onToggleGlobe,
}: WeatherWidgetProps) {
  if (!visible || globeOpen) return null;

  const activePreset = WEATHER_TIME_PRESETS.find(
    (p) => Math.abs(activeTimeHour - p.hour) < 1.5
  )?.value;
  const warnings = weather.live ? getExtremeWeatherWarnings(weather.live) : [];
  const motionProps = getWeatherPanelMotion(expanded, reducedMotion);

  return (
    <div className={`weather-island ${expanded ? 'weather-island--expanded' : ''}`}>
      <m.div
        layout={!reducedMotion}
        transition={motionProps.panelTransition}
        style={{ originY: 0 }}
        className={`weather-panel bg-[#121319]/92 border border-white/15 squircle-card shadow-lg ${
          expanded
            ? 'w-[min(350px,calc(100vw-72px))] py-3.5 px-4 overflow-y-auto overscroll-contain no-scrollbar'
            : 'max-w-[calc(100vw-78px)] px-3.5 py-2'
        }`}
      >
        <WeatherTrigger
          weather={weather}
          warnings={warnings}
          expanded={expanded}
          timeLapseActive={timeLapseActive}
          reducedMotion={reducedMotion}
          caretTransition={motionProps.caretTransition}
          onToggle={() => {
            ambientAudio.playUi(expanded ? 'collapse' : 'expand', { intensity: 0.7 });
            onToggleExpand();
            onTriggerRainbow();
          }}
        />

        <AnimatePresence initial={false}>
          {expanded && (
            <m.div
              key="weather-details"
              data-weather-expansion-panel=""
              initial={motionProps.detailsInitial}
              animate={motionProps.detailsAnimate}
              exit={motionProps.detailsExit}
              className="overflow-hidden origin-top will-change-[height,transform,opacity]"
            >
              <div className="mt-3.5 pt-3 border-t border-white/10 space-y-3 max-h-[calc(100dvh-135px)] overflow-y-auto no-scrollbar">
                <m.div
                  initial={motionProps.forecastInitial}
                  animate={motionProps.forecastAnimate}
                  exit={motionProps.forecastExit}
                  className="origin-top"
                >
                  <HourlyForecast
                    landmarkIndex={landmarkIndex}
                    month={month}
                    forecast={forecast}
                    liveWeather={weather.live}
                    activeTimeHour={activeTimeHour}
                    reducedMotion={reducedMotion}
                    onSelectHour={onSelectTimePreset}
                  />
                </m.div>

                <m.div
                  initial={motionProps.controlsInitial}
                  animate={motionProps.controlsAnimate}
                  exit={motionProps.controlsExit}
                  className="space-y-3 origin-top"
                >
                  <WeatherLiveConditions weather={weather} warnings={warnings} />
                  <WeatherTimeControls
                    activePreset={activePreset}
                    month={month}
                    bestMonths={bestMonths}
                    timeLapseActive={timeLapseActive}
                    reducedMotion={reducedMotion}
                    onSelectTimePreset={onSelectTimePreset}
                    onToggleTimeLapse={onToggleTimeLapse}
                    onChangeMonth={onChangeMonth}
                  />
                  <WeatherSkyCalendar
                    calendarYear={calendarYear}
                    month={month}
                    calendarDay={calendarDay}
                    reducedMotion={reducedMotion}
                    onResetCalendarDate={onResetCalendarDate}
                    onChangeCalendarDate={onChangeCalendarDate}
                  />
                  {onApplyAtmosphereMood && (
                    <WeatherMoodMixer
                      activeMoodId={activeMoodId}
                      reducedMotion={reducedMotion}
                      onApplyMood={onApplyAtmosphereMood}
                    />
                  )}

                  <WeatherSkyEventCard skyEvent={skyEvent} reducedMotion={reducedMotion} />
                  <WeatherMomentCard weatherMoment={weatherMoment} />
                  <WeatherUpcoming upcomingSkyEvents={upcomingSkyEvents} />

                  <div className="text-[10px] text-[#7f7d77]">
                    {weather.live
                      ? 'Live observation · Open-Meteo'
                      : 'Typical conditions · climate model'}
                  </div>
                </m.div>
              </div>
            </m.div>
          )}
        </AnimatePresence>
      </m.div>

      <m.button
        type="button"
        layout={motionProps.globeLayout}
        whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
        transition={motionProps.panelTransition}
        onClick={onToggleGlobe}
        aria-label="Open 3D South Africa globe"
        title="3D South Africa Globe"
        className={`hud-lift w-10 h-10 rounded-full grid place-items-center bg-[#121319]/95 border cursor-pointer shrink-0 shadow-[0_6px_18px_rgba(0,0,0,0.42),inset_0_1px_0_rgba(255,255,255,0.08)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e8b04a] ${
          globeOpen
            ? 'border-[#e8b04a] text-[#e8b04a]'
            : 'border-white/15 text-[#f3efe6] hover:border-[#e8b04a] hover:text-[#e8b04a]'
        }`}
      >
        <GlobeHemisphereEast size={19} />
      </m.button>
    </div>
  );
}
