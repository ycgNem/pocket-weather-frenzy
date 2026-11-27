/**
 * Sound. Like sprites, every recorded sound is optional: until its file exists a
 * small built-in synth plays a stand-in, so the game has audio before any is made.
 * Keys match art/manifest.json. Paths are relative to public/.
 */
export const SOUND_FILES = {
  'sfx.rain.loop': 'assets/audio/rain_loop.wav',
  'sfx.bloom': 'assets/audio/bloom.wav',
  'sfx.buy': 'assets/audio/buy.wav',
  'sfx.denied': 'assets/audio/denied.wav',
  'sfx.thunder': 'assets/audio/thunder.wav',
  'sfx.boltCatch': 'assets/audio/bolt_catch.wav',
  'sfx.deskEvent': 'assets/audio/desk_event.wav',
  'sfx.seal': 'assets/audio/seal.wav',
  'sfx.rainbow': 'assets/audio/rainbow.wav',
  'music.desk': 'assets/audio/music_desk.mp3',
} as const;

export type SoundKey = keyof typeof SOUND_FILES;
/** Sounds played once in response to something happening. */
export type OneShot = Exclude<SoundKey, 'sfx.rain.loop' | 'music.desk'>;

export interface AudioSystem {
  play(key: OneShot): void;
  /**
   * Call every frame. `volume`, `rain` and `wind` are 0 to 1: the master volume and
   * how loud the two ambient beds should be. `music` turns the music on or off.
   */
  update(volume: number, rain: number, wind: number, music: boolean): void;
  /** Stops all sound while the tab is hidden, and brings it back afterwards. */
  setPaused(paused: boolean): void;
}

/** Shortest gap between two plays of the same sound, in seconds. */
const MIN_GAP = 0.06;
const MUSIC_LEVEL = 0.35;
/**
 * Where the music repeats, in seconds: it plays to `end`, then jumps back to `start`.
 * Null loops the whole file.
 */
const MUSIC_LOOP: { start: number; end: number } | null = { start: 1.0, end: 108.941 };
/** Recorded one-shots are levelled to a 0.9 peak, far louder than the synth stand-ins. */
const FILE_LEVEL = 0.5;
/** Full-strength level of the rain bed: the synthetic hiss, then the recording once it loads. */
const RAIN_LEVEL_SYNTH = 0.22;
const RAIN_LEVEL_FILE = 0.9;
const WIND_LEVEL = 0.3;

interface ToneSpec {
  type: OscillatorType;
  from: number;
  to?: number;
  at?: number;
  dur: number;
  gain: number;
}

interface NoiseSpec {
  filter: BiquadFilterType;
  freq: number;
  at?: number;
  dur: number;
  gain: number;
}

type Recipe = { tones?: ToneSpec[]; noises?: NoiseSpec[] };

/** Stand-ins for sounds whose files do not exist yet. */
const SYNTH: Record<OneShot, Recipe> = {
  'sfx.buy': {
    tones: [
      { type: 'triangle', from: 520, dur: 0.06, gain: 0.22 },
      { type: 'triangle', from: 780, at: 0.05, dur: 0.1, gain: 0.2 },
    ],
  },
  'sfx.denied': { tones: [{ type: 'sine', from: 150, to: 105, dur: 0.12, gain: 0.3 }] },
  'sfx.bloom': {
    tones: [
      { type: 'sine', from: 880, dur: 0.08, gain: 0.16 },
      { type: 'sine', from: 1320, at: 0.06, dur: 0.14, gain: 0.14 },
    ],
  },
  'sfx.thunder': {
    noises: [
      { filter: 'lowpass', freq: 900, dur: 0.12, gain: 0.5 },
      { filter: 'lowpass', freq: 170, at: 0.05, dur: 1.7, gain: 0.9 },
    ],
    tones: [{ type: 'sine', from: 62, to: 38, at: 0.05, dur: 1.3, gain: 0.45 }],
  },
  'sfx.boltCatch': {
    noises: [{ filter: 'highpass', freq: 3200, dur: 0.07, gain: 0.25 }],
    tones: [
      { type: 'sawtooth', from: 1500, to: 320, dur: 0.13, gain: 0.12 },
      { type: 'sine', from: 1760, to: 2640, at: 0.09, dur: 0.12, gain: 0.12 },
    ],
  },
  'sfx.deskEvent': {
    tones: [
      { type: 'sine', from: 660, dur: 0.16, gain: 0.2 },
      { type: 'sine', from: 990, at: 0.13, dur: 0.3, gain: 0.2 },
    ],
  },
  'sfx.seal': {
    tones: [
      { type: 'sine', from: 520, to: 90, dur: 0.09, gain: 0.5 },
      { type: 'triangle', from: 523, at: 0.16, dur: 0.6, gain: 0.14 },
      { type: 'triangle', from: 659, at: 0.22, dur: 0.6, gain: 0.14 },
      { type: 'triangle', from: 784, at: 0.28, dur: 0.7, gain: 0.14 },
    ],
  },
  'sfx.rainbow': {
    tones: [523, 659, 784, 1047, 1319, 1568].map((from, i) => ({
      type: 'sine' as const,
      from,
      at: i * 0.07,
      dur: 0.3,
      gain: 0.11,
    })),
  },
};

