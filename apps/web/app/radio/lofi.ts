import { pianoSample, softPianoSampleIds } from "./piano-samples";
import type { Note, Part, Score } from "./score-model";

// "After the rain" (После дождя), an original, fixed 48-bar lo-fi chart.
// The upper voice moves inside the chords. Only the small written answers
// below leave the chord rhythm. No random layer selection or live synthesis.
const chords = {
  A9: [56, 59, 61, 64], // A major 9, root in the bass
  A6: [57, 59, 61, 66],
  Eg: [56, 59, 64, 66], // E/G#
  E6: [56, 61, 64, 68],
  F9: [57, 61, 64, 68], // F# minor 9
  F7: [57, 59, 61, 64],
  D9: [57, 61, 64, 66], // D major 9
  D6: [57, 59, 64, 66],
  Dm: [57, 59, 62, 65], // iv6 borrowed from A minor
  Ac: [57, 59, 61, 64], // A/C#
  C7: [56, 59, 63, 68], // C# minor 9, no third
  B9: [57, 61, 62, 66], // B minor 9
  Bs: [57, 62, 64, 66],
  Es: [57, 59, 62, 66], // E9sus4
  E7: [56, 61, 62, 66], // E13
};
type Bar = [
  chord: keyof typeof chords,
  root: number,
  pickup: number,
  laybackMs: number,
  holdMs: number,
  keyWeight: number,
  pocket: number,
];

// Downbeat and late pickup, chord placement and voicing, drum punctuation.
// Bass and piano have deliberate gaps so the beat doesn't fight long tails.
const bars: Bar[] = [
  ["A9", 33, 40, 104, 1930, 98, 0],
  ["Eg", 32, 35, 430, 1510, 88, 1],
  ["F9", 42, 37, 65, 1920, 91, 2],
  ["E6", 40, 37, 263, 1720, 77, 0],
  ["D9", 38, 33, 118, 2010, 95, 1],
  ["Ac", 37, 40, 416, 1740, 87, 3],
  ["B9", 35, 42, 97, 1940, 91, 0],
  ["E7", 40, 32, 235, 1630, 79, 4],

  ["A9", 33, 40, 62, 2120, 97, 2],
  ["Eg", 32, 35, 403, 1430, 90, 0],
  ["F7", 42, 37, 129, 1770, 94, 5],
  ["E6", 40, 37, 271, 1890, 80, 2],
  ["D9", 38, 33, 76, 2100, 96, 0],
  ["D6", 38, 35, 430, 1540, 91, 1],
  ["Ac", 37, 35, 141, 2030, 89, 3],
  ["Es", 40, 32, 184, 1520, 79, 4],

  ["F9", 42, 37, 102, 2050, 94, 0],
  ["C7", 37, 32, 429, 1500, 84, 5],
  ["D9", 38, 33, 84, 1800, 90, 2],
  ["A6", 33, 37, 249, 1920, 88, 1],
  ["B9", 35, 42, 146, 2000, 94, 5],
  ["Ac", 37, 40, 449, 1770, 85, 0],
  ["D6", 38, 33, 89, 2220, 87, 6],
  ["Es", 40, 35, 284, 1720, 78, 7],

  ["A9", 33, 40, 107, 2040, 96, 2],
  ["Eg", 32, 35, 417, 1580, 91, 0],
  ["F9", 42, 37, 68, 1990, 91, 5],
  ["E6", 40, 35, 251, 1750, 84, 3],
  ["D9", 38, 33, 100, 2050, 94, 0],
  ["Ac", 37, 40, 406, 1550, 89, 2],
  ["Bs", 35, 38, 107, 1920, 88, 1],
  ["E7", 40, 32, 226, 1640, 80, 4],

  ["D9", 38, 33, 81, 2140, 95, 1],
  ["D6", 38, 40, 428, 1460, 87, 5],
  ["C7", 37, 32, 156, 1930, 82, 2],
  ["F7", 42, 37, 239, 1860, 89, 3],
  ["B9", 35, 42, 125, 2120, 91, 0],
  ["Dm", 38, 33, 415, 1550, 81, 1],
  ["Ac", 37, 35, 73, 1930, 91, 6],
  ["E7", 40, 32, 227, 1720, 83, 4],

  ["A9", 33, 40, 94, 2170, 94, 0],
  ["Eg", 32, 35, 414, 1510, 82, 1],
  ["F9", 42, 37, 102, 1990, 88, 2],
  ["D9", 38, 33, 245, 1860, 81, 3],
  ["B9", 35, 42, 145, 1840, 87, 0],
  ["Es", 40, 35, 410, 1660, 75, 6],
  ["A9", 33, 40, 78, 2160, 86, 1],
  ["A6", 33, 33, 1045, 2600, 74, 7],
];

