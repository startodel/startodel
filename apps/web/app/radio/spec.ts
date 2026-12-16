export const presets = ["cafe", "pocket", "daylight", "ambient", "downtempo", "house"] as const;
export type Preset = (typeof presets)[number];
export type Request = { seed: number; preset: Preset; seconds: 60 | 120 | 180; key?: number };
export const sampleRate = 24000;

// Stable for a given seed and subset, independent of the order boxes were checked.
export function choosePreset(selected: readonly Preset[], seed: number, previous?: Preset): Preset {
  const valid = presets.filter((item) => selected.includes(item));
  const alternatives = valid.filter((item) => item !== previous);
  const pool = alternatives.length ? alternatives : valid;
  const mixed = Math.imul((seed ^ (seed >>> 16)) >>> 0, 0x7feb352d) >>> 0;
  return pool[mixed % pool.length] ?? "pocket";
}
