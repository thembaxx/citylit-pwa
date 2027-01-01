/**
 * A curated chronology for the atlas.
 *
 * Each landmark gets one headline date: the moment its story really starts —
 * the formation of the land for natural sites, the founding or opening date
 * for built ones. It is deliberately editorial, not exhaustive: the full
 * layered history still lives in `LANDMARK_DETAILS[key].era`.
 *
 * Years are calendar years (negative counts back from 1 CE), which keeps the
 * whole 2.5-billion-year arc sortable with one number. Seasonal and undated
 * places use `year: null` and appear at the end of their chapter.
 */

export type EraChapterId =
  | 'deep-time'
  | 'first-peoples'
  | 'colonial'
  | 'union'
  | 'apartheid'
  | 'democracy';

export interface EraChapter {
  id: EraChapterId;
  /** Small uppercase kicker above the chapter title. */
  kicker: string;
  title: string;
  /** Human-readable span shown beside the kicker. */
  span: string;
  blurb: string;
}

export interface LandmarkEra {
  /** Key from `LANDMARKS`. */
  key: string;
  chapter: EraChapterId;
  /**
   * Calendar year of the headline story. Negative values count back from 1 CE,
   * so -500_000_000 is roughly 500 million years ago. `null` means seasonal or
   * undated, which sorts after the dated entries in its chapter.
   */
  year: number | null;
  /** Compact rail label, e.g. "~500 Ma", "1666" or "Every spring". */
  when: string;
}

/** Chapters in chronological order. */
export const ERA_CHAPTERS: readonly EraChapter[] = [
  {
    id: 'deep-time',
    kicker: 'Before people',
    title: 'Deep time',
    span: '2.5 billion – 2.6 million years ago',
    blurb:
      'Cratons, craters and quartzite ranges older than the dinosaurs — the rock that became South Africa.',
  },
  {
    id: 'first-peoples',
    kicker: 'First peoples',
    title: 'Cradle & kingdom',
    span: '~2.5 million – 1,000 years ago',
    blurb:
      'Hominin fossils, ancient baobabs, Nama herders and the gold trade that made Mapungubwe a kingdom.',
  },
  {
    id: 'colonial',
    kicker: 'Colonial Cape',
    title: 'Trade, farms & frontiers',
    span: '1652 – 1910',
    blurb:
      'A refreshment station becomes a colony: castles, wine estates, mission towns and the mineral rushes that drew the map.',
  },
  {
    id: 'union',
    kicker: 'Union & industry',
    title: 'A modern state',
    span: '1910 – 1948',
    blurb:
      'Baker’s sandstone government, new mountain passes and the first national parks of the young Union.',
  },
  {
    id: 'apartheid',
    kicker: 'Apartheid & resistance',
    title: 'The struggle for freedom',
    span: '1948 – 1994',
    blurb: 'Separate cities, a prison island and the memorials that keep the resistance in view.',
  },
  {
    id: 'democracy',
    kicker: 'Democracy & now',
    title: 'A living atlas',
    span: '1994 – today',
    blurb:
      'Constitutional courts, stadiums and telescopes — and the spring flowers that come back every year.',
  },
];

