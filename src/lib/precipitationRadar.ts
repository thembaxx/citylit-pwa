import { GEO_ENCLAVES, GEO_PROVINCES } from '../data/globeGeo.ts';
import { LANDMARKS } from '../data/landmarks.ts';
import { getMonthCondition } from '../data/weatherData.ts';
import type { LiveWeatherSample, WeatherConditionKey } from '../types/citylit';

export const RADAR_VIEW_W = 280;
export const RADAR_VIEW_H = 180;

const LON_MIN = 15.8;
const LON_MAX = 33.4;
const LAT_MAX = -21.7;
const LAT_MIN = -35.2;
const PAD_X = 10;
const PAD_Y = 8;
const COS_MID_LAT = Math.cos((-28.5 * Math.PI) / 180);

export type RadarIntensityBand = 'dry' | 'drizzle' | 'light' | 'moderate' | 'heavy' | 'storm';

export interface RadarEchoCell {
  readonly index: number;
  readonly name: string;
  readonly lat: number;
  readonly lon: number;
  readonly x: number;
  readonly y: number;
  readonly mmPerHour: number;
  readonly band: RadarIntensityBand;
  readonly color: string;
  readonly radius: number;
  readonly cloudCover: number;
  readonly isActive: boolean;
}

export interface PrecipitationRadarFrame {
  readonly cells: readonly RadarEchoCell[];
  readonly activeCell: RadarEchoCell;
  readonly wetStationCount: number;
  readonly maxMmPerHour: number;
  readonly headline: string;
  readonly windLabel: string | null;
  readonly forecastOffsetHours: number;
}

/**
 * Project South African geographic coordinates [lat, lon] into the 280x180
 * radar SVG plane using an aspect-true mid-latitude cosine scale.
 */
export function projectRadarCoord(lat: number, lon: number): readonly [number, number] {
  const usableW = RADAR_VIEW_W - PAD_X * 2;
  const usableH = RADAR_VIEW_H - PAD_Y * 2;
  const rawW = (LON_MAX - LON_MIN) * COS_MID_LAT;
  const rawH = LAT_MAX - LAT_MIN;
  const scale = Math.min(usableW / rawW, usableH / rawH);
  const drawW = rawW * scale;
  const drawH = rawH * scale;
  const offsetX = PAD_X + (usableW - drawW) * 0.5;
  const offsetY = PAD_Y + (usableH - drawH) * 0.5;

  const x = offsetX + (lon - LON_MIN) * COS_MID_LAT * scale;
  const y = offsetY + (LAT_MAX - lat) * scale;
  return [Number(x.toFixed(1)), Number(y.toFixed(1))];
}

function ringToSvgPath(ring: readonly number[]): string {
  const step = ring.length > 80 ? 4 : 2;
  const parts: string[] = [];
  for (let i = 0; i + 1 < ring.length; i += step) {
    const [x, y] = projectRadarCoord(ring[i + 1], ring[i]);
    parts.push(`${parts.length === 0 ? 'M' : 'L'}${x} ${y}`);
  }
  if (ring.length >= 2) {
    const [x0, y0] = projectRadarCoord(ring[1], ring[0]);
    parts.push(`L${x0} ${y0} Z`);
  }
  return parts.join(' ');
}

export const RADAR_PROVINCE_PATHS: readonly { readonly name: string; readonly d: string }[] =
  Object.entries(GEO_PROVINCES).map(([name, ring]) => ({
    name,
    d: ringToSvgPath(ring),
  }));

export const RADAR_ENCLAVE_PATHS: readonly string[] = GEO_ENCLAVES.map((ring) =>
  ringToSvgPath(ring)
);

export const RADAR_LEGEND: readonly {
  readonly band: Exclude<RadarIntensityBand, 'dry'>;
  readonly label: string;
  readonly color: string;
}[] = [
  { band: 'drizzle', label: 'Mist', color: '#4db8d8' },
  { band: 'light', label: 'Light', color: '#38d399' },
  { band: 'moderate', label: 'Mod', color: '#f5b449' },
  { band: 'heavy', label: 'Heavy', color: '#f9734b' },
  { band: 'storm', label: 'Storm', color: '#ec4899' },
];

export function classifyRadarBand(mmPerHour: number): {
  band: RadarIntensityBand;
  color: string;
  radius: number;
} {
  if (mmPerHour >= 9) return { band: 'storm', color: '#ec4899', radius: 19 };
  if (mmPerHour >= 5) return { band: 'heavy', color: '#f9734b', radius: 16.5 };
  if (mmPerHour >= 2.2) return { band: 'moderate', color: '#f5b449', radius: 14 };
  if (mmPerHour >= 0.4) return { band: 'light', color: '#38d399', radius: 11.5 };
  if (mmPerHour >= 0.1) return { band: 'drizzle', color: '#4db8d8', radius: 8.5 };
  return { band: 'dry', color: '#64748b', radius: 3.5 };
}

function conditionToRadarBase(
  k: WeatherConditionKey,
  seed: number
): {
  mmPerHour: number;
  cloudCover: number;
} {
  const jitter = ((seed * 37) % 11) / 10;
  switch (k) {
    case 'storm':
      return { mmPerHour: 7.5 + jitter * 5.2, cloudCover: 88 };
    case 'rain':
      return { mmPerHour: 2.1 + jitter * 3.4, cloudCover: 78 };
    case 'fog':
      return { mmPerHour: 0.25 + jitter * 0.25, cloudCover: 74 };
    case 'cloud':
      return { mmPerHour: jitter > 0.65 ? 0.15 : 0, cloudCover: 64 };
    case 'partly':
      return { mmPerHour: 0, cloudCover: 34 };
    case 'wind':
      return { mmPerHour: 0, cloudCover: 22 };
    default:
      return { mmPerHour: 0, cloudCover: 10 };
  }
}

