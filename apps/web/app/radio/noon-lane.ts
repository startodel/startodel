import type { Note, Part, Score } from "./score-model";

// Noon Lane (Переулок в полдень). A fingerpicked head in F; when the
// drums fall away in bars 29–30 the little C–D–A answer returns.
const bpm = 88;
const beat = 60 / bpm;

// Sounding bass and guitar pitches, from the lowest string upwards.
// The bass supplies the low note; the guitar leaves space for the shaker.
const grips = {
  F6: [41, 57, 60, 62, 65],
  F9: [41, 55, 57, 60, 64], // Fmaj9
  Fa: [33, 53, 60, 64, 67],
  F7: [41, 57, 60, 63, 67],
  Bb: [34, 50, 57, 60, 65],
  Bb6: [34, 53, 55, 60, 62],
  Bbm: [34, 53, 55, 61, 65],
  Am: [33, 55, 60, 64],
  A7: [33, 55, 61, 65],
  Dm: [38, 53, 57, 60, 64],
  D7: [38, 54, 60, 64],
  Gm: [31, 53, 58, 62],
  G9: [31, 53, 58, 62, 69],
  G7: [31, 53, 59, 62, 64],
  Cs: [36, 53, 58, 62, 67],
  C9: [36, 52, 58, 62, 67],
  C13: [36, 52, 58, 62, 69],
  Em: [40, 55, 58, 62],
  Db: [37, 53, 56, 60, 65],
  Eb: [39, 55, 58, 60, 65],
} as const;

// Backbeat sits a little behind the downbeat. Entries are in quarter
// notes; the bass follows the second kick, not the shaker subdivisions.
const pockets = {
  open: [2.54, 0, 0.62, 0.76],
  push: [1.57, 2.8, 0.8, 0.63],
  late: [2.77, 0, 0.48, 0.8],
  step: [2.04, 3.55, 0.75, 0.69],
  soft: [2.55, 0, 0.4, 0],
  rest: [2.59, 0, 0, 0],
} as const;

// Grip, pickup bass note, rhythm, drum level, guitar entry, hold and
// optional soft answering pinch. A zero drum level is a written rest.
type Bar = [keyof typeof grips, number, keyof typeof pockets, number, number, number, number];
const bars: Bar[] = [
  ["F6", 36, "soft", 59, 0.12, 1.35, 0],
  ["Dm", 33, "open", 68, 0.51, 1.26, 2.77],
  ["Gm", 38, "soft", 75, 0.08, 1.16, 2.53],
  ["Cs", 36, "late", 76, 0.57, 1, 0],

  ["Bb", 41, "open", 99, 0.09, 1.46, 2.79],
  ["C13", 43, "push", 92, 0.54, 1.08, 0],
  ["Am", 40, "late", 98, 0.1, 1.26, 2.55],
  ["Dm", 33, "step", 94, 0.54, 1.1, 0],
  ["G9", 38, "open", 96, 0.14, 1.47, 0],
  ["C9", 40, "late", 95, 0.51, 1.04, 2.53],
  ["F9", 36, "push", 98, 0.09, 1.19, 2.77],
  ["F7", 33, "soft", 87, 0.56, 1.27, 0],

  ["Bb", 38, "open", 97, 0.14, 1.28, 0],
  ["Bb6", 36, "step", 92, 0.55, 1.02, 2.51],
  ["Am", 40, "late", 96, 0.11, 1.18, 0],
  ["D7", 33, "open", 90, 0.53, 1.36, 2.76],
  ["Gm", 38, "push", 99, 0.12, 1.06, 2.54],
  ["C13", 40, "open", 94, 0.52, 1.22, 0],
  ["F6", 36, "step", 88, 0.13, 1.3, 0],
  ["Em", 34, "soft", 74, 0.58, 1.07, 2.76],

  ["A7", 37, "late", 91, 0.12, 1.24, 2.57],
  ["Dm", 36, "open", 94, 0.08, 1.46, 0],
  ["Bb", 41, "push", 90, 0.49, 1.02, 0],
  ["Fa", 33, "step", 95, 0.1, 1.23, 2.51],
  ["Gm", 38, "late", 92, 0.56, 1.32, 0],
  ["G7", 35, "open", 84, 0.14, 1.09, 2.77],
  ["Cs", 43, "soft", 64, 0.11, 1.43, 0],
  ["C9", 0, "soft", 31, 0.58, 1.03, 0],

  ["F6", 36, "rest", 0, 0.13, 1.42, 2.53],
  ["Dm", 0, "rest", 0, 0.53, 1.34, 0],
  ["Gm", 38, "soft", 43, 0.1, 1.34, 0],
  ["C13", 40, "push", 71, 0.56, 1.02, 2.54],

  ["Bb6", 41, "step", 98, 0.09, 1.28, 2.76],
  ["C13", 36, "open", 95, 0.58, 1.13, 0],
  ["Am", 40, "push", 99, 0.13, 1.16, 0],
  ["Dm", 33, "late", 93, 0.09, 1.38, 2.52],
  ["G9", 38, "open", 97, 0.53, 1.31, 0],
  ["C9", 40, "step", 94, 0.13, 1.26, 2.55],
  ["F6", 36, "late", 95, 0.57, 1.12, 0],
  ["F7", 33, "open", 91, 0.09, 1.21, 0],

  ["Bb", 38, "push", 95, 0.11, 1.15, 2.77],
  ["Bbm", 41, "open", 94, 0.56, 1.25, 0],
  ["Fa", 40, "late", 97, 0.09, 1.4, 2.54],
  ["Dm", 36, "step", 93, 0.51, 1.06, 0],
  ["Db", 32, "open", 90, 0.14, 1.31, 2.77],
  ["Eb", 34, "push", 86, 0.59, 1.15, 0],
  ["F9", 36, "late", 91, 0.11, 1.39, 0],
  ["D7", 33, "soft", 84, 0.53, 1.21, 2.55],

  ["Gm", 38, "open", 86, 0.08, 1.36, 0],
  ["C13", 40, "step", 76, 0.51, 1.15, 0],
  ["F9", 36, "soft", 55, 0.12, 1.42, 2.76],
  ["F6", 0, "rest", 0, 1.35, 1.58, 0],
];

