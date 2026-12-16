// Eight-bar charts, in degrees of the current key. Keep each genre's colour;
// the chart changes, not the tuning or the level of the instruments.
export const chords = [
  [0, 4, 7, 9, 14], // I6/9
  [2, 3, 7, 10, 14], // iim9
  [4, 3, 7, 10, 14], // iiim9
  [5, 4, 7, 11, 14], // IVmaj9
  [7, 4, 7, 10, 14], // V9
  [9, 3, 7, 10, 14], // vim9
  [9, 4, 7, 10, 14], // VI9
  [5, 3, 7, 9, 12], // iv6
  [7, 5, 7, 10, 14], // Vsus9
] as const;
export const themes = {
  cafe: [
    [0, 2, 5, 6, 1, 4, 0, 4],
    [0, 3, 2, 5, 1, 4, 0, 6],
    [5, 1, 4, 0, 3, 7, 0, 4],
    [3, 2, 5, 0, 1, 8, 4, 0],
    [1, 4, 0, 0, 2, 5, 1, 6],
    [0, 6, 1, 4, 3, 7, 0, 4],
  ],
  pocket: [
    [0, 5, 3, 3, 0, 2, 1, 8],
    [3, 2, 5, 5, 1, 8, 0, 0],
    [5, 5, 1, 3, 5, 2, 3, 8],
    [0, 2, 3, 3, 5, 2, 1, 4],
    [1, 1, 3, 0, 2, 5, 8, 4],
    [3, 3, 0, 2, 5, 1, 4, 0],
    [5, 2, 3, 7, 0, 0, 1, 8],
    [0, 0, 8, 5, 3, 2, 5, 3],
  ],
  daylight: [
    [0, 0, 1, 4, 2, 5, 1, 4],
    [3, 0, 5, 8, 3, 2, 1, 4],
    [5, 3, 0, 4, 5, 2, 3, 0],
    [0, 2, 3, 7, 0, 5, 1, 4],
    [1, 4, 0, 3, 2, 5, 8, 4],
    [3, 3, 2, 5, 1, 4, 0, 0],
  ],
  // Slow two-bar changes leave space for the exposed pad and felt notes.
  ambient: [
    [0, 0, 3, 3, 5, 5, 3, 3],
    [3, 3, 0, 0, 1, 1, 8, 8],
    [5, 5, 2, 2, 3, 3, 0, 0],
    [1, 1, 3, 3, 0, 0, 5, 5],
    [0, 0, 5, 5, 1, 1, 3, 3],
    [3, 3, 5, 5, 8, 8, 0, 0],
  ],
  downtempo: [
    [0, 5, 5, 1, 3, 3, 8, 4],
    [5, 3, 0, 0, 5, 1, 3, 8],
    [1, 1, 8, 4, 5, 5, 3, 3],
    [0, 0, 2, 5, 3, 1, 8, 8],
    [3, 5, 2, 2, 1, 4, 0, 0],
    [5, 5, 3, 8, 0, 2, 1, 4],
  ],
} as const;

// 0: home theme, 1: answering phrase, 2: lower-energy bridge. Retain the
// motif on its return rather than choosing an unrelated chord on each bar.
const structures = [
  [0, 1, 2, 0, 2, 1],
  [0, 2, 1, 0, 1, 2],
  [0, 1, 0, 2, 1, 2],
] as const;

export function rng(seed: number) {
  let x = seed >>> 0;
  return () => {
    x = (x + 0x6d2b79f5) >>> 0;
    let u = Math.imul(x ^ (x >>> 15), 1 | x);
    u ^= u + Math.imul(u ^ (u >>> 7), 61 | u);
    return ((u ^ (u >>> 14)) >>> 0) / 4294967296;
  };
}

// Radio dispatches consecutive seeds. Rotate each even-sized set by an even
// offset, so the odd last slot and the next even first slot cannot coincide.
function rotate(seed: number, size: number, salt: number) {
  const block = Math.floor(seed / size);
  const roll = rng(block ^ salt)();
  return (seed + 2 * Math.floor((roll * size) / 2)) % size;
}