function compassDirection(deg: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;
  const norm = ((deg % 360) + 360) % 360;
  return dirs[Math.round(norm / 45) % 8];
}

/**
 * Build an instantaneous or forecasted South African precipitation radar sweep
 * frame for the selected month, forecast hour, active landmark, and optional live sample.
 */
export function buildPrecipitationRadarFrame({
  month,
  hour,
  activeIndex,
  liveSample,
  forecastOffsetHours = 0,
}: {
  month: number;
  hour: number;
  activeIndex: number;
  liveSample?: LiveWeatherSample;
  forecastOffsetHours?: number;
}): PrecipitationRadarFrame {
  const safeIndex = Math.max(0, Math.min(LANDMARKS.length - 1, activeIndex));
  const clampedOffset = Math.max(
    0,
    Math.min(12, Number.isFinite(forecastOffsetHours) ? forecastOffsetHours : 0)
  );
  const targetHour = (((hour + clampedOffset) % 24) + 24) % 24;
  const activeLandmark = LANDMARKS[safeIndex];
  const [actLat, actLon] = activeLandmark.coords;
  const livePrecip = liveSample
    ? Math.max(
        liveSample.precipitation,
        liveSample.code >= 95 ? 9.2 : liveSample.code >= 80 ? 3.2 : liveSample.code >= 51 ? 0.9 : 0
      )
    : null;

  // Drift vector based on synoptic flow when scrubbing future radar frames
  const windDeg = liveSample ? liveSample.windDirection : 250;
  const driftRad = ((windDeg + 180) * Math.PI) / 180;
  const driftScaleDeg = clampedOffset * 0.14;
  const driftLat = Math.cos(driftRad) * driftScaleDeg;
  const driftLon = Math.sin(driftRad) * driftScaleDeg;

  let wetStationCount = 0;
  let maxMmPerHour = 0;

  const cells: RadarEchoCell[] = LANDMARKS.map((lm, i) => {
    const [baseLat, baseLon] = lm.coords;
    const isProjected = clampedOffset > 0.05;
    const lat = isProjected ? baseLat + driftLat * 0.55 : baseLat;
    const lon = isProjected ? baseLon + driftLon * 0.55 : baseLon;
    const [x, y] = projectRadarCoord(lat, lon);
    const modeled = conditionToRadarBase(
      getMonthCondition(i, month, targetHour).k,
      i + Math.round(targetHour)
    );
    let mmPerHour = modeled.mmPerHour;
    let cloudCover = modeled.cloudCover;

    if (liveSample && livePrecip !== null) {
      const liveFade = clampedOffset > 0 ? Math.max(0.25, 1 - clampedOffset * 0.065) : 1;
      if (i === safeIndex) {
        mmPerHour = clampedOffset > 0 ? Math.max(mmPerHour, livePrecip * liveFade) : livePrecip;
        cloudCover = liveSample.cloudCover;
      } else {
        const distDeg = Math.hypot(baseLat - actLat, baseLon - actLon);
        if (distDeg < 2.4 && livePrecip > 0.2) {
          const blend = (1 - distDeg / 2.4) * liveFade;
          mmPerHour = Math.max(mmPerHour, livePrecip * blend * 0.72);
        }
      }
    }

    if (clampedOffset > 0 && mmPerHour > 0.1) {
      const pulse = 0.85 + 0.3 * Math.sin(clampedOffset * 0.65 + i * 0.9);
      mmPerHour *= pulse;
    }

    mmPerHour = Number(mmPerHour.toFixed(1));
    const { band, color, radius } = classifyRadarBand(mmPerHour);
    if (mmPerHour >= 0.1) wetStationCount++;
    if (mmPerHour > maxMmPerHour) maxMmPerHour = mmPerHour;

    return {
      index: i,
      name: lm.k,
      lat,
      lon,
      x,
      y,
      mmPerHour,
      band,
      color,
      radius,
      cloudCover,
      isActive: i === safeIndex,
    };
  });

  const activeCell = cells[safeIndex];
  const horizonTag =
    clampedOffset > 0 ? `+${Math.round(clampedOffset)}h` : liveSample ? 'Live' : 'Model';
  let headline: string;
  if (activeCell.mmPerHour >= 0.1) {
    headline = `${horizonTag} echo · ${activeCell.mmPerHour.toFixed(1)} mm/h`;
  } else if (wetStationCount > 0) {
    headline = `${horizonTag} · ${wetStationCount} active radar ${wetStationCount === 1 ? 'cell' : 'cells'}`;
  } else {
    headline =
      clampedOffset > 0 ? `${horizonTag} forecast · clear skies` : 'Dry radar sweep · clear skies';
  }

  const windLabel = liveSample
    ? `${compassDirection(liveSample.windDirection)} ${Math.round(liveSample.windSpeed)} km/h`
    : null;

  return {
    cells,
    activeCell,
    wetStationCount,
    maxMmPerHour: Number(maxMmPerHour.toFixed(1)),
    headline,
    windLabel,
    forecastOffsetHours: clampedOffset,
  };
}
