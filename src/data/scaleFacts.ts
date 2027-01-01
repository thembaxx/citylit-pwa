import type { PropScaleGroupId, PropScales } from '../types/citylit';

/**
 * Which dimension a real-world landmark number describes. A bridge can be
 * compared by its arch span or its deck height; a dam by wall height or crest
 * length; a crater or quarry by depth. Keeping the measure explicit prevents a
 * diameter from being presented as a height.
 */
export type ScaleMeasure = 'height' | 'span' | 'length' | 'depth';

/** One seeded, real-world dimension for a landmark diorama. */
export interface ScaleFact {
  /** The real-world magnitude in metres, or null when the sources give none. */
  magnitudeM: number | null;
  /** What the magnitude actually measures. */
  measure: ScaleMeasure;
  /** Short human label, e.g. 'summit height' or 'north pylon'. */
  label: string;
  /**
   * A dot's y coordinate that clearly sits at the top of the modelled group.
   * Omitted when the engine should measure the group itself.
   */
  modelUnits?: number;
  /**
   * Explicit metres-per-unit ratio for this site, when one has been curated.
   * When absent, `siteMetresPerUnit()` derives it from `magnitudeM / modelUnits`.
   * Props stay at ~human scale; terrain compression is disclosed per site.
   */
  metresPerUnit?: number;
}

/**
 * Real-world scale facts keyed by landmark key. Numbers are taken only from
 * the `scale` strings in `landmarkDetails.ts` and the facts in `landmarks.ts`.
 *
 * Convention: props (people, benches, lamps) are authored at ≈ human scale,
 * while terrain is compressed per site — there is no single metres-per-unit
 * constant across dioramas. A magnitude here is the real-world reference, not
 * a model-unit count; Table Mountain deliberately keeps 1086 m / 3 model units.
 */