export function chart(preset: keyof typeof themes, seed: number, form: number, reply: number) {
  const bank = themes[preset];
  const count = bank.length;
  const opening = rotate(seed, count, 0);
  const offset = 1 + Math.floor(reply * (count - 1));
  const parts = [opening, (opening + offset) % count, (opening + (offset === 1 ? 2 : 1)) % count];
  const structure = structures[Math.floor(form * structures.length)]!;
  const feel = rotate(seed, 4, 7);
  return (bar: number) => {
    const section = Math.floor(bar / 8);
    const role = structure[section % structure.length]!;
    const phrase = bank[parts[role]!]!;
    return {
      chord: chords[phrase[bar % 8]!]!,
      bridge: role === 2,
      // A short answer in the second four bars, then return to the groove.
      groove: (feel + role + (bar % 8 >= 4 ? 1 : 0)) % 4,
    };
  };
}

// A two-bar kick pattern and the answering bass entry. Different placement,
// same hit counts, with the original backbeat and restrained levels.
export const beats = {
  cafe: [
    {
      kick: [
        [0, 2.5],
        [0, 1.5, 3.5],
      ],
      bass: 2,
    },
    {
      kick: [
        [0, 2],
        [0, 1.5, 3],
      ],
      bass: 2.5,
    },
    {
      kick: [
        [0, 2.75],
        [0, 1, 2.5],
      ],
      bass: 1.75,
    },
    {
      kick: [
        [0, 1.5],
        [0, 2, 3.5],
      ],
      bass: 2.25,
    },
  ],
  pocket: [
    {
      kick: [
        [0, 0.75, 2.5],
        [0, 1.75, 2.75],
      ],
      bass: 2.75,
    },
    {
      kick: [
        [0, 1.5, 2.25],
        [0, 0.75, 3.5],
      ],
      bass: 2.25,
    },
    {
      kick: [
        [0, 1.75, 3.5],
        [0, 1.5, 2.5],
      ],
      bass: 2.5,
    },
    {
      kick: [
        [0, 1.25, 2.75],
        [0, 2, 3.25],
      ],
      bass: 2,
    },
  ],
  daylight: [
    {
      kick: [
        [0, 1.5, 2, 3.5],
        [0, 2, 2.5],
      ],
      bass: 2,
    },
    {
      kick: [
        [0, 1, 2.5, 3],
        [0, 1.5, 3.5],
      ],
      bass: 1.5,
    },
    {
      kick: [
        [0, 0.75, 2, 3],
        [0, 2.25, 3.5],
      ],
      bass: 2.25,
    },
    {
      kick: [
        [0, 1.5, 2.5, 3.5],
        [0, 1.75, 2.5],
      ],
      bass: 1.75,
    },
  ],
} as const;

// One soft felt note per four bars. No rhythmic grid or percussion in ambient.
export const swells = [
  { bar: 1, at: 2.75, note: 2, bass: 0 },
  { bar: 2, at: 1.5, note: 3, bass: 0.5 },
  { bar: 0, at: 2, note: 1, bass: 1 },
  { bar: 3, at: 0.75, note: 2, bass: 0.75 },
] as const;

export const pulses = [
  { arp: [0, 0.75, 1.5, 2.5, 3.25], notes: [0, 1, 2, 3, 0], kick: [0, 1, 2, 3], bass: 2.5 },
  { arp: [0, 0.5, 1.5, 2.25, 3], notes: [0, 2, 3, 1, 2], kick: [0, 1, 2.5, 3.5], bass: 2 },
  { arp: [0, 1, 1.75, 2.5, 3.5], notes: [1, 0, 2, 3, 1], kick: [0, 1.5, 2, 3], bass: 2.25 },
  {
    arp: [0, 0.75, 1.75, 2.25, 3.25],
    notes: [2, 1, 3, 0, 2],
    kick: [0, 1.25, 2, 3.25],
    bass: 1.75,
  },
] as const;
