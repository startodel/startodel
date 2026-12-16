import { sampleRate } from "./spec.ts";

type HouseRequest = { seed: number; seconds: 60 | 120 | 180; key?: number };
type Voice = "keys" | "bass" | "kick" | "shaker" | "brush" | "veil" | "reply";
type Event = {
  voice: Voice;
  pitch: number;
  at: number;
  hold: number;
  level: number;
  pan: number;
};

const tau = Math.PI * 2;
const home = 2; // The written voicings are in D; a station can carry a different tonic in.
const harmony = [
  [38, [57, 61, 64, 66]], // Dmaj9
  [37, [57, 61, 64, 66]], // A6/C#
  [35, [57, 62, 66, 73]], // Bm9
  [43, [57, 59, 62, 66]], // Gmaj9
  [40, [55, 59, 62, 66]], // Em9
  [45, [55, 61, 64, 66]], // A13
  [42, [57, 62, 64, 71]], // D6/9/F#
  [43, [57, 59, 62, 64]], // G6/9
  [38, [57, 62, 64, 66]], // Dadd9
] as const;
// Consecutive station seeds intentionally select different programs, even in one key.
const programs = [
  {
    title: "afterglow",
    tempo: 106,
    main: [2, 2, 3, 3, 1, 1, 0, 0],
    middle: [7, 7, 4, 4, 6, 6, 5, 5],
    turn: [2, 3, 6, 6, 4, 4, 8, 5],
    answer: [
      [1.63, 1, 0.41],
      [2.78, 3, 0.71],
    ],
    shaker: 0.53,
    bass: 0.47,
  },
  {
    title: "courtyard",
    tempo: 110,
    main: [4, 7, 8, 8, 6, 6, 5, 5],
    middle: [2, 2, 1, 1, 3, 7, 6, 5],
    turn: [4, 4, 3, 8, 2, 2, 7, 5],
    answer: [
      [2.54, 0, 0.51],
      [3.38, 2, 0.54],
    ],
    shaker: 0.55,
    bass: 0.52,
  },
  {
    title: "daybreak",
    tempo: 112,
    main: [3, 3, 6, 6, 2, 2, 7, 5],
    middle: [0, 0, 4, 7, 6, 6, 1, 5],
    turn: [7, 8, 1, 1, 2, 4, 7, 5],
    answer: [
      [1.77, 2, 0.63],
      [3.03, 1, 0.48],
    ],
    shaker: 0.47,
    bass: 0.48,
  },
  {
    title: "coast",
    tempo: 108,
    main: [0, 0, 1, 1, 2, 2, 3, 3],
    middle: [4, 4, 6, 6, 7, 7, 5, 5],
    turn: [0, 0, 6, 6, 4, 4, 7, 5],
    answer: [
      [2.32, 2, 0.63],
      [3.48, 0, 0.4],
    ],
    shaker: 0.5,
    bass: 0.49,
  },
] as const;
const chops = [
  [
    [0, 1.13, 1],
    [1.5, 0.43, 0.58],
    [3.25, 0.39, 0.66],
  ],
  [
    [0.5, 0.81, 0.89],
    [2, 0.64, 0.72],
    [3, 0.52, 0.64],
  ],
  [
    [0, 0.91, 1],
    [2.5, 0.73, 0.78],
  ],
  [
    [0.75, 0.61, 0.82],
    [2, 0.76, 0.77],
    [3.5, 0.34, 0.61],
  ],
] as const;

