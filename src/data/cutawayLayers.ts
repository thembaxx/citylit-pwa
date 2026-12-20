export interface CutawayLayer {
  readonly label: string;
  readonly rangeLabel: string;
  readonly fact: string;
  readonly min: number;
  readonly max: number;
}

const LANDMARK_CUTAWAY_LAYERS: Record<string, readonly CutawayLayer[]> = {
  'Ponte City': [
    {
      label: 'Outer Precast Concrete Shell',
      rangeLabel: '15–36%',
      fact: '24 vertical concrete ribs and 55 exterior balcony bands wrap Africa’s first cylindrical skyscraper (173 m).',
      min: 0.15,
      max: 0.36,
    },
    {
      label: 'Wedge Apartment Rings',
      rangeLabel: '36–58%',
      fact: 'Radial wedge-shaped flats face both Johannesburg streets and the sunlit central shaft for cross-ventilation.',
      min: 0.36,
      max: 0.58,
    },
    {
      label: 'Hollow Central Core',
      rangeLabel: '58–76%',
      fact: 'An open-air inner well drops all 55 storeys straight down to a solid bedrock floor beneath the Berea hill.',
      min: 0.58,
      max: 0.76,
    },
    {
      label: 'Crown Ring & Sky Sign',
      rangeLabel: '76–88%',
      fact: 'Steel lattice catwalks span the open roof parapet beneath the Southern Hemisphere’s largest rooftop sign.',
      min: 0.76,
      max: 0.88,
    },
  ],
  'The Big Hole': [
    {
      label: 'Red Kalahari Sand Rim',
      rangeLabel: '15–34%',
      fact: 'Wind-blown iron-oxide soil and spoil heaps ring the 463 m-wide excavation carved by hand from 1871 to 1914.',
      min: 0.15,
      max: 0.34,
    },
    {
      label: 'Dolerite Sill & Benches',
      rangeLabel: '34–56%',
      fact: 'Stepped benches cut through pale fractured dolerite rock and Karoo shale that once held aerial haul cables.',
      min: 0.34,
      max: 0.56,
    },
    {
      label: 'Kimberlite Pipe Walls',
      rangeLabel: '56–74%',
      fact: 'Near-vertical walls trace the ancient volcanic diatreme that yielded 2,722 kg of diamonds from 22.5 million t of earth.',
      min: 0.56,
      max: 0.74,
    },
    {
      label: 'Flooded Shale Floor',
      rangeLabel: '74–88%',
      fact: 'Groundwater now fills the lowest 40 m of the 215 m-deep pit, leaving roughly 175 m of terraced cliff exposed.',
      min: 0.74,
      max: 0.88,
    },
  ],
  'SALT Telescope': [
    {
      label: 'Geodesic Dome Shell',
      rangeLabel: '15–38%',
      fact: 'A faceted insulated aluminium enclosure rotates silently on air pads to track stars at a fixed 37° tilt.',
      min: 0.15,
      max: 0.38,
    },
    {
      label: 'Open Shutter & Tracker',
      rangeLabel: '38–60%',
      fact: 'The spherical aberration corrector payload glides on an overhead steel bridge while the shutter faces the dark Karoo sky.',
      min: 0.38,
      max: 0.6,
    },
    {
      label: '91-Segment Hex Mirror',
      rangeLabel: '60–76%',
      fact: '91 interchangeable 1 m hexagonal mirrors interlock into an 11.1 × 9.8 m primary array gathering light since 2005.',
      min: 0.6,
      max: 0.76,
    },
    {
      label: 'CCAS Alignment Pier',
      rangeLabel: '76–88%',
      fact: 'A slender adjacent tower houses the centre-of-curvature laser sensor that aligns every mirror facet to sub-micron precision.',
      min: 0.76,
      max: 0.88,
    },
  ],
  'Moses Mabhida Stadium': [
    {
      label: 'Aluminum Louver Facade',
      rangeLabel: '15–42%',
      fact: 'More than 100 vertical fins wrap the pre-cast concrete bowl, shading coastal concourses from Durban humidity.',
      min: 0.15,
      max: 0.42,
    },
    {
      label: 'Suspended PTFE Membrane',
      rangeLabel: '42–66%',
      fact: '46,000 m² of Teflon-coated glass-fibre hangs from the 350 m arch via 95 mm tensioned steel cables.',
      min: 0.42,
      max: 0.66,
    },
    {
      label: 'Split-Y Arch & Pitch',
      rangeLabel: '66–88%',
      fact: 'A hollow steel box-girder arch rises 106 m above the pitch, topped by the SkyCar viewing platform.',
      min: 0.66,
      max: 0.88,
    },
  ],
  'FNB Stadium (Soccer City)': [
    {
      label: 'Calabash Mosaic Shell',
      rangeLabel: '15–44%',
      fact: 'Fibre-reinforced earth-tone panels clad 10 swelling gourd segments divided by recessed vertical light slits.',
      min: 0.15,
      max: 0.44,
    },
    {
      label: 'Ember Ring & Tiered Bowl',
      rangeLabel: '44–70%',
      fact: 'A warm ring of base lights evokes fire beneath an African cooking pot around the steep 94,736-seat bowl.',
      min: 0.44,
      max: 0.7,
    },
    {
      label: 'Cantilevered Roof Ring',
      rangeLabel: '70–88%',
      fact: 'A floating translucent membrane shelters upper seating tiers while opening the centre skyward.',
      min: 0.7,
      max: 0.88,
    },
  ],
  'Table Mountain': [
    {
      label: 'Cape Granite Base',
      rangeLabel: '15–42%',
      fact: 'Weathered 540 Ma granite and Malmesbury shale anchor the lower slopes beneath dense Peninsula fynbos.',
      min: 0.15,
      max: 0.42,
    },
    {
      label: 'Quartzite Cliff Strata',
      rangeLabel: '42–68%',
      fact: 'Near-horizontal beds of resistant Table Mountain sandstone form the steep 600 m vertical buttresses.',
      min: 0.42,
      max: 0.68,
    },
    {
      label: 'Plateau & Tablecloth',
      rangeLabel: '68–88%',
      fact: 'Moist south-easterly winds condense into orographic cloud as they spill over the flat 3 km summit.',
      min: 0.68,
      max: 0.88,
    },
  ],
};

