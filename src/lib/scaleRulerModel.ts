import type { ScaleReferenceKind } from '../types/citylit.ts';
import type { PillOption } from '../components/ui/PillNavigation.tsx';

export type RulerSort = 'tallest' | 'province' | 'visited';
export type RulerScale = 'log' | 'linear';

export const SORT_OPTIONS: PillOption<RulerSort>[] = [
  { value: 'tallest', label: 'Tallest', ariaLabel: 'Sort by largest dimension' },
  { value: 'province', label: 'Province', ariaLabel: 'Sort by province' },
  { value: 'visited', label: 'Visited', ariaLabel: 'Sort by visited status' },
];

export const SCALE_OPTIONS: PillOption<RulerScale>[] = [
  { value: 'log', label: 'Log', ariaLabel: 'Logarithmic scale' },
  { value: 'linear', label: 'Linear', ariaLabel: 'Linear scale' },
];

export const REFERENCE_OPTIONS: PillOption<ScaleReferenceKind>[] = [
  { value: 'person', label: 'Person', ariaLabel: 'Compare with a person' },
  { value: 'springbok', label: 'Springbok', ariaLabel: 'Compare with a springbok' },
  { value: 'eiffel', label: 'Eiffel', ariaLabel: 'Compare with the Eiffel Tower' },
];

export interface RulerRow {
  index: number;
  name: string;
  province: string;
  magnitudeM: number;
  label: string;
  visited: boolean;
  width: number;
}

export function barWidth(magnitudeM: number, min: number, max: number, scale: RulerScale): number {
  if (scale === 'linear') {
    const chartMax = Math.min(max, 2000);
    return Math.max(0.015, Math.min(1, magnitudeM / chartMax));
  }
  const lo = Math.log10(Math.max(1, min));
  const hi = Math.log10(Math.max(10, max));
  if (hi <= lo) return 1;
  const value = (Math.log10(Math.max(1, magnitudeM)) - lo) / (hi - lo);
  return Math.max(0.02, Math.min(1, value));
}