export const LANDMARK_ERAS: readonly LandmarkEra[] = [
  // Deep time — oldest first.
  { key: 'Bourke’s Luck Potholes', chapter: 'deep-time', year: -2_500_000_000, when: '~2.5 Ga' },
  { key: 'Three Rondavels', chapter: 'deep-time', year: -2_100_000_000, when: '~2.1 Ga' },
  { key: 'Vredefort Dome', chapter: 'deep-time', year: -2_023_000_000, when: '2.023 Ga' },
  { key: 'Augrabies Falls', chapter: 'deep-time', year: -1_800_000_000, when: '~1.8 Ga' },
  { key: 'Pilanesberg Crater', chapter: 'deep-time', year: -1_200_000_000, when: '~1.2 Ga' },
  { key: 'Table Mountain', chapter: 'deep-time', year: -500_000_000, when: '~500 Ma' },
  { key: 'Knysna Heads', chapter: 'deep-time', year: -450_000_000, when: '~450 Ma' },
  { key: 'Storms River Mouth', chapter: 'deep-time', year: -450_000_000, when: '~450 Ma' },
  { key: 'Hole in the Wall', chapter: 'deep-time', year: -260_000_000, when: '~260 Ma' },
  { key: 'Golden Gate Highlands', chapter: 'deep-time', year: -200_000_000, when: '~200 Ma' },
  { key: 'Drakensberg Amphitheatre', chapter: 'deep-time', year: -182_000_000, when: '~182 Ma' },
  { key: 'Valley of Desolation', chapter: 'deep-time', year: -180_000_000, when: '~180 Ma' },
  { key: 'Kgalagadi Red Dunes', chapter: 'deep-time', year: -2_600_000, when: 'Quaternary' },
  { key: 'Hogsback', chapter: 'deep-time', year: null, when: 'Ancient' },
  { key: 'Map of Africa Viewpoint', chapter: 'deep-time', year: null, when: 'Ancient' },
  { key: 'God’s Window', chapter: 'deep-time', year: null, when: 'Ancient' },
  { key: 'Magoebaskloof Canopy', chapter: 'deep-time', year: null, when: 'Ancient' },

  // First peoples and early kingdoms.
  { key: 'Cradle of Humankind', chapter: 'first-peoples', year: -2_500_000, when: '~2.5 Ma' },
  { key: 'Taung Skull Site', chapter: 'first-peoples', year: -2_500_000, when: '~2.5 Ma' },
  { key: 'Modjadji Cycad Forest', chapter: 'first-peoples', year: -200_000, when: '~200 ka' },
  { key: 'Richtersveld', chapter: 'first-peoples', year: 0, when: '2,000+ yrs' },
  { key: 'Baobab', chapter: 'first-peoples', year: 525, when: '~1,500 yrs' },
  { key: 'Mapungubwe Hill', chapter: 'first-peoples', year: 1075, when: '1075' },

  // Colonial Cape and the interior.
  { key: 'Castle of Good Hope', chapter: 'colonial', year: 1666, when: '1666' },
  { key: 'Groot Constantia', chapter: 'colonial', year: 1685, when: '1685' },
  { key: 'Bo-Kaap', chapter: 'colonial', year: 1760, when: '1760s' },
  { key: 'Donkin Reserve', chapter: 'colonial', year: 1820, when: '1820' },
  { key: 'Cape Agulhas Lighthouse', chapter: 'colonial', year: 1848, when: '1848' },
  { key: 'Durban Botanic Gardens', chapter: 'colonial', year: 1849, when: '1849' },
  { key: 'Cape Point Lighthouse', chapter: 'colonial', year: 1860, when: '1860' },
  { key: 'The Big Hole', chapter: 'colonial', year: 1871, when: '1871' },
  { key: 'Pilgrim’s Rest', chapter: 'colonial', year: 1873, when: '1873' },
  { key: 'Isandlwana', chapter: 'colonial', year: 1879, when: '1879' },
  { key: 'Kruger National Park', chapter: 'colonial', year: 1898, when: '1898' },

  // Union and industry.
  { key: 'Union Buildings', chapter: 'union', year: 1910, when: '1910' },
  { key: 'Clarens Village Square', chapter: 'union', year: 1912, when: '1912' },
  { key: 'Sani Pass', chapter: 'union', year: 1913, when: '1913' },
  { key: 'Chapman’s Peak Drive', chapter: 'union', year: 1915, when: '1915' },
  { key: 'Hartbeespoort Dam', chapter: 'union', year: 1918, when: '1918' },
  { key: 'Hermanus Whale Watching', chapter: 'union', year: 1920, when: '1920s' },
  { key: 'Addo Elephant National Park', chapter: 'union', year: 1931, when: '1931' },
  { key: 'Voortrekker Monument', chapter: 'union', year: 1937, when: '1937' },
  { key: 'Mandela House', chapter: 'union', year: 1945, when: '1945' },

  // Apartheid and resistance.
  { key: 'Orlando Towers', chapter: 'apartheid', year: 1951, when: '1951' },
  { key: 'Robben Island', chapter: 'apartheid', year: 1961, when: '1961' },
  { key: 'Nelson Mandela Capture Site', chapter: 'apartheid', year: 1962, when: '1962' },
  { key: 'Gariep Dam', chapter: 'apartheid', year: 1972, when: '1972' },
  { key: 'Ponte City', chapter: 'apartheid', year: 1975, when: '1975' },
  { key: 'Hector Pieterson Memorial', chapter: 'apartheid', year: 1976, when: '1976' },
  { key: 'Boulders Beach', chapter: 'apartheid', year: 1982, when: '1982' },
  { key: 'Bloukrans Bridge', chapter: 'apartheid', year: 1984, when: '1984' },
  { key: 'FNB Stadium (Soccer City)', chapter: 'apartheid', year: 1989, when: '1989' },
  { key: 'Palace of the Lost City', chapter: 'apartheid', year: 1992, when: '1992' },

  // Democracy and today.
  { key: 'iSimangaliso Wetland Park', chapter: 'democracy', year: 1999, when: '1999' },
  { key: 'Apartheid Museum', chapter: 'democracy', year: 2001, when: '2001' },
  { key: 'Nelson Mandela Bridge', chapter: 'democracy', year: 2003, when: '2003' },
  { key: 'Constitution Hill', chapter: 'democracy', year: 2004, when: '2004' },
  { key: 'SALT Telescope', chapter: 'democracy', year: 2005, when: '2005' },
  { key: 'Moses Mabhida Stadium', chapter: 'democracy', year: 2009, when: '2009' },
  { key: 'Naval Hill & Mandela Statue', chapter: 'democracy', year: 2012, when: '2012' },
  { key: 'Namaqualand Wildflowers', chapter: 'democracy', year: null, when: 'Every spring' },
];
