// Sounding pitches, not the one-octave-lower names of the source files.
type Take = readonly [midi: number, id: string];
const samples: Record<1 | 2, readonly Take[]> = {
  1: [
    [53, "upright_1_F3"],
    [55, "upright_1_G3"],
    [57, "upright_1_A3"],
    [59, "upright_1_B3"],
    [60, "upright_1_C4"],
    [62, "upright_1_D4"],
    [64, "upright_1_E4"],
    [65, "upright_1_F4"],
    [67, "upright_1_G4"],
    [69, "upright_1_A4"],
  ],
  2: [
    [57, "upright_2_A3"],
    [67, "upright_2_G4"],
  ],
};

export const softPianoSampleIds = samples[1].map(([, id]) => id);

export function pianoSample(layer: 1 | 2, pitch: number): [sample: string, semitones: number] {
  const [base, id] = samples[layer].reduce((best, current) =>
    Math.abs(current[0] - pitch) < Math.abs(best[0] - pitch) ? current : best,
  );
  if (Math.abs(base - pitch) > 1) throw new RangeError("Missing soft piano sample");
  return [id, pitch - base];
}