export const SCALE_FACTS: Readonly<Record<string, ScaleFact>> = {
  'Table Mountain': {
    magnitudeM: 1086,
    measure: 'height',
    label: 'summit height',
    modelUnits: 3,
    metresPerUnit: 362,
  },
  'Union Buildings': {
    magnitudeM: 285,
    measure: 'length',
    label: 'total frontage',
  },
  'Moses Mabhida Stadium': {
    magnitudeM: 106,
    measure: 'height',
    label: 'arch height',
    modelUnits: 7.3,
  },
  'Nelson Mandela Bridge': {
    magnitudeM: 42,
    measure: 'height',
    label: 'north pylon',
    modelUnits: 8.3,
  },
  'The Big Hole': {
    magnitudeM: 215,
    measure: 'depth',
    label: 'visible excavation depth',
  },
  'Voortrekker Monument': {
    magnitudeM: 40,
    measure: 'height',
    label: 'granite monolith height',
  },
  'Cape Point Lighthouse': {
    magnitudeM: 238,
    measure: 'height',
    label: 'upper headland above the sea',
  },
  'Bo-Kaap': {
    magnitudeM: 150,
    measure: 'height',
    label: 'quarter rise on the Signal Hill slope',
  },
  'FNB Stadium (Soccer City)': {
    magnitudeM: 45,
    measure: 'height',
    label: 'bowl roof height',
  },
  'Three Rondavels': {
    magnitudeM: 800,
    measure: 'depth',
    label: 'canyon depth',
  },
  Baobab: {
    magnitudeM: 25,
    measure: 'height',
    label: 'tree height',
  },
  'Hole in the Wall': {
    magnitudeM: 15,
    measure: 'height',
    label: 'arch height',
  },
  'Castle of Good Hope': {
    magnitudeM: 160,
    measure: 'length',
    label: 'width across the bastions',
  },
  'Drakensberg Amphitheatre': {
    magnitudeM: 1200,
    measure: 'height',
    label: 'sheer escarpment face',
  },
  'Palace of the Lost City': {
    magnitudeM: 63,
    measure: 'height',
    label: 'King’s Tower height',
  },
  'Golden Gate Highlands': {
    magnitudeM: 200,
    measure: 'height',
    label: 'buttress rise above the valley',
  },
  'Kruger National Park': {
    magnitudeM: 360000,
    measure: 'length',
    label: 'park length (north–south)',
  },
  'Ponte City': {
    magnitudeM: 173,
    measure: 'height',
    label: 'tower height',
  },
  'Boulders Beach': {
    magnitudeM: 8,
    measure: 'height',
    label: 'granite dome height',
  },
  'Cape Agulhas Lighthouse': {
    magnitudeM: 27,
    measure: 'height',
    label: 'tower height',
  },
  'Orlando Towers': {
    magnitudeM: 100,
    measure: 'height',
    label: 'cooling shell height',
  },
  'Bourke’s Luck Potholes': {
    magnitudeM: 6,
    measure: 'depth',
    label: 'pothole depth',
  },
  'Augrabies Falls': {
    magnitudeM: 56,
    measure: 'height',
    label: 'main drop height',
  },
  'SALT Telescope': {
    magnitudeM: 11.1,
    measure: 'length',
    label: 'primary mirror long axis',
  },
  'Bloukrans Bridge': {
    magnitudeM: 272,
    measure: 'span',
    label: 'main arch span',
  },
  'Pilanesberg Crater': {
    magnitudeM: 24000,
    measure: 'span',
    label: 'circular crater diameter',
  },
  'Robben Island': {
    magnitudeM: 3200,
    measure: 'length',
    label: 'island long axis',
  },
  'Chapman’s Peak Drive': {
    magnitudeM: 9000,
    measure: 'length',
    label: 'route length',
  },
  Isandlwana: {
    magnitudeM: 180,
    measure: 'height',
    label: 'hill rise above the plain',
  },
  'Gariep Dam': {
    magnitudeM: 88,
    measure: 'height',
    label: 'dam wall height',
  },
  'Cradle of Humankind': {
    magnitudeM: 40,
    measure: 'depth',
    label: 'Sterkfontein caves below the surface',
  },
  'Mapungubwe Hill': {
    magnitudeM: 30,
    measure: 'height',
    label: 'mesa rise above the plain',
  },
  'Kgalagadi Red Dunes': {
    magnitudeM: 60,
    measure: 'height',
    label: 'red dune crest above the interdune',
  },
  'Storms River Mouth': {
    magnitudeM: 77,
    measure: 'span',
    label: 'suspension bridge span',
  },
  'Groot Constantia': {
    magnitudeM: 12,
    measure: 'height',
    label: 'manor gable height',
  },
  'Hermanus Whale Watching': {
    magnitudeM: 20,
    measure: 'height',
    label: 'boardwalk above Walker Bay',
  },
  'iSimangaliso Wetland Park': {
    magnitudeM: 280000,
    measure: 'length',
    label: 'protected coastline extent',
  },
  'Sani Pass': {
    magnitudeM: 2876,
    measure: 'height',
    label: 'summit elevation',
  },
  Richtersveld: {
    magnitudeM: 1000,
    measure: 'height',
    label: 'Vandersterrberg ridge above the Orange River',
  },
  'Vredefort Dome': {
    magnitudeM: 300000,
    measure: 'span',
    label: 'original crater diameter',
  },
  'Hartbeespoort Dam': {
    magnitudeM: 59,
    measure: 'height',
    label: 'dam wall height',
  },
  'Knysna Heads': {
    magnitudeM: 100,
    measure: 'height',
    label: 'headland cliff height',
  },
  'Donkin Reserve': {
    magnitudeM: 10,
    measure: 'height',
    label: 'limestone pyramid height',
  },
  'Constitution Hill': {
    magnitudeM: null,
    measure: 'length',
    label: 'court building frontage',
  },
  'Nelson Mandela Capture Site': {
    magnitudeM: 10,
    measure: 'height',
    label: 'tallest steel columns',
  },
  'Addo Elephant National Park': {
    magnitudeM: 4,
    measure: 'height',
    label: 'African elephant shoulder height',
  },
  'Namaqualand Wildflowers': {
    magnitudeM: 0.3,
    measure: 'height',
    label: 'spring daisy height',
  },
  'Apartheid Museum': {
    magnitudeM: null,
    measure: 'length',
    label: 'museum gallery length',
  },
  'Mandela House': {
    magnitudeM: null,
    measure: 'length',
    label: 'house frontage',
  },
  'Durban Botanic Gardens': {
    magnitudeM: null,
    measure: 'height',
    label: 'mature garden tree height',
  },
  'Hector Pieterson Memorial': {
    magnitudeM: null,
    measure: 'height',
    label: 'memorial figure height',
  },
  'Pilgrim’s Rest': {
    magnitudeM: null,
    measure: 'length',
    label: 'historic town main street length',
  },
  'Map of Africa Viewpoint': {
    magnitudeM: null,
    measure: 'length',
    label: 'Kaaimans River meander width',
  },
  Hogsback: {
    magnitudeM: null,
    measure: 'height',
    label: 'Amathole waterfall height',
  },
  'Valley of Desolation': {
    magnitudeM: null,
    measure: 'height',
    label: 'dolerite column height',
  },
  'God’s Window': {
    magnitudeM: 700,
    measure: 'depth',
    label: 'escarpment drop to the Lowveld',
  },
  'Modjadji Cycad Forest': {
    magnitudeM: 13,
    measure: 'height',
    label: 'mature Modjadji cycad height',
  },
  'Clarens Village Square': {
    magnitudeM: null,
    measure: 'length',
    label: 'village square frontage',
  },
  'Naval Hill & Mandela Statue': {
    magnitudeM: 8,
    measure: 'height',
    label: 'bronze statue height',
  },
  'Magoebaskloof Canopy': {
    magnitudeM: 30,
    measure: 'height',
    label: 'canopy bridge height above the gorge',
  },
  'Taung Skull Site': {
    magnitudeM: null,
    measure: 'depth',
    label: 'limestone tufa quarry face',
  },
};