// A handful of upper-string replies. One-based bars; the top line is
// through-composed against the grips above rather than a loop or scale.
const replies: [bar: number, offset: number, pitch: number, beats: number][] = [
  [1, 2.11, 60, 0.44],
  [1, 2.66, 62, 0.49],
  [1, 3.54, 57, 0.36],
  [4, 2.05, 65, 0.56],
  [4, 2.79, 62, 0.49],
  [8, 2.32, 65, 0.38],
  [8, 2.82, 64, 0.26],
  [8, 3.48, 60, 0.47],
  [12, 2.26, 63, 0.49],
  [12, 3.16, 60, 0.56],
  [15, 2.08, 60, 0.35],
  [15, 2.56, 62, 0.55],
  [15, 3.22, 64, 0.44],
  [19, 2.32, 62, 0.44],
  [19, 3.04, 57, 0.63],
  [22, 2.21, 57, 0.45],
  [22, 2.73, 60, 0.47],
  [23, 2.33, 62, 0.54],
  [27, 2.01, 67, 0.32],
  [27, 2.6, 65, 0.52],
  [28, 2.46, 64, 0.52],
  [28, 3.05, 62, 0.51],
  [30, 2.12, 60, 0.44],
  [30, 2.65, 62, 0.43],
  [30, 3.23, 57, 0.64],
  [34, 2.51, 62, 0.51],
  [35, 2.15, 64, 0.4],
  [35, 2.78, 60, 0.72],
  [39, 2.06, 62, 0.28],
  [39, 2.55, 65, 0.54],
  [40, 2.53, 63, 0.68],
  [44, 2.28, 60, 0.36],
  [44, 2.79, 57, 0.51],
  [46, 2.13, 65, 0.42],
  [46, 2.73, 63, 0.36],
  [47, 2.32, 60, 0.62],
  [50, 2.06, 64, 0.43],
  [50, 2.61, 62, 0.38],
  [50, 3.25, 57, 0.62],
];

const guitar: Part = {
  gain: 0.077,
  hp: 144,
  lp: 3120,
  pan: 0,
  attack: 0.013,
  release: 0.24,
  stereo: [1.32, 184, 0.055],
  notes: [],
};
const answer: Part = {
  ...guitar,
  gain: 0.037,
  hp: 188,
  lp: 2760,
  stereo: [1, 212, -0.13],
  notes: [],
};
const bass: Part = {
  gain: 0.127,
  hp: 38,
  lp: 1710,
  pan: 0,
  attack: 0.006,
  release: 0.16,
  notes: [],
};
const kick: Part = {
  gain: 1.29,
  hp: 39,
  lp: 1980,
  pan: 0,
  attack: 0.002,
  release: 0.09,
  notes: [],
};
const brush: Part = {
  gain: 2.23,
  hp: 249,
  lp: 5340,
  pan: -0.22,
  attack: 0.002,
  release: 0.09,
  notes: [],
};
const rim: Part = {
  gain: 1.26,
  hp: 290,
  lp: 4210,
  pan: 0.15,
  attack: 0.0015,
  release: 0.057,
  notes: [],
};
const shaker: Part = {
  gain: 0.298,
  hp: 1100,
  lp: 5550,
  pan: 0.35,
  attack: 0.008,
  release: 0.068,
  notes: [],
};
const strings = [
  [50, "D3"],
  [52, "E3"],
  [55, "G3"],
  [59, "B3"],
  [61, "Cs4"],
  [64, "E4"],
  [67, "G4"],
] as const;
// Use sounding pitches here: e.g. the recorded A2 pluck sounds at A1.
// Fine tuning and level trims belong to this arrangement only.
const plucks = [
  [31.13, "G2", 1.3],
  [32.96, "A2", 1.13],
  [33.97, "Bb2", 0.91],
  [35.92, "C3", 0.51],
  [37.83, "D2", 0.92],
  [39.91, "E3", 1.2],
] as const;

