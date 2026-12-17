import { LANDMARK_ERAS } from '../data/landmarkEras.ts';
import type { AtmosphereMoodId, EraMorphId, WeatherConditionKey } from '../types/citylit';

export interface AtmosphereMoodPreset {
  readonly id: AtmosphereMoodId;
  readonly label: string;
  readonly subtitle: string;
  readonly condition: WeatherConditionKey;
  readonly hour: number;
  readonly month: number;
  readonly stargazing: boolean;
  readonly audioMood: {
    readonly windScale: number;
    readonly birdsScale: number;
    readonly stormScale: number;
  };
}

export const ATMOSPHERE_MOODS: readonly AtmosphereMoodPreset[] = [
  {
    id: 'highveld-storm',
    label: 'Highveld Storm',
    subtitle: 'Late afternoon thunderhead & anvil lightning',
    condition: 'storm',
    hour: 16.75,
    month: 1,
    stargazing: false,
    audioMood: { windScale: 1.35, birdsScale: 0.45, stormScale: 1.5 },
  },
  {
    id: 'cape-doctor',
    label: 'Cape Doctor',
    subtitle: 'Brisk south-easterly gale & sunlit surf spray',
    condition: 'wind',
    hour: 14.5,
    month: 11,
    stargazing: false,
    audioMood: { windScale: 1.65, birdsScale: 0.85, stormScale: 0.15 },
  },
  {
    id: 'karoo-starlight',
    label: 'Karoo Starlight',
    subtitle: 'Crystal winter night sky & Southern Cross',
    condition: 'sun',
    hour: 22.5,
    month: 7,
    stargazing: true,
    audioMood: { windScale: 0.6, birdsScale: 0.5, stormScale: 0 },
  },
  {
    id: 'bushveld-dawn',
    label: 'Bushveld Dawn',
    subtitle: 'Golden first light with savannah chorus',
    condition: 'partly',
    hour: 6.25,
    month: 5,
    stargazing: false,
    audioMood: { windScale: 0.75, birdsScale: 1.7, stormScale: 0 },
  },
];

export interface EraMorphStage {
  readonly id: EraMorphId;
  readonly label: string;
  readonly span: string;
  readonly summary: string;
  readonly vehicleScale: number;
  readonly lampWarmth: number;
  readonly hazeBoost: number;
  readonly sepiaGrade: number;
}

export const ERA_MORPH_STAGES: readonly EraMorphStage[] = [
  {
    id: 'deep-time',
    label: 'Deep Time',
    span: 'Pre-1650',
    summary: 'Raw geology, natural flora and wildlife before colonial roads and steel towers.',
    vehicleScale: 0,
    lampWarmth: 0,
    hazeBoost: 0.18,
    sepiaGrade: 0.08,
  },
  {
    id: 'colonial',
    label: 'Colonial Cape',
    span: '1652 – 1910',
    summary: 'Harbour forts, limewashed gables, horse tracks and early coastal lighthouses.',
    vehicleScale: 0.2,
    lampWarmth: 0.75,
    hazeBoost: 0.12,
    sepiaGrade: 0.22,
  },
  {
    id: 'union',
    label: 'Union & Rail',
    span: '1910 – 1994',
    summary: 'Sandstone civic monuments, mountain passes, steel viaducts and growing cities.',
    vehicleScale: 0.7,
    lampWarmth: 0.9,
    hazeBoost: 0.06,
    sepiaGrade: 0.12,
  },
  {
    id: 'contemporary',
    label: 'Contemporary',
    span: '1994 – Now',
    summary: 'Present-day heritage atlas in crisp daylight clarity with live traffic and beacons.',
    vehicleScale: 1,
    lampWarmth: 1,
    hazeBoost: 0,
    sepiaGrade: 0,
  },
];

export function getEraMorphStage(id: EraMorphId): EraMorphStage {
  return ERA_MORPH_STAGES.find((stage) => stage.id === id) ?? ERA_MORPH_STAGES[3];
}

export function getDefaultEraMorphForLandmark(key: string): EraMorphId {
  const rec = LANDMARK_ERAS.find((entry) => entry.key === key);
  if (!rec) return 'contemporary';
  if (rec.chapter === 'deep-time' || rec.chapter === 'first-peoples') return 'deep-time';
  if (rec.chapter === 'colonial') return 'colonial';
  if (rec.chapter === 'union' || rec.chapter === 'apartheid') return 'union';
  return 'contemporary';
}
