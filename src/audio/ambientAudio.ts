import type {
  AmbientKind,
  AmbientMixerSettings,
  AmbientSiteProfile,
  LandmarkBiome,
  SpatialAudioSource,
} from '../types/citylit';

export type HapticPreset = 'tick' | 'cardinal' | 'cardinalN' | 'reset' | 'landmark';

const HAPTIC_PRESET_PATTERNS: Record<HapticPreset, number | number[]> = {
  tick: 8,
  cardinal: 14,
  cardinalN: [12, 58, 16],
  reset: [10, 56, 18],
  landmark: [16, 62, 12],
};

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

const smoothstep = (edge0: number, edge1: number, x: number): number => {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
};

const smoothBell = (x: number, start: number, peak: number, end: number): number => {
  if (x <= start || x >= end) return 0;
  return x <= peak ? smoothstep(start, peak, x) : 1 - smoothstep(peak, end, x);
};

const equalPower = (x: number): number => Math.sin(clamp01(x) * Math.PI * 0.5);

/**
 * Semantic UI sound roles, modelled on sensory-ui: every cue maps to an
 * interaction type instead of being decorative. Hero is opt-in (off by
 * default) so celebrations never fire accidentally.
 */
export type UiCueCategory = 'interaction' | 'overlay' | 'navigation' | 'notification' | 'hero';

export type UiCueKind =
  | 'tap'
  | 'subtle'
  | 'toggle'
  | 'confirm'
  | 'tick'
  | 'open'
  | 'close'
  | 'expand'
  | 'collapse'
  | 'forward'
  | 'backward'
  | 'tab'
  | 'info'
  | 'success'
  | 'warning'
  | 'error'
  | 'milestone';

const UI_CUE_CATEGORY: Record<UiCueKind, UiCueCategory> = {
  tap: 'interaction',
  subtle: 'interaction',
  toggle: 'interaction',
  confirm: 'interaction',
  tick: 'interaction',
  open: 'overlay',
  close: 'overlay',
  expand: 'overlay',
  collapse: 'overlay',
  forward: 'navigation',
  backward: 'navigation',
  tab: 'navigation',
  info: 'notification',
  success: 'notification',
  warning: 'notification',
  error: 'notification',
  milestone: 'hero',
};

/** Base tactile vibration signatures (ms alternating on/off) for each biome. */
const BIOME_HAPTIC_PATTERNS: Record<LandmarkBiome, readonly number[]> = {
  coastal: [24, 42, 16, 52, 12],
  waterfall: [14, 18, 20, 18, 28, 18, 12],
  mountain: [32, 48, 36],
  savannah: [14, 28, 22, 54, 14],
  urban: [12, 24, 12],
  desert: [10, 66, 18],
  wetland: [14, 38, 18, 46, 12],
};

/** Provincial cadence & trailing accent ([pauseMs, vibrateMs, ...]) layered per region. */
const REGION_HAPTIC_ACCENTS: Record<string, { tempo: number; tail: readonly number[] }> = {
  'Western Cape': { tempo: 1.08, tail: [36, 12] },
  Gauteng: { tempo: 0.85, tail: [20, 10] },
  'KwaZulu-Natal': { tempo: 1, tail: [26, 14, 26, 10] },
  'Northern Cape': { tempo: 1.22, tail: [58, 14] },
  Mpumalanga: { tempo: 0.96, tail: [28, 20] },
  Limpopo: { tempo: 1.12, tail: [34, 22] },
  'Eastern Cape': { tempo: 1.04, tail: [30, 16, 24, 12] },
  'North West': { tempo: 0.94, tail: [32, 16] },
  'Free State': { tempo: 1.15, tail: [42, 16] },
};

const extractRegionName = (regionOrPlace?: string): string | undefined => {
  if (!regionOrPlace) return undefined;
  const parts = regionOrPlace.split(' · ');
  return (parts.length > 1 ? parts[parts.length - 1] : regionOrPlace).trim();
};

interface FilterBand {
  fl: BiquadFilterNode;
  g: GainNode;
}

interface SpatialEmitter {
  def: SpatialAudioSource;
  gain: GainNode;
  panner: StereoPannerNode | null;
  /** Bandpass/lowpass nodes whose cutoff is gently modulated per frame. */
  filters: BiquadFilterNode[];
  /** Looping buffer sources that need stopping when the site changes. */
  sources: AudioBufferSourceNode[];
  /** Every node owned by the emitter, disconnected together on teardown. */
  nodes: AudioNode[];
  /** Countdown to the next one-shot event for birds or insects. */
  timer: number;
  /** Per-emitter phase so emitters never swell in lockstep. */
  phase: number;
}

/**
 * Discrete, fully synthesised animal voices triggered from the engine's
 * wildlife ticks. No samples, no network: each call is built from the same
 * oscillators/noise buffers as the rest of the ambience and routed through
 * the master bus, so volume, mute and stereo panning stay authoritative.
 */
export type AnimalAudioEvent =
  | 'elephant-rumble'
  | 'penguin-bray'
  | 'whale-blow'
  | 'hippo-grunt'
  | 'hadeda-alarm';

export interface SpatialListener {
  /** Listener (camera) position in diorama space. */
  position: readonly [x: number, y: number, z: number];
  /** Camera right axis in world space, used for stereo panning. */
  right: readonly [x: number, y: number, z: number];
  /** Camera forward axis in world space, used to soften rear sources. */
  forward: readonly [x: number, y: number, z: number];
  /** Orbit distance from diorama focal target (world units). */
  distance?: number;
  /** Normalised polar elevation (0 = horizon, 1 = zenith). */
  elevation01?: number;
}

export interface AmbientLayerToggles {
  /** Natural wildlife loop: birdsong, fynbos chorus, crickets, cicadas, and frogs. */
  wildlife: boolean;
  /** Stereo coastal wind and rolling ocean surf loop. */
  coastalWind: boolean;
}

class AmbientAudioController {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private analyserData: Uint8Array<ArrayBuffer> | null = null;
  private brownBuf: AudioBuffer | null = null;
  private whiteBuf: AudioBuffer | null = null;
  private windBand: FilterBand | null = null;
  private gustBand: FilterBand | null = null;
  private waterBand: FilterBand | null = null;
  private hissBand: FilterBand | null = null;
  private rainBodyBand: FilterBand | null = null;
  private stormRumbleBand: FilterBand | null = null;
  private trafficBand: FilterBand | null = null;
  private coastalSurfL: FilterBand | null = null;
  private coastalSurfR: FilterBand | null = null;
  private coastalSprayL: FilterBand | null = null;
  private coastalSprayR: FilterBand | null = null;
  private coastalBreezeBand: FilterBand | null = null;
  private coastalBreezePanner: StereoPannerNode | null = null;
  private wildlifeBedBand: FilterBand | null = null;
  private wildlifeRustleBand: FilterBand | null = null;
  private loopSources: AudioBufferSourceNode[] = [];
  private loopNodes: AudioNode[] = [];
  private layerToggles: AmbientLayerToggles = { wildlife: true, coastalWind: true };
  private enabled = false;
  private volume = 0.8;
  private mixer = { wind: 0.8, birds: 0.75, traffic: 0.4 };
  private trafficPassTimer = 3.5;
  private cricketTimer = 1.2;
  private wildlifeChorusTimer = 0.9;
  private winterGustPhase = 0;
  private seasonMonth = new Date().getMonth() + 1;
  private tgtSummer = 0.5;
  private tgtAutumn = 0;
  private tgtWinter = 0.5;
  private tgtSpring = 0;
  private curSummer = 0.5;
  private curAutumn = 0;
  private curWinter = 0.5;
  private curSpring = 0;
  private hasProfileState = false;
  private curWind = 1;
  private curRain = 0;
  private curFog = 0;
  private curStorm = 0;
  private tgtDawn = 0;
  private tgtDay = 1;
  private tgtDusk = 0;
  private tgtNight = 0;
  private curDawn = 0;
  private curDay = 1;
  private curDusk = 0;
  private curNight = 0;
  private curSurf = 0;
  private curCascade = 0;
  private curMountain = 1;
  private curUrban = 0.3;
  private curBirdSite = 0.6;
  private curCricketBiome = 1;
  private hapticsEnabled = true;
  private reducedMotion = false;
  private site: AmbientSiteProfile | null = null;
  private cameraYaw = 0;
  private spatialSources: readonly SpatialAudioSource[] = [];
  private spatialEmitters = new Map<string, SpatialEmitter>();
  private listener: SpatialListener | null = null;
  private spatialActive = true;
  private spatialFocusBoost = 0;
  private curSpatialFocus = 0;
  private moodPreset: { windScale: number; birdsScale: number; stormScale: number } | null = null;
  private curMoodWind = 1;
  private curMoodBirds = 1;
  private curMoodStorm = 1;
  /** Separate opt-out for interface cues; ambient beds keep playing. */
  private uiSounds = true;
  private uiCategories: Record<UiCueCategory, boolean> = {
    interaction: true,
    overlay: true,
    navigation: true,
    notification: true,
    hero: false,
  };
  private uiLastPlayed = new Map<UiCueKind, number>();
  private retireTimers = new Map<number, SpatialEmitter[]>();
  private stateListeners = new Set<() => void>();

