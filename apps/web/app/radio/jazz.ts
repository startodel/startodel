import { bank } from "./bank";
import { pianoSample } from "./piano-samples";
import type { Part, Score } from "./score-model";

// Столик у окна: new 64-bar score, not a reconstruction of the Room Mix.
// Fixed written voicings, bass, brush swing and sparse answers; no random source
// selection, implicit runtime filesystem reads, or rendered loops.
const bpm = 104,
  beat = 60 / bpm,
  seconds = 150,
  OFFSET = 0.027;
const voicing: Record<string, string> = {
  F9: "A3 C4 E4 G4",
  F6: "A3 D4 E4 G4",
  F6s: "A3 C4 D4 G4",
  Fsus: "G3 C4 D4 A4",
  Gm: "Bb3 D4 F4 A4",
  Gm7: "A3 Bb3 D4 F4",
  Gm11: "Bb3 C4 F4 A4",
  C13: "Bb3 D4 E4 A4",
  C6: "A3 D4 E4 G4",
  Csus: "Bb3 D4 F4 A4",
  C7: "Bb3 C4 E4 G4",
  Dm: "F3 A3 C4 E4",
  Dm7: "A3 C4 D4 F4",
  Dm9: "A3 C4 E4 F4",
  Dm11: "A3 C4 F4 G4",
  G13: "B3 E4 F4 A4",
  G11: "A3 C4 F4 G4",
  Am: "A3 B3 C4 E4",
  Am7: "A3 C4 E4 G4",
  A7: "G3 B3 C#4 E4",
  A7sus: "G3 B3 D4 E4",
  Bb: "A3 C4 D4 F4",
  Bb6: "G3 A3 D4 F4",
  Bb9: "A3 C4 Eb4 G4",
  BbMaj: "A3 C4 D4 G4",
  Ab: "Bb3 C4 Eb4 G4",
  Ab6: "Ab3 C4 F4 G4",
  Bdim: "Ab3 B3 D4 F4",
  Eb: "Bb3 D4 F4 G4",
  Eb6: "G3 C4 D4 F4",
  Db: "Ab3 C4 Eb4 F4",
  Db6: "Bb3 C4 F4 Ab4",
  E7: "G#3 B3 D4 F#4",
  Gb: "Ab3 Bb3 Db4 F4",
};
const suites: ReadonlyArray<readonly [keyof typeof comp, string]> = [
  ["A", "F9 F6 Gm C13 Dm G13 Gm7 Csus"],
  ["A", "F6s Am7 Dm9 Dm11 Gm11 F9 BbMaj C13"],
  ["B", "Ab Ab6 Bdim Eb Db Db6 Gm C7"],
  ["A", "F9 Fsus Gm7 C13 Am7 Dm11 Gm Csus"],
  ["C", "F6 F9 Dm7 A7sus Dm9 Gm11 E7 Am"],
  ["A", "Dm11 Am7 Gm C6 F6s F9 Bb Bb6"],
  ["B", "Eb Eb6 Gm7 Csus F9 Gb Gm C13"],
  ["D", "F6s F9 Dm11 C13 Gm7 Csus F6 F6s"],
];
const bassSource = [
  "F2 C3|F2 A2|G2 D3|C2 E2|D2 A2|G2 B2|G2 Bb2|C2 G2",
  "F2 A2|A2 E3|D2 F2|D2 A2|G2 D3|F2 C3|Bb2 D3|C2 E2",
  "Ab2 Eb3|Ab2 C3|B2 D3|Eb2 Bb2|Db2 Ab2|Db2 F2|G2 D3|C2 G2",
  "F2 C3|F2 A2|G2 D3|C2 E2|A2 E3|D2 A2|G2 Bb2|C2 G2",
  "F2 A2|F2 C3|D2 F2|A2 E3|D2 A2|G2 D3|E2 B2|A2 E3",
  "D2 A2|A2 C3|G2 D3|C2 G2|F2 A2|F2 C3|Bb2 F2|Bb2 D3",
  "Eb2 Bb2|Eb2 G2|G2 D3|C2 G2|F2 A2|Gb2 Db3|G2 D3|C2 E2",
  "F2 C3|F2 A2|D2 F2|C2 G2|G2 Bb2|C2 E2|F2 C3|F2",
].flatMap((a) => a.split("|").map((z) => z.split(" ")));
const comp = {
  A: [
    [0.016, 2.96],
    [0.41, 2.64],
    [0.08, 2.91],
    [0.55, 2.77],
    [0.05, 3.04],
    [0.3, 2.62],
    [0.68, 2.88],
    [0.06, 3.13],
  ],
  B: [
    [0.16, 2.75],
    [0.5, 2.38],
    [0.13, 2.7],
    [0.51, 2.52],
    [0.08, 2.94],
    [0.59, 2.53],
    [0.3, 2.77],
    [0.44, 2.85],
  ],
  C: [
    [0.69, 2.52],
    [0.072, 2.69],
    [0.36, 2.95],
    [0.1, 2.75],
    [0.41, 2.96],
    [0.08, 2.57],
    [0.28, 2.74],
    [0.52, 3.02],
  ],
  D: [
    [0.046, 3.15],
    [0.39, 2.9],
    [0.55, 3.1],
    [0.12, 3.23],
    [0.08, 2.84],
    [0.42, 3.02],
    [0.64, 3.05],
    [0.02, 3.66],
  ],
} as const;
const answers: Partial<Record<number, readonly [number, string, number, string]>> = {
  7: [2.98, "A4", 3.56, "G4"],
  19: [2.77, "G4", 3.52, "F4"],
  30: [2.96, "Bb4", 3.55, "A4"],
  43: [2.6, "E4", 3.55, "D4"],
  54: [2.9, "A4", 3.58, "F4"],
};
const natural: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const accidental: Record<string, number> = { "": 0, "#": 1, b: -1 };
function midi(note: string | number): number {
  if (typeof note === "number") return note;
  const match = /^([A-G])([b#]?)(-?[0-9])$/.exec(note);
  if (!match) throw new RangeError("Invalid jazz pitch");
  const [, letter, sign, octave] = match;
  return 12 * (1 + Number(octave)) + natural[letter!]! + accidental[sign!]!;
}

const sampleIds = Object.keys(bank);
function nearest(prefix: string, pitch: number): [sample: string, semitones: number] {
  const candidates = sampleIds
    .filter((id) => id.startsWith(prefix))
    .map((id) => [id, midi(id.slice(prefix.length))] as const)
    .sort((a, b) => Math.abs(a[1] - pitch) - Math.abs(b[1] - pitch) || a[1] - b[1]);
  const match = candidates[0];
  if (!match || Math.abs(pitch - match[1]) > 2) throw new RangeError("Missing jazz sample");
  return [match[0], pitch - match[1]];
}

const round = (value: number) => Number(value.toFixed(7));
const pan: NonNullable<Part["stereo"]> = [0.86, 310, 0.2];
const notch: NonNullable<Part["notch"]> = [257, -3.85];
const rnotch: NonNullable<Part["notch"]> = [257, -2.7];

type RecordedPart = "low" | "med" | "reply" | "bass1" | "bass2" | "brush" | "hat" | "ride" | "kick";
type Role = "keys" | "reply" | "bass" | "brush" | "hat" | "ride" | "kick";
const parts: Record<RecordedPart, Part> = {
  low: {
    gain: 0.335,
    hp: 154,
    lp: 6100,
    presence: [1500, 1.15],
    pan: 0,
    attack: 0.006,
    release: 0.16,
    notch,
    stereo: pan,
    notes: [],
  },
  med: {
    gain: 0.335,
    hp: 154,
    lp: 6100,
    presence: [1500, 1.15],
    pan: 0,
    attack: 0.005,
    release: 0.145,
    notch,
    stereo: pan,
    notes: [],
  },
  reply: {
    gain: 0.128 * 10 ** (-5.5 / 20),
    hp: 215,
    lp: 4750,
    presence: [1550, 1],
    pan: 0,
    attack: 0.009,
    release: 0.13,
    notch: rnotch,
    stereo: pan,
    notes: [],
  },
  bass1: { gain: 0.27, hp: 45, lp: 2720, pan: 0, attack: 0.006, release: 0.12, notes: [] },
  bass2: { gain: 0.27, hp: 45, lp: 2720, pan: 0, attack: 0.008, release: 0.15, notes: [] },
  brush: { gain: 2.4, hp: 345, lp: 4390, pan: 0.31, attack: 0.008, release: 0.1, notes: [] },
  hat: {
    gain: 1.15 * 10 ** (-8.5 / 20),
    hp: 430,
    lp: 5570,
    pan: 0.41,
    attack: 0.008,
    release: 0.06,
    notes: [],
  },
  ride: {
    gain: 2.1 * 10 ** (-10 / 20),
    hp: 480,
    lp: 5300,
    pan: 0.49,
    attack: 0.008,
    release: 0.15,
    notes: [],
  },
  kick: { gain: 1.3, hp: 47, lp: 1900, pan: 0, attack: 0.003, release: 0.06, notes: [] },
};
let bassRR = 0;
function add(who: Role, id: number, t: number, m: string | number, hold: number, v: number) {
  const ts = round((id * 4 + t) * beat + OFFSET);
  const ds = hold * beat;
  const k = midi(m);
  switch (who) {
    case "keys": {
      const high = v > 0.36;
      const [sample, pitch] = pianoSample(high ? 2 : 1, k);
      parts[high ? "med" : "low"].notes.push([
        ts,
        sample,
        round(k <= 59 ? Math.min(ds, 0.91) : ds),
        round(v * (k <= 59 ? 0.74 : 1) * (high ? 0.57 : 1)),
        pitch,
      ]);
      break;
    }
    case "reply": {
      const [sample, pitch] = pianoSample(1, k);
      parts.reply.notes.push([ts, sample, round(ds), round(v), pitch]);
      break;
    }
    case "bass": {
      const n = 1 + (++bassRR % 2);
      const [sample, pitch] = nearest("bass_" + n + "_", k);
      parts[n === 1 ? "bass1" : "bass2"].notes.push([ts, sample, round(ds), round(v), pitch]);
      break;
    }
    default:
      parts[who].notes.push([ts, who + "_" + k, round(ds), round(v)]);
  }
}
for (let id = 0; id < 64; id++) {
  const j = id % 8,
    s = Math.floor(id / 8),
    [sec, phrase] = suites[s]!;
  const sym = phrase.split(" ")[j]!;
  const [on, hold0] = comp[sec][j]!;
  let hold: number = hold0;
  const answer = answers[id];
  if (answer) hold = Math.min(hold, answer[0] - on - 0.18);
  const velocities = [0.008, -0.041, -0.028, 0.002];
  const v = 0.345 + (j === 0 ? 0.025 : 0) - (sec === "B" ? 0.029 : 0) - (id === 63 ? 0.051 : 0);
  voicing[sym]!.split(" ").forEach((m, k) =>
    add(
      "keys",
      id,
      on + [0, 0.018, 0.034, 0.064][k]!,
      m,
      hold - [0.0, 0.031, 0.034, 0.044][k]!,
      v + velocities[k]!,
    ),
  );
  if (answer) {
    const [a, x, b, y] = answer;
    add("reply", id, a, x, 0.37, 0.229);
    add("reply", id, b, y, 0.46, 0.197);
  }
  const notes = bassSource[id]!;
  const b0 = [0.018, 0.034, 0.022, 0.041][j % 4]!;
  add(
    "bass",
    id,
    b0,
    notes[0]!,
    id === 63 ? 3.5 : [1, 4, 5].includes(j) ? 1.84 : 1.55,
    0.53 - (j % 3) * 0.035,
  );
  if (notes[1])
    add(
      "bass",
      id,
      2.03 + (j === 3 ? 0.055 : 0),
      notes[1],
      j === 7 ? 0.98 : 1.41,
      0.4 + (j === 4 ? 0.045 : 0),
    );
  if (id > 1 && id < 62 && ([3, 7].includes(j) || [21, 44, 52].includes(id))) {
    const next = midi(bassSource[id + 1]![0]!),
      current = midi(notes[1]!);
    let approach = next + (current >= next ? 1 : -1);
    if (approach < 36) approach = next + 2;
    add("bass", id, 3.661, approach, 0.32, 0.294);
  }
  if (id !== 63) {
    const closed = sec === "B" || id === 0;
    if (!closed)
      for (const [i, t] of (j % 3 === 0
        ? [0, 1.02, 1.67, 2.02, 3.01, 3.67]
        : [0.02, 1.02, 1.68, 2.015, 3.01]
      ).entries())
        add("ride", id, t, 1 + ((id + i) % 3), 0.86, [0.29, 0.35, 0.21, 0.23, 0.33, 0.2][i]!);
    for (const [i, t] of [1.046, 3.029].entries())
      add("hat", id, t, 1 + ((id + i + 1) % 3), 0.32, closed ? 0.28 : 0.234);
    if (id !== 0)
      add("brush", id, j % 3 === 0 ? 2.667 : 3.039, 1 + (id % 3), 0.69, sec === "B" ? 0.28 : 0.33);
    if ([1, 5, 7].includes(j)) add("brush", id, 1.672, 1 + ((id + 1) % 3), 0.5, 0.221);
    if ([0, 2, 4, 6].includes(j) || (sec === "B" && [1, 5].includes(j)))
      add("kick", id, j === 6 ? 2.024 : 0.017, 1 + (id % 3), 0.67, sec === "B" ? 0.22 : 0.29);
  }
}
for (const part of Object.values(parts)) {
  part.notes.sort((a, b) => a[0] - b[0]);
}

export const jazz: Score = {
  bpm,
  master: 0.81 * 10 ** (7.4 / 20),
  seconds,
  fadeOut: 3.2,
  parts: Object.values(parts),
};
