import type { Piece } from "./music.ts";
import { rng } from "./score.ts";
import { sampleRate, type Request } from "./spec.ts";
import { finish, tracks } from "./voice-mix.ts";

// Minor/modal bass motion and long harmony, independent of the jazz changes.
const chords = [
  [0, 3, 7, 10, 14], // i(add9)
  [8, 4, 7, 11, 14], // bVImaj9
  [3, 4, 7, 11, 14], // bIIImaj9
  [10, 5, 7, 14, 17], // bVIIsus
  [5, 3, 7, 10, 14], // iv9
  [7, 5, 7, 10, 14], // v suspended pulse
  [2, 3, 7, 10, 14], // Dorian ii
  [0, 5, 7, 10, 14], // tonic without a third
] as const;
const loops = [
  [0, 1, 2, 3],
  [0, 4, 1, 5],
  [2, 7, 6, 3],
  [4, 1, 0, 5],
  [7, 6, 0, 2],
  [1, 3, 4, 0],
] as const;
type Voice = "pad" | "sub" | "pulse" | "air" | "answer";
type Note = {
  voice: Voice;
  note: number;
  at: number;
  hold: number;
  gain: number;
  pan: number;
  motion: number;
};
const nearest = (note: number, to: number) => note + 12 * Math.round((to - note) / 12);

export function planDowntempo({ seed, seconds, key: requested }: Request) {
  const rand = rng(seed ^ 0x16385ae1);
  const key = requested ?? Math.floor(rand() * 12);
  const target = 74 + Math.floor(rand() * 5);
  const bars = Math.round(((seconds - 3.8) * target) / 240);
  const beat = (seconds - 3.8) / (bars * 4);
  const choice = seed % loops.length;
  const alternate = (choice + 1 + Math.floor(rand() * (loops.length - 1))) % loops.length;
  const events: Note[] = [];
  const form = [];
  const add = (voice: Voice, note: number, step: number, duration: number, gain: number, pan = 0) =>
    events.push({
      voice,
      note,
      at: 0.06 + step * beat,
      hold: duration * beat,
      gain,
      pan,
      motion: rand() * Math.PI * 2,
    });
  for (let bar = 0; bar <= bars; bar++) {
    const end = bar === bars;
    const block = bar % 24;
    const drift = block >= 16;
    const side = drift ? alternate : choice;
    const cold = bar < 4;
    const rest = block >= 12 && block < 16;
    const id = end ? 7 : bar === bars - 1 ? 5 : loops[side]![Math.floor(block / 2) % 4]!;
    form.push(id);
    const [root, third, fifth, seventh, ninth] = chords[id]!;
    const start = bar * 4;
    const pc = key + root;
    // Spread opposite hands beyond an octave. One chord per two bars, with
    // a slow attack rather than per-beat key strikes masking the pad.
    if (bar % 2 === 0 || bar >= bars - 1) {
      const voices = [
        nearest(pc + third, 57),
        nearest(pc + seventh, 63),
        nearest(pc + ninth, 70),
        nearest(pc + fifth, 76),
      ];
      for (const [i, note] of voices.entries())
        add(
          "pad",
          note,
          start + i * 0.12,
          end ? 4.2 : bar >= bars - 2 ? 3.8 : 7.7,
          (drift ? 0.131 : 0.105) * (i === 3 ? 0.68 : 1),
          [-0.61, 0.48, 0.71, -0.53][i],
        );
    }
    const rootMidi = 33 + ((pc + 3) % 12);
    if (!cold || end) {
      if (!rest || bar % 2 === 0)
        add(
          "sub",
          rootMidi,
          start + (bar % 2 && !end ? 1.53 : 0.063),
          end ? 3.67 : bar % 2 ? 2.12 : 3.45,
          0.29,
        );
      if (!end && !rest && block % 4 === 3)
        add("sub", nearest(pc + fifth, rootMidi + 4), start + 0.08, 0.95, 0.19);
    }
    if (!cold && !end && !rest) {
      const figure = (choice + Math.floor(block / 8)) % 3;
      const kicks =
        bar % 2
          ? [
              [0.04, 2.72],
              [0.02, 1.75],
              [0, 3.52],
            ][figure]!
          : [0];
      kicks.forEach((at, i) => add("pulse", 0, start + at, 0.65, i ? 0.12 : 0.2));
      if (bar % 2 || drift) add("air", 0, start + 2.045, 0.78, drift ? 0.075 : 0.064, -0.22);
      if (block === 7 || block === 23) add("air", 0, start + 3.6, 0.33, 0.033, 0.33);
    }
    // A synth answer only at a change of scene. Whole stretches are without a lead.
    if (bar < bars - 2 && (block === 8 || block === 20)) {
      const high = nearest(pc + ninth, 77);
      const offsets =
        block === 8
          ? [
              [1.13, high, 1],
              [3.47, high - 5, 1.68],
            ]
          : [
              [0.52, nearest(pc + fifth, 74), 1.3],
              [2.26, high, 1.83],
            ];
      offsets.forEach(([at, note, hold], i) =>
        add("answer", note!, start + at!, hold!, i ? 0.049 : 0.073, i ? -0.31 : 0.37),
      );
    }
  }
  return { key, bpm: 60 / beat, form, events };
}

