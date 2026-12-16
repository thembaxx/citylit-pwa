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

  const makeParam = (initial = 0) => ({
    value: initial,
    setValueAtTime: () => {},
    linearRampToValueAtTime: () => {},
    exponentialRampToValueAtTime: () => {},
    setTargetAtTime: () => {},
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
      return { gain: makeParam(0), connect: () => {}, disconnect: () => {} };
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
        getChannelData: () => data,
      };
    }
    createBufferSource() {
      const src = {
        buffer: null as unknown,
        loop: false,
        onended: null as (() => void) | null,
        connect: () => {},
        start: () => {
          if (!src.loop) recorded.noiseNodes += 1;
        },
        stop: () => {},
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

test('ambientAudio playUi synthesizes tactile button, directional, and modal cues with gating and debounce', async () => {
  const recorded: RecordedEnv = { oscillators: [], filters: [], panners: [], noiseNodes: 0 };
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
