import type { AtmosphereMoodPreset } from '../../lib/atmosphereMoods';
import type { getExtremeWeatherWarnings } from '../../data/weatherData';
import type {
  AtmosphereMoodId,
  SkyEvent,
  WeatherDisplayState,
  WeatherMoment,
} from '../../types/citylit';
import {
  WEATHER_TIME_PRESETS,
  WeatherLiveConditions,
  WeatherMoodMixer,
  WeatherSkyCalendar,
  WeatherTimeControls,
} from './WeatherControlsSection';
import {
  WeatherMomentCard,
  WeatherSkyEventCard,
  WeatherUpcoming,
} from './WeatherEventsSection';

interface WeatherExpandedControlsProps {
  weather: WeatherDisplayState;
  warnings: ReturnType<typeof getExtremeWeatherWarnings>;
  activeTimeHour: number;
  month: number;
  bestMonths: string;
  timeLapseActive: boolean;
  reducedMotion: boolean;
  calendarYear: number;
  calendarDay: number;
  activeMoodId: AtmosphereMoodId | null;
  skyEvent: SkyEvent | null;
  upcomingSkyEvents: SkyEvent[];
  weatherMoment: WeatherMoment | null;
  onSelectTimePreset: (hour: number) => void;
  onToggleTimeLapse: () => void;
  onChangeMonth: (month: number) => void;
  onResetCalendarDate: () => void;
  onChangeCalendarDate: (year: number, month: number, day: number) => void;
  onApplyAtmosphereMood?: (mood: AtmosphereMoodPreset) => void;
}

export function WeatherExpandedControls({
  weather,
  warnings,
  activeTimeHour,
  month,
  bestMonths,
  timeLapseActive,
  reducedMotion,
  calendarYear,
  calendarDay,
  activeMoodId,
  skyEvent,
  upcomingSkyEvents,
  weatherMoment,
  onSelectTimePreset,
  onToggleTimeLapse,
  onChangeMonth,
  onResetCalendarDate,
  onChangeCalendarDate,
  onApplyAtmosphereMood,
}: WeatherExpandedControlsProps) {
  const activePreset = WEATHER_TIME_PRESETS.find(
    (p) => Math.abs(activeTimeHour - p.hour) < 1.5
  )?.value;

  return (
    <>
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
        {weather.live ? 'Live observation · Open-Meteo' : 'Typical conditions · climate model'}
      </div>
    </>
  );
}