  constructor() {
    this.setSeasonMonth(this.seasonMonth, true);
  }

  /** Subscribe to playback/layer/volume state changes so visualizers can sleep when idle. */
  subscribeState(listener: () => void): () => void {
    this.stateListeners.add(listener);
    return () => {
      this.stateListeners.delete(listener);
    };
  }

  private emitState(): void {
    for (const listener of this.stateListeners) {
      listener();
    }
  }

  setMoodPresetTexture(
    mood: { windScale: number; birdsScale: number; stormScale: number } | null
  ): void {
    this.moodPreset = mood;
  }

  /** Swap/morph seasonal audio profile from calendar month (1–12, Southern Hemisphere). */
  setSeasonMonth(month: number, immediate = false): void {
    const clamped = Math.max(1, Math.min(12, Math.round(month)));
    this.seasonMonth = clamped;
    const angle = ((clamped - 1) / 12) * Math.PI * 2;
    this.tgtSummer = (Math.cos(angle) + 1) * 0.5;
    this.tgtWinter = 1 - this.tgtSummer;
    this.tgtAutumn = Math.max(0, Math.sin(angle));
    this.tgtSpring = Math.max(0, -Math.sin(angle));
    if (immediate) {
      this.curSummer = this.tgtSummer;
      this.curAutumn = this.tgtAutumn;
      this.curWinter = this.tgtWinter;
      this.curSpring = this.tgtSpring;
    }
  }

  getSeasonMonth(): number {
    return this.seasonMonth;
  }

  /** Site-specific sound profile supplied by the diorama kit. */
  setSiteProfile(profile: AmbientSiteProfile | null): void {
    this.site = profile;
    this.spatialSources = profile?.sources ?? [];
    this.rebuildSpatialEmitters();
  }

  /** Camera azimuth (radians) used to pan site events around the listener. */
  setCameraYaw(yaw: number): void {
    this.cameraYaw = yaw;
  }

  /** Listener basis supplied by the engine each frame. */
  updateSpatialListener(listener: SpatialListener): void {
    this.listener = listener;
  }

  /** Mute positional emitters while the globe overlay replaces the diorama. */
  setSpatialActive(active: boolean): void {
    this.spatialActive = active;
    if (!active && this.ctx) {
      const now = this.ctx.currentTime;
      for (const emitter of this.spatialEmitters.values()) {
        emitter.gain.gain.setTargetAtTime(0, now, 0.08);
      }
    }
  }

  /** Gently emphasize nearby spatial emitters when focusing closely on a pin. */
  setSpatialFocusBoost(boost: number): void {
    this.spatialFocusBoost = clamp01(boost);
  }

  private eventPan(jitter = 0): number {
    const anchor = this.site?.pan ?? 0;
    const p = Math.sin(this.cameraYaw * 0.55 + anchor) * 0.72 + jitter;
    return Math.max(-0.95, Math.min(0.95, p));
  }

  private routeToBus(node: AudioNode, target?: AudioNode | number): void {
    const ctx = this.ctx;
    const master = this.masterGain;
    if (!ctx || !master) return;
    if (target && typeof target !== 'number') {
      node.connect(target);
      return;
    }
    if (typeof target === 'number' && typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.value = target;
      node.connect(panner);
      panner.connect(master);
    } else {
      node.connect(master);
    }
  }