// Single late answers attached to a specific harmony, never a free lead.
const answers: [bar: number, timeMs: number, midi: number, durationMs: number, weight: number][] = [
  [2, 2012, 64, 325, 87],
  [2, 2519, 61, 321, 69],
  [7, 2032, 66, 407, 79],
  [8, 553, 64, 460, 72],
  [13, 2256, 69, 272, 74],
  [13, 2631, 66, 286, 62],
  [18, 2024, 63, 287, 68],
  [18, 2406, 64, 392, 82],
  [23, 1828, 66, 265, 80],
  [23, 2250, 64, 361, 73],
  [24, 516, 59, 510, 62],
  [30, 2230, 64, 286, 77],
  [30, 2576, 61, 325, 70],
  [35, 2020, 64, 359, 73],
  [35, 2526, 63, 251, 63],
  [38, 1763, 62, 264, 75],
  [38, 2268, 59, 403, 67],
  [43, 2160, 68, 337, 75],
  [43, 2541, 64, 309, 62],
  [47, 2263, 64, 391, 69],
  [47, 2646, 61, 434, 62],
];

const keys: Part = {
  gain: 0.065,
  hp: 148,
  lp: 3850,
  presence: [1450, 1.35],
  pan: 0,
  attack: 0.008,
  release: 0.27,
  notch: [260, -2.1],
  stereo: [1.14, 225, 0.052],
  notes: [],
};
const answer: Part = {
  gain: 0.029,
  hp: 217,
  lp: 3530,
  presence: [1600, 1.25],
  pan: 0,
  attack: 0.011,
  release: 0.22,
  notch: [278, -1.7],
  stereo: [1.02, 270, -0.16],
  notes: [],
};
const bass: Part = {
  gain: 0.126,
  hp: 41,
  lp: 1920,
  pan: 0,
  attack: 0.005,
  release: 0.131,
  notes: [],
};
const kick: Part = {
  gain: 1.296,
  hp: 42,
  lp: 1880,
  pan: 0,
  attack: 0.002,
  release: 0.084,
  notes: [],
};
const brush: Part = {
  gain: 2.66,
  hp: 274,
  lp: 5580,
  pan: -0.348,
  attack: 0.0018,
  release: 0.077,
  notes: [],
};
const hat: Part = {
  gain: 0.143,
  hp: 583,
  lp: 4940,
  pan: 0.29,
  attack: 0.006,
  release: 0.088,
  notes: [],
};
const plucks = [
  [36, "C2"],
  [38, "D2"],
  [40, "E2"],
  [41, "F2"],
  [43, "G2"],
  [45, "A2"],
] as const;

// Validate the full map, including pitches not selected by this score.
export const lofiSampleIds = [
  ...softPianoSampleIds,
  ...plucks.flatMap(([, pitch]) => ["bass_1_" + pitch, "bass_2_" + pitch]),
];

function pitched(
  samples: readonly (readonly [number, string])[],
  prefix: string,
  midi: number,
  ms: number,
  duration: number,
  gain: number,
): Note {
  const [base, name] = samples.reduce((best, current) =>
    Math.abs(midi - current[0]) < Math.abs(midi - best[0]) ? current : best,
  );
  return [ms / 1000, prefix + name, duration / 1000, gain, midi - base];
}

const playKeys = (midi: number, ms: number, duration: number, gain: number): Note => {
  const [sample, shift] = pianoSample(1, midi);
  return [ms / 1000, sample, duration / 1000, gain, shift];
};

const pockets: [pickupMs: number, graceMs: number, drag: number, hats: number[]][] = [
  [2027, 0, 0, [92, 75, 91, 62]],
  [2033, 0, 4, [88, 68, 87, 0]],
  [2021, 1522, -3, [91, 64, 78, 70]],
  [2019, 0, 7, [85, 0, 85, 63]],
  [2030, 2776, 2, [82, 77, 89, 0]],
  [2038, 0, 1, [94, 65, 77, 62]],
  [0, 0, 5, [76, 43, 61, 0]],
  [0, 0, 0, [0, 0, 0, 0]],
];