function pick(pitch: number, take: number, at: number, length: number, weight: number): Note {
  const [base, name] = strings.reduce((a, b) =>
    Math.abs(pitch - a[0]) <= Math.abs(pitch - b[0]) ? a : b,
  );
  return [at, "guitar_" + name + "_" + (1 + (take % 3)), length * beat, weight, pitch - base];
}

function pluck(pitch: number, take: number, at: number, length: number, weight: number): Note {
  const [base, name, trim] = plucks.reduce((a, b) =>
    Math.abs(pitch - a[0]) <= Math.abs(pitch - b[0]) ? a : b,
  );
  return [at, "bass_" + (1 + (take % 2)) + "_" + name, length * beat, weight * trim, pitch - base];
}

for (const [i, [name, pickup, pattern, weight, entry, hold, pinch]] of bars.entries()) {
  const [root, ...notes] = grips[name];
  const [second, extra, up, back] = pockets[pattern];
  const at = i * 4 * beat;
  const drag = [0.009, 0.004, 0.012, 0.002][i % 4]!;
  // Let the thumb lead; the high voice lands last and lighter.
  for (const [j, midi] of notes.entries()) {
    const roll = [0, 0.019, 0.033, 0.054][j]!;
    guitar.notes.push(
      pick(
        midi,
        i + j + Math.floor(i / 16),
        at + entry * beat + roll,
        hold,
        [0.78, 0.91, 0.79, 0.64][j]!,
      ),
    );
  }
  if (pinch) {
    guitar.notes.push(pick(notes[1]!, i + 2, at + pinch * beat, 0.42, 0.52));
    guitar.notes.push(pick(notes[2]!, i + 3, at + pinch * beat + 0.013, 0.39, 0.44));
  }
  bass.notes.push(pluck(root, i, at + 0.028 + drag, 1.53, 0.97));
  if (pickup) bass.notes.push(pluck(pickup, i + 1, at + second * beat + 0.023, 0.71, 0.68));

  const level = weight / 100;
  if (!level) continue;
  kick.notes.push([at + 0.019, "kick_" + (i % 2 ? 2 : 3), 0.316, level]);
  if (pickup) kick.notes.push([at + second * beat + 0.014, "kick_1", 0.255, level * 0.79]);
  if (extra) kick.notes.push([at + extra * beat + 0.012, "kick_2", 0.144, level * 0.42]);
  brush.notes.push([at + beat + 0.038 + drag, "brush_" + (i % 2 ? 2 : 1), 0.26, level * 0.94]);
  if (back) {
    brush.notes.push([at + 3 * beat + 0.051 + drag, "brush_3", 0.25, level * 0.79]);
    rim.notes.push([at + 3 * beat + 0.039 + drag, "rim_" + (1 + (i % 3)), 0.15, level * back]);
  }
  if (pattern === "push" || pattern === "late")
    rim.notes.push([at + 1.79 * beat + drag, "rim_" + (1 + ((i + 1) % 3)), 0.105, level * 0.23]);
  // The strongest transient is ~85 ms into each recording. Put the
  // *sound*, not the start of the file, just behind the eighth note.
  for (const [p, strength] of [0.61, up, 0.72, back].entries()) {
    if (!strength) continue;
    const slot = (i + p) % 3;
    shaker.notes.push([
      at + (p + 0.55) * beat - 0.073 + drag,
      "shaker_D_" + (1 + slot),
      0.217,
      level * strength,
    ]);
    if ((p === 1 || p === 3) && pattern !== "soft")
      shaker.notes.push([
        at + p * beat - 0.088 + drag,
        "shaker_U_" + (1 + slot),
        0.223,
        level * 0.42,
      ]);
  }
}
for (const [i, [bar, pos, note, len]] of replies.entries()) {
  answer.notes.push(pick(note, i, ((bar - 1) * 4 + pos) * beat, len, [0.68, 0.76, 0.64][i % 3]!));
}
for (const part of [shaker, rim]) part.notes.sort(([a], [b]) => a - b);

export const noonLane: Score = {
  bpm,
  master: 2.2,
  seconds: 142,
  fadeOut: 4.85,
  parts: [guitar, answer, bass, kick, brush, rim, shaker],
};
