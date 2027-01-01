import { LANDMARK_DETAILS } from '../data/landmarkDetails.ts';
import { LANDMARKS } from '../data/landmarks.ts';
import type { LandmarkTag } from '../types/citylit';

/**
 * The editorial grammar shared by the landmark diorama and the Places / OSM
 * stages. Each place ships with a title, a narrative, up to three
 * category-tagged highlights (each with a camera focus point) and source
 * links. Keeping it in one resolver means a change to the grammar applies to
 * every stage instead of being hand-maintained per model.
 */
export type PlaceHighlightCategory = 'landmark' | 'history' | 'scale';

export interface PlaceHighlight {
  id: string;
  /** Short category label shown on the marker chip. */
  label: string;
  /** The field note itself. */
  text: string;
  category: PlaceHighlightCategory;
  /** Illustrative position on the place slice — never a surveyed coordinate. */
  focus: readonly [number, number, number];
}

export interface PlaceSource {
  label: string;
  url: string;
}

export interface PlaceEditorial {
  title: string;
  category: string;
  narrative: string;
  tags: readonly LandmarkTag[];
  highlights: readonly PlaceHighlight[];
  sources: readonly PlaceSource[];
  /** Marker positions are editorial, not survey-accurate. */
  positionsAreIllustrative: true;
}

export interface ExplorerEditorialInput {
  label: string;
  detail: string;
  stats: { buildings: number; roads: number; water: number; green: number; elevation: number };
  coords: { lat: number; lon: number };
}

/**
 * Default / Coordinate Explorer marker positions in slice space. Exported so
 * both the Places stage and tests share one canonical coordinate fallback.
 */
export const HIGHLIGHT_FOCUS: ReadonlyArray<readonly [number, number, number]> = [
  [-0.62, 0.98, 0.42],
  [0.18, 1.18, -0.46],
  [0.7, 0.86, 0.28],
];

/**
 * Curated per-slice 3D hotspot coordinates aligned with the landmark structures,
 * wildlife colonies, and geology authored in `placesSliceBuilders.ts`.
 */
export const SLICE_HIGHLIGHT_MAP: Record<
  string,
  ReadonlyArray<readonly [number, number, number]>
> = {
  'Table Mountain': [
    [-0.42, 2.08, 0.36],
    [0.56, 2.05, -0.18],
    [0.04, 1.98, 0.28],
  ],
  'Robben Island': [
    [-0.05, 1.08, 0.26],
    [-0.46, 1.24, -0.42],
    [1.06, 0.96, 0.42],
  ],
  'Cape Point Lighthouse': [
    [-0.34, 1.92, -0.78],
    [-0.14, 1.56, -0.52],
    [0.24, 1.38, -0.42],
  ],
  'Groot Constantia': [
    [-0.62, 1.18, -0.28],
    [-0.18, 1.08, 0.72],
    [0.18, 0.92, 0.35],
  ],
  'Boulders Beach': [
    [0.04, 1.06, 0.16],
    [-0.66, 1.14, -0.26],
    [0.75, 1.18, -0.15],
  ],
  'Hermanus Whale Watching': [
    [0.68, 1.02, 0.54],
    [-0.78, 1.46, -0.22],
    [0.06, 1.04, 0.56],
  ],
  'Knysna Heads': [
    [0.0, 1.15, 0.12],
    [-0.36, 1.04, -0.68],
    [-0.68, 0.98, -0.92],
  ],
  Richtersveld: [
    [0.18, 1.28, -0.56],
    [-0.95, 1.22, 0.12],
    [0.12, 1.12, 0.72],
  ],
  'Augrabies Falls': [
    [0.04, 1.08, 0.08],
    [-0.54, 1.42, 0.24],
    [0.54, 1.48, -0.45],
  ],
  'The Big Hole': [
    [0.18, 1.72, -1.08],
    [0.0, 0.76, 0.0],
    [0.72, 1.48, -0.45],
  ],
  'Gariep Dam': [
    [0.0, 1.32, 0.04],
    [0.46, 1.28, -0.26],
    [0.0, 1.06, 0.34],
  ],
  'Golden Gate Highlands': [
    [-0.08, 1.72, -0.58],
    [-0.36, 1.42, 0.08],
    [0.12, 1.18, 0.72],
  ],
  'Palace of the Lost City': [
    [0.18, 1.76, -0.58],
    [0.16, 1.32, -0.04],
    [-0.12, 0.98, 0.56],
  ],
  'Cradle of Humankind': [
    [-0.45, 1.78, -0.22],
    [0.55, 0.64, 0.42],
    [0.18, 0.72, 0.72],
  ],
  'Orlando Towers': [
    [0.54, 2.02, -0.32],
    [-0.34, 1.34, -0.78],
    [-0.82, 1.18, 0.55],
  ],
  'Union Buildings': [
    [0.0, 1.62, -0.58],
    [0.0, 1.28, -0.26],
    [-1.18, 1.22, 0.14],
  ],
  'Storms River Mouth': [
    [0.05, 1.32, 0.12],
    [-0.58, 1.38, 0.28],
    [0.0, 0.96, 0.62],
  ],
  'Hole in the Wall': [
    [0.46, 1.44, 0.46],
    [-0.78, 1.32, 0.18],
    [0.36, 1.02, 0.34],
  ],
  'Sani Pass': [
    [0.12, 1.56, 0.18],
    [1.02, 2.24, -0.95],
    [-0.74, 1.58, 0.22],
  ],
  'Drakensberg Amphitheatre': [
    [0.14, 1.72, -0.34],
    [-0.42, 1.98, -0.52],
    [0.14, 0.92, 0.32],
  ],
  'iSimangaliso Wetland Park': [
    [-0.08, 1.02, 0.22],
    [-0.08, 1.02, -0.68],
    [-0.95, 1.62, 0.0],
  ],
  'Three Rondavels': [
    [0.0, 2.08, -0.45],
    [-0.96, 1.92, -0.18],
    [0.0, 0.94, 0.88],
  ],
  'Kruger National Park': [
    [0.15, 1.04, 0.56],
    [0.15, 1.18, -0.23],
    [-0.85, 1.24, 0.32],
  ],
  'Mapungubwe Hill': [
    [-0.15, 1.68, -0.12],
    [0.72, 1.38, 0.45],
    [-0.48, 1.48, 0.02],
  ],
  'God’s Window': [
    [0.15, 1.56, 0.04],
    [-0.65, 1.72, -0.68],
    [0.62, 0.98, 0.64],
  ],
  'Clarens Village Square': [
    [0.0, 1.02, 0.42],
    [0.0, 1.24, -0.22],
    [-0.42, 1.58, -0.92],
  ],
  'Taung Skull Site': [
    [0.05, 1.32, -0.16],
    [0.0, 1.04, 0.48],
    [0.0, 1.22, 0.92],
  ],
  'Cape Agulhas Lighthouse': [
    [-0.15, 1.98, -0.35],
    [0.45, 0.96, 0.42],
    [0.18, 0.92, 0.05],
  ],
};

