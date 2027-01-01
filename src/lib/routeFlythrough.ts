import { LANDMARKS } from '../data/landmarks.ts';
import { haversineKm } from '../data/routes.ts';

const SITE_ELEVATIONS_M: Readonly<Record<string, number>> = {
  'Table Mountain': 1085,
  'Union Buildings': 1370,
  'Moses Mabhida Stadium': 18,
  'Nelson Mandela Bridge': 1740,
  'The Big Hole': 1210,
  'Voortrekker Monument': 1420,
  'Cape Point Lighthouse': 238,
  'Bo-Kaap': 95,
  'FNB Stadium (Soccer City)': 1680,
  'Three Rondavels': 1380,
  Baobab: 580,
  'Hole in the Wall': 24,
  'Castle of Good Hope': 15,
  'Drakensberg Amphitheatre': 2680,
  'Palace of the Lost City': 1140,
  'Golden Gate Highlands': 1920,
  'Kruger National Park': 360,
  'Ponte City': 1775,
  'Boulders Beach': 12,
  'Cape Agulhas Lighthouse': 16,
  'Orlando Towers': 1660,
  'Bourke’s Luck Potholes': 1190,
  'Augrabies Falls': 635,
  'SALT Telescope': 1798,
  'Bloukrans Bridge': 216,
  'Pilanesberg Crater': 1240,
  'Robben Island': 18,
  'Chapman’s Peak Drive': 185,
  Isandlwana: 1280,
  'Gariep Dam': 1265,
  'Cradle of Humankind': 1490,
  'Mapungubwe Hill': 515,
  'Kgalagadi Red Dunes': 910,
  'Storms River Mouth': 22,
  'Groot Constantia': 145,
  'Hermanus Whale Watching': 32,
  'iSimangaliso Wetland Park': 14,
  'Sani Pass': 2876,
  Richtersveld: 740,
  'Vredefort Dome': 1410,
  'Hartbeespoort Dam': 1165,
  'Knysna Heads': 58,
  'Donkin Reserve': 68,
  'Constitution Hill': 1765,
  'Nelson Mandela Capture Site': 1120,
  'Addo Elephant National Park': 290,
  'Namaqualand Wildflowers': 780,
  'Apartheid Museum': 1690,
  'Mandela House': 1665,
  'Durban Botanic Gardens': 75,
  'Hector Pieterson Memorial': 1675,
  'Pilgrim’s Rest': 1295,
  'Map of Africa Viewpoint': 215,
  Hogsback: 1320,
  'Valley of Desolation': 1420,
  'God’s Window': 1730,
  'Modjadji Cycad Forest': 820,
  'Clarens Village Square': 1800,
  'Naval Hill & Mandela Statue': 1500,
  'Magoebaskloof Canopy': 1250,
  'Taung Skull Site': 1140,
};

export function getLandmarkElevationM(key: string): number {
  if (key in SITE_ELEVATIONS_M) return SITE_ELEVATIONS_M[key];
  const lm = LANDMARKS.find((item) => item.k === key);
  if (!lm) return 600;
  switch (lm.biome) {
    case 'coastal':
    case 'wetland':
      return 35;
    case 'mountain':
      return 1650;
    case 'desert':
      return 920;
    case 'savannah':
      return 580;
    case 'waterfall':
      return 1120;
    default:
      return 1450;
  }
}

export interface RouteStopTelemetry {
  readonly stopIndex: number;
  readonly key: string;
  readonly elevationM: number;
  readonly cumulativeKm: number;
}

export interface RouteElevationProfile {
  readonly totalKm: number;
  readonly minElevationM: number;
  readonly maxElevationM: number;
  readonly stops: readonly RouteStopTelemetry[];
}

