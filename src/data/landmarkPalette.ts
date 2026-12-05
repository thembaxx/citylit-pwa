/**
 * Documented albedo palettes for the procedural landmark dioramas.
 *
 * Research decisions (sources, form notes, what to change) live in
 * docs/LANDMARK-RESEARCH.md §3; the colour values themselves live here so
 * builders, audits and tests can consume them without reading the prose.
 * `builder` names the `export function` in src/three/builders/landmarks{A,B}.ts
 * that owns the diorama.
 */

export interface PaletteEntry {
  /** Surface role the colour is authored for, e.g. "cliff face". */
  readonly role: string;
  readonly hex: string;
}

export interface LandmarkPaletteSpec {
  readonly builder: string;
  readonly entries: readonly PaletteEntry[];
}

export const LANDMARK_PALETTE = {
  'Table Mountain': {
    builder: 'table',
    entries: [
      { role: 'sandstone sunlit', hex: '#aaa394' },
      { role: 'cliff face', hex: '#797a73' },
      { role: 'fissure', hex: '#565d5b' },
      { role: 'fynbos', hex: '#697051' },
      { role: 'cabin graphite', hex: '#444d51' },
      { role: 'summit gravel', hex: '#a89377' },
      { role: 'tablecloth cloud', hex: '#eef3f8' },
    ],
  },
  'Union Buildings': {
    builder: 'union',
    entries: [
      { role: 'sandstone light', hex: '#c5af8a' },
      { role: 'sandstone shade', hex: '#91816b' },
      { role: 'pale trim', hex: '#d6c5a4' },
      { role: 'terracotta roof', hex: '#a96345' },
      { role: 'stone dome', hex: '#b9a888' },
      { role: 'garden green', hex: '#66704a' },
      { role: 'flag', hex: '#007749' },
    ],
  },
  'Moses Mabhida Stadium': {
    builder: 'stadium',
    entries: [
      { role: 'PTFE roof', hex: '#dce1df' },
      { role: 'arch aluminium', hex: '#c6cecf' },
      { role: 'concrete columns', hex: '#909ba0' },
      { role: 'maritime seat teal', hex: '#437783' },
      { role: 'seat ivory', hex: '#e2dfd2' },
      { role: 'red SkyCar', hex: '#b94838' },
      { role: 'pitch', hex: '#3b8a47' },
    ],
  },
  'Nelson Mandela Bridge': {
    builder: 'bridge',
    entries: [
      { role: 'pylon white', hex: '#d4d9d8' },
      { role: 'cable stay', hex: '#bcc6c8' },
      { role: 'asphalt', hex: '#41474b' },
      { role: 'rail-yard steel/gravel', hex: '#6e6960' },
      { role: 'city towers', hex: '#657580' },
      { role: 'lamp warm', hex: '#ffd79a' },
    ],
  },
  'The Big Hole': {
    builder: 'hole',
    entries: [
      { role: 'ochre upper ground', hex: '#a68b61' },
      { role: 'grey cliff', hex: '#787973' },
      { role: 'shadowed lower wall', hex: '#4a4a46' },
      { role: 'sunlit water', hex: '#177c77' },
      { role: 'shadowed water', hex: '#173d3d' },
      { role: 'rust steel', hex: '#8d4e38' },
      { role: 'museum wall', hex: '#e3d9c2' },
    ],
  },
  'Voortrekker Monument': {
    builder: 'voortrekker',
    entries: [
      { role: 'warm granite', hex: '#9d8f78' },
      { role: 'recessed stone', hex: '#685f52' },
      { role: 'upper trim', hex: '#b6a58a' },
      { role: 'yellow glass', hex: '#b69c55' },
      { role: 'dark bronze', hex: '#4d5548' },
      { role: 'plaza', hex: '#b5a486' },
    ],
  },
  'Cape Point Lighthouse': {
    builder: 'capePoint',
    entries: [
      { role: 'aged whitewash', hex: '#d9d5c5' },
      { role: 'iron cap', hex: '#343c3d' },
      { role: 'lamp', hex: '#fff3b0' },
      { role: 'cliff/fynbos olive-grey', hex: '#73755d' },
      { role: 'sea storm', hex: '#28627c' },
      { role: 'sea shallow', hex: '#3fa3b5' },
      { role: 'Dias sand', hex: '#c8b793' },
    ],
  },
  'Bo-Kaap': {
    builder: 'bokaap',
    entries: [
      { role: 'coral', hex: '#d94b64' },
      { role: 'golden', hex: '#c7a43a' },
      { role: 'turquoise', hex: '#30a5ac' },
      { role: 'warm-white trim', hex: '#f1e6d2' },
      { role: 'mosque sage', hex: '#9a9c7a' },
      { role: 'cornice shadow', hex: '#b8a992' },
      { role: 'roof slate', hex: '#4a5058' },
    ],
  },
  'FNB Stadium (Soccer City)': {
    builder: 'soccer',
    entries: [
      { role: 'hero terracotta', hex: '#b77a54' },
      { role: 'pale ochre-sand', hex: '#c99a6b' },
      { role: 'rust', hex: '#944d3e' },
      { role: 'ribs/rim', hex: '#343536' },
      { role: 'roof membrane', hex: '#d5c5a6' },
      { role: 'cream panel', hex: '#cdbfa4' },
    ],
  },
  'Three Rondavels': {
    builder: 'rondavels',
    entries: [
      { role: 'cliff ochre', hex: '#aa6b48' },
      { role: 'bedding buff', hex: '#c0a078' },
      { role: 'crown grass', hex: '#627640' },
      { role: 'forest', hex: '#3b613b' },
      { role: 'water', hex: '#4f7c77' },
      { role: 'rock shadow', hex: '#6d4a33' },
    ],
  },
  Baobab: {
    builder: 'baobab',
    entries: [
      { role: 'bark', hex: '#9a8b82' },
      { role: 'sunlit bark', hex: '#b7a29a' },
      { role: 'furrow', hex: '#71635b' },
      { role: 'leaf', hex: '#6d8d45' },
      { role: 'dry veld', hex: '#b09a58' },
      { role: 'burl', hex: '#857468' },
    ],
  },
  'Hole in the Wall': {
    builder: 'holewall',
    entries: [
      { role: 'rock ochre', hex: '#95724f' },
      { role: 'wet umber', hex: '#5d5047' },
      { role: 'grassy cap', hex: '#536d3f' },
      { role: 'sea', hex: '#497b81' },
      { role: 'foam', hex: '#d6e3dd' },
      { role: 'shale band', hex: '#6b5a4a' },
    ],
  },
  'Castle of Good Hope': {
    builder: 'castle',
    entries: [
      { role: 'De Kat ochre', hex: '#c9a353' },
      { role: 'weathered outer stone', hex: '#887c69' },
      { role: 'pale trim', hex: '#e1d8bd' },
      { role: 'brick parapet', hex: '#635049' },
      { role: 'moat water', hex: '#4f6b6e' },
      { role: 'grass bank', hex: '#71805c' },
      { role: 'roof terracotta', hex: '#8a4932' },
    ],
  },
  'Drakensberg Amphitheatre': {
    builder: 'amphi',
    entries: [
      { role: 'basalt', hex: '#687169' },
      { role: 'basalt light', hex: '#8d938b' },
      { role: 'basalt shadow', hex: '#4e554f' },
      { role: 'summer grass', hex: '#78a84e' },
      { role: 'tussock', hex: '#8d8746' },
      { role: 'falls', hex: '#82b6ba' },
      { role: 'foam', hex: '#e8f6ff' },
    ],
  },
  'Palace of the Lost City': {
    builder: 'palace',
    entries: [
      { role: 'stone', hex: '#b8a581' },
      { role: 'stone shadow', hex: '#8f7d5e' },
      { role: 'teal roof', hex: '#2f8b8c' },
      { role: 'teal deep', hex: '#246f70' },
      { role: 'gold finial', hex: '#c9a54b' },
      { role: 'pool', hex: '#52a8b0' },
      { role: 'planting', hex: '#6d964c' },
    ],
  },
  'Golden Gate Highlands': {
    builder: 'golden',
    entries: [
      { role: 'sandstone gold', hex: '#c99559' },
      { role: 'orange shadow', hex: '#b77b43' },
      { role: 'red band', hex: '#a7674f' },
      { role: 'grass', hex: '#a4a35e' },
      { role: 'stream', hex: '#6e9e9b' },
    ],
  },
  'Kruger National Park': {
    builder: 'kruger',
    entries: [
      { role: 'elephant grey', hex: '#817466' },
      { role: 'dust coat', hex: '#a77857' },
      { role: 'acacia leaf', hex: '#647d52' },
      { role: 'grass', hex: '#bea861' },
      { role: 'water', hex: '#6f9491' },
      { role: 'ivory', hex: '#c0ac83' },
    ],
  },
  'Ponte City': {
    builder: 'ponte',
    entries: [
      { role: 'concrete', hex: '#8a8172' },
      { role: 'balcony band', hex: '#a29785' },
      { role: 'glazing recess', hex: '#607477' },
      { role: 'sign red', hex: '#d74444' },
      { role: 'ground', hex: '#8e8b62' },
    ],
  },
  'Boulders Beach': {
    builder: 'boulders',
    entries: [
      { role: 'granite', hex: '#8d8c82' },
      { role: 'granite light', hex: '#b0a698' },
      { role: 'sea', hex: '#599eab' },
      { role: 'penguin black', hex: '#343a3a' },
      { role: 'penguin white', hex: '#d5d2c4' },
      { role: 'eye patch', hex: '#d0919b' },
      { role: 'scrub', hex: '#73865e' },
    ],
  },
  'Orlando Towers': {
    builder: 'orlando',
    entries: [
      { role: 'concrete', hex: '#a4a798' },
      { role: 'mural teal', hex: '#458f96' },
      { role: 'mural ochre', hex: '#be8655' },
      { role: 'mural coral', hex: '#b85e50' },
      { role: 'grass', hex: '#80965b' },
      { role: 'steel', hex: '#6a7478' },
    ],
  },
  'Augrabies Falls': {
    builder: 'augrabies',
    entries: [
      { role: 'granite shadow', hex: '#796b60' },
      { role: 'granite mid', hex: '#9a7660' },
      { role: 'granite sun', hex: '#b88a65' },
      { role: 'silt water', hex: '#7e8a7d' },
      { role: 'foam', hex: '#dcddd1' },
      { role: 'bark', hex: '#bda474' },
      { role: 'rosette', hex: '#65745d' },
      { role: 'flower', hex: '#c5a447' },
    ],
  },
  'SALT Telescope': {
    builder: 'salt',
    entries: [
      { role: 'cladding', hex: '#d4d5ce' },
      { role: 'dome panel', hex: '#aebfc4' },
      { role: 'seam', hex: '#78868b' },
      { role: 'structure', hex: '#647479' },
      { role: 'mirror', hex: '#819eaa' },
      { role: 'soil', hex: '#a88462' },
      { role: 'scrub', hex: '#73795f' },
    ],
  },
  'Bloukrans Bridge': {
    builder: 'bloukrans',
    entries: [
      { role: 'sunlit concrete', hex: '#aaada6' },
      { role: 'stained concrete', hex: '#858d86' },
      { role: 'asphalt', hex: '#646b66' },
      { role: 'forest', hex: '#596f53' },
      { role: 'foliage light', hex: '#7d8b5f' },
      { role: 'river', hex: '#72968c' },
      { role: 'mist', hex: '#cfd7ce' },
    ],
  },
  'Pilanesberg Crater': {
    builder: 'pilanesberg',
    entries: [
      { role: 'syenite', hex: '#a27c61' },
      { role: 'pale outcrop', hex: '#b89d7b' },
      { role: 'hillside olive', hex: '#7a8059' },
      { role: 'canopy', hex: '#647354' },
      { role: 'dry grass', hex: '#b6a06d' },
      { role: 'water', hex: '#748f8b' },
      { role: 'reflection', hex: '#9aada2' },
    ],
  },
  'Robben Island': {
    builder: 'robben',
    entries: [
      { role: 'tower white', hex: '#d5d4c7' },
      { role: 'lantern red', hex: '#a35c4c' },
      { role: 'daymark black', hex: '#606862' },
      { role: 'prison buff', hex: '#aa987a' },
      { role: 'limestone', hex: '#c3bba3' },
      { role: 'scrub', hex: '#79836a' },
      { role: 'sea', hex: '#6c929c' },
    ],
  },
  'Chapman’s Peak Drive': {
    builder: 'chapman',
    entries: [
      { role: 'sandstone', hex: '#b18460' },
      { role: 'granite', hex: '#918c7c' },
      { role: 'rock shadow', hex: '#706c61' },
      { role: 'asphalt', hex: '#636a64' },
      { role: 'parapet steel', hex: '#a1a79e' },
      { role: 'fynbos', hex: '#798365' },
      { role: 'Atlantic', hex: '#638d9d' },
    ],
  },
  Isandlwana: {
    builder: 'isandlwana',
    entries: [
      { role: 'cliff base', hex: '#8b7d69' },
      { role: 'warm rock', hex: '#a18868' },
      { role: 'deep band', hex: '#716c5d' },
      { role: 'summer grass', hex: '#858f64' },
      { role: 'dry grass', hex: '#b7a36f' },
      { role: 'soil', hex: '#988366' },
      { role: 'cairns', hex: '#d7d6c8' },
    ],
  },
  'Gariep Dam': {
    builder: 'gariep',
    entries: [
      { role: 'concrete light', hex: '#aaa99e' },
      { role: 'concrete mid', hex: '#8c8d83' },
      { role: 'stains', hex: '#777c72' },
      { role: 'gate steel', hex: '#7b8584' },
      { role: 'reservoir', hex: '#668e9d' },
      { role: 'hills', hex: '#a0805f' },
    ],
  },
  'Cradle of Humankind': {
    builder: 'maropeng',
    entries: [
      { role: 'turf', hex: '#858a5b' },
      { role: 'dry grass', hex: '#aca57c' },
      { role: 'ochre concrete', hex: '#9b624c' },
      { role: 'pale concrete', hex: '#aaa394' },
      { role: 'shaded concrete', hex: '#79786e' },
      { role: 'glass', hex: '#60777d' },
    ],
  },
  'Mapungubwe Hill': {
    builder: 'mapungubwe',
    entries: [
      { role: 'sandstone', hex: '#ba9369' },
      { role: 'buff band', hex: '#c6ab82' },
      { role: 'ochre face', hex: '#a87855' },
      { role: 'crevice', hex: '#675b4d' },
      { role: 'soil', hex: '#9f8866' },
      { role: 'mopane', hex: '#737d50' },
      { role: 'baobab bark', hex: '#8c8171' },
    ],
  },
  'Kgalagadi Red Dunes': {
    builder: 'kgalagadi',
    entries: [
      { role: 'lit sand', hex: '#d78655' },
      { role: 'dune red', hex: '#c96e45' },
      { role: 'shaded sand', hex: '#9e5039' },
      { role: 'pale interdune', hex: '#c8af89' },
      { role: 'straw', hex: '#b4a170' },
      { role: 'scrub', hex: '#858764' },
    ],
  },
  'Storms River Mouth': {
    builder: 'storms',
    entries: [
      { role: 'boards', hex: '#99846a' },
      { role: 'board light', hex: '#b6a58c' },
      { role: 'cable', hex: '#abb2af' },
      { role: 'dark steel', hex: '#626b6b' },
      { role: 'forest', hex: '#526f4c' },
      { role: 'rock', hex: '#a18d72' },
      { role: 'tannin water', hex: '#4c5147' },
    ],
  },
  'Groot Constantia': {
    builder: 'groot',
    entries: [
      { role: 'whitewash', hex: '#ddd9cb' },
      { role: 'shaded plaster', hex: '#c1c1b3' },
      { role: 'thatch', hex: '#716b60' },
      { role: 'fresh thatch', hex: '#94836a' },
      { role: 'shutters', hex: '#526452' },
      { role: 'vines', hex: '#74804e' },
      { role: 'soil', hex: '#b69b77' },
    ],
  },
  'Hermanus Whale Watching': {
    builder: 'hermanus',
    entries: [
      { role: 'whale', hex: '#3d4547' },
      { role: 'wet highlight', hex: '#5a6362' },
      { role: 'callosity', hex: '#c9c6b4' },
      { role: 'belly', hex: '#b8bbb2' },
      { role: 'ocean', hex: '#507d91' },
      { role: 'shallows', hex: '#62969d' },
      { role: 'foam', hex: '#d5e1da' },
    ],
  },
  'iSimangaliso Wetland Park': {
    builder: 'isimangaliso',
    entries: [
      { role: 'estuary', hex: '#748783' },
      { role: 'silty', hex: '#8b9178' },
      { role: 'hippo', hex: '#79756d' },
      { role: 'wet hide', hex: '#5d625d' },
      { role: 'pink-brown skin', hex: '#aa8c82' },
      { role: 'papyrus', hex: '#879669' },
      { role: 'forest', hex: '#536f4e' },
    ],
  },
  'Sani Pass': {
    builder: 'sani',
    entries: [
      { role: 'road', hex: '#c4ad85' },
      { role: 'dry tussock', hex: '#a79a69' },
      { role: 'olive grass', hex: '#85855e' },
      { role: 'basalt', hex: '#6b6b60' },
      { role: 'weathered rock', hex: '#8f8370' },
      { role: 'lodge masonry', hex: '#b0a58d' },
      { role: 'red gable', hex: '#99513f' },
      { role: 'snow', hex: '#d8dad2' },
    ],
  },
  Richtersveld: {
    builder: 'richtersveld',
    entries: [
      { role: 'ochre rock', hex: '#ac7958' },
      { role: 'tan', hex: '#bc9672' },
      { role: 'rust', hex: '#925f49' },
      { role: 'grey stone', hex: '#827c72' },
      { role: 'ground', hex: '#b29c7e' },
      { role: 'golden bark', hex: '#c0a064' },
      { role: 'leaves', hex: '#7b8060' },
    ],
  },
  'Vredefort Dome': {
    builder: 'vredefort',
    entries: [
      { role: 'grass', hex: '#848a57' },
      { role: 'dry pasture', hex: '#aca277' },
      { role: 'granite', hex: '#857f72' },
      { role: 'quartzite ridge', hex: '#aaa18d' },
      { role: 'wooded ridge', hex: '#586b4d' },
      { role: 'Vaal', hex: '#657f82' },
    ],
  },
  'Hartbeespoort Dam': {
    builder: 'harties',
    entries: [
      { role: 'concrete', hex: '#aaa291' },
      { role: 'stains', hex: '#817d6e' },
      { role: 'recess', hex: '#666b66' },
      { role: 'water', hex: '#778878' },
      { role: 'hyacinth', hex: '#82934f' },
      { role: 'pylon', hex: '#c3c5bb' },
      { role: 'cabin green', hex: '#4f8c7d' },
    ],
  },
  'Knysna Heads': {
    builder: 'knysna',
    entries: [
      { role: 'cliff ochre', hex: '#b58d66' },
      { role: 'pale rock', hex: '#ccac82' },
      { role: 'rock shadow', hex: '#877561' },
      { role: 'scrub', hex: '#637850' },
      { role: 'forest', hex: '#4f6748' },
      { role: 'lagoon', hex: '#568592' },
      { role: 'turquoise', hex: '#70a1a3' },
    ],
  },
  'Donkin Reserve': {
    builder: 'donkin',
    entries: [
      { role: 'pyramid stone', hex: '#8d806e' },
      { role: 'lighter masonry', hex: '#a99b86' },
      { role: 'lighthouse', hex: '#dbd7cb' },
      { role: 'lantern red', hex: '#88483f' },
      { role: 'lawn', hex: '#818455' },
      { role: 'cottage rust', hex: '#a06f62' },
      { role: 'flag green', hex: '#3d7257' },
    ],
  },
  'Cape Agulhas Lighthouse': {
    builder: 'agulhas',
    entries: [
      { role: 'tower red', hex: '#b23a2c' },
      { role: 'white band', hex: '#e9e5d9' },
      { role: 'lantern white', hex: '#f2efe6' },
      { role: 'stone base', hex: '#b5a98e' },
      { role: 'sea', hex: '#1f6285' },
      { role: 'strandveld', hex: '#7c8460' },
      { role: 'roof slate', hex: '#b8352d' },
    ],
  },
  'Bourke’s Luck Potholes': {
    builder: 'bourke',
    entries: [
      { role: 'rock pale', hex: '#cfc0a2' },
      { role: 'rock buff', hex: '#b7a482' },
      { role: 'rock dark band', hex: '#7d6f57' },
      { role: 'pothole shadow', hex: '#4a4438' },
      { role: 'water tea', hex: '#5c5a45' },
      { role: 'foam', hex: '#dcdcd0' },
      { role: 'timber', hex: '#7a583a' },
    ],
  },
} as const satisfies Record<string, LandmarkPaletteSpec>;

export type LandmarkPaletteName = keyof typeof LANDMARK_PALETTE;

export function paletteFor(name: string): LandmarkPaletteSpec | undefined {
  return (LANDMARK_PALETTE as Record<string, LandmarkPaletteSpec>)[name];
}
