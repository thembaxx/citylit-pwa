export interface ConstellationStar {
  readonly id: string;
  readonly name: string;
  readonly raHours: number;
  readonly decDeg: number;
  readonly mag: number;
  readonly tint: string;
}

export interface ConstellationSpec {
  readonly id: string;
  readonly name: string;
  readonly cultureNote: string;
  readonly stars: readonly ConstellationStar[];
  readonly edges: readonly (readonly [number, number])[];
}

export const SOUTHERN_CONSTELLATIONS: readonly ConstellationSpec[] = [
  {
    id: 'crux',
    name: 'Crux (Southern Cross)',
    cultureNote: 'Circumpolar southern signpost rising above Cape & Karoo horizons',
    stars: [
      { id: 'acrux', name: 'Acrux', raHours: 12.443, decDeg: -63.099, mag: 0.77, tint: '#bfe3ff' },
      {
        id: 'mimosa',
        name: 'Mimosa',
        raHours: 12.795,
        decDeg: -59.689,
        mag: 1.25,
        tint: '#cfeaff',
      },
      {
        id: 'gacrux',
        name: 'Gacrux',
        raHours: 12.519,
        decDeg: -57.113,
        mag: 1.63,
        tint: '#ffd2a1',
      },
      { id: 'imai', name: 'Imai', raHours: 12.252, decDeg: -58.749, mag: 2.79, tint: '#dceeff' },
      {
        id: 'eps-cru',
        name: 'Ginan',
        raHours: 12.356,
        decDeg: -60.401,
        mag: 3.59,
        tint: '#ffd9ad',
      },
    ],
    edges: [
      [0, 2],
      [1, 3],
      [3, 4],
    ],
  },
  {
    id: 'centaurus',
    name: 'Centaurus',
    cultureNote: 'Pointer stars Alpha & Beta Centauri lead the eye straight to Crux',
    stars: [
      {
        id: 'alpha-cen',
        name: 'Rigil Kentaurus',
        raHours: 14.66,
        decDeg: -60.834,
        mag: -0.01,
        tint: '#fff0c8',
      },
      { id: 'hadar', name: 'Hadar', raHours: 14.064, decDeg: -60.373, mag: 0.61, tint: '#bfe1ff' },
      {
        id: 'menkent',
        name: 'Menkent',
        raHours: 14.111,
        decDeg: -36.37,
        mag: 2.06,
        tint: '#ffd8a8',
      },
      {
        id: 'muhlifain',
        name: 'Muhlifain',
        raHours: 12.692,
        decDeg: -48.96,
        mag: 2.17,
        tint: '#e4f0ff',
      },
    ],
    edges: [
      [0, 1],
      [1, 3],
      [3, 2],
      [2, 1],
    ],
  },
  {
    id: 'scorpius',
    name: 'Scorpius',
    cultureNote: 'Sweeps high across the South African winter zenith in the Milky Way core',
    stars: [
      {
        id: 'antares',
        name: 'Antares',
        raHours: 16.49,
        decDeg: -26.432,
        mag: 0.96,
        tint: '#ff9e78',
      },
      {
        id: 'graffias',
        name: 'Graffias',
        raHours: 16.091,
        decDeg: -19.805,
        mag: 2.62,
        tint: '#cfe7ff',
      },
      {
        id: 'dschubba',
        name: 'Dschubba',
        raHours: 16.005,
        decDeg: -22.622,
        mag: 2.32,
        tint: '#cae4ff',
      },
      {
        id: 'larawag',
        name: 'Larawag',
        raHours: 16.836,
        decDeg: -34.293,
        mag: 2.29,
        tint: '#ffd39d',
      },
      {
        id: 'sargas',
        name: 'Sargas',
        raHours: 17.622,
        decDeg: -42.998,
        mag: 1.87,
        tint: '#ffefc7',
      },
      { id: 'shaula', name: 'Shaula', raHours: 17.56, decDeg: -37.104, mag: 1.63, tint: '#bfe1ff' },
    ],
    edges: [
      [1, 2],
      [2, 0],
      [0, 3],
      [3, 4],
      [4, 5],
    ],
  },
  {
    id: 'orion',
    name: 'Orion',
    cultureNote: 'Stands upside-down over South African summer nights with Rigel aloft',
    stars: [
      {
        id: 'betelgeuse',
        name: 'Betelgeuse',
        raHours: 5.919,
        decDeg: 7.407,
        mag: 0.5,
        tint: '#ffb088',
      },
      { id: 'rigel', name: 'Rigel', raHours: 5.242, decDeg: -8.202, mag: 0.13, tint: '#bfe3ff' },
      {
        id: 'bellatrix',
        name: 'Bellatrix',
        raHours: 5.419,
        decDeg: 6.35,
        mag: 1.64,
        tint: '#cfe7ff',
      },
      {
        id: 'alnitak',
        name: 'Alnitak',
        raHours: 5.679,
        decDeg: -1.943,
        mag: 1.77,
        tint: '#c5e2ff',
      },
      {
        id: 'alnilam',
        name: 'Alnilam',
        raHours: 5.603,
        decDeg: -1.202,
        mag: 1.69,
        tint: '#c5e2ff',
      },
      {
        id: 'mintaka',
        name: 'Mintaka',
        raHours: 5.533,
        decDeg: -0.299,
        mag: 2.23,
        tint: '#d4ebff',
      },
      { id: 'saiph', name: 'Saiph', raHours: 5.796, decDeg: -9.67, mag: 2.09, tint: '#cbe6ff' },
    ],
    edges: [
      [0, 2],
      [2, 5],
      [5, 4],
      [4, 3],
      [3, 0],
      [5, 1],
      [1, 6],
      [6, 3],
    ],
  },
  {
    id: 'carina',
    name: 'Carina',
    cultureNote: 'Anchored by Canopus, the second-brightest star in the night sky',
    stars: [
      {
        id: 'canopus',
        name: 'Canopus',
        raHours: 6.399,
        decDeg: -52.696,
        mag: -0.74,
        tint: '#fff5dc',
      },
      {
        id: 'miaplacidus',
        name: 'Miaplacidus',
        raHours: 9.22,
        decDeg: -69.717,
        mag: 1.68,
        tint: '#e4f0ff',
      },
      { id: 'avior', name: 'Avior', raHours: 8.375, decDeg: -59.509, mag: 1.86, tint: '#ffd6a4' },
      {
        id: 'aspidiske',
        name: 'Aspidiske',
        raHours: 9.285,
        decDeg: -59.275,
        mag: 2.25,
        tint: '#eef6ff',
      },
    ],
    edges: [
      [0, 2],
      [2, 1],
      [2, 3],
    ],
  },
];

