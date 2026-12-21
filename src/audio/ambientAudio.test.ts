import assert from 'node:assert/strict';
import test from 'node:test';

interface RecordedTone {
  type: OscillatorType;
  f0: number;
}

interface RecordedEnv {
  oscillators: RecordedTone[];
  filters: Array<{ type: BiquadFilterType; freq: number; q: number }>;
  panners: number[];
  noiseNodes: number;
  loopStarts: Array<{ offset: number }>;
  loopStops: number;
  gainTargets: number[];
}

function installMockAudioContext(recorded: RecordedEnv): {
  advanceTime: (sec: number) => void;
  restore: () => void;
} {
  let fakeTime = 10;
  const g = globalThis as unknown as {
    window?: { AudioContext?: unknown; webkitAudioContext?: unknown };
  };
  const prevWindow = g.window;

  const makeParam = (initial = 0, trackTargets?: number[]) => ({
    value: initial,
    setValueAtTime: () => {},
    linearRampToValueAtTime: () => {},
    exponentialRampToValueAtTime: () => {},
    setTargetAtTime: (target: number) => {
      if (trackTargets) trackTargets.push(target);
    },
  });

  class FakeAudioContext {
    sampleRate = 44100;
    state: AudioContextState = 'running';
    destination = {};
    get currentTime() {
      return fakeTime;
    }
    resume() {
      this.state = 'running';
      return Promise.resolve();
    }
    suspend() {
      this.state = 'suspended';
      return Promise.resolve();
    }
    close() {
      return Promise.resolve();
    }
    createGain() {
      return {
        gain: makeParam(0, recorded.gainTargets),
        connect: () => {},
        disconnect: () => {},
      };
    }
    createAnalyser() {
      return {
        fftSize: 128,
        smoothingTimeConstant: 0.8,
        minDecibels: -94,
        maxDecibels: -22,
        frequencyBinCount: 64,
        connect: () => {},
        getByteFrequencyData: () => {},
      };
    }
    createStereoPanner() {
      const node = {
        pan: makeParam(0),
        connect: () => {
          recorded.panners.push(node.pan.value);
        },
        disconnect: () => {},
      };
      return node;
    }
    createBuffer(channels: number, length: number, sampleRate: number) {
      const data = new Float32Array(length);
      return {
        numberOfChannels: channels,
        length,
        sampleRate,
        duration: length / sampleRate,
        getChannelData: () => data,
      };
    }
    createBufferSource() {
      const src = {
        buffer: null as unknown,
        loop: false,
        onended: null as (() => void) | null,
        connect: () => {},
        start: (_when?: number, offset = 0) => {
          if (src.loop) {
            recorded.loopStarts.push({ offset });
          } else {
            recorded.noiseNodes += 1;
          }
        },
        stop: () => {
          if (src.loop) recorded.loopStops += 1;
        },
        disconnect: () => {},
      };
      return src;
    }
    createBiquadFilter() {
      const fl = {
        type: 'lowpass' as BiquadFilterType,
        frequency: makeParam(440),
        Q: makeParam(1),
        connect: () => {},
        disconnect: () => {},
      };
      recorded.filters.push({
        get type() {
          return fl.type;
        },
        get freq() {
          return fl.frequency.value;
        },
        get q() {
          return fl.Q.value;
        },
      });
      return fl;
    }
    createOscillator() {
      let recordedTone = false;
      const osc = {
        type: 'sine' as OscillatorType,
        frequency: {
          value: 440,
          setValueAtTime: (v: number) => {
            if (!recordedTone) {
              recordedTone = true;
              recorded.oscillators.push({ type: osc.type, f0: v });
            }
          },
          exponentialRampToValueAtTime: () => {},
        },
        onended: null as (() => void) | null,
        connect: () => {},
        start: () => {},
        stop: () => {},
        disconnect: () => {},
      };
      return osc;
    }
  }

  g.window = {
    ...(prevWindow ?? {}),
    AudioContext: FakeAudioContext,
    setTimeout: globalThis.setTimeout,
    clearTimeout: globalThis.clearTimeout,
  } as never;

  return {
    advanceTime: (sec: number) => {
      fakeTime += sec;
    },
    restore: () => {
      g.window = prevWindow;
    },
  };
}

function makeEnv(): RecordedEnv {
  return {
    oscillators: [],
    filters: [],
    panners: [],
    noiseNodes: 0,
    loopStarts: [],
    loopStops: 0,
    gainTargets: [],
  };
}

