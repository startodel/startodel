export type Instrument = "piano" | "bass" | "brush";
export type Articulation = "sustain" | "pluck" | "sweep" | "tap" | "rim" | "hat";
type Row = {
  id: string;
  instrument: Instrument;
  articulation: Articulation;
  midi: number | null;
  velocity: number;
  rr: number;
  offset: number;
  length: number;
};
export type JazzBank = { sampleRate: number; pcm: Int16Array; samples: readonly Row[] };

function validArticulation(instrument: Instrument, articulation: unknown): boolean {
  switch (instrument) {
    case "piano":
      return articulation === "sustain";
    case "bass":
      return articulation === "pluck";
    case "brush":
      return (
        articulation === "sweep" ||
        articulation === "tap" ||
        articulation === "rim" ||
        articulation === "hat"
      );
    default:
      return false;
  }
}

export function decodeJazzBank(
  buffer: ArrayBuffer,
  manifest: {
    version: number;
    sampleRate: number;
    samples: readonly unknown[];
  },
): JazzBank {
  if (
    manifest.version !== 1 ||
    manifest.sampleRate !== 16000 ||
    !buffer.byteLength ||
    buffer.byteLength % 2 ||
    buffer.byteLength > 900 * 1024
  )
    throw new RangeError("Invalid jazz sample bank");
  const frames = buffer.byteLength / 2;
  const samples = manifest.samples as readonly Row[];
  let cursor = 0;
  for (const s of samples) {
    if (
      s.offset !== cursor ||
      !Number.isInteger(s.length) ||
      s.length <= 1 ||
      s.offset + s.length > frames ||
      !Number.isInteger(s.velocity) ||
      s.velocity < 1 ||
      s.velocity > 127 ||
      (s.instrument === "brush" ? s.midi !== null : !Number.isInteger(s.midi)) ||
      !validArticulation(s.instrument, s.articulation)
    )
      throw new RangeError("Invalid jazz sample");
    cursor += s.length;
  }
  if (
    cursor !== frames ||
    !["piano", "bass", "brush"].every((name) => samples.some((s) => s.instrument === name))
  )
    throw new RangeError("Incomplete jazz sample bank");
  // Browser and Node use the same explicit little-endian decoder.
  const input = new DataView(buffer);
  const pcm = new Int16Array(frames);
  for (let i = 0; i < frames; i++) pcm[i] = input.getInt16(i * 2, true);
  return { sampleRate: manifest.sampleRate, pcm, samples };
}

// A linear step needs two frames from the same clip, never the first frame
// of the next recording. The renderer's conservative count is unchanged.
export function interpolateJazzFrame(
  pcm: Int16Array,
  sample: Pick<Row, "offset" | "length">,
  frame: number,
): number {
  if (!(frame >= 0 && frame < sample.length - 1)) return 0;
  const k = frame | 0;
  const a = pcm[sample.offset + k]!;
  const b = pcm[sample.offset + k + 1]!;
  return a + (b - a) * (frame - k);
}

export function selectSample(
  bank: JazzBank,
  instrument: Instrument,
  articulation: Articulation,
  note: number,
  velocity: number,
  take: number,
) {
  let index = 0;
  const best = [];
  let distance = Infinity;
  for (const sample of bank.samples) {
    if (sample.instrument !== instrument) continue;
    const cost =
      Math.abs((sample.midi ?? note) - note) * 6 +
      Math.abs(sample.velocity - velocity) * 0.2 +
      (sample.articulation === articulation ? 0 : 50);
    if (cost > distance) continue;
    if (cost < distance) {
      best.length = 0;
      distance = cost;
      index = 0;
    }
    best[index++] = sample;
  }
  return best[take % best.length]!;
}