export function createAudio(baseUrl: string): AudioSystem {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let rainGain: GainNode | null = null;
  let windGain: GainNode | null = null;
  let musicGain: GainNode | null = null;
  let rainLevel = RAIN_LEVEL_SYNTH;
  let noiseBuffer: AudioBuffer | null = null;
  const buffers = new Map<SoundKey, AudioBuffer>();
  const lastPlayed = new Map<OneShot, number>();

  function makeNoise(context: AudioContext): AudioBuffer {
    const buffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  function startBed(context: AudioContext, out: AudioNode, filter: BiquadFilterType, freq: number): GainNode {
    const source = context.createBufferSource();
    source.buffer = noiseBuffer;
    source.loop = true;
    const shape = context.createBiquadFilter();
    shape.type = filter;
    shape.frequency.value = freq;
    shape.Q.value = 0.6;
    const gain = context.createGain();
    gain.gain.value = 0;
    source.connect(shape).connect(gain).connect(out);
    source.start();
    return gain;
  }

  function startLoop(
    context: AudioContext,
    out: AudioNode,
    buffer: AudioBuffer,
    level: number,
    points: { start: number; end: number } | null = null,
  ): GainNode {
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    if (points && points.end > points.start && points.end <= buffer.duration) {
      source.loopStart = points.start;
      source.loopEnd = points.end;
    }
    const gain = context.createGain();
    gain.gain.value = level;
    source.connect(gain).connect(out);
    source.start();
    return gain;
  }

  async function loadFile(context: AudioContext, key: SoundKey): Promise<void> {
    try {
      const response = await fetch(`${baseUrl}${SOUND_FILES[key]}`);
      // A dev server answers a missing file with the HTML page, so check the type too.
      // Some hosts serve audio as a plain download, so only a text answer is ruled out.
      if (!response.ok || (response.headers.get('content-type') ?? '').startsWith('text')) return;
      const buffer = await context.decodeAudioData(await response.arrayBuffer());
      buffers.set(key, buffer);
      if (!master) return;
      if (key === 'sfx.rain.loop' && rainGain) {
        // Swap the synthetic rain bed for the recording.
        rainGain.disconnect();
        rainGain = startLoop(context, master, buffer, 0);
        rainLevel = RAIN_LEVEL_FILE;
      } else if (key === 'music.desk') {
        // Starts silent: update() fades it in if the music setting is on.
        musicGain = startLoop(context, master, buffer, 0, MUSIC_LOOP);
      }
    } catch {
      // Missing or unreadable: the synth stand-in stays.
    }
  }

  /** Browsers only allow sound after a click or key press, so everything starts here. */
  function unlock(): void {
    if (ctx) {
      if (ctx.state === 'suspended') void ctx.resume();
      return;
    }
    const Ctor = window.AudioContext;
    if (!Ctor) return;
    ctx = new Ctor();
    master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);
    noiseBuffer = makeNoise(ctx);
    rainGain = startBed(ctx, master, 'bandpass', 1400);
    windGain = startBed(ctx, master, 'lowpass', 420);
    for (const key of Object.keys(SOUND_FILES) as SoundKey[]) void loadFile(ctx, key);
  }
  window.addEventListener('pointerdown', unlock);
  window.addEventListener('keydown', unlock);

  function synth(context: AudioContext, out: AudioNode, recipe: Recipe): void {
    const now = context.currentTime;
    for (const tone of recipe.tones ?? []) {
      const start = now + (tone.at ?? 0);
      const osc = context.createOscillator();
      osc.type = tone.type;
      osc.frequency.setValueAtTime(tone.from, start);
      if (tone.to !== undefined) osc.frequency.exponentialRampToValueAtTime(tone.to, start + tone.dur);
      const gain = context.createGain();
      gain.gain.setValueAtTime(tone.gain, start);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + tone.dur);
      osc.connect(gain).connect(out);
      osc.start(start);
      osc.stop(start + tone.dur + 0.02);
    }
    for (const noise of recipe.noises ?? []) {
      const start = now + (noise.at ?? 0);
      const source = context.createBufferSource();
      source.buffer = noiseBuffer;
      const shape = context.createBiquadFilter();
      shape.type = noise.filter;
      shape.frequency.value = noise.freq;
      const gain = context.createGain();
      gain.gain.setValueAtTime(noise.gain, start);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + noise.dur);
      source.connect(shape).connect(gain).connect(out);
      source.start(start, Math.random());
      source.stop(start + noise.dur + 0.02);
    }
  }

  return {
    play(key) {
      if (!ctx || !master || ctx.state !== 'running') return;
      const now = ctx.currentTime;
      if (now - (lastPlayed.get(key) ?? -1) < MIN_GAP) return;
      lastPlayed.set(key, now);
      const buffer = buffers.get(key);
      if (buffer) {
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        const gain = ctx.createGain();
        gain.gain.value = FILE_LEVEL;
        source.connect(gain).connect(master);
        source.start();
      } else {
        synth(ctx, master, SYNTH[key]);
      }
    },
    setPaused(paused) {
      if (!ctx) return;
      if (paused) void ctx.suspend();
      else void ctx.resume();
    },
    update(volume, rain, wind, music) {
      if (!ctx || !master) return;
      const now = ctx.currentTime;
      const level = Math.max(0, Math.min(1, volume));
      // Squared so the slider feels even to the ear.
      master.gain.setTargetAtTime(level * level, now, 0.05);
      rainGain?.gain.setTargetAtTime(rainLevel * Math.max(0, Math.min(1, rain)), now, 0.3);
      musicGain?.gain.setTargetAtTime(music ? MUSIC_LEVEL : 0, now, 0.5);
      windGain?.gain.setTargetAtTime(WIND_LEVEL * Math.max(0, Math.min(1, wind)), now, 0.15);
    },
  };
}