const cycle = Math.PI * 2;
const tableSize = 4096;
const sineTable = Float32Array.from({ length: tableSize }, (_, i) =>
  Math.sin((i * cycle) / tableSize),
);
function sine(phase: number) {
  const x = phase * (tableSize / cycle);
  const i = Math.floor(x);
  const a = sineTable[i & (tableSize - 1)]!;
  return a + (sineTable[(i + 1) & (tableSize - 1)]! - a) * (x - i);
}

function add(out: Piece, e: Note) {
  const rate = sampleRate;
  const start = Math.round(e.at * rate);
  const hold = e.hold * rate;
  const attack = rate * (e.voice === "pad" ? 0.92 : e.voice === "sub" ? 0.081 : 0.017);
  const tail = rate * (e.voice === "pad" ? 1.68 : e.voice === "answer" ? 0.68 : 0.16);
  const size = Math.min(out.left.length - start, Math.round(hold + tail));
  const omega = (Math.PI * 2 * 440 * 2 ** ((e.note - 69) / 12)) / rate;
  const left = e.gain * Math.sqrt(1 - e.pan);
  const right = e.gain * Math.sqrt(1 + e.pan);
  let hash = (start + e.motion * 10000) >>> 0;
  let noise = 0,
    resonance = 0,
    phase = 0;
  for (let i = 0; i < size; i++) {
    const time = i / rate;
    const envelope = Math.min(1, i / attack) * Math.max(0, Math.min(1, (size - i) / tail));
    let wave: number;
    let width = 0;
    switch (e.voice) {
      case "pad": {
        const a = i * omega;
        const motion = sine(time * 1.1 + e.motion);
        wave =
          (0.76 * sine(a + 0.22 * motion) + 0.135 * sine(a * 2) + 0.05 * sine(a * 3 + motion)) *
          (0.9 + 0.09 * motion);
        width = 0.17 * sine(a * 1.0018 + 0.29 + 0.09 * motion);
        break;
      }
      case "sub":
        wave = 0.91 * sine(i * omega) + 0.11 * sine(i * omega * 2 + 0.3);
        break;
      case "pulse":
        phase += ((43 + 89 * Math.exp(-time * 44)) * Math.PI * 2) / rate;
        wave = sine(phase) * Math.exp(-time * 15);
        break;
      case "air": {
        hash ^= hash << 13;
        hash ^= hash >>> 17;
        hash ^= hash << 5;
        noise += ((hash >>> 0) / 2147483648 - 1 - noise) * 0.19;
        resonance += (noise - resonance) * 0.026;
        wave = (noise - resonance) * Math.exp(-time * 9.5) * 2.1;
        break;
      }
      case "answer": {
        const a = omega * i;
        wave = sine(a + sine(a * 2.01) * Math.exp(-time * 5.3) * 0.87) * Math.exp(-time * 1.4);
        width = 0.115 * sine(a * 1.003 + 0.88) * Math.exp(-time * 1.7);
        break;
      }
    }
    out.left[start + i] = out.left[start + i]! + (wave + width) * envelope * left;
    out.right[start + i] = out.right[start + i]! + (wave - width) * envelope * right;
  }
}

export function renderDowntempo(request: Request) {
  const plan = planDowntempo(request);
  const out = tracks(request.seconds, plan.key, plan.bpm);
  for (const event of plan.events) add(out, event);
  return finish(out, 0.109);
}
