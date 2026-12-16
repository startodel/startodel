import { createHash } from "node:crypto";
import { describe, expect, test } from "vite-plus/test";
import { arrangement, render } from "../app/radio/music.ts";
import { planSoftHouse } from "../app/radio/soft-house.ts";
import { choosePreset, presets, sampleRate } from "../app/radio/spec.ts";

describe("learning radio synthesis", () => {
  test("quiet jazz varies its opening eight bars without repeating the previous theme", () => {
    for (const seconds of [60, 120, 180] as const) {
      const themes = new Set<string>();
      let previous: string | undefined;
      for (let seed = 300; seed < 324; seed++) {
        const { bpm, form } = arrangement({ seconds, preset: "cafe", seed, key: 7 });
        expect(bpm).toBeGreaterThanOrEqual(84);
        expect(bpm).toBeLessThanOrEqual(92);
        const theme = JSON.stringify(form.slice(0, 8));
        expect(theme).not.toBe(previous);
        previous = theme;
        themes.add(theme);
        if (seed % 6 === 5) {
          expect(themes.size).toBe(6);
          themes.clear();
        }
        expect(form.slice(-3).map(([root]) => root)).toEqual([2, 7, 0]);
      }
    }
  });

  test("the other four arrangements keep their pre-jazz bar counts and harmony", () => {
    for (const [preset, bars, roots] of [
      ["pocket", 46, [0, 9, 5, 5, 0, 4, 2, 7]],
      ["daylight", 52, [0, 0, 2, 7, 4, 9, 2, 7]],
      ["ambient", 34, [0, 0, 5, 5, 9, 9, 5, 5]],
      ["downtempo", 44, [0, 9, 9, 2, 5, 5, 7, 7]],
    ] as const) {
      const { form } = arrangement({ seconds: 120, preset, seed: 309 });
      expect(form.length - 1).toBe(bars);
      expect(form.slice(0, 8).map(([root]) => root)).toEqual(roots);
    }
  });

  test("renders bounded stereo PCM at 60, 120 and 180 seconds", () => {
    const hashes = new Set();
    for (const [i, seconds] of ([60, 120, 180, 60, 60, 120] as const).entries()) {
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

  test("Soft House has four distinct programs and no consecutive reuse in one key", () => {
    expect(presets).toEqual(["cafe", "pocket", "daylight", "ambient", "downtempo", "house"]);
    for (const seconds of [60, 120, 180] as const) {
      const phrase = (seed: number) => planSoftHouse({ seed, key: 2, seconds });
      const cycle = Array.from({ length: 12 }, (_, i) => phrase(624 + i));
      expect(new Set(cycle.map((p) => p.program)).size).toBe(4);
      expect(new Set(cycle.map((p) => p.form.slice(0, 8).join(","))).size).toBe(4);
      for (const [i, plan] of cycle.entries()) {
        expect(plan.key).toBe(2);
        expect(plan.bpm).toBeGreaterThanOrEqual(106);
        expect(plan.bpm).toBeLessThanOrEqual(112);
        expect(plan.form.slice(-3)).toEqual([4, 5, 8]);
        expect(plan.form).not.toEqual(cycle[i - 1]?.form);
        const quarter = 60 / plan.bpm;
        const kicks = plan.events.filter((event) => event.voice === "kick");
        expect(kicks).toHaveLength(plan.form.length * 4 - 3);
        expect(kicks[1]!.at - kicks[0]!.at).toBeCloseTo(quarter, 2);
        expect(plan.events.every((event) => event.at < seconds)).toBe(true);
      }
    }
    expect(choosePreset(["house"], 307, "house")).toBe("house");
    expect(choosePreset(["house", "pocket"], 307, "pocket")).toBe("house");
    expect(choosePreset(["house", "pocket"], 308, "house")).toBe("pocket");
  });

  test("Soft House renders the same seeded waveform with the same shared key", () => {
    const hash = () =>
      createHash("sha256")
        .update(
          new Uint8Array(render({ preset: "house", seconds: 60, key: 7, seed: 627 }).left.buffer),
        )
        .digest("hex");
    expect(hash()).toBe(hash());
  }, 15_000);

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