function randomSource(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let x = Math.imul(state ^ (state >>> 15), state | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

export function planSoftHouse({ seed, seconds, key }: HouseRequest) {
  const random = randomSource(seed);
  const seededKey = [2, 0, 5, 7, 9][Math.floor(random() * 5)]!;
  const tonic = key ?? seededKey;
  const shift = ((tonic - home + 18) % 12) - 6;
  const program = programs[seed % programs.length]!;
  // Choose whole bars while keeping the result in the quiet-house tempo range.
  const bars = Math.max(
    Math.ceil((seconds * 106) / 240),
    Math.round((seconds * program.tempo) / 240),
  );
  const beatSeconds = seconds / (bars * 4);
  const bpm = (bars * 240) / seconds;
  const color = Math.floor(random() * 4);
  const events: Event[] = [];
  const form: number[] = [];
  function add(voice: Voice, pitch: number, time: number, beats: number, level: number, pan = 0) {
    // The kick stays in its pocket; lighter parts can fall a little late.
    const jitter = voice === "kick" ? 0.003 : voice === "keys" ? 0.01 : 0.017;
    events.push({
      voice,
      pitch,
      at: Math.max(0, 0.028 + time * beatSeconds + (random() - 0.43) * jitter),
      hold: beats * beatSeconds,
      level: level * (0.94 + random() * 0.12),
      pan,
    });
  }
  for (let bar = 0; bar < bars; bar++) {
    const pos = bar * 4;
    const phrase = Math.floor(bar / 8);
    const opening = bar < 2;
    const ending = bar >= bars - 3;
    const down = bar === bars - 1;
    const looser = phrase % 5 === 2 || phrase % 5 === 4;
    // Different harmonic sections, no intensity build or drop.
    const section =
      phrase % 5 === 2 ? program.middle : phrase % 5 === 4 ? program.turn : program.main;
    const chord = down ? 8 : bar === bars - 2 ? 5 : bar === bars - 3 ? 4 : section[bar % 8]!;
    form.push(chord);
    const [root, upper] = harmony[chord]!;
    const bass = 32 + ((((root + shift - 32) % 12) + 12) % 12);
    const chords = down
      ? ([[0, 3.2, 0.91]] as const)
      : opening
        ? ([
            [0, 1.42, 0.97],
            [2.5, 0.58, 0.74],
          ] as const)
        : chops[(color + bar + 2 * (bar % 2) + (looser ? 1 : 0)) % chops.length]!;
    for (const [at, hold, force] of chords) {
      // The four voices are a small, soft spread: the bass stays centered.
      upper.forEach((note, i) =>
        add(
          "keys",
          note + shift,
          pos + at + i * 0.018,
          hold,
          0.101 * force * (i === 3 ? 0.86 : 1),
          [-0.34, -0.1, 0.14, 0.32][i]!,
        ),
      );
    }
    if (!ending && !opening && (bar % 8 === 1 || (looser && bar % 8 === 5))) {
      // Breath only at the section edges; no bed of sustained low notes.
      upper
        .slice(1)
        .forEach((note, i) =>
          add("veil", note + shift, pos + 0.14, 2.85, 0.018, i % 2 ? -0.42 : 0.49),
        );
    }
    if (down) {
      add("kick", 0, pos, 0.47, 0.106);
      add("bass", bass, pos + 0.5, 1.1, 0.141);
      continue;
    }
    for (let beat = 0; beat < 4; beat++) {
      add(
        "kick",
        beat === 0 ? 1 : 0,
        pos + beat,
        0.52,
        (beat === 0 ? 0.169 : 0.143) * (opening || ending ? 0.74 : 1),
      );
      // Leave the first half of each beat for the kick: no accumulating low layers.
      if ((bar !== 0 || beat > 1) && !(beat === 3 && bar % 4 === 3)) {
        const pitch = beat === 3 && bar % 8 === 1 ? bass + (bass >= 39 ? -5 : 7) : bass;
        add(
          "bass",
          pitch,
          pos + beat + program.bass + (beat % 2 ? 0.028 : 0),
          looser ? 0.29 : 0.34,
          (beat % 2 ? 0.182 : 0.219) * (opening || ending ? 0.8 : 1),
        );
      }
      if (!opening && (!looser || beat % 2 === 1)) {
        add(
          "shaker",
          (beat + bar) % 3,
          pos + beat + program.shaker,
          0.16,
          (beat % 2 ? 0.034 : 0.043) * (ending ? 0.57 : 1),
          beat % 2 ? 0.35 : -0.3,
        );
      }
    }
    if (!opening && !ending && bar % 2 === 1) {
      add("brush", 0, pos + 1.032, 0.2, 0.039, -0.18);
      add("brush", 1, pos + 3.026, 0.2, 0.046, 0.18);
    }
    if (!opening && !ending && bar % 8 === 6 && phrase % 2 === 0) {
      // An occasional quiet harmonic answer, not a solo competing with speech.
      program.answer.forEach(([at, degree, hold], i) =>
        add("reply", upper[degree]! + shift, pos + at, hold, i ? 0.023 : 0.03, i ? -0.24 : 0.21),
      );
    }
  }
  return { events, form, program: program.title, key: tonic, bpm };
}

function oscillator(voice: Voice, pitch: number, seed: number) {
  const freq = 440 * 2 ** ((pitch - 69) / 12);
  const length = voice === "keys" || voice === "veil" ? 2.4 : voice === "bass" ? 1.08 : 0.72;
  const wave = new Float32Array(Math.round(length * sampleRate));
  const random = randomSource((seed >>> 0) + 63811 + pitch * 27);
  let low = 0;
  let band = 0;
  for (let i = 0; i < wave.length; i++) {
    const t = i / sampleRate,
      phase = t * tau * freq;
    const e = (seconds: number) => Math.exp(-t / seconds);
    const attack = (seconds: number) => 1 - e(seconds);
    if (voice === "keys") {
      const tine =
        attack(0.007) *
        (0.7 * Math.sin(phase + (0.14 + 0.46 * e(0.092)) * Math.sin(2.003 * phase)) * e(0.74) +
          0.24 * Math.sin(phase * 1.0021 + 0.12) * e(0.52) +
          0.27 * Math.sin(2 * phase + 0.17) * e(0.37) +
          0.15 * Math.sin(phase * 3.007) * e(0.19) +
          0.061 * Math.sin(phase * 4.013) * e(0.078));
      low += (tine - low) * 0.052;
      wave[i] = (tine - 0.27 * low) * (1 + 0.039 * Math.sin(tau * 3.14 * t + pitch));
    } else if (voice === "bass") {
      const bend = phase + 0.11 * attack(0.023);
      wave[i] =
        attack(0.012) *
        Math.tanh(1.05 * Math.sin(bend) + 0.18 * Math.sin(2 * bend) * e(0.16)) *
        e(0.43);
    } else if (voice === "veil") {
      wave[i] =
        attack(0.19) *
        (0.49 * Math.sin(0.9978 * phase) +
          0.47 * Math.sin(1.0023 * phase + 0.34) +
          0.12 * Math.sin(phase * 2.005)) *
        e(1.32);
    } else if (voice === "reply") {
      wave[i] =
        attack(0.011) *
        (0.85 * Math.sin(phase) * e(0.52) + 0.17 * Math.sin(phase * 2.997) * e(0.12)) *
        (1 + 0.036 * Math.sin(tau * 4.6 * t));
    } else {
      const white = random() * 2 - 1;
      low += (white - low) * 0.13;
      band += (white - band) * 0.58;
      if (voice === "kick") {
        const trajectory =
          tau * ((54 + pitch * 1.4) * t + 1.14 * attack(0.017) + 0.29 * attack(0.0036));
        wave[i] =
          attack(0.0027) *
          (Math.tanh(1.38 * Math.sin(trajectory)) * e(0.068) + 0.082 * (band - low) * e(0.013));
      } else if (voice === "shaker") {
        wave[i] = 1.19 * attack(0.014 + 0.0015 * pitch) * (white - band) * e(0.038 + 0.003 * pitch);
      } else {
        wave[i] =
          attack(0.006) * ((band - low) * e(0.049) + 0.18 * Math.sin(tau * 721 * t) * e(0.027));
      }
    }
  }
  return wave;
}

export function renderSoftHouse(request: HouseRequest) {
  if (
    !Number.isInteger(request.seed) ||
    request.seed < 0 ||
    request.seed > 0xffffffff ||
    ![60, 120, 180].includes(request.seconds) ||
    (request.key !== undefined &&
      (!Number.isInteger(request.key) || request.key < 0 || request.key >= 12))
  )
    throw new RangeError("Invalid Soft House request");
  const { events, key, bpm } = planSoftHouse(request);
  const frames = request.seconds * sampleRate;
  const left = new Float32Array(frames),
    right = new Float32Array(frames);
  const tones = new Map<string, Float32Array>();
  for (const { voice, pitch, at, hold, level, pan } of events) {
    const id = voice + pitch;
    let tone = tones.get(id);
    if (!tone) {
      tone = oscillator(voice, pitch, request.seed);
      tones.set(id, tone);
    }
    const start = Math.round(at * sampleRate);
    const gate = Math.round(hold * sampleRate);
    const release = voice === "veil" ? 0.16 : voice === "keys" ? 0.063 : 0.044;
    const factor = Math.exp(-1 / (sampleRate * release));
    const end = Math.min(tone.length, frames - start, gate + Math.round(release * sampleRate * 6));
    const gl = level * Math.sqrt(1 - pan),
      gr = level * Math.sqrt(1 + pan);
    let envelope = 1,
      low = 0;
    const ambience = voice === "keys" || voice === "veil" || voice === "reply";
    for (let i = 0; i < end; i++) {
      if (i > gate) envelope *= factor;
      const x = tone[i]! * envelope * Math.min(1, (end - i) / 250);
      const n = start + i;
      left[n] = left[n]! + gl * x;
      right[n] = right[n]! + gr * x;
      if (ambience) {
        low += (x - low) * 0.068;
        const air = x - low;
        const dl = n + 1141,
          dr = n + 1657;
        if (dl < frames) left[dl] = left[dl]! + gr * air * 0.14;
        if (dr < frames) right[dr] = right[dr]! + gl * air * 0.127;
      }
    }
  }
  let energy = 0,
    peak = 0;
  for (const channel of [left, right]) {
    let low = 0;
    for (let n = 0; n < frames; n++) {
      low += (channel[n]! - low) * 0.0084;
      const fade = Math.min(1, n / (0.019 * sampleRate), (frames - 1 - n) / (0.82 * sampleRate));
      const x = Math.tanh((channel[n]! - low) * 1.19) * fade;
      channel[n] = x;
      energy += x * x;
      peak = Math.max(peak, Math.abs(x));
    }
  }
  const gain = Math.min(0.089 / Math.sqrt(energy / (2 * frames)), 0.66 / peak);
  for (const channel of [left, right]) {
    for (let n = 0; n < frames; n++) channel[n] = channel[n]! * gain;
  }
  return { left, right, key, bpm };
}