const DEG2RAD = Math.PI / 180;

/**
 * Approximate Local Sidereal Time (degrees, 0..360) for a given local clock hour,
 * site longitude, and calendar month (1..12).
 */
export function computeLocalSiderealDeg(hour: number, lonDeg = 24, month = 6): number {
  const dayOfYear = ((Math.max(1, Math.min(12, month)) - 1) * 30.4 + 15) % 365;
  // Vernal equinox ~ day 80, LST at 00:00 rises ~0.9856 deg/day from ~180 deg at equinox
  const midnightGst = (100 + dayOfYear * 0.9856) % 360;
  const lst = midnightGst + hour * 15.041 + lonDeg * 0.15;
  return ((lst % 360) + 360) % 360;
}

/**
 * Convert equatorial sky coordinates (RA hours, Dec deg) into Three.js Y-up
 * unit sky-dome Cartesian coordinates (`-Z` North, `+X` East, `+Y` Zenith).
 */
export function equatorialToSkyVec3(
  raHours: number,
  decDeg: number,
  lstDeg: number,
  latDeg = -30,
  radius = 100,
  out?: [x: number, y: number, z: number]
): readonly [number, number, number] {
  const haRad = (lstDeg - raHours * 15) * DEG2RAD;
  const decRad = decDeg * DEG2RAD;
  const latRad = latDeg * DEG2RAD;

  const sinAlt =
    Math.sin(decRad) * Math.sin(latRad) + Math.cos(decRad) * Math.cos(latRad) * Math.cos(haRad);
  const cosAlt = Math.max(1e-5, Math.sqrt(Math.max(0, 1 - sinAlt * sinAlt)));
  const sinAz = (-Math.cos(decRad) * Math.sin(haRad)) / cosAlt;
  const cosAz =
    (Math.sin(decRad) - Math.sin(latRad) * sinAlt) / (Math.max(1e-5, Math.cos(latRad)) * cosAlt);

  const x = radius * cosAlt * sinAz;
  const y = radius * sinAlt;
  const z = -radius * cosAlt * cosAz;
  if (out) {
    out[0] = x;
    out[1] = y;
    out[2] = z;
    return out;
  }
  return [x, y, z];
}

export interface VisibleConstellationInfo {
  readonly id: string;
  readonly name: string;
  readonly cultureNote: string;
  readonly altitudeDeg: number;
  readonly brightestStar: string;
}

export function getVisibleConstellations(
  hour: number,
  latDeg = -30,
  lonDeg = 24,
  month = 6
): readonly VisibleConstellationInfo[] {
  const lst = computeLocalSiderealDeg(hour, lonDeg, month);
  const out: VisibleConstellationInfo[] = [];

  for (const c of SOUTHERN_CONSTELLATIONS) {
    let sumY = 0;
    let bestStar = c.stars[0];
    for (const s of c.stars) {
      const [, y] = equatorialToSkyVec3(s.raHours, s.decDeg, lst, latDeg, 1);
      sumY += y;
      if (s.mag < bestStar.mag) bestStar = s;
    }
    const meanSinAlt = sumY / c.stars.length;
    const altDeg = (Math.asin(Math.max(-1, Math.min(1, meanSinAlt))) * 180) / Math.PI;
    if (altDeg >= -4) {
      out.push({
        id: c.id,
        name: c.name,
        cultureNote: c.cultureNote,
        altitudeDeg: Math.round(altDeg),
        brightestStar: bestStar.name,
      });
    }
  }

  return out.sort((a, b) => b.altitudeDeg - a.altitudeDeg);
}
