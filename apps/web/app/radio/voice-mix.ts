import type { Piece } from "./music.ts";
import { sampleRate } from "./spec.ts";

export function tracks(seconds: number, key: number, bpm: number): Piece {
  const size = seconds * sampleRate;
  return { left: new Float32Array(size), right: new Float32Array(size), key, bpm };
}

export function finish(piece: Piece, level: number, softenPeaks = false): Piece {
  const n = piece.left.length;
  let energy = 0;
  let peak = 0;
  for (const channel of [piece.left, piece.right]) {
    let dc = 0;
    for (let i = 0; i < n; i++) {
      dc += (channel[i]! - dc) * 0.0035;
      const edge = Math.min(1, i / (0.18 * sampleRate), (n - 1 - i) / (0.78 * sampleRate));
      const sample = Math.tanh((channel[i]! - dc) * 1.15) * edge;
      channel[i] = sample;
      peak = Math.max(peak, Math.abs(sample));
      energy += sample * sample;
    }
  }
  const gain = Math.min(level / Math.sqrt(energy / (2 * n)), (softenPeaks ? 1.18 : 0.72) / peak);
  if (!Number.isFinite(gain)) return piece;
  for (const channel of [piece.left, piece.right])
    for (let i = 0; i < n; i++) {
      const sample = channel[i]! * gain;
      const abs = Math.abs(sample);
      // The occasional close-miked acoustic peak should not dictate the
      // level of the whole arrangement. Leave quieter notes untouched.
      channel[i] =
        softenPeaks && abs > 0.53
          ? Math.sign(sample) * (0.53 + 0.19 * Math.tanh((abs - 0.53) / 0.19))
          : sample;
    }
  return piece;
}