const DEFAULT_CUTAWAY_LAYERS: readonly CutawayLayer[] = [
  {
    label: 'Exterior Envelope',
    rangeLabel: '15–38%',
    fact: 'Scrub past the outer facade and silhouette to reveal primary structural framing and surface materials.',
    min: 0.15,
    max: 0.38,
  },
  {
    label: 'Core Cross-Section',
    rangeLabel: '38–66%',
    fact: 'Slice through the middle axis to inspect internal volumes, terraced levels, and load-bearing strata.',
    min: 0.38,
    max: 0.66,
  },
  {
    label: 'Rear Mass & Foundations',
    rangeLabel: '66–88%',
    fact: 'Deepest section exposes backing walls, foundation plinth geometry, and bedrock anchorage.',
    min: 0.66,
    max: 0.88,
  },
];

export function getCutawayLayersForLandmark(landmarkName: string): readonly CutawayLayer[] {
  return LANDMARK_CUTAWAY_LAYERS[landmarkName] ?? DEFAULT_CUTAWAY_LAYERS;
}

export function getCutawayLayerForDepth(
  landmarkName: string,
  depthRatio: number
): { active: CutawayLayer; index: number; layers: readonly CutawayLayer[] } {
  const layers = getCutawayLayersForLandmark(landmarkName);
  const clamped = Number.isFinite(depthRatio) ? Math.min(0.88, Math.max(0.15, depthRatio)) : 0.54;
  let index = layers.findIndex((layer, i) =>
    i === layers.length - 1 ? clamped >= layer.min : clamped >= layer.min && clamped < layer.max
  );
  if (index < 0) index = 0;
  return { active: layers[index], index, layers };
}
