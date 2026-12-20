import type { Cue, Tension } from "./cues.js";

export type SoundChoice = { effects: boolean; music: boolean };
type Studio = { context: BaseAudioContext; noise: AudioBuffer; effects: GainNode; music: GainNode };
type Tone = { at: number; from: number; to?: number; length: number; loud: number; shape?: OscillatorType; attack?: number; soft?: number };
type Hiss = { at: number; from: number; to?: number; length: number; loud: number; kind?: BiquadFilterType; sharp?: number };

const CHOICE_KEY = "mhr-suara";
const MASTER_LEVEL = 0.8;
const EFFECTS_LEVEL = 0.75;
const MUSIC_LEVEL = 0.3;
const CUE_GAP = 0.16;
const SILENCE = 0.0001;
const STEP = 60 / 100 / 4;
const STEPS = 16;
const AHEAD = 0.5;
const PULSE_MS = 120;
const CHORDS = [
  [50, 53, 57],
  [46, 50, 53],
  [53, 57, 60],
  [48, 52, 55],
  [50, 53, 57],
  [43, 46, 50],
  [46, 50, 53],
  [45, 49, 52],
] as const;

const pitch = (note: number): number => 440 * 2 ** ((note - 69) / 12);

const fade = (gain: AudioParam, { at, length, loud, attack = 0.005 }: { at: number; length: number; loud: number; attack?: number }): void => {
  gain.setValueAtTime(SILENCE, at);
  gain.exponentialRampToValueAtTime(loud, at + attack);
  gain.exponentialRampToValueAtTime(SILENCE, at + length);
};
const ring = (context: BaseAudioContext, out: AudioNode, tone: Tone): void => {
  const voice = context.createOscillator();
  const level = context.createGain();
  voice.type = tone.shape ?? "sine";
  voice.frequency.setValueAtTime(tone.from, tone.at);
  if (tone.to !== undefined) voice.frequency.exponentialRampToValueAtTime(tone.to, tone.at + tone.length);
  fade(level.gain, tone);
  if (tone.soft === undefined) voice.connect(level);
  else {
    const filter = context.createBiquadFilter();
    filter.frequency.value = tone.soft;
    voice.connect(filter).connect(level);
  }
  level.connect(out);
  voice.start(tone.at);
  voice.stop(tone.at + tone.length);
};
const hiss = ({ context, noise }: Studio, out: AudioNode, { at, from, to, length, loud, kind = "bandpass", sharp = 1 }: Hiss): void => {
  const source = context.createBufferSource();
  const filter = context.createBiquadFilter();
  const level = context.createGain();
  source.buffer = noise;
  source.loop = true;
  filter.type = kind;
  filter.Q.value = sharp;
  filter.frequency.setValueAtTime(from, at);
  if (to !== undefined) filter.frequency.exponentialRampToValueAtTime(to, at + length);
  fade(level.gain, { at, length, loud });
  source.connect(filter).connect(level).connect(out);
  source.start(at);
  source.stop(at + length);
};

type Play = (studio: Studio, at: number) => void;
const chime = (notes: readonly number[], gap: number, length: number, shape: OscillatorType, loud: number): Play => ({ context, effects }, at) =>
  notes.forEach((note, index) => ring(context, effects, { at: at + index * gap, from: pitch(note), length, loud, shape, soft: 4200 }));
const CUES: Readonly<Record<Cue, Play>> = {
  tap: ({ context, effects }, at) => ring(context, effects, { at, from: 900, to: 620, length: 0.05, loud: 0.22, shape: "triangle" }),
  place: (studio, at) => {
    ring(studio.context, studio.effects, { at, from: 170, to: 55, length: 0.22, loud: 0.85 });
    hiss(studio, studio.effects, { at, from: 2400, to: 700, length: 0.1, loud: 1.1 });
  },
  hide: (studio, at) => hiss(studio, studio.effects, { at, from: 900, to: 2600, length: 0.18, loud: 1.7 }),
  draw: (studio, at) => hiss(studio, studio.effects, { at, from: 2200, to: 5200, length: 0.15, loud: 1.1 }),
  swing: (studio, at) => hiss(studio, studio.effects, { at, from: 500, to: 3600, length: 0.24, loud: 2.8, sharp: 2 }),
  hit: (studio, at) => {
    ring(studio.context, studio.effects, { at, from: 210, to: 38, length: 0.38, loud: 1, shape: "triangle" });
    hiss(studio, studio.effects, { at, from: 3200, to: 260, length: 0.24, loud: 0.9, kind: "lowpass" });
  },
  fall: (studio, at) => {
    ring(studio.context, studio.effects, { at, from: 420, to: 90, length: 0.34, loud: 0.5, shape: "sawtooth", soft: 1400 });
    hiss(studio, studio.effects, { at, from: 1800, to: 300, length: 0.3, loud: 0.3 });
  },
  effect: chime([74, 81, 86], 0.045, 0.32, "triangle", 0.26),
  counter: (studio, at) => {
    chime([69, 76, 81], 0.06, 0.3, "sawtooth", 0.3)(studio, at);
    hiss(studio, studio.effects, { at, from: 1200, to: 6000, length: 0.25, loud: 0.4 });
  },
  block: (studio, at) => [1, 2.76, 5.4].forEach((part) => ring(studio.context, studio.effects, { at, from: 410 * part, length: 0.5 / Math.sqrt(part), loud: 0.4 / part, shape: "triangle" })),
  point: chime([74, 78, 81, 86], 0.075, 0.42, "triangle", 0.42),
  foePoint: chime([62, 58, 53], 0.11, 0.42, "triangle", 0.45),
  turn: chime([69, 74], 0.11, 0.5, "triangle", 0.4),
  miss: chime([50, 49], 0.1, 0.16, "square", 0.22),
  win: chime([62, 66, 69, 74, 78, 81, 86], 0.12, 0.95, "sawtooth", 0.3),
  lose: chime([62, 60, 57, 53, 50], 0.2, 0.9, "triangle", 0.42),
  tie: chime([62, 67, 62], 0.18, 0.7, "triangle", 0.4),
};