test('ambientAudio playUi synthesizes tactile button, directional, and modal cues with gating and debounce', async () => {
  const recorded = makeEnv();
  const mock = installMockAudioContext(recorded);
  const { ambientAudio } = await import('./ambientAudio.ts');

  try {
    // Muted by default: no UI sounds emitted
    ambientAudio.playUi('tap');
    assert.equal(recorded.oscillators.length, 0);
    assert.equal(recorded.noiseNodes, 0);

    // Enable audio bus
    assert.equal(ambientAudio.toggle(), true);
    ambientAudio.setPreferences({
      volume: 0.8,
      haptics: false,
      reducedMotion: false,
      uiSounds: true,
    });

    // Button click ('tap') synthesizes mechanical filtered click + dual warm body oscillators
    ambientAudio.playUi('tap');
    assert.equal(recorded.oscillators.length, 2);
    assert.equal(recorded.oscillators[0]?.type, 'triangle');
    assert.equal(recorded.oscillators[1]?.type, 'sine');
    assert.equal(recorded.noiseNodes, 1);

    // Rapid duplicate ('tap' within 18ms) is debounced
    ambientAudio.playUi('tap');
    assert.equal(recorded.oscillators.length, 2);
    assert.equal(recorded.noiseNodes, 1);

    // Advancing clock past debounce allows layered 'open' modal bloom (3 harmonics + breath sweep)
    mock.advanceTime(0.05);
    recorded.oscillators.length = 0;
    recorded.noiseNodes = 0;
    ambientAudio.playUi('open');
    assert.equal(recorded.oscillators.length, 3);
    assert.equal(recorded.noiseNodes, 1);

    // Directional cues route left/right stereo panner automatically
    mock.advanceTime(0.05);
    recorded.panners.length = 0;
    ambientAudio.playUi('forward');
    assert.ok(recorded.panners.some((pan) => Math.abs(pan - 0.22) < 1e-6));

    mock.advanceTime(0.05);
    recorded.panners.length = 0;
    ambientAudio.playUi('backward');
    assert.ok(recorded.panners.some((pan) => Math.abs(pan + 0.22) < 1e-6));

    // Reduced motion suppresses subtle/tick micro-cues while preserving confirm/open cues
    ambientAudio.setPreferences({
      volume: 0.8,
      haptics: false,
      reducedMotion: true,
      uiSounds: true,
    });
    mock.advanceTime(0.1);
    recorded.oscillators.length = 0;
    recorded.noiseNodes = 0;
    ambientAudio.playUi('subtle');
    assert.equal(recorded.oscillators.length, 0);
    assert.equal(recorded.noiseNodes, 0);

    ambientAudio.playUi('confirm');
    assert.equal(recorded.oscillators.length, 2);
    assert.equal(recorded.noiseNodes, 1);

    // uiSounds: false silences UI cues while bus remains enabled
    ambientAudio.setPreferences({
      volume: 0.8,
      haptics: false,
      reducedMotion: false,
      uiSounds: false,
    });
    mock.advanceTime(0.1);
    recorded.oscillators.length = 0;
    recorded.noiseNodes = 0;
    ambientAudio.playUi('close');
    assert.equal(recorded.oscillators.length, 0);
    assert.equal(recorded.noiseNodes, 0);
  } finally {
    ambientAudio.dispose();
    mock.restore();
  }
});

test('ambientAudio manages stereo coastal wind and natural wildlife loops independently and cleans up on dispose', async () => {
  const recorded = makeEnv();
  const mock = installMockAudioContext(recorded);
  const { ambientAudio } = await import('./ambientAudio.ts');

  try {
    ambientAudio.setLayerToggles({ wildlife: true, coastalWind: true });
    assert.deepEqual(ambientAudio.getLayerToggles(), { wildlife: true, coastalWind: true });

    assert.equal(ambientAudio.setEnabled(true), true);
    assert.equal(ambientAudio.isEnabled(), true);

    // Stereo coastal surf & spray loops plus wildlife beds are started with non-zero phase offsets
    assert.ok(recorded.loopStarts.length >= 14);
    assert.ok(recorded.loopStarts.some((s) => s.offset > 0.1));
    assert.ok(recorded.panners.some((pan) => Math.abs(pan + 0.68) < 1e-6));
    assert.ok(recorded.panners.some((pan) => Math.abs(pan - 0.68) < 1e-6));

    // Wildlife phrase fires promptly on enable/update when wildlife loop is active
    recorded.oscillators.length = 0;
    ambientAudio.setPreferences({
      volume: 0.8,
      mixer: { wind: 80, birds: 75, traffic: 0 },
      haptics: false,
      reducedMotion: false,
      ambientLayers: { wildlife: true, coastalWind: true },
    });
    for (let i = 0; i < 6; i++) {
      ambientAudio.update(0.2, i * 0.2, 's', 'coastal', 1.8, 0, 0, 0, 0, 10);
    }
    assert.ok(recorded.oscillators.length > 0);

    // Turning off wildlife suppresses wildlife voices while keeping coastal wind running
    assert.deepEqual(ambientAudio.setLayerToggles({ wildlife: false }), {
      wildlife: false,
      coastalWind: true,
    });
    recorded.oscillators.length = 0;
    recorded.gainTargets.length = 0;
    for (let i = 0; i < 10; i++) {
      ambientAudio.update(0.25, 2 + i * 0.25, 's', 'coastal', 1.8, 0, 0, 0, 0, 10);
    }
    assert.equal(recorded.oscillators.length, 0);
    assert.ok(recorded.gainTargets.some((g) => g > 0.01));

    // Turning off both loops drives all ambient loop targets to zero
    assert.deepEqual(ambientAudio.setLayerToggles({ coastalWind: false }), {
      wildlife: false,
      coastalWind: false,
    });
    recorded.gainTargets.length = 0;
    ambientAudio.update(0.2, 5, 's', 'coastal', 1.8, 0, 0, 0, 0, 10);
    assert.ok(recorded.gainTargets.every((g) => g === 0));

    // Disposing stops every created looping noise buffer source
    const startedLoops = recorded.loopStarts.length;
    ambientAudio.dispose();
    assert.equal(recorded.loopStops, startedLoops);
  } finally {
    ambientAudio.setEnabled(false);
    ambientAudio.setLayerToggles({ wildlife: true, coastalWind: true });
    ambientAudio.dispose();
    mock.restore();
  }
});