export function computeRouteElevationProfile(
  stopIndices: readonly number[]
): RouteElevationProfile {
  const stops: RouteStopTelemetry[] = [];
  let cumulativeKm = 0;
  let minElevationM = Infinity;
  let maxElevationM = -Infinity;

  for (let i = 0; i < stopIndices.length; i++) {
    const idx = stopIndices[i];
    const lm = LANDMARKS[idx];
    if (!lm) continue;
    if (i > 0) {
      const prev = LANDMARKS[stopIndices[i - 1]];
      if (prev) {
        cumulativeKm += haversineKm(prev.coords, lm.coords);
      }
    }
    const elevationM = getLandmarkElevationM(lm.k);
    if (elevationM < minElevationM) minElevationM = elevationM;
    if (elevationM > maxElevationM) maxElevationM = elevationM;
    stops.push({
      stopIndex: idx,
      key: lm.k,
      elevationM,
      cumulativeKm: Math.round(cumulativeKm),
    });
  }

  return {
    totalKm: Math.round(cumulativeKm),
    minElevationM: Number.isFinite(minElevationM) ? minElevationM : 0,
    maxElevationM: Number.isFinite(maxElevationM) ? maxElevationM : 1000,
    stops,
  };
}

export interface RouteFlythroughSample {
  readonly progress01: number;
  readonly lat: number;
  readonly lon: number;
  readonly elevationM: number;
  readonly distanceKm: number;
  readonly totalKm: number;
  readonly legIndex: number;
  readonly legCount: number;
  readonly fromIndex: number;
  readonly toIndex: number;
  readonly activeStopIndex: number;
  readonly activeStopKey: string;
}

export function sampleRouteFlythrough(
  stopIndices: readonly number[],
  progress01: number
): RouteFlythroughSample {
  const p = Math.max(0, Math.min(1, Number.isFinite(progress01) ? progress01 : 0));
  const profile = computeRouteElevationProfile(stopIndices);
  const validStops = profile.stops;
  if (validStops.length === 0) {
    return {
      progress01: 0,
      lat: -29,
      lon: 24,
      elevationM: 900,
      distanceKm: 0,
      totalKm: 0,
      legIndex: 0,
      legCount: 0,
      fromIndex: 0,
      toIndex: 0,
      activeStopIndex: 0,
      activeStopKey: LANDMARKS[0].k,
    };
  }
  if (validStops.length === 1) {
    const only = validStops[0];
    const lm = LANDMARKS[only.stopIndex];
    return {
      progress01: p,
      lat: lm.coords[0],
      lon: lm.coords[1],
      elevationM: only.elevationM,
      distanceKm: 0,
      totalKm: 0,
      legIndex: 0,
      legCount: 0,
      fromIndex: only.stopIndex,
      toIndex: only.stopIndex,
      activeStopIndex: only.stopIndex,
      activeStopKey: only.key,
    };
  }

  const totalKm = Math.max(1, profile.totalKm);
  const targetKm = p * profile.totalKm;
  let legIndex = validStops.length - 2;
  for (let i = 0; i < validStops.length - 1; i++) {
    if (targetKm <= validStops[i + 1].cumulativeKm) {
      legIndex = i;
      break;
    }
  }

  const from = validStops[legIndex];
  const to = validStops[legIndex + 1];
  const legKm = Math.max(1e-4, to.cumulativeKm - from.cumulativeKm);
  const legT = Math.max(0, Math.min(1, (targetKm - from.cumulativeKm) / legKm));
  const fromLm = LANDMARKS[from.stopIndex];
  const toLm = LANDMARKS[to.stopIndex];

  const lat = fromLm.coords[0] + (toLm.coords[0] - fromLm.coords[0]) * legT;
  const lon = fromLm.coords[1] + (toLm.coords[1] - fromLm.coords[1]) * legT;
  const elevationM = Math.round(from.elevationM + (to.elevationM - from.elevationM) * legT);
  const active = legT < 0.5 ? from : to;

  return {
    progress01: p,
    lat,
    lon,
    elevationM,
    distanceKm: Math.round(targetKm),
    totalKm,
    legIndex,
    legCount: validStops.length - 1,
    fromIndex: from.stopIndex,
    toIndex: to.stopIndex,
    activeStopIndex: active.stopIndex,
    activeStopKey: active.key,
  };
}
