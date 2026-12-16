import { createHash } from "node:crypto";
import { describe, expect, test } from "vite-plus/test";
import { render } from "../app/radio/music.ts";
import { choosePreset, presets, sampleRate } from "../app/radio/spec.ts";

describe("learning radio synthesis", () => {
  test("renders bounded stereo PCM at 60, 120 and 180 seconds", () => {
    const hashes = new Set();
    for (const [i, seconds] of ([60, 120, 180, 60, 60] as const).entries()) {
      const audio = render({ seconds, preset: presets[i]!, seed: 307 + i, key: 7 });
      expect(audio.key).toBe(7);
      expect(audio.left.length).toBe(seconds * sampleRate);
      expect(audio.right.length).toBe(audio.left.length);
      expect(audio.left.at(-1)).toBeCloseTo(0);
      expect(audio.right.at(-1)).toBeCloseTo(0);
      let energy = 0;
      let stereo = 0;
      let peak = 0;
      for (let frame = 0; frame < audio.left.length; frame++) {
        const l = audio.left[frame]!;
        const r = audio.right[frame]!;
        energy += l * l + r * r;
        stereo += (l - r) ** 2;
        peak = Math.max(peak, Math.abs(l), Math.abs(r));
      }
      expect(peak).toBeLessThan(0.75);
      expect(peak).toBeGreaterThan(0.1);
      expect(Math.sqrt(energy / (2 * audio.left.length))).toBeGreaterThan(0.045);
      expect(stereo / energy).toBeGreaterThan(0.0001);
      hashes.add(createHash("sha256").update(new Uint8Array(audio.left.buffer)).digest("hex"));
    }
    expect(hashes.size).toBe(presets.length);
  }, 20_000);

  test("shuffles only the learner’s selection, with no adjacent repeat", () => {
    const chosen = ["ambient", "pocket", "cafe"] as const;
    const queue = () => {
      const songs = [choosePreset(chosen, 307)];
      for (let seed = 308; seed < 340; seed++) {
        const last = songs.at(-1);
        const item = choosePreset(chosen, seed, last);
        expect(chosen).toContain(item);
        expect(item).not.toBe(last);
        songs.push(item);
      }
      return songs;
    };
    expect(queue()).toEqual(queue());
    expect(new Set(queue()).size).toBe(chosen.length);
    expect(choosePreset(["downtempo"], 307, "downtempo")).toBe("downtempo");
  });

  test("reproduces a seed and refuses unbounded settings", () => {
    const options = { seconds: 60, preset: "pocket", seed: 307 } as const;
    const hash = () =>
      createHash("sha256")
        .update(new Uint8Array(render(options).left.buffer))
        .digest("hex");
    expect(hash()).toBe(hash());
    expect(() => render({ ...options, seed: -1 })).toThrow(RangeError);
    expect(() => render({ ...options, key: 12 })).toThrow(RangeError);
    expect(() => render({ ...options, seconds: 240 as 180 })).toThrow(RangeError);
  }, 15_000);
});
