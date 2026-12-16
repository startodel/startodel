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

  test("each style varies harmony, bass and rhythm in consecutive same-key pieces", () => {
    for (const [preset, count, bars] of [
      ["cafe", 6, 44],
      ["pocket", 8, 46],
      ["daylight", 6, 52],
      ["ambient", 6, 34],
      ["downtempo", 6, 44],
    ] as const) {
      // Preserve the established pace (a final tonic follows these bars).
      expect(arrangement({ preset, seed: 309, seconds: 120 }).form.length - 1).toBe(bars);
      for (const seconds of [120, 180] as const) {
        const openings = new Set<string>();
        const grooves = new Set<string>();
        let previous: string[] = [];
        for (let seed = 600; seed < 624; seed++) {
          const { events, form, bpm, key } = arrangement({ preset, seed, seconds, key: 7 });
          expect(key).toBe(7);
          expect(form.slice(-3).map(([root]) => root)).toEqual([2, 7, 0]);
          const signature = (start: number) => JSON.stringify(form.slice(start, start + 8));
          const opening = signature(0);
          openings.add(opening);
          // Ignore the closing cadence and incomplete phrases.
          for (let bar = 8; bar + 8 <= form.length - 3; bar += 8)
            expect(signature(bar)).not.toEqual(signature(bar - 8));
          if (preset === "ambient")
            expect(events.some((e) => ["kick", "snare", "hat"].includes(e.voice))).toBe(false);
          // Compare musical onsets in sixteenths, not PCM hashes: a new tempo,
          // different velocities or the renderer’s microtiming don't count.
          const onsets = (voice: string) =>
            events
              .filter((e) => e.voice === voice)
              .map((e) => Math.round(((e.time - 0.038) * bpm) / 15))
              .filter((t) => t < 128)
              .join(",");
          const beat = onsets(preset === "ambient" ? "felt" : "kick");
          const bass = onsets("bass");
          grooves.add(beat);
          expect(beat).not.toBe("");
          expect(bass).not.toBe("");
          expect(opening).not.toBe(previous[0]);
          expect(beat).not.toBe(previous[1]);
          expect(bass).not.toBe(previous[2]);
          previous = [opening, beat, bass];
        }
        expect(openings.size).toBe(count);
        expect(grooves.size).toBe(4);
      }
    }
  });

  test("gives jazz different two-hand touches and keeps the downtempo answer in the keys", () => {
    for (const seconds of [120, 180] as const) {
      const weights = new Set<number>();
      const replies = new Set<number>();
      for (const seed of [307, 308, 309]) {
        const jazz = arrangement({ preset: "cafe", seed, key: 7, seconds });
        const hands = jazz.events.filter((e) => e.voice === "rhodes").slice(0, 4);
        expect(hands[1]!.pan).toBeLessThan(0);
        expect(hands[2]!.pan).toBeGreaterThan(0);
        expect(hands[2]!.time - hands[1]!.time).toBeGreaterThan(0);
        expect(hands[2]!.time - hands[1]!.time).toBeLessThan(0.06);
        weights.add(hands.indexOf(hands.reduce((a, b) => (a.strength > b.strength ? a : b))));
        const down = arrangement({ preset: "downtempo", seed, key: 7, seconds });
        const timePerBeat = 60 / down.bpm;
        const phrase = (bar: number) =>
          down.events.filter(
            (e) => e.voice === "rhodes" && Math.floor(e.time / (timePerBeat * 4)) === bar,
          );
        const answer = phrase(5);
        expect(answer.length).toBeGreaterThanOrEqual(3);
        expect(answer.every((e) => e.duration < timePerBeat && e.strength < 0.13)).toBe(true);
        expect(phrase(5).at(-1)!.duration).toBeGreaterThan(0.6 * timePerBeat);
        expect(down.events.some((e) => e.voice === "vibes" || e.voice === "string")).toBe(false);
        replies.add(answer.at(-1)!.note);
      }
      expect(weights.size).toBeGreaterThanOrEqual(2);
      expect(replies.size).toBeGreaterThanOrEqual(2);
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
  }, 30_000);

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
        // The second eight bars reprise the harmony, not the arrangement:
        // the reply rests and a full shaker pattern replaces the intro.
        const firstTwo = (part: number) =>
          plan.events.filter((e) => Math.floor(e.at / (32 * quarter)) === part);
        expect(firstTwo(0).some((e) => e.voice === "reply")).toBe(true);
        expect(firstTwo(1).some((e) => e.voice === "reply")).toBe(false);
        const shakers = (part: number) => firstTwo(part).filter((e) => e.voice === "shaker").length;
        expect(shakers(1)).toBeGreaterThan(shakers(0));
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
