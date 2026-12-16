import { selectSample, type Articulation, type Instrument, type JazzBank } from "./jazz-bank.ts";
import type { Piece } from "./music.ts";
import { rng } from "./score.ts";
import { sampleRate, type Request } from "./spec.ts";
import { finish, tracks } from "./voice-mix.ts";

// Written as eight-bar small-combo charts: suspensions and turnarounds,
// not the same four chords used by the electronic station.
const harmonies = [
  [0, 4, 7, 11, 14], // Imaj9
  [2, 3, 7, 10, 14], // ii9
  [7, 4, 7, 10, 13], // V7(b9)
  [5, 4, 7, 11, 14], // IVmaj9
  [4, 3, 7, 10, 14], // iii9
  [9, 4, 7, 10, 13], // VI7(b9)
  [9, 3, 7, 10, 14], // vi9
  [5, 3, 7, 9, 14], // iv6/9
  [7, 5, 7, 10, 14], // Vsus9
  [1, 3, 6, 9, 12], // passing diminished
  [10, 4, 7, 10, 14], // backdoor dominant
] as const;
const cards = [
  [0, 4, 5, 1, 3, 7, 0, 8],
  [6, 1, 8, 0, 3, 9, 1, 2],
  [3, 7, 0, 6, 1, 10, 0, 2],
  [0, 9, 1, 8, 4, 5, 1, 2],
  [1, 2, 0, 0, 3, 10, 4, 5],
  [0, 7, 4, 5, 1, 8, 2, 0],
] as const;
const phrasing = [
  [
    [0, 1.8],
    [2.67, 0.78],
  ],
  [
    [0.67, 1.75],
    [3, 0.65],
  ],
  [
    [0, 2.45],
    [3.67, 0.31],
  ],
  [[1, 1.38]],
  [
    [0, 1.45],
    [2, 0.8],
  ],
  [[0.67, 2.05]],
] as const;

export type JazzEvent = {
  instrument: Instrument;
  articulation: Articulation;
  note: number;
  velocity: number;
  at: number;
  hold: number;
  gain: number;
  pan: number;
  take: number;
};
const near = (pc: number, target: number) => pc + 12 * Math.round((target - pc) / 12);
const pitch = (tones: readonly number[], to: number) =>
  tones
    .map((n) => near(n % 12, to))
    .reduce((pick, n) => (Math.abs(n - to) < Math.abs(pick - to) ? n : pick));