/** Resolve the three highlight marker positions for a landmark or coordinate slice. */
export function getSliceHighlightFocus(
  landmarkIndex: number
): ReadonlyArray<readonly [number, number, number]> {
  const lm = LANDMARKS[landmarkIndex];
  if (!lm) return HIGHLIGHT_FOCUS;
  return SLICE_HIGHLIGHT_MAP[lm.k] ?? HIGHLIGHT_FOCUS;
}

const CATEGORY_LABEL: Record<PlaceHighlightCategory, string> = {
  landmark: 'Field note',
  history: 'Context',
  scale: 'Scale',
};

export const HIGHLIGHT_COLORS: Record<PlaceHighlightCategory, string> = {
  landmark: '#e8b04a',
  history: '#5cd6a9',
  scale: '#a9b9ff',
};

function firstSentence(text: string): string {
  const end = text.search(/[.!?](?:\s|$)/);
  return end < 0 ? text : text.slice(0, end + 1);
}

function wikipediaUrl(title: string): string {
  return `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`;
}

function toHighlights(
  draft: ReadonlyArray<{
    id: string;
    text: string;
    category: PlaceHighlightCategory;
    label?: string;
  }>,
  focusPoints: ReadonlyArray<readonly [number, number, number]> = HIGHLIGHT_FOCUS
): readonly PlaceHighlight[] {
  return draft.slice(0, focusPoints.length).map((item, index) => ({
    id: item.id,
    label: item.label ?? CATEGORY_LABEL[item.category],
    text: item.text,
    category: item.category,
    focus: focusPoints[index] ?? HIGHLIGHT_FOCUS[index],
  }));
}

/** Resolve the editorial payload for a curated landmark index. */
export function resolvePlaceEditorial(landmarkIndex: number): PlaceEditorial | null {
  const lm = LANDMARKS[landmarkIndex];
  if (!lm) return null;
  const detail = LANDMARK_DETAILS[lm.k];

  const draft: Array<{
    id: string;
    text: string;
    category: PlaceHighlightCategory;
  }> = lm.dots.map((dot, index) => ({
    id: `dot-${index}`,
    text: dot[3],
    category: 'landmark',
  }));
  if (detail && draft.length < HIGHLIGHT_FOCUS.length) {
    draft.push({ id: 'context', text: firstSentence(detail.history), category: 'history' });
  }
  if (detail && draft.length < HIGHLIGHT_FOCUS.length) {
    draft.push({ id: 'scale', text: detail.scale, category: 'scale' });
  }

  return {
    title: lm.k,
    category: lm.c,
    narrative: detail?.history ?? lm.f,
    tags: lm.tags,
    highlights: toHighlights(draft, getSliceHighlightFocus(landmarkIndex)),
    sources: [
      { label: 'Wikipedia', url: wikipediaUrl(lm.wikiTitle || lm.k) },
      {
        label: 'OpenStreetMap',
        url: `https://www.openstreetmap.org/?mlat=${lm.coords[0]}&mlon=${lm.coords[1]}#map=13/${lm.coords[0]}/${lm.coords[1]}`,
      },
    ],
    positionsAreIllustrative: true,
  };
}

/** Resolve the same grammar for an on-demand OSM coordinate slice. */
export function resolveExplorerEditorial(input: ExplorerEditorialInput): PlaceEditorial {
  const { label, detail, stats, coords } = input;
  return {
    title: label,
    category: 'Coordinate explorer',
    narrative: detail,
    tags: [],
    highlights: toHighlights([
      {
        id: 'footprint',
        label: 'Footprint',
        category: 'landmark',
        text: `${stats.buildings.toLocaleString()} buildings mapped from real OpenStreetMap footprints.`,
      },
      {
        id: 'streets',
        label: 'Streets',
        category: 'history',
        text: `${stats.roads} mapped roads and paths form the street network of this slice.`,
      },
      {
        id: 'relief',
        label: 'Relief',
        category: 'scale',
        text: `${Math.round(stats.elevation)} m elevation, with open-meteo relief over the surrounding area.`,
      },
    ]),
    sources: [
      {
        label: 'OpenStreetMap',
        url: `https://www.openstreetmap.org/#map=17/${coords.lat}/${coords.lon}`,
      },
    ],
    positionsAreIllustrative: true,
  };
}