const playStep = (studio: Studio, step: number, at: number, tension: Tension): void => {
  const { context, music } = studio;
  const beat = step % STEPS;
  const chord = CHORDS[Math.floor(step / STEPS) % CHORDS.length] ?? CHORDS[0];
  const [root] = chord;
  if (beat === 0) chord.forEach((note) => [-0.07, 0.07].forEach((drift) => ring(context, music, { at, from: pitch(note + drift), length: STEP * STEPS * 1.15, loud: 0.11, shape: "sawtooth", soft: 620 + tension * 260, attack: 0.5 })));
  if (beat % 4 === 0 || (tension > 0 && beat % 2 === 0)) ring(context, music, { at, from: pitch(root), length: STEP * 1.8, loud: 0.3, shape: "triangle", soft: 700 });
  if (beat === 0 || beat === 10 || (tension > 0 && beat === 8)) ring(context, music, { at, from: 150, to: 48, length: 0.26, loud: 0.5 });
  if (beat === 4 || beat === 12) hiss(studio, music, { at, from: 1700, to: 900, length: 0.14, loud: tension > 0 ? 0.3 : 0.14 });
  if (tension > 0 && beat % 2 === 1) hiss(studio, music, { at, from: 7500, length: 0.04, loud: 0.12, kind: "highpass" });
  if (tension > 1 || beat % 4 === 2) ring(context, music, { at, from: pitch((chord[beat % 3] ?? root) + 24), length: 0.28, loud: 0.16, shape: "triangle" });
};

export const openStudio = (context: BaseAudioContext): Studio => {
  const limiter = context.createDynamicsCompressor();
  limiter.threshold.value = -10;
  limiter.ratio.value = 8;
  const master = context.createGain();
  master.gain.value = MASTER_LEVEL;
  limiter.connect(master).connect(context.destination);
  const bus = (level: number): GainNode => {
    const gain = context.createGain();
    gain.gain.value = level;
    gain.connect(limiter);
    return gain;
  };
  const noise = context.createBuffer(1, context.sampleRate, context.sampleRate);
  noise.getChannelData(0).forEach((_, index, samples) => (samples[index] = Math.random() * 2 - 1));
  return { context, noise, effects: bus(EFFECTS_LEVEL), music: bus(MUSIC_LEVEL) };
};
export const playCue = (studio: Studio, cue: Cue, at: number): void => CUES[cue](studio, at);
export const playBars = (studio: Studio, steps: number, at: number, tension: Tension): void => {
  for (let step = 0; step < steps; step += 1) playStep(studio, step, at + step * STEP, tension);
};

const savedChoice = (): SoundChoice => {
  try {
    const saved = localStorage.getItem(CHOICE_KEY);
    return saved === null ? { effects: true, music: true } : { effects: saved.includes("efek"), music: saved.includes("musik") };
  } catch {
    return { effects: true, music: true };
  }
};
let choice = savedChoice();
let live: (Studio & { context: AudioContext }) | null = null;
let timer: number | null = null;
let wanted = false;
let tension: Tension = 0;
let nextStep = 0;
let nextAt = 0;

const pulse = (): void => {
  if (!live || live.context.state !== "running") return;
  const now = live.context.currentTime;
  if (nextAt < now) nextAt = now + 0.05;
  while (nextAt < now + AHEAD) {
    playStep(live, nextStep, nextAt, tension);
    nextStep += 1;
    nextAt += STEP;
  }
};
const syncMusic = (): void => {
  const on = wanted && choice.music && live !== null;
  if (on && timer === null) {
    nextStep = 0;
    nextAt = 0;
    live?.music.gain.setTargetAtTime(MUSIC_LEVEL, live.context.currentTime, 0.3);
    timer = window.setInterval(pulse, PULSE_MS);
  }
  if (!on && timer !== null) {
    window.clearInterval(timer);
    timer = null;
    live?.music.gain.setTargetAtTime(0, live.context.currentTime, 0.15);
  }
};

export const soundChoice = (): SoundChoice => choice;
export const chooseSound = (next: SoundChoice): void => {
  choice = next;
  syncMusic();
  try {
    localStorage.setItem(CHOICE_KEY, [next.effects ? "efek" : "", next.music ? "musik" : ""].filter(Boolean).join(",") || "mati");
  } catch {
    return;
  }
};
export const wakeSound = (): void => {
  if (!choice.effects && !choice.music) return;
  if (!live) {
    const context = new AudioContext({ latencyHint: "interactive" });
    live = { ...openStudio(context), context };
  }
  if (live.context.state !== "running" && !document.hidden) void live.context.resume().catch(() => undefined);
  syncMusic();
};
export const sound = (cues: readonly Cue[]): void => {
  const studio = live;
  if (!choice.effects || !studio || studio.context.state !== "running") return;
  cues.forEach((cue, index) => playCue(studio, cue, studio.context.currentTime + 0.01 + index * CUE_GAP));
};
export const setMusic = (on: boolean, level: Tension = 0): void => {
  wanted = on;
  tension = level;
  syncMusic();
};
document.addEventListener("visibilitychange", () => {
  if (!live) return;
  void (document.hidden ? live.context.suspend() : live.context.resume()).catch(() => undefined);
});