  private playToneNode(opts: {
    type?: OscillatorType;
    f0: number;
    f1?: number;
    dur: number;
    peak: number;
    delay?: number;
    attack?: number;
    endGain?: number;
    target?: AudioNode | number;
  }): void {
    const ctx = this.ctx;
    if (!ctx || !this.masterGain) return;
    const at = ctx.currentTime + (opts.delay ?? 0);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = opts.type ?? 'sine';
    osc.frequency.setValueAtTime(opts.f0, at);
    if (opts.f1 !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.f1), at + opts.dur);
    }
    const attack = opts.attack ?? Math.min(0.012, opts.dur * 0.25);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(opts.peak, at + attack);
    g.gain.exponentialRampToValueAtTime(opts.endGain ?? 0.0008, at + opts.dur);
    osc.connect(g);
    this.routeToBus(g, opts.target);
    osc.start(at);
    osc.stop(at + opts.dur + 0.04);
    osc.onended = () => g.disconnect();
  }

  private playNoiseNode(opts: {
    buf: AudioBuffer | null;
    filterType: BiquadFilterType;
    f0: number;
    f1?: number;
    q?: number;
    dur: number;
    peak: number;
    delay?: number;
    attack?: number;
    endGain?: number;
    target?: AudioNode | number;
  }): void {
    const ctx = this.ctx;
    if (!ctx || !this.masterGain || !opts.buf) return;
    const now = ctx.currentTime + (opts.delay ?? 0);
    const src = ctx.createBufferSource();
    src.buffer = opts.buf;
    const fl = ctx.createBiquadFilter();
    fl.type = opts.filterType;
    fl.Q.value = opts.q ?? 1;
    fl.frequency.setValueAtTime(opts.f0, now);
    if (opts.f1 !== undefined) {
      fl.frequency.exponentialRampToValueAtTime(Math.max(40, opts.f1), now + opts.dur);
    }
    const g = ctx.createGain();
    const attack = opts.attack ?? Math.min(0.08, opts.dur * 0.2);
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(opts.peak, now + attack);
    g.gain.exponentialRampToValueAtTime(opts.endGain ?? 0.001, now + opts.dur);
    src.connect(fl);
    fl.connect(g);
    this.routeToBus(g, opts.target);
    src.start(now);
    src.stop(now + opts.dur + 0.08);
    src.onended = () => {
      fl.disconnect();
      g.disconnect();
    };
  }

  setPreferences(opts: {
    volume: number;
    mixer?: AmbientMixerSettings;
    haptics: boolean;
    reducedMotion: boolean;
    uiSounds?: boolean;
    ambientLayers?: Partial<AmbientLayerToggles>;
  }): void {
    this.volume = Math.max(0, Math.min(1, opts.volume));
    if (typeof opts.uiSounds === 'boolean') this.uiSounds = opts.uiSounds;
    if (opts.mixer) {
      this.mixer = {
        wind: Math.max(0, Math.min(1, opts.mixer.wind / 100)),
        birds: Math.max(0, Math.min(1, opts.mixer.birds / 100)),
        traffic: Math.max(0, Math.min(1, opts.mixer.traffic / 100)),
      };
    }
    if (opts.ambientLayers) {
      this.setLayerToggles(opts.ambientLayers);
    }
    this.hapticsEnabled = opts.haptics;
    this.reducedMotion = opts.reducedMotion;
    if (this.enabled && this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.1);
    }
    this.emitState();
  }

  /** Enable or disable the dedicated natural wildlife and coastal wind audio loops independently. */
  setLayerToggles(next: Partial<AmbientLayerToggles>): AmbientLayerToggles {
    const prevWildlife = this.layerToggles.wildlife;
    const prevCoastal = this.layerToggles.coastalWind;
    if (typeof next.wildlife === 'boolean') this.layerToggles.wildlife = next.wildlife;
    if (typeof next.coastalWind === 'boolean') this.layerToggles.coastalWind = next.coastalWind;

    if (this.ctx) {
      const now = this.ctx.currentTime;
      if (!this.layerToggles.wildlife) {
        this.wildlifeBedBand?.g.gain.setTargetAtTime(0, now, 0.22);
        this.wildlifeRustleBand?.g.gain.setTargetAtTime(0, now, 0.22);
        for (const emitter of this.spatialEmitters.values()) {
          if (emitter.def.kind === 'birds' || emitter.def.kind === 'insects') {
            emitter.gain.gain.setTargetAtTime(0, now, 0.18);
          }
        }
      } else if (!prevWildlife && this.enabled) {
        // Trigger a gentle phrase soon so toggling wildlife on feels immediately responsive.
        this.wildlifeChorusTimer = 0.2;
      }

      if (!this.layerToggles.coastalWind) {
        this.coastalSurfL?.g.gain.setTargetAtTime(0, now, 0.25);
        this.coastalSurfR?.g.gain.setTargetAtTime(0, now, 0.25);
        this.coastalSprayL?.g.gain.setTargetAtTime(0, now, 0.25);
        this.coastalSprayR?.g.gain.setTargetAtTime(0, now, 0.25);
        this.coastalBreezeBand?.g.gain.setTargetAtTime(0, now, 0.25);
        this.windBand?.g.gain.setTargetAtTime(0, now, 0.25);
        this.gustBand?.g.gain.setTargetAtTime(0, now, 0.25);
      } else if (!prevCoastal && this.enabled) {
        this.coastalSurfL?.g.gain.setTargetAtTime(0.02, now, 0.35);
        this.coastalSurfR?.g.gain.setTargetAtTime(0.02, now, 0.35);
      }
    }

    this.emitState();
    return this.getLayerToggles();
  }

  getLayerToggles(): AmbientLayerToggles {
    return { ...this.layerToggles };
  }

  vibrate(pattern: number | number[]): void {
    try {
      if (this.hapticsEnabled && !this.reducedMotion && navigator.vibrate) {
        navigator.vibrate(pattern);
      }
    } catch {
      // Ignore unsupported vibration environments
    }
  }

  /** Trigger a semantic tactile cue via the active haptic backend. */
  haptic(preset: HapticPreset): void {
    this.vibrate(HAPTIC_PRESET_PATTERNS[preset]);
  }

  /** Build a unique haptic signature combining biome character and provincial cadence. */
  getLandmarkVibrationPattern(biome: LandmarkBiome, regionOrPlace?: string): number[] {
    const base = BIOME_HAPTIC_PATTERNS[biome] ?? [15];
    const region = extractRegionName(regionOrPlace);
    const accent = region ? REGION_HAPTIC_ACCENTS[region] : undefined;
    if (!accent) return [...base];
    const scaled = base.map((ms) => Math.max(8, Math.round(ms * accent.tempo)));
    return [...scaled, ...accent.tail];
  }

  /** Trigger a biome- and region-specific haptic pulse via `vibrate`. */
  vibrateForLandmark(biome: LandmarkBiome, regionOrPlace?: string): void {
    this.vibrate(this.getLandmarkVibrationPattern(biome, regionOrPlace));
  }

  private ensureContext(): void {
    if (this.ctx) return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 0;
    if (typeof this.ctx.createAnalyser === 'function') {
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 128;
      this.analyser.smoothingTimeConstant = 0.8;
      this.analyser.minDecibels = -94;
      this.analyser.maxDecibels = -22;
      this.analyserData = new Uint8Array(this.analyser.frequencyBinCount);
      this.masterGain.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);
    } else {
      this.masterGain.connect(this.ctx.destination);
    }

    const makeNoiseBuffer = (isWhite: boolean): AudioBuffer => {
      const ctx = this.ctx!;
      const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const data = buf.getChannelData(0);
      let brown = 0;
      for (let i = 0; i < data.length; i++) {
        const x = Math.random() * 2 - 1;
        brown = isWhite ? x : 0.97 * brown + 0.03 * x;
        data[i] = isWhite ? x * 0.5 : brown * 6;
      }
      return buf;
    };

    const makeBand = (
      buf: AudioBuffer,
      type: BiquadFilterType,
      freq: number,
      q: number,
      opts?: { offsetSec?: number; pan?: number }
    ): { band: FilterBand; panner: StereoPannerNode | null } => {
      const ctx = this.ctx!;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const fl = ctx.createBiquadFilter();
      fl.type = type;
      fl.frequency.value = freq;
      fl.Q.value = q;
      const g = ctx.createGain();
      g.gain.value = 0;
      src.connect(fl);
      fl.connect(g);
      let panner: StereoPannerNode | null = null;
      if (opts?.pan !== undefined && typeof ctx.createStereoPanner === 'function') {
        panner = ctx.createStereoPanner();
        panner.pan.value = opts.pan;
        g.connect(panner);
        panner.connect(this.masterGain!);
        this.loopNodes.push(panner);
      } else {
        g.connect(this.masterGain!);
      }
      const offset = opts?.offsetSec ? opts.offsetSec % Math.max(0.1, buf.duration || 2) : 0;
      src.start(0, offset);
      this.loopSources.push(src);
      this.loopNodes.push(src, fl, g);
      return { band: { fl, g }, panner };
    };

    this.brownBuf = makeNoiseBuffer(false);
    this.whiteBuf = makeNoiseBuffer(true);
    this.windBand = makeBand(this.brownBuf, 'bandpass', 500, 0.6).band;
    this.gustBand = makeBand(this.whiteBuf, 'bandpass', 1100, 2.2).band;
    this.waterBand = makeBand(this.brownBuf, 'lowpass', 600, 0.4).band;
    this.hissBand = makeBand(this.whiteBuf, 'bandpass', 3000, 0.5).band;
    this.rainBodyBand = makeBand(this.brownBuf, 'bandpass', 720, 0.55).band;
    this.stormRumbleBand = makeBand(this.brownBuf, 'lowpass', 120, 0.7).band;
    this.trafficBand = makeBand(this.brownBuf, 'bandpass', 155, 0.72).band;

    // Dedicated stereo coastal wind & ocean surf loops (offset buffer phases prevent comb filtering).
    this.coastalSurfL = makeBand(this.brownBuf, 'lowpass', 420, 0.62, {
      offsetSec: 0.17,
      pan: -0.68,
    }).band;
    this.coastalSurfR = makeBand(this.brownBuf, 'lowpass', 460, 0.62, {
      offsetSec: 1.13,
      pan: 0.68,
    }).band;
    this.coastalSprayL = makeBand(this.whiteBuf, 'bandpass', 2150, 0.78, {
      offsetSec: 0.41,
      pan: -0.52,
    }).band;
    this.coastalSprayR = makeBand(this.whiteBuf, 'bandpass', 2350, 0.78, {
      offsetSec: 1.37,
      pan: 0.52,
    }).band;
    const coastalBreeze = makeBand(this.brownBuf, 'bandpass', 410, 0.85, {
      offsetSec: 0.79,
      pan: 0,
    });
    this.coastalBreezeBand = coastalBreeze.band;
    this.coastalBreezePanner = coastalBreeze.panner;

    // Dedicated natural wildlife canopy chorus & gentle foliage rustle bed.
    this.wildlifeBedBand = makeBand(this.whiteBuf, 'bandpass', 3900, 1.1, {
      offsetSec: 0.53,
      pan: -0.18,
    }).band;
    this.wildlifeRustleBand = makeBand(this.brownBuf, 'bandpass', 1280, 0.9, {
      offsetSec: 1.49,
      pan: 0.22,
    }).band;

    this.rebuildSpatialEmitters();
  }

  /* ------------------------------------------------------------------ */
  /* Positional emitters                                                 */
  /* ------------------------------------------------------------------ */

  private stopRetiringEmitters(emitters: readonly SpatialEmitter[]): void {
    for (const emitter of emitters) {
      for (const source of emitter.sources) {
        try {
          source.stop();
        } catch {
          // Source may already have ended; disconnecting below is enough.
        }
      }
      for (const node of emitter.nodes) {
        node.disconnect();
      }
    }
  }

  private rebuildSpatialEmitters(): void {
    const ctx = this.ctx;
    const master = this.masterGain;

    if (this.spatialEmitters.size > 0) {
      const retiring = Array.from(this.spatialEmitters.values());
      this.spatialEmitters.clear();
      if (ctx) {
        const now = ctx.currentTime;
        for (const emitter of retiring) {
          emitter.gain.gain.setTargetAtTime(0, now, 0.11);
        }
        const timerId = window.setTimeout(() => {
          this.retireTimers.delete(timerId);
          this.stopRetiringEmitters(retiring);
        }, 420);
        this.retireTimers.set(timerId, retiring);
      } else {
        this.stopRetiringEmitters(retiring);
      }
    }

    if (!ctx || !master) return;

    for (const def of this.spatialSources) {
      const gain = ctx.createGain();
      gain.gain.value = 0;
      const nodes: AudioNode[] = [gain];

      let panner: StereoPannerNode | null = null;
      if (typeof ctx.createStereoPanner === 'function') {
        panner = ctx.createStereoPanner();
        gain.connect(panner);
        panner.connect(master);
        nodes.push(panner);
      } else {
        gain.connect(master);
      }

      const filters: BiquadFilterNode[] = [];
      const sources: AudioBufferSourceNode[] = [];

      if (def.kind === 'waterfall' || def.kind === 'surf') {
        const brown = this.brownBuf;
        if (brown) {
          const source = ctx.createBufferSource();
          source.buffer = brown;
          source.loop = true;
          const filter = ctx.createBiquadFilter();
          filter.type = def.kind === 'waterfall' ? 'lowpass' : 'bandpass';
          filter.frequency.value = def.kind === 'waterfall' ? 760 : 520;
          filter.Q.value = def.kind === 'waterfall' ? 0.55 : 0.9;
          source.connect(filter);
          filter.connect(gain);
          source.start();
          sources.push(source);
          filters.push(filter);
          nodes.push(source, filter);
        }

        if (def.kind === 'waterfall' && this.whiteBuf) {
          const spraySource = ctx.createBufferSource();
          spraySource.buffer = this.whiteBuf;
          spraySource.loop = true;
          const sprayFilter = ctx.createBiquadFilter();
          sprayFilter.type = 'bandpass';
          sprayFilter.frequency.value = 2650;
          sprayFilter.Q.value = 0.75;
          const sprayGain = ctx.createGain();
          sprayGain.gain.value = 0.22;
          spraySource.connect(sprayFilter);
          sprayFilter.connect(sprayGain);
          sprayGain.connect(gain);
          spraySource.start();
          sources.push(spraySource);
          filters.push(sprayFilter);
          nodes.push(spraySource, sprayFilter, sprayGain);
        }
      }

      this.spatialEmitters.set(def.id, {
        def,
        gain,
        panner,
        filters,
        sources,
        nodes,
        timer: 0.6 + Math.random() * 2.4,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  private updateSpatial(dt: number, elapsed: number, biome: LandmarkBiome): void {
    const ctx = this.ctx;
    const listener = this.listener;
    if (!ctx || !listener) return;

    const now = ctx.currentTime;
    const [lx, ly, lz] = listener.position;
    const [rx, , rz] = listener.right;
    const [fx, fy, fz] = listener.forward;

    const focusLerp = 1 - Math.exp(-Math.max(0, dt) * 3.5);
    this.curSpatialFocus += (this.spatialFocusBoost - this.curSpatialFocus) * focusLerp;
    const camDist = listener.distance ?? Math.hypot(lx, ly, lz);
    const closePresence = clamp01((16 - camDist) / 10);

    for (const emitter of this.spatialEmitters.values()) {
      const [px, py, pz] = emitter.def.position;
      const dx = px - lx;
      const dy = py - ly;
      const dz = pz - lz;
      const distance = Math.max(0.001, Math.hypot(dx, dy, dz));
      const horizontal = Math.max(0.0001, Math.hypot(dx, dz));

      // Inverse-distance falloff anchored to the source's physical radius.
      const closeness = emitter.def.radius / (emitter.def.radius + distance);
      // Widen stereo field as camera moves close into the diorama.
      const stereoSpread = 0.88 + closePresence * 0.11;
      const pan = Math.max(
        -0.96,
        Math.min(0.96, ((dx * rx + dz * rz) / horizontal) * stereoSpread)
      );
      // Rear sources sit a little softer than sources in front of the camera.
      const facing = (dx * fx + dy * fy + dz * fz) / distance;
      const frontal = 0.72 + 0.28 * Math.max(0, facing);
      const isWildlifeEmitter = emitter.def.kind === 'birds' || emitter.def.kind === 'insects';
      const bus = isWildlifeEmitter
        ? (this.layerToggles.wildlife ? 1 : 0) * this.mixer.birds * this.curMoodBirds
        : emitter.def.kind === 'surf' && !this.layerToggles.coastalWind
          ? 0
          : 1;
      const active = this.spatialActive && this.enabled ? 1 : 0;
      const focusMul = 1 + this.curSpatialFocus * Math.max(0, facing) * 0.55;
      const proximityBoost = 1 + closePresence * 0.35;
      const target =
        emitter.def.gain * closeness * frontal * bus * active * focusMul * proximityBoost;

      emitter.gain.gain.setTargetAtTime(target, now, 0.22);
      emitter.panner?.pan.setTargetAtTime(pan, now, 0.14);

      for (let i = 0; i < emitter.filters.length; i++) {
        const filter = emitter.filters[i];
        const base = emitter.def.kind === 'waterfall' ? (i === 0 ? 760 : 2650) : 520;
        const swing = emitter.def.kind === 'waterfall' ? (i === 0 ? 180 : 460) : 120;
        const brightnessShift = 1 + closePresence * 0.24 - (1 - closePresence) * 0.14;
        filter.frequency.setTargetAtTime(
          (base + Math.sin(elapsed * (0.55 + i * 0.23) + emitter.phase) * swing) * brightnessShift,
          now,
          0.35
        );
      }

      if (!this.enabled || !this.spatialActive || !this.layerToggles.wildlife) continue;

      emitter.timer -= dt;
      if (emitter.timer > 0) continue;

      const rainFade = 1 - equalPower(this.curRain) * 0.85;
      const fogFade = 1 - this.curFog * 0.28;
      if (emitter.def.kind === 'birds') {
        const timeBird =
          this.curDawn * 1.35 + this.curDay * 1.0 + this.curDusk * 0.45 + this.curNight * 0.15;
        const seasonBird =
          0.55 + this.curSpring * 0.65 + this.curSummer * 0.35 + this.curAutumn * 0.25;
        if (Math.random() < Math.min(0.95, 0.72 * timeBird * rainFade * fogFade * seasonBird)) {
          this.triggerChirp(biome, 1, emitter.gain);
        }
        emitter.timer = (1.5 + Math.random() * 3.1) / Math.max(0.2, this.mixer.birds * seasonBird);
      } else if (emitter.def.kind === 'insects') {
        const summerWarmth = Math.max(0, (this.curSummer - 0.18) / 0.82);
        const duskNightMix = clamp01(this.curDusk * 0.65 + this.curNight);
        if (summerWarmth > 0.08 && Math.random() < summerWarmth * rainFade) {
          if (Math.random() < duskNightMix) {
            this.triggerCricket(
              0.55 + 0.55 * summerWarmth * (0.4 + 0.6 * duskNightMix),
              emitter.gain
            );
          } else {
            this.triggerCicada(1, emitter.gain);
          }
        }
        emitter.timer = (1.1 + Math.random() * 2.2) / Math.max(0.4, 0.6 + summerWarmth * 0.8);
      }
    }
  }

  private triggerChirp(biome: LandmarkBiome, gainScale: number, target?: AudioNode | number): void {
    const isCoastal = biome === 'coastal';
    const f0 = isCoastal ? 1150 + Math.random() * 550 : 2200 + Math.random() * 1900;
    const dur = isCoastal ? 0.32 : 0.16;
    this.playToneNode({
      type: isCoastal ? 'triangle' : 'sine',
      f0,
      f1: f0 * (isCoastal ? 0.65 + Math.random() * 0.2 : 0.7 + Math.random() * 0.7),
      dur: dur * 0.85,
      attack: 0.025,
      peak: (isCoastal ? 0.045 : 0.055) * gainScale,
      endGain: 0.001,
      target,
    });
  }

  private triggerCicada(gainScale: number, target?: AudioNode | number): void {
    const ctx = this.ctx;
    const white = this.whiteBuf;
    if (!ctx || !white || !this.masterGain) return;
    const now = ctx.currentTime;
    const duration = 0.5 + Math.random() * 0.4;
    const source = ctx.createBufferSource();
    source.buffer = white;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 4200 + Math.random() * 900;
    filter.Q.value = 9;
    const gain = ctx.createGain();
    const base = 0.018 * gainScale;
    gain.gain.setValueAtTime(base, now);
    gain.gain.linearRampToValueAtTime(base, now + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.value = 38 + Math.random() * 10;
    lfoGain.gain.value = 0.011 * (target && typeof target !== 'number' ? 1 : gainScale);
    lfo.connect(lfoGain);
    lfoGain.connect(gain.gain);
    source.connect(filter);
    filter.connect(gain);
    this.routeToBus(gain, target);
    source.start(now);
    source.stop(now + duration + 0.05);
    lfo.start(now);
    lfo.stop(now + duration + 0.05);
    source.onended = () => {
      filter.disconnect();
      gain.disconnect();
      lfoGain.disconnect();
    };
  }

  private triggerCricket(peak: number, target?: AudioNode | number): void {
    const pulses = 3 + Math.floor(Math.random() * 2);
    const baseFreq = (target && typeof target !== 'number' ? 4200 : 4150) + Math.random() * 600;
    for (let i = 0; i < pulses; i++) {
      this.playToneNode({
        type: 'sine',
        f0: baseFreq,
        f1: baseFreq * 0.94,
        dur: 0.036,
        delay: i * 0.058,
        attack: 0.006,
        peak,
        endGain: 0.001,
        target,
      });
    }
  }

  setEnabled(next: boolean): boolean {
    this.ensureContext();
    this.enabled = next;
    if (this.ctx && this.masterGain) {
      if (this.enabled) {
        void this.ctx.resume();
        if (this.layerToggles.wildlife) {
          this.wildlifeChorusTimer = Math.min(this.wildlifeChorusTimer, 0.35);
        }
      }
      this.masterGain.gain.setTargetAtTime(
        this.enabled ? this.volume : 0,
        this.ctx.currentTime,
        0.35
      );
    }
    this.emitState();
    return this.enabled;
  }

  toggle(): boolean {
    return this.setEnabled(!this.enabled);
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  /**
   * Capture real-time normalized (0–1) frequency spectrum bars from the
   * master AnalyserNode for minimalist UI visualization.
   */
  sampleFrequencyBars(out: Float32Array): boolean {
    if (
      !this.enabled ||
      !this.analyser ||
      !this.analyserData ||
      !this.ctx ||
      this.ctx.state !== 'running'
    ) {
      out.fill(0);
      return false;
    }

    this.analyser.getByteFrequencyData(this.analyserData);
    const binCount = this.analyserData.length;
    const barCount = out.length;
    const usableBins = Math.min(binCount, Math.max(barCount, Math.floor(binCount * 0.78)));

    for (let i = 0; i < barCount; i++) {
      const start = Math.floor((i / barCount) * usableBins);
      const end = Math.max(start + 1, Math.floor(((i + 1) / barCount) * usableBins));
      let sum = 0;
      for (let b = start; b < end; b++) {
        sum += this.analyserData[b];
      }
      const avg = sum / ((end - start) * 255);
      // Slight high-band tilt so bird chirps, cicadas, and rain shimmer register beside bass wind.
      const tilt = 1 + (i / Math.max(1, barCount - 1)) * 0.45;
      out[i] = Math.min(1, Math.pow(avg * tilt, 0.75));
    }

    return true;
  }

  playSfx(kind: 'whoosh' | 'ping' | 'thunder' | 'open'): void {
    if (!this.ctx || !this.enabled || !this.masterGain) return;
    const playNoise = (
      buf: AudioBuffer | null,
      filterType: BiquadFilterType,
      f0: number,
      f1: number,
      dur: number,
      peak: number,
      q: number
    ) => this.playNoiseNode({ buf, filterType, f0, f1, dur, peak, q, attack: dur * 0.3 });
    const playTone = (f0: number, dur: number, peak: number, delay: number) =>
      this.playToneNode({ f0, dur, peak, delay, attack: 0.01, endGain: 0.001 });

    if (kind === 'whoosh') {
      playNoise(this.whiteBuf, 'bandpass', 300, 3000, 0.7, 0.35, 0.8);
    } else if (kind === 'ping') {
      playTone(880, 0.5, 0.12, 0);
      playTone(1320, 0.7, 0.08, 0.05);
    } else if (kind === 'thunder') {
      playNoise(this.brownBuf, 'lowpass', 400, 60, 1.9, 0.9, 0.5);
    } else if (kind === 'open') {
      playNoise(this.whiteBuf, 'bandpass', 200, 2400, 1.1, 0.3, 0.7);
      playTone(220, 1.2, 0.08, 0);
    }
  }

  /**
   * Play a short semantic interface cue. Cues are synthesized on the fly
   * through the same master bus as the ambience, so the global sound toggle
   * and volume remain the single source of truth. `uiSounds` can silence
   * just these cues without touching the environmental bed.
   */
  playUi(
    kind: UiCueKind,
    opts: {
      intensity?: number;
      vibrate?: number | number[];
      pan?: number;
      pitchScale?: number;
    } = {}
  ): void {
    if (!this.uiSounds || !this.uiCategories[UI_CUE_CATEGORY[kind]] || !this.enabled) return;
    this.ensureContext();
    const ctx = this.ctx;
    if (!ctx || !this.masterGain || this.volume <= 0.001) return;
    void ctx.resume();

    const now = ctx.currentTime;
    if (kind === 'tick' || kind === 'subtle') {
      if (this.reducedMotion) return;
      const gap = kind === 'tick' ? 0.055 : 0.04;
      const last = this.uiLastPlayed.get(kind) ?? -Infinity;
      if (now - last < gap) return;
      this.uiLastPlayed.set(kind, now);
    } else {
      const last = this.uiLastPlayed.get(kind) ?? -Infinity;
      if (now - last < 0.018) return;
      this.uiLastPlayed.set(kind, now);
    }
    const intensity = Math.max(0.2, Math.min(1.3, opts.intensity ?? 1));
    const pitchScale = Math.max(0.75, Math.min(1.35, opts.pitchScale ?? 1));
    const pan =
      opts.pan !== undefined
        ? Math.max(-0.9, Math.min(0.9, opts.pan))
        : kind === 'forward'
          ? 0.22
          : kind === 'backward'
            ? -0.22
            : undefined;

    const tone = (
      f0: number,
      dur: number,
      gain: number,
      delay = 0,
      type: OscillatorType = 'sine',
      f1?: number
    ) =>
      this.playToneNode({
        type,
        f0: f0 * pitchScale,
        f1: f1 !== undefined ? f1 * pitchScale : undefined,
        dur,
        delay,
        peak: gain * intensity,
        target: pan,
      });

    const click = (
      f0: number,
      f1: number,
      dur: number,
      gain: number,
      q = 1,
      filterType: BiquadFilterType = 'bandpass',
      delay = 0
    ) =>
      this.playNoiseNode({
        buf: this.whiteBuf,
        filterType,
        f0: f0 * pitchScale,
        f1: f1 * pitchScale,
        q,
        dur,
        delay,
        peak: gain * intensity,
        attack: Math.min(0.008, dur * 0.3),
        endGain: 0.0008,
        target: pan,
      });

    switch (kind) {
      case 'tap':
        // Tactile mechanical button press: crisp filtered transient + warm body thump
        click(3400, 2200, 0.026, 0.046, 1.2);
        tone(580, 0.032, 0.022, 0, 'triangle', 340);
        tone(920, 0.024, 0.012, 0.004, 'sine');
        break;
      case 'subtle':
        click(4100, 3500, 0.016, 0.026, 2.2);
        tone(840, 0.018, 0.011, 0, 'sine');
        break;
      case 'tick':
        click(4200, 3800, 0.012, 0.024, 2.6);
        break;
      case 'toggle':
        click(3200, 2400, 0.016, 0.022, 1.8, 'highpass');
        tone(760, 0.048, 0.036, 0, 'sine', 510);
        tone(380, 0.034, 0.016, 0, 'triangle', 290);
        break;
      case 'confirm':
        click(5400, 3800, 0.02, 0.046, 1.5);
        tone(980, 0.045, 0.024, 0.004, 'sine');
        tone(1470, 0.065, 0.015, 0.014, 'sine');
        break;
      case 'open':
        // Layered modal/overlay reveal: rising warm fifth bloom over soft silk breath
        click(540, 2100, 0.175, 0.015, 0.75, 'bandpass', 0.008);
        tone(392, 0.21, 0.032, 0, 'sine', 588);
        tone(588, 0.175, 0.018, 0.032, 'sine', 880);
        tone(1176, 0.13, 0.008, 0.058, 'triangle');
        break;
      case 'close':
        // Settling modal/overlay dismissal: resolving fifth over soft downward breath
        click(1900, 520, 0.155, 0.013, 0.8, 'bandpass');
        tone(660, 0.185, 0.03, 0, 'sine', 420);
        tone(880, 0.15, 0.015, 0.026, 'sine', 588);
        break;
      case 'expand':
        click(900, 2200, 0.09, 0.012, 0.9);
        tone(480, 0.13, 0.028, 0, 'sine', 760);
        break;
      case 'collapse':
        click(2000, 750, 0.09, 0.011, 0.9);
        tone(760, 0.12, 0.026, 0, 'sine', 460);
        break;
      case 'forward':
        tone(420, 0.14, 0.03, 0, 'sine', 760);
        click(1800, 3200, 0.1, 0.013, 0.85);
        break;
      case 'backward':
        tone(760, 0.14, 0.03, 0, 'sine', 420);
        click(3200, 1800, 0.1, 0.013, 0.85);
        break;
      case 'tab':
        click(4600, 3200, 0.014, 0.018, 1.8);
        tone(580, 0.046, 0.028, 0, 'sine', 720);
        break;
      case 'info':
        tone(720, 0.22, 0.03);
        tone(1080, 0.18, 0.014, 0.05);
        break;
      case 'success':
        tone(523, 0.18, 0.032);
        tone(659, 0.18, 0.028, 0.11);
        tone(784, 0.26, 0.026, 0.22);
        break;
      case 'warning':
        tone(440, 0.16, 0.03);
        tone(466, 0.2, 0.026, 0.14);
        break;
      case 'error':
        tone(320, 0.2, 0.035, 0, 'triangle', 150);
        break;
      case 'milestone':
        tone(523, 0.18, 0.03);
        tone(659, 0.18, 0.028, 0.1);
        tone(784, 0.18, 0.026, 0.2);
        tone(1047, 0.38, 0.03, 0.3);
        break;
    }
    if (opts.vibrate !== undefined) this.vibrate(opts.vibrate);
  }

  private chirp(biome: LandmarkBiome, intensity = 1): void {
    if (!this.ctx || !this.masterGain || this.mixer.birds <= 0.001 || intensity <= 0.01) return;
    this.triggerChirp(
      biome,
      this.mixer.birds * intensity,
      this.eventPan((Math.random() - 0.5) * 0.45)
    );
  }

  private trafficPassby(intensity: number): void {
    if (intensity <= 0.001) return;
    const dur = 1.5 + Math.random() * 0.9;
    this.playNoiseNode({
      buf: this.brownBuf,
      filterType: 'bandpass',
      f0: 420 + Math.random() * 140,
      f1: 140 + Math.random() * 50,
      q: 1.1,
      dur,
      peak: 0.05 * intensity,
      attack: dur * 0.4,
      target: this.eventPan((Math.random() - 0.5) * 0.35),
    });
  }

  private shorebird(intensity = 1): void {
    if (!this.ctx || !this.masterGain || intensity <= 0.01) return;
    const notes = 2 + Math.floor(Math.random() * 2);
    for (let i = 0; i < notes; i++) {
      const f0 = 1400 + Math.random() * 520;
      this.playToneNode({
        type: 'triangle',
        f0,
        f1: f0 * 0.62,
        dur: 0.12 + Math.random() * 0.1,
        delay: i * (0.18 + Math.random() * 0.12),
        attack: 0.012,
        peak: 0.032 * this.mixer.birds * intensity,
        endGain: 0.001,
        target: this.eventPan((Math.random() - 0.5) * 0.5),
      });
    }
  }

  private cicada(intensity = 1): void {
    if (intensity <= 0.01) return;
    this.triggerCicada(this.mixer.birds * intensity, this.eventPan((Math.random() - 0.5) * 0.55));
  }

  private frog(intensity = 1): void {
    if (!this.ctx || !this.masterGain || intensity <= 0.01) return;
    const croaks = 2 + Math.floor(Math.random() * 2);
    for (let i = 0; i < croaks; i++) {
      this.playToneNode({
        type: 'square',
        f0: 210 + Math.random() * 60,
        f1: 150,
        dur: 0.12,
        delay: i * 0.16,
        attack: 0.01,
        peak: 0.018 * this.mixer.birds * intensity,
        endGain: 0.001,
        target: this.eventPan((Math.random() - 0.5) * 0.7),
      });
    }
  }

  private cricket(intensity = 1): void {
    if (!this.ctx || !this.masterGain || this.mixer.birds <= 0.001 || intensity <= 0.01) return;
    this.triggerCricket(
      0.02 * intensity * this.mixer.birds,
      this.eventPan((Math.random() - 0.5) * 0.72)
    );
  }

  /**
   * Play a gentle, stereo-panned 2–3 note melodic wildlife call so enabling
   * the dedicated natural wildlife loop immediately sounds alive and organic.
   */
  private playWildlifePhrase(biome: LandmarkBiome, intensity = 1): void {
    if (
      !this.ctx ||
      !this.masterGain ||
      !this.layerToggles.wildlife ||
      this.mixer.birds <= 0.001 ||
      intensity <= 0.01
    ) {
      return;
    }
    const isCoastal = biome === 'coastal';
    const isNocturnal = this.curNight > 0.55;
    if (isNocturnal) {
      if (Math.random() < 0.65) {
        this.cricket(0.75 * intensity);
      } else {
        this.frog(0.65 * intensity);
      }
      return;
    }
    const notes = isCoastal ? 2 : 2 + Math.floor(Math.random() * 2);
    const rootFreq = isCoastal ? 1280 + Math.random() * 440 : 2100 + Math.random() * 1400;
    const pan = this.eventPan((Math.random() - 0.5) * 0.85);
    for (let i = 0; i < notes; i++) {
      const f0 = rootFreq * (i === 0 ? 1 : i === 1 ? 1.18 : 0.94);
      const dur = isCoastal ? 0.24 + Math.random() * 0.08 : 0.13 + Math.random() * 0.07;
      this.playToneNode({
        type: isCoastal ? 'triangle' : 'sine',
        f0,
        f1: f0 * (isCoastal ? 0.72 : 1.08 - i * 0.1),
        dur,
        delay: i * (isCoastal ? 0.24 : 0.145),
        attack: 0.02,
        peak: (isCoastal ? 0.03 : 0.036) * this.mixer.birds * intensity,
        endGain: 0.001,
        target: pan,
      });
    }
  }

  /**
   * Play a one-shot animal call. `intensity` is a gain trim, not a bypass:
   * mute, master volume and the mixer all still apply. The whale blow is tied
   * to the breach animation, so reduced motion suppresses just that voice.
   */
  playAnimalEvent(kind: AnimalAudioEvent, intensity = 1): void {
    if (
      !this.ctx ||
      !this.masterGain ||
      !this.enabled ||
      this.volume <= 0.001 ||
      intensity <= 0.01
    ) {
      return;
    }
    if (kind === 'whale-blow' && this.reducedMotion) return;

    const amp = Math.max(0.2, Math.min(1, intensity));
    const pan = this.eventPan((Math.random() - 0.5) * 0.5);
    const tone = (
      type: OscillatorType,
      f0: number,
      f1: number,
      dur: number,
      gain: number,
      delay = 0
    ) =>
      this.playToneNode({
        type,
        f0,
        f1,
        dur,
        delay,
        peak: gain * amp,
        attack: Math.min(0.05, dur * 0.25),
        target: pan,
      });
    const noise = (
      buf: AudioBuffer | null,
      filterType: BiquadFilterType,
      f0: number,
      f1: number,
      dur: number,
      gain: number,
      q: number
    ) => this.playNoiseNode({ buf, filterType, f0, f1, dur, peak: gain * amp, q, target: pan });

    switch (kind) {
      case 'elephant-rumble':
        tone('sine', 42, 26, 1.8, 0.16);
        tone('triangle', 84, 54, 1.5, 0.035);
        noise(this.brownBuf, 'lowpass', 180, 70, 1.7, 0.05, 0.7);
        break;
      case 'penguin-bray':
        for (let i = 0; i < 3; i++) {
          tone('sawtooth', 470 + i * 45 + Math.random() * 30, 250, 0.16, 0.032, i * 0.19);
        }
        break;
      case 'whale-blow':
        noise(this.brownBuf, 'bandpass', 900, 320, 0.85, 0.11, 0.9);
        tone('sine', 120, 70, 0.7, 0.045);
        break;
      case 'hippo-grunt':
        tone('sawtooth', 115, 68, 0.34, 0.075);
        tone('square', 78, 52, 0.22, 0.028, 0.38);
        break;
      case 'hadeda-alarm':
        for (let i = 0; i < 3; i++) {
          tone('sawtooth', 950 + i * 90, 520, 0.14, 0.03, i * 0.22);
        }
        break;
    }
  }

  private computeTimeTargets(timeOfDay: number | undefined, night: number): void {
    if (timeOfDay !== undefined && Number.isFinite(timeOfDay)) {
      const hr = ((timeOfDay % 24) + 24) % 24;
      const dawnRaw = smoothBell(hr, 4.5, 6.2, 8.5);
      const duskRaw = smoothBell(hr, 16.5, 18.2, 20.5);
      const dayBand = smoothstep(5.2, 7.6, hr) * (1 - smoothstep(16.8, 19.2, hr));
      const dayRaw = dayBand * (1 - 0.35 * dawnRaw) * (1 - 0.35 * duskRaw);
      const nightRaw = clamp01(1 - (dawnRaw + duskRaw + dayRaw));
      const invSum = 1 / Math.max(0.0001, dawnRaw + dayRaw + duskRaw + nightRaw);
      this.tgtDawn = dawnRaw * invSum;
      this.tgtDay = dayRaw * invSum;
      this.tgtDusk = duskRaw * invSum;
      this.tgtNight = nightRaw * invSum;
    } else {
      const n = clamp01(night);
      this.tgtNight = n;
      this.tgtDay = 1 - n;
      this.tgtDawn = 0;
      this.tgtDusk = 0;
    }
  }

  update(
    rawDt: number,
    elapsed: number,
    kind: AmbientKind,
    biome: LandmarkBiome,
    wind: number,
    rain: number,
    night: number,
    lightning: number,
    fog = 0,
    timeOfDay?: number
  ): void {
    const dt = Math.min(0.25, Math.max(0, rawDt));
    if (
      !this.ctx ||
      !this.windBand ||
      !this.gustBand ||
      !this.waterBand ||
      !this.hissBand ||
      !this.rainBodyBand ||
      !this.stormRumbleBand ||
      !this.trafficBand
    ) {
      return;
    }
    const t = this.ctx.currentTime;

    this.computeTimeTargets(timeOfDay, night);
    const tgtSurf = biome === 'coastal' || kind === 's' ? 0.075 : biome === 'wetland' ? 0.04 : 0;
    const tgtCascade = biome === 'waterfall' || kind === 'f' ? 0.075 : 0;
    const tgtMountain = biome === 'mountain' || biome === 'desert' ? 1.25 : 1.0;
    const tgtUrban =
      biome === 'urban'
        ? 1
        : biome === 'coastal'
          ? 0.55
          : biome === 'waterfall' || biome === 'mountain'
            ? 0.32
            : 0.24;
    const tgtBirdSite =
      biome === 'savannah' || biome === 'wetland'
        ? 1.4
        : biome === 'coastal'
          ? 0.85
          : kind === 'b'
            ? 1.25
            : 0.45;
    const tgtCricketBiome = biome === 'desert' ? 0.45 : biome === 'urban' ? 0.55 : 1.0;

    if (!this.hasProfileState) {
      this.hasProfileState = true;
      this.curWind = wind;
      this.curRain = clamp01(rain);
      this.curFog = clamp01(fog);
      this.curStorm = clamp01(lightning);
      this.curDawn = this.tgtDawn;
      this.curDay = this.tgtDay;
      this.curDusk = this.tgtDusk;
      this.curNight = this.tgtNight;
      this.curSurf = tgtSurf;
      this.curCascade = tgtCascade;
      this.curMountain = tgtMountain;
      this.curUrban = tgtUrban;
      this.curBirdSite = tgtBirdSite;
      this.curCricketBiome = tgtCricketBiome;
    } else {
      const seasonLerp = 1 - Math.exp(-dt * 2.2);
      this.curSummer += (this.tgtSummer - this.curSummer) * seasonLerp;
      this.curAutumn += (this.tgtAutumn - this.curAutumn) * seasonLerp;
      this.curWinter += (this.tgtWinter - this.curWinter) * seasonLerp;
      this.curSpring += (this.tgtSpring - this.curSpring) * seasonLerp;

      const weatherLerp = 1 - Math.exp(-dt * 1.6);
      this.curWind += (wind - this.curWind) * weatherLerp;
      this.curRain += (clamp01(rain) - this.curRain) * weatherLerp;
      this.curFog += (clamp01(fog) - this.curFog) * weatherLerp;
      this.curStorm += (clamp01(lightning) - this.curStorm) * weatherLerp;

      const timeLerp = 1 - Math.exp(-dt * 1.8);
      this.curDawn += (this.tgtDawn - this.curDawn) * timeLerp;
      this.curDay += (this.tgtDay - this.curDay) * timeLerp;
      this.curDusk += (this.tgtDusk - this.curDusk) * timeLerp;
      this.curNight += (this.tgtNight - this.curNight) * timeLerp;

      const siteLerp = 1 - Math.exp(-dt * 2.2);
      this.curSurf += (tgtSurf - this.curSurf) * siteLerp;
      this.curCascade += (tgtCascade - this.curCascade) * siteLerp;
      this.curMountain += (tgtMountain - this.curMountain) * siteLerp;
      this.curUrban += (tgtUrban - this.curUrban) * siteLerp;
      this.curBirdSite += (tgtBirdSite - this.curBirdSite) * siteLerp;
      this.curCricketBiome += (tgtCricketBiome - this.curCricketBiome) * siteLerp;
    }

    const moodLerp = 1 - Math.exp(-dt * 2.0);
    this.curMoodWind += ((this.moodPreset?.windScale ?? 1) - this.curMoodWind) * moodLerp;
    this.curMoodBirds += ((this.moodPreset?.birdsScale ?? 1) - this.curMoodBirds) * moodLerp;
    this.curMoodStorm += ((this.moodPreset?.stormScale ?? 1) - this.curMoodStorm) * moodLerp;

    const camDistance =
      this.listener?.distance ??
      (this.listener
        ? Math.hypot(
            this.listener.position[0],
            this.listener.position[1],
            this.listener.position[2]
          )
        : 14);
    const camClose01 = clamp01((16 - camDistance) / 10);
    const camHigh01 =
      this.listener?.elevation01 ?? clamp01(((this.listener?.position[1] ?? 6) - 2) / 14);
    const altitudeWindBoost = 1 + camHigh01 * 0.34;
    const closeWaterBoost = 1 + camClose01 * 0.28;

    const rainMix = equalPower(this.curRain);
    const stormMix = equalPower(this.curStorm);
    const fogMix = this.curFog;

    this.winterGustPhase += dt * (0.42 + this.curWind * 0.22 + this.curWinter * 0.32);
    const gustSwell =
      0.5 + 0.5 * Math.sin(this.winterGustPhase) * Math.cos(this.winterGustPhase * 0.43 + 0.8);

    const coastalActive = this.layerToggles.coastalWind ? 1 : 0;
    const wildlifeActive = this.layerToggles.wildlife ? 1 : 0;

    const windSeasonScale =
      1 + this.curWinter * (0.48 + 0.36 * gustSwell) + this.curAutumn * 0.16 - this.curSummer * 0.1;
    const windTimeScale = 1 - this.curDawn * 0.16 - this.curNight * 0.18 + stormMix * 0.42;
    const windGain =
      (0.012 + (0.055 * this.curWind) / 3.5) *
      this.curMountain *
      windSeasonScale *
      windTimeScale *
      altitudeWindBoost *
      this.curMoodWind *
      this.mixer.wind *
      coastalActive;
    this.windBand.g.gain.setTargetAtTime(windGain, t, 0.45);
    this.windBand.fl.frequency.setTargetAtTime(
      Math.max(
        180,
        (biome === 'mountain' ? 380 : 300) +
          260 * Math.sin(elapsed * 0.35) +
          this.curWind * 120 +
          this.curWinter * (120 + gustSwell * 200) +
          this.curAutumn * 60 +
          camHigh01 * 90 -
          this.curNight * 65 -
          fogMix * 85
      ),
      t,
      0.5
    );
    this.windBand.fl.Q.setTargetAtTime(
      0.58 + this.curWinter * (0.6 + gustSwell * 0.6) + this.curAutumn * 0.18,
      t,
      0.45
    );

    const gustLevel =
      (this.curWinter * (0.009 + 0.021 * gustSwell) * (0.55 + this.curWind * 0.35) +
        this.curAutumn * 0.007 * (0.5 + 0.5 * gustSwell) * (0.4 + this.curWind * 0.3) +
        stormMix * 0.014 * (0.45 + 0.55 * gustSwell)) *
      this.curMountain *
      (1 - fogMix * 0.35) *
      altitudeWindBoost *
      this.curMoodWind *
      this.mixer.wind *
      coastalActive;
    const gustFreq =
      (980 + gustSwell * 480) * (1 - this.curAutumn * 0.25) +
      this.curAutumn * (1250 + Math.sin(elapsed * 0.9) * 260) -
      fogMix * 260;
    this.gustBand.g.gain.setTargetAtTime(gustLevel, t, 0.45);
    this.gustBand.fl.frequency.setTargetAtTime(Math.max(420, gustFreq), t, 0.5);
    this.gustBand.fl.Q.setTargetAtTime(0.9 + this.curWinter * 1.6, t, 0.45);

    const surfSwell = this.curSurf * (1 + 0.65 * Math.sin(elapsed * 0.72)) * coastalActive;
    this.waterBand.g.gain.setTargetAtTime((surfSwell + this.curCascade) * closeWaterBoost, t, 0.45);
    const waterBlend =
      this.curSurf * coastalActive + this.curCascade > 0.001
        ? this.curCascade / (this.curSurf * coastalActive + this.curCascade)
        : 0;
    const surfFreq = 400 + 320 * Math.sin(elapsed * 0.72);
    this.waterBand.fl.frequency.setTargetAtTime(
      (surfFreq + (780 - surfFreq) * waterBlend) * (0.9 + camClose01 * 0.24),
      t,
      0.45
    );

    // Stereo coastal wind & rolling surf loop (runs smoothly on coastal and inland vistas alike when enabled).
    const waveL = Math.pow(0.5 + 0.5 * Math.sin(elapsed * 0.44), 1.6);
    const waveR = Math.pow(0.5 + 0.5 * Math.sin(elapsed * 0.39 + 1.45), 1.6);
    const breezeDrift = Math.sin(elapsed * 0.21) * 0.62;
    const coastalScale =
      coastalActive *
      (this.enabled ? 1 : 0) *
      (biome === 'coastal' || kind === 's' ? 1.0 : 0.72) *
      Math.max(0.35, this.mixer.wind) *
      this.curMoodWind *
      closeWaterBoost;

    this.coastalSurfL?.g.gain.setTargetAtTime(coastalScale * (0.018 + waveL * 0.056), t, 0.42);
    this.coastalSurfL?.fl.frequency.setTargetAtTime(290 + waveL * 430, t, 0.48);
    this.coastalSurfR?.g.gain.setTargetAtTime(coastalScale * (0.018 + waveR * 0.054), t, 0.42);
    this.coastalSurfR?.fl.frequency.setTargetAtTime(320 + waveR * 440, t, 0.48);

    this.coastalSprayL?.g.gain.setTargetAtTime(
      coastalScale * (0.004 + Math.pow(waveL, 2.2) * 0.022),
      t,
      0.38
    );
    this.coastalSprayL?.fl.frequency.setTargetAtTime(1900 + waveL * 950 - fogMix * 400, t, 0.5);
    this.coastalSprayR?.g.gain.setTargetAtTime(
      coastalScale * (0.004 + Math.pow(waveR, 2.2) * 0.022),
      t,
      0.38
    );
    this.coastalSprayR?.fl.frequency.setTargetAtTime(2050 + waveR * 980 - fogMix * 400, t, 0.5);

    this.coastalBreezeBand?.g.gain.setTargetAtTime(
      coastalScale * (0.014 + gustSwell * 0.028) * altitudeWindBoost,
      t,
      0.45
    );
    this.coastalBreezeBand?.fl.frequency.setTargetAtTime(360 + gustSwell * 310, t, 0.5);
    const headingPan = Math.sin(this.cameraYaw) * 0.42;
    const coastalPan = Math.max(-0.85, Math.min(0.85, breezeDrift + headingPan));
    this.coastalBreezePanner?.pan.setTargetAtTime(coastalPan, t, 0.45);

    // Subtle natural wildlife canopy chorus & leaf rustle bed.
    const wildlifeBedScale =
      wildlifeActive *
      (this.enabled ? 1 : 0) *
      this.mixer.birds *
      this.curMoodBirds *
      (0.75 + 0.25 * Math.sin(elapsed * 0.33));
    const rustleWave = 0.5 + 0.5 * Math.sin(elapsed * 0.58 + 0.9);
    this.wildlifeBedBand?.g.gain.setTargetAtTime(wildlifeBedScale * 0.0055, t, 0.45);
    this.wildlifeBedBand?.fl.frequency.setTargetAtTime(
      3450 + 620 * Math.sin(elapsed * 0.29) + this.curNight * 520,
      t,
      0.55
    );
    this.wildlifeRustleBand?.g.gain.setTargetAtTime(
      wildlifeBedScale * (0.004 + rustleWave * 0.006),
      t,
      0.45
    );
    this.wildlifeRustleBand?.fl.frequency.setTargetAtTime(1180 + rustleWave * 420, t, 0.5);

    const sprayRatio =
      this.curCascade * 0.73 +
      this.curSurf * coastalActive * 0.33 * Math.max(0, Math.sin(elapsed * 0.72));
    const fogMistSheen = fogMix * 0.008 * (1 - rainMix * 0.5);
    const hissLevel =
      sprayRatio * (0.35 + 0.65 * this.mixer.wind) * closeWaterBoost +
      rainMix * (0.056 + stormMix * 0.022) +
      fogMistSheen;
    this.hissBand.g.gain.setTargetAtTime(hissLevel, t, 0.45);
    this.hissBand.fl.frequency.setTargetAtTime(
      Math.max(
        1150,
        3050 - fogMix * 1150 - this.curNight * 280 + stormMix * 320 + camClose01 * 280
      ),
      t,
      0.55
    );

    this.rainBodyBand.g.gain.setTargetAtTime(
      rainMix * (0.042 + stormMix * 0.028) * (0.4 + 0.6 * this.mixer.wind),
      t,
      0.5
    );
    this.rainBodyBand.fl.frequency.setTargetAtTime(680 + stormMix * 180 - fogMix * 140, t, 0.5);

    this.stormRumbleBand.g.gain.setTargetAtTime(
      stormMix * (0.065 + 0.025 * Math.sin(elapsed * 0.48)) * this.curMoodStorm,
      t,
      0.55
    );
    this.stormRumbleBand.fl.frequency.setTargetAtTime(
      105 + stormMix * 45 + 18 * Math.sin(elapsed * 0.31),
      t,
      0.55
    );

    const swell = 0.65 + 0.35 * Math.sin(elapsed * 0.37) * Math.cos(elapsed * 0.19);
    const trafficTimeFactor =
      0.38 + 0.62 * (this.curDay + this.curDawn * 0.65 + this.curDusk * 0.85);
    const trafficGain =
      this.mixer.traffic * this.curUrban * swell * trafficTimeFactor * (1 - fogMix * 0.25) * 0.095;
    this.trafficBand.g.gain.setTargetAtTime(trafficGain, t, 0.45);
    this.trafficBand.fl.frequency.setTargetAtTime(
      145 + 35 * Math.sin(elapsed * 0.27) + this.curUrban * 25 - fogMix * 35 - this.curNight * 18,
      t,
      0.5
    );

    const rainAtten = 1 - rainMix * 0.82;
    const fogAtten = 1 - fogMix * 0.32;
    const timeBirdFactor =
      this.curDawn * 1.35 + this.curDay * 1.0 + this.curDusk * 0.45 + this.curNight * 0.12;
    const seasonBirdFactor =
      0.55 + this.curSpring * 0.65 + this.curSummer * 0.35 + this.curAutumn * 0.25;
    if (this.enabled && this.layerToggles.wildlife && this.mixer.birds > 0.01) {
      this.wildlifeChorusTimer -= dt;
      if (this.wildlifeChorusTimer <= 0) {
        this.playWildlifePhrase(biome, Math.max(0.55, this.curMoodBirds) * fogAtten);
        this.wildlifeChorusTimer =
          (2.6 + Math.random() * 2.8) / Math.max(0.45, this.mixer.birds * this.curMoodBirds);
      }

      const hasSpatialBirds = this.spatialSources.some((source) => source.kind === 'birds');
      const spatialBed = hasSpatialBirds ? 0.45 : 1;
      const prob =
        dt *
        timeBirdFactor *
        rainAtten *
        fogAtten *
        this.curBirdSite *
        seasonBirdFactor *
        spatialBed *
        this.curMoodBirds *
        this.mixer.birds;
      if (Math.random() < prob) {
        this.chirp(
          biome,
          Math.min(1.15, 0.35 + timeBirdFactor * 0.65) * fogAtten * (0.9 + camClose01 * 0.25)
        );
      }
    }

    const summerWarmth = Math.max(0, (this.curSummer - 0.18) / 0.82);
    if (
      this.enabled &&
      this.layerToggles.wildlife &&
      this.mixer.birds > 0.01 &&
      summerWarmth > 0.05
    ) {
      this.cricketTimer -= dt;
      const cricketTimeCurve = 0.18 * this.curDay + 0.72 * this.curDusk + this.curNight;
      if (this.cricketTimer <= 0) {
        const cricketProb = summerWarmth * this.curCricketBiome * cricketTimeCurve * rainAtten;
        if (Math.random() < cricketProb) {
          this.cricket((0.5 + 0.5 * summerWarmth) * (0.45 + 0.55 * cricketTimeCurve));
        }
        this.cricketTimer =
          (0.55 + Math.random() * 1.15) /
          Math.max(0.35, (0.5 + summerWarmth * 0.8) * this.mixer.birds);
      }
      const dayCicadaCurve = clamp01(this.curDay + this.curDawn * 0.3 + this.curDusk * 0.25);
      if (this.curSummer > 0.55 && dayCicadaCurve > 0.08 && biome !== 'urban') {
        const summerCicadaProb =
          dt * (this.curSummer - 0.55) * 0.32 * dayCicadaCurve * rainAtten * this.mixer.birds;
        if (Math.random() < summerCicadaProb) {
          this.cicada(0.45 + 0.55 * dayCicadaCurve);
        }
      }
    }

    if (this.enabled && this.mixer.traffic > 0.04) {
      this.trafficPassTimer -= dt;
      if (this.trafficPassTimer <= 0) {
        this.trafficPassby(this.mixer.traffic * this.curUrban * trafficTimeFactor);
        this.trafficPassTimer = (3.2 + Math.random() * 4.5) / Math.max(0.3, this.curUrban);
      }
    }

    const site = this.site;
    if (
      this.enabled &&
      this.layerToggles.wildlife &&
      site &&
      site.events.length > 0 &&
      this.mixer.birds > 0.02
    ) {
      const density = dt * site.density * rainAtten * fogAtten;
      const dayCicadaCurve = clamp01(this.curDay + this.curDawn * 0.3 + this.curDusk * 0.25);
      const nocturnalCurve = clamp01(this.curDusk * 0.55 + this.curNight);
      for (let i = 0; i < site.events.length; i++) {
        const event = site.events[i];
        if (event === 'shorebird') {
          if (
            Math.random() <
            density * 0.16 * timeBirdFactor * seasonBirdFactor * this.mixer.birds
          ) {
            this.shorebird(0.4 + 0.6 * Math.min(1, timeBirdFactor));
          }
        } else if (event === 'cicada') {
          const cicadaSeason = 0.25 + this.curSummer * 1.25;
          if (
            dayCicadaCurve > 0.08 &&
            Math.random() < density * 0.1 * dayCicadaCurve * cicadaSeason * this.mixer.birds
          ) {
            this.cicada(0.4 + 0.6 * dayCicadaCurve);
          }
        } else if (
          nocturnalCurve > 0.08 &&
          Math.random() < density * 0.12 * nocturnalCurve * this.mixer.birds
        ) {
          this.frog(0.4 + 0.6 * nocturnalCurve);
        }
      }
    }

    this.updateSpatial(dt, elapsed, biome);
  }

  handleVisibilityChange(hidden: boolean): void {
    if (!this.ctx) return;
    if (hidden) {
      void this.ctx.suspend();
    } else if (this.enabled) {
      void this.ctx.resume();
    }
  }

  dispose(): void {
    for (const [id, emitters] of this.retireTimers.entries()) {
      window.clearTimeout(id);
      this.stopRetiringEmitters(emitters);
    }
    this.retireTimers.clear();
    if (this.spatialEmitters.size > 0) {
      this.stopRetiringEmitters(Array.from(this.spatialEmitters.values()));
      this.spatialEmitters.clear();
    }
    for (const src of this.loopSources) {
      try {
        src.stop();
      } catch {
        // Ignore already stopped sources
      }
    }
    this.loopSources = [];
    for (const node of this.loopNodes) {
      try {
        node.disconnect();
      } catch {
        // Ignore disconnected nodes
      }
    }
    this.loopNodes = [];
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.masterGain = null;
    this.analyser = null;
    this.analyserData = null;
    this.brownBuf = null;
    this.whiteBuf = null;
    this.windBand = null;
    this.gustBand = null;
    this.waterBand = null;
    this.hissBand = null;
    this.rainBodyBand = null;
    this.stormRumbleBand = null;
    this.trafficBand = null;
    this.coastalSurfL = null;
    this.coastalSurfR = null;
    this.coastalSprayL = null;
    this.coastalSprayR = null;
    this.coastalBreezeBand = null;
    this.coastalBreezePanner = null;
    this.wildlifeBedBand = null;
    this.wildlifeRustleBand = null;
  }
}

export const ambientAudio = new AmbientAudioController();
