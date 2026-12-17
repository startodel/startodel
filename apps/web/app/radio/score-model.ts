export type Note = [
  atSeconds: number,
  sample: string,
  heldSeconds: number,
  level: number,
  semitones?: number,
];

export type Part = {
  gain: number;
  hp: number;
  lp: number;
  pan: number;
  attack: number;
  release: number;
  notch?: [frequency: number, gainDb: number];
  presence?: [frequency: number, gainDb: number];
  stereo?: [sideGain: number, sideHighpass: number, leftBias: number];
  notes: Note[];
};

export type Score = {
  bpm: number;
  master: number;
  seconds: number;
  fadeOut: number;
  parts: Part[];
};