/**
 * One independently tunable prop family. `authored` is the multiplier the
 * builders authored (1 = untouched); `min`/`max` bound how far a user can
 * correct an asset that reads out of proportion with its site.
 */
export interface PropScaleGroupSpec {
  id: PropScaleGroupId;
  label: string;
  hint: string;
  min: number;
  max: number;
  step: number;
  authored: number;
}

/** The prop families the calibration sliders expose, in display order. */
export const PROP_SCALE_GROUPS: readonly PropScaleGroupSpec[] = [
  {
    id: 'human',
    label: 'People',
    hint: 'Foot traffic, performers and gathering figures',
    min: 0.4,
    max: 2,
    step: 0.05,
    authored: 1,
  },
  {
    id: 'vehicle',
    label: 'Vehicles',
    hint: 'Cars, taxis, buses and safari trucks',
    min: 0.4,
    max: 2,
    step: 0.05,
    authored: 1,
  },
  {
    id: 'flora',
    label: 'Flora',
    hint: 'Trees, shrubs and planted canopies',
    min: 0.4,
    max: 2,
    step: 0.05,
    authored: 1,
  },
];

/** Group ids in the same order the sliders render them. */
export const PROP_SCALE_GROUP_IDS: readonly PropScaleGroupId[] = PROP_SCALE_GROUPS.map(
  (group) => group.id
);

/** Neutral calibration: every family keeps the scale its builder authored. */
export const DEFAULT_PROP_SCALES: PropScales = { human: 1, vehicle: 1, flora: 1 };

/** Read one family's spec. */
export function propScaleGroup(id: PropScaleGroupId): PropScaleGroupSpec {
  return PROP_SCALE_GROUPS.find((group) => group.id === id) ?? PROP_SCALE_GROUPS[0];
}

/** Clamp a requested multiplier into its family's supported range. */
export function clampPropScale(id: PropScaleGroupId, value: number): number {
  const spec = propScaleGroup(id);
  if (!Number.isFinite(value)) return spec.authored;
  return Math.min(spec.max, Math.max(spec.min, value));
}

/** Validate whatever came out of storage or the UI into a full calibration. */
export function normalizePropScales(value: unknown): PropScales {
  const source = (value ?? {}) as Partial<Record<PropScaleGroupId, unknown>>;
  const next: PropScales = { ...DEFAULT_PROP_SCALES };
  for (const id of PROP_SCALE_GROUP_IDS) {
    const raw = source[id];
    if (typeof raw === 'number') next[id] = clampPropScale(id, raw);
  }
  return next;
}

/** Present a multiplier as `×1.05`, marking the neutral value as `×1.00`. */
export function formatPropScale(value: number): string {
  if (!Number.isFinite(value)) return '×1.00';
  return `×${value.toFixed(2)}`;
}

/** Reference heights used to turn a magnitude into a familiar comparison. */
export const REFERENCE_HEIGHTS: Readonly<Record<'person' | 'springbok' | 'eiffel', number>> = {
  person: 1.7,
  springbok: 0.9,
  eiffel: 330,
};

/** Read one reference height in metres. */
export function referenceHeightM(kind: 'person' | 'springbok' | 'eiffel'): number {
  return REFERENCE_HEIGHTS[kind];
}

/** Format a magnitude in metres with a deterministic en-ZA thousands separator. */
export function formatMetres(m: number | null): string {
  if (m == null || !Number.isFinite(m)) return '—';
  const rounded = Math.round(m * 10) / 10;
  const [whole, fraction] = String(rounded).split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${grouped}${fraction ? `.${fraction}` : ''} m`;
}

/** Divide a magnitude by a reference, returning 0 for unusable values. */
export function scaleRatio(magnitudeM: number, referenceM: number): number {
  if (!Number.isFinite(magnitudeM) || !Number.isFinite(referenceM)) return 0;
  if (magnitudeM <= 0 || referenceM <= 0) return 0;
  return magnitudeM / referenceM;
}
