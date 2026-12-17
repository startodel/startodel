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

// Keep the attack and short comping intact, then damp long held chords.
// This does not touch the recorded piano sample, replies, bass or drums.
export function dampPianoChord(heldSeconds: number): number {
  const knee = 0.55;
  return heldSeconds <= knee ? heldSeconds : knee + (heldSeconds - knee) * 0.42;
}