// Bar-level drum automation: thin into the middle turnaround and bring
// the pocket back under the pickup rather than restarting all layers at once.
const intensity = [
  97, 94, 97, 93, 98, 95, 95, 90, 99, 96, 99, 94, 98, 96, 95, 89, 95, 91, 96, 92, 94, 86, 58, 0, 99,
  96, 98, 95, 100, 95, 95, 91, 94, 91, 95, 92, 94, 88, 75, 84, 94, 90, 89, 82, 86, 72, 65, 0,
];

for (const [i, [chord, root, pickup, lag, hold, weight, groove]] of bars.entries()) {
  const at = i * 3000;
  const [second, grace, drag, accents] = pockets[groove]!;
  const strength = intensity[i]! / 100;
  const notes = chords[chord];
  const roll = i % 2 ? [0, 14, 24, 39] : [0, 10, 26, 34];
  for (const [j, midi] of notes.entries()) {
    const keyWeight = [0.83, 0.91, 0.86, 0.73][j]!;
    keys.notes.push(
      playKeys(midi, at + lag + roll[j]!, hold - roll[j]!, (keyWeight * weight) / 100),
    );
  }
  const pluck = i % 2 ? "bass_2_" : "bass_1_";
  const lift = root === 42 ? 1.13 : root === 40 ? 0.84 : root < 36 ? 0.84 : 1;
  const scale = i >= 44 ? 0.86 : 1;
  bass.notes.push(
    pitched(plucks, pluck, root, at + 29 + drag, i === 47 ? 2000 : 1210, lift * scale),
  );
  if (i !== 47)
    bass.notes.push(
      pitched(
        plucks,
        i % 2 ? "bass_1_" : "bass_2_",
        pickup,
        at + (second || 2029) + 25,
        groove === 4 ? 434 : 674,
        (pickup < 36 ? 0.51 : 0.67) * scale,
      ),
    );

  if (strength) {
    kick.notes.push([(at + 24) / 1000, i % 2 ? "kick_2" : "kick_3", 0.319, strength]);
    if (second)
      kick.notes.push([(at + second) / 1000, i % 3 ? "kick_1" : "kick_2", 0.261, strength * 0.86]);
    if (grace) kick.notes.push([(at + grace) / 1000, "kick_1", 0.158, strength * 0.38]);
    brush.notes.push([
      (at + 798 + drag) / 1000,
      i % 2 ? "brush_2" : "brush_1",
      0.252,
      strength * 0.84,
    ]);
    if (groove !== 6) brush.notes.push([(at + 2305 + drag) / 1000, "brush_3", 0.284, strength]);
    if (groove === 5 || groove === 3)
      brush.notes.push([(at + 1693 + drag) / 1000, "brush_2", 0.102, strength * 0.23]);
    for (const [beat, accent] of accents.entries()) {
      if (!accent) continue;
      const delay = [531, 1285, 2029, 2783][beat]!;
      hat.notes.push([
        (at + delay + drag) / 1000,
        ["hat_1", "hat_2", "hat_3", "hat_1"][beat]!,
        0.186,
        (strength * accent) / 100,
      ]);
    }
  }
}

for (const [bar, offset, note, duration, weight] of answers)
  answer.notes.push(playKeys(note, (bar - 1) * 3000 + offset, duration, weight / 100));

kick.notes.push([71.315, "kick_1", 0.155, 0.32], [71.788, "kick_2", 0.196, 0.59]);
brush.notes.push([71.335, "brush_2", 0.171, 0.37]);
hat.notes.push(
  [70.283, "hat_3", 0.16, 0.19],
  [71.038, "hat_2", 0.18, 0.38],
  [71.788, "hat_1", 0.12, 0.52],
);
for (const part of [kick, brush, hat]) part.notes.sort(([a], [b]) => a - b);

export const lofi: Score = {
  bpm: 80,
  master: 1.97,
  seconds: 146,
  fadeOut: 4.65,
  parts: [keys, answer, bass, kick, brush, hat],
};