export function planQuietJazz({ seed, seconds, key: requested }: Request) {
  const random = rng(seed);
  const key = requested ?? [0, 2, 3, 5, 7, 8, 10][Math.floor(random() * 7)]!;
  const wantBpm = 88 + Math.floor(random() * 5);
  const bars = (bpm: number) => ((seconds - 3.1) * bpm) / 240;
  const n = Math.min(
    Math.floor(bars(92)),
    Math.max(Math.ceil(bars(84)), Math.round(bars(wantBpm))),
  );
  const q = (seconds - 3.1) / (n * 4);
  const home = seed % cards.length;
  const reply = (home + 1 + Math.floor(random() * (cards.length - 1))) % cards.length;
  const bridge = (home + (reply === (home + 1) % cards.length ? 2 : 1)) % cards.length;
  const chapters = seed % 2 ? [home, reply, bridge, home] : [home, bridge, reply, home];
  const form = Array.from({ length: n + 1 }, (_, bar) =>
    bar >= n - 2 ? [1, 2, 0][bar - n + 2]! : cards[chapters[(bar >> 3) % 4]!]![bar % 8]!,
  );
  const events: JazzEvent[] = [];
  const play = (
    instrument: Instrument,
    articulation: Articulation,
    note: number,
    at: number,
    hold: number,
    level: number,
    gain: number,
    pan: number,
  ) => {
    events.push({
      instrument,
      articulation,
      note,
      at: Math.max(0, 0.055 + at * q),
      hold: hold * q,
      velocity: Math.round(level + 5 * (random() - 0.5)),
      gain,
      pan,
      take: Math.floor(random() * 32),
    });
  };
  let top = 66;
  for (const [bar, h] of form.entries()) {
    const [root, third, fifth, seventh, colour] = harmonies[h]!;
    const pc = key + root;
    const tones = [pc + third, pc + fifth, pc + seventh, pc + colour];
    const end = bar === n;
    const inside = bar % 8;
    const space = bar % 16 >= 12;
    const pos = bar * 4;
    // Left hand lays out shells; right hand enters slightly later or rests.
    // Common tones remain near the last voicing instead of jumping together.
    const left = [near((pc + third) % 12, 56), near((pc + seventh) % 12, 59)].sort((a, b) => a - b);
    top = pitch(tones, top + (inside < 4 ? 0.8 : -1));
    const right = [pitch(tones, top + 3), pitch(tones, top + 8)];
    const comp = end
      ? [[0, 3.8]]
      : inside === 7
        ? [[0, 1.9]]
        : phrasing[(bar + home) % phrasing.length]!;
    comp.forEach(([at, hold], i) => {
      const soft = i > 0 || inside === 5;
      const anchor = pos + at + (soft ? 0.035 : 0.014);
      if (i === 0 || inside % 2 === 0)
        left.forEach((note, j) =>
          play(
            "piano",
            "sustain",
            note,
            anchor + j * 0.021,
            hold,
            soft ? 45 : 57,
            soft ? 0.23 : 0.32,
            -0.3 + j * 0.08,
          ),
        );
      if (inside !== 6 || end)
        right.forEach((note, j) =>
          play(
            "piano",
            "sustain",
            note,
            anchor + 0.044 + j * 0.025,
            hold * (soft ? 0.89 : 0.97),
            soft ? 47 : 54,
            soft ? 0.2 : 0.28,
            0.22 + j * 0.13,
          ),
        );
    });
    const bass = near(pc % 12, 39);
    const nextRoot = harmonies[form[bar + 1] ?? h]![0];
    const walk = !space && bar >= 2 && inside % 4 === 3 && !end;
    play("bass", "pluck", bass, pos, end ? 2.7 : 1.55, 59, 0.54, -0.08);
    if (!end && inside !== 6)
      play(
        "bass",
        "pluck",
        near((pc + fifth) % 12, bass + 3),
        pos + (walk ? 1 : 2),
        walk ? 0.7 : 1.05,
        54,
        0.35,
        -0.08,
      );
    if (walk) {
      play("bass", "pluck", near((pc + third) % 12, bass + 4), pos + 2, 0.73, 52, 0.31, -0.08);
      play(
        "bass",
        "pluck",
        near((key + nextRoot + 11) % 12, bass),
        pos + 3.02,
        0.54,
        43,
        0.23,
        -0.08,
      );
    }
    if (!end && bar >= 1) {
      // Brush sweep is the bed; taps answer off the grid, not a sampled loop.
      play("brush", "sweep", 0, pos + 0.1, 1.55, 50, space ? 0.11 : 0.17, -0.23);
      if (inside !== 6) play("brush", "tap", 0, pos + 1.058, 0.55, 55, 0.145, 0.15);
      if (!space) {
        play("brush", "tap", 0, pos + 3.046, 0.54, 61, 0.18, 0.16);
        if (inside % 2 === 1) play("brush", "hat", 0, pos + 3.67, 0.54, 45, 0.083, 0.34);
        if (inside === 7) play("brush", "rim", 0, pos + 2.67, 0.32, 45, 0.077, -0.12);
      }
    }
    if (bar >= n - 2 || space) continue;
    const call = inside === 1 && (bar - inside) % 24 !== 16;
    const answer = inside === 4 && bar > 4;
    if (call || answer) {
      const marks = call
        ? [
            [1.67, 70, 0.52, 65],
            [2.67, 73, 0.41, 58],
            [3, 75, 0.91, 52],
          ]
        : [
            [0.67, 74, 0.56, 57],
            [1.67, 71, 0.76, 52],
            [2.67, 68, 1.18, 45],
          ];
      for (const [beat, target, hold, velocity] of marks)
        play(
          "piano",
          "sustain",
          pitch(tones, target! + (home % 3) - 1),
          pos + beat! + 0.06,
          hold!,
          velocity!,
          call ? 0.4 : 0.25,
          0.31,
        );
    }
  }
  return { key, bpm: 60 / q, form, events };
}

function addSample(out: Piece, bank: JazzBank, e: JazzEvent) {
  const sample = selectSample(bank, e.instrument, e.articulation, e.note, e.velocity, e.take);
  const step =
    (bank.sampleRate / sampleRate) *
    (sample.midi === null ? 1 : 2 ** ((e.note - sample.midi) / 12));
  const start = Math.round(e.at * sampleRate);
  const hold = Math.round(e.hold * sampleRate);
  const release =
    sampleRate * (e.instrument === "piano" ? 0.19 : e.instrument === "bass" ? 0.102 : 0.058);
  const count = Math.min(
    out.left.length - start,
    Math.floor((sample.length - 1) / step),
    hold + release,
  );
  // The recorded upright fundamental is strong; keep it behind the piano.
  const mix = e.instrument === "bass" ? 0.38 : 1;
  const amplitude = (e.gain * mix * (e.velocity / 62) ** 1.25) / 32768;
  const left = amplitude * Math.sqrt(1 - e.pan);
  const right = amplitude * Math.sqrt(1 + e.pan);
  let frame = 0;
  for (let i = 0; i < count; i++, frame += step) {
    const k = frame | 0;
    const a = bank.pcm[sample.offset + k]!;
    const b = bank.pcm[sample.offset + k + 1]!;
    const edge = Math.min(1, i / 56, (count - i) / 380, (hold + release - i) / release);
    const releaseGain = i > hold ? edge ** 2 : edge;
    const v = (a + (b - a) * (frame - k)) * releaseGain;
    out.left[start + i] = out.left[start + i]! + v * left;
    out.right[start + i] = out.right[start + i]! + v * right;
  }
}

export function renderQuietJazz(request: Request, bank: JazzBank): Piece {
  const plan = planQuietJazz(request);
  const mix = tracks(request.seconds, plan.key, plan.bpm);
  for (const event of plan.events) addSample(mix, bank, event);
  return finish(mix, 0.092, true);
}
