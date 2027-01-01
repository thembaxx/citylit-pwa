import { LANDMARKS } from './landmarks.ts';

export const SLICE_HALF = 1.5;

export interface PlaceSliceSpec {
  landmarkName: string;
  landmarkIndex: number;
  province: string;
  /** Constellation coordinate in the Places archipelago (X, Z). */
  gridPos: readonly [number, number];
  subtitle: string;
}

/**
 * 28 curated South African isometric cutaway place slices spaced generously (~5.4+ units
 * apart for 3.0×3.0 blocks, leaving >= 2.4 units of clear negative space around every island).
 */
export const PLACE_SLICE_SPECS: readonly PlaceSliceSpec[] = (() => {
  const entries: Array<{
    name: string;
    pos: [number, number];
    sub: string;
  }> = [
    // Western Cape archipelago (South-West arc)
    {
      name: 'Robben Island',
      pos: [-18.8, 3.2],
      sub: 'Limestone quarry, prison courtyard & harbour ferry slice',
    },
    {
      name: 'Table Mountain',
      pos: [-13.8, 7.2],
      sub: 'Sandstone buttresses, cableway & drifting tablecloth',
    },
    {
      name: 'Cape Point Lighthouse',
      pos: [-14.6, 13.0],
      sub: 'Peninsula headland, red-tipped beacon & Flying Dutchman',
    },
    {
      name: 'Groot Constantia',
      pos: [-8.6, 7.2],
      sub: 'Cape Dutch gables, shade oaks & Constantia vineyards',
    },
    {
      name: 'Boulders Beach',
      pos: [-9.2, 13.0],
      sub: 'Granite boulder cove & African penguin boardwalk',
    },
    {
      name: 'Hermanus Whale Watching',
      pos: [-3.8, 13.4],
      sub: 'Walker Bay cliffside cottages & breaching whales',
    },
    {
      name: 'Cape Agulhas Lighthouse',
      pos: [-3.8, 19.0],
      sub: 'Red-and-white Pharos beacon & two-ocean southern reef',
    },
    {
      name: 'Knysna Heads',
      pos: [1.8, 12.8],
      sub: 'Twin lagoon cliffs & turquoise marina sailboats',
    },

    // Northern Cape & West interior
    {
      name: 'Richtersveld',
      pos: [-14.8, -3.4],
      sub: 'Namaqualand wildflower bloom, windpump & quiver trees',
    },
    {
      name: 'Augrabies Falls',
      pos: [-9.6, -8.2],
      sub: 'Orange River granite gorge & plunging canyon spray',
    },
    {
      name: 'Taung Skull Site',
      pos: [-9.8, -13.8],
      sub: 'Tufa limestone quarry cliff, fossil alcove & heritage plaza',
    },
    {
      name: 'The Big Hole',
      pos: [-4.2, -2.0],
      sub: 'Stepped kimberlite diamond crater, headframe & emerald lake',
    },

    // Free State & North West
    {
      name: 'Gariep Dam',
      pos: [1.8, 6.2],
      sub: 'Curved Orange River arch dam, spillway & reservoir',
    },
    {
      name: 'Golden Gate Highlands',
      pos: [7.0, 1.8],
      sub: 'Fluted golden sandstone spires & cliffside lookout',
    },
    {
      name: 'Clarens Village Square',
      pos: [18.4, 7.2],
      sub: 'Sandstone gallery cottages, green & Maluti backdrop',
    },
    {
      name: 'Palace of the Lost City',
      pos: [-3.8, -8.0],
      sub: 'Turquoise mosaic domes & Valley of Waves lagoon',
    },

    // Gauteng cluster
    {
      name: 'Cradle of Humankind',
      pos: [2.0, -6.8],
      sub: 'Maropeng mound & glowing subterranean dolomite cavern',
    },
    {
      name: 'Orlando Towers',
      pos: [1.8, -0.6],
      sub: 'Painted Soweto cooling towers, pitch & township crossroads',
    },
    {
      name: 'Union Buildings',
      pos: [7.6, -6.8],
      sub: 'Baker colonnade, terraced lawns & purple jacarandas',
    },

    // Eastern Cape
    {
      name: 'Storms River Mouth',
      pos: [7.4, 12.4],
      sub: 'Tsitsikamma forest gorge, suspension bridge & amber estuary',
    },
    {
      name: 'Hole in the Wall',
      pos: [13.0, 10.8],
      sub: 'Wild Coast arched basalt sea stack & coastal rondavels',
    },

    // KwaZulu-Natal
    {
      name: 'Sani Pass',
      pos: [12.8, 4.6],
      sub: 'Escarpment 4x4 hairpin switchbacks & border chalet',
    },
    {
      name: 'Drakensberg Amphitheatre',
      pos: [12.4, -1.6],
      sub: 'Basalt amphitheatre wall & multi-tier Tugela cascade',
    },
    {
      name: 'iSimangaliso Wetland Park',
      pos: [18.2, 1.4],
      sub: 'Estuary hippos, barrier dunes & turquoise surf',
    },

    // Mpumalanga & Limpopo
    {
      name: 'Three Rondavels',
      pos: [13.4, -7.8],
      sub: 'Blyde Canyon quartzite huts & emerald gorge river',
    },
    {
      name: 'God’s Window',
      pos: [18.8, -12.4],
      sub: 'Escarpment cliff balcony, cloud forest & Lowveld mist',
    },
    {
      name: 'Kruger National Park',
      pos: [18.6, -6.4],
      sub: 'Red bushveld safari track & elephant waterhole',
    },
    {
      name: 'Mapungubwe Hill',
      pos: [8.2, -12.6],
      sub: 'Ancient royal sandstone mesa & swollen baobab crown',
    },
  ];

  return entries.map((e) => {
    const idx = LANDMARKS.findIndex((lm) => lm.k === e.name);
    const meta = LANDMARKS[Math.max(0, idx)];
    return {
      landmarkName: e.name,
      landmarkIndex: Math.max(0, idx),
      province: meta.c.split(' · ')[1] ?? 'South Africa',
      gridPos: e.pos,
      subtitle: e.sub,
    };
  });
})();
