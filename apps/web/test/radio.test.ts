import { createHash } from "node:crypto";
import { describe, expect, test } from "vite-plus/test";
import { planDowntempo } from "../app/radio/downtempo.ts";
import { planQuietJazz } from "../app/radio/quiet-jazz.ts";
import { arrangement, render } from "../app/radio/music.ts";
import { planSoftHouse } from "../app/radio/soft-house.ts";
import { choosePreset, presets, sampleRate } from "../app/radio/spec.ts";

import { readFileSync } from "node:fs";
import { decodeJazzBank, interpolateJazzFrame } from "../app/radio/jazz-bank.ts";
const assets = new URL("../app/radio/assets/", import.meta.url);
const pack = readFileSync(new URL("quiet-jazz-v1.pcm", assets));
const manifest = JSON.parse(readFileSync(new URL("quiet-jazz-v1.json", assets), "utf8"));
const jazzBank = decodeJazzBank(new Uint8Array(pack).buffer, manifest);

describe("learning radio synthesis", () => {
  test("rejects missing, unknown or mismatched jazz sample articulation", () => {
    const rows = manifest.samples as Array<{ instrument: string; articulation?: string }>;
    const payload = new Uint8Array(pack).buffer;
    for (const [instrument, bad] of [
      ["piano", [undefined, "tremolo", "pluck", "tap"]],
      ["bass", [undefined, "sustain", "sweep"]],
      ["brush", [undefined, "unknown", "sustain", "pluck"]],
    ] as const) {
      const index = rows.findIndex((s) => s.instrument === instrument);
      expect(index).not.toBe(-1);
      for (const articulation of bad) {
        const samples = rows.map((s, i) => {
          if (i !== index) return s;
          const row = { ...s, articulation };
          if (articulation === undefined) delete row.articulation;
          return row;
        });
        expect(() => decodeJazzBank(payload, { ...manifest, samples })).toThrow(
          "Invalid jazz sample",
        );
      }
    }
  });

  test("fractional jazz reads never cross into the next clip or beyond the final one", () => {
    const pcm = Int16Array.of(100, 200, 300, 32767, 500, 700);
    const first = { offset: 0, length: 3 };
    const last = { offset: 3, length: 3 };
    for (const semitones of [-7, 0, 5]) {
      const step = (16000 / sampleRate) * 2 ** (semitones / 12);
      for (let frame = 0; frame < 4; frame += step) {
        expect(interpolateJazzFrame(pcm, first, frame)).toBeCloseTo(
          frame < 2 ? 100 + 100 * frame : 0,
        );
        const expected =
          frame < 1 ? 32767 + (500 - 32767) * frame : frame < 2 ? 500 + 200 * (frame - 1) : 0;
        expect(interpolateJazzFrame(pcm, last, frame)).toBeCloseTo(expected);
      }
    }
    expect(interpolateJazzFrame(pcm, first, 1.999)).toBeCloseTo(299.9);
    expect(interpolateJazzFrame(pcm, first, 2)).toBe(0);
    expect(interpolateJazzFrame(pcm, last, 2)).toBe(0);
  });

  test("quiet jazz articulates separate hands, an upright walk and real brush hits", () => {
    expect(createHash("sha256").update(pack).digest("hex")).toBe(manifest.pcmSha256);
    expect(() => decodeJazzBank(new ArrayBuffer(16), manifest)).toThrow(RangeError);
    for (const seconds of [60, 120, 180] as const) {
      let previous: number[] | undefined;
      const openings = new Set<string>();
      for (let seed = 300; seed < 324; seed++) {
        const { bpm, form, events } = planQuietJazz({ seconds, preset: "cafe", seed, key: 7 });
        expect(bpm).toBeGreaterThanOrEqual(84);
        expect(bpm).toBeLessThanOrEqual(92);
        const opening = form.slice(0, 8);
        expect(opening).not.toEqual(previous);
        previous = opening;
        openings.add(opening.join(","));
        expect(form.slice(-3)).toEqual([1, 2, 0]);
        const hands = events.filter((e) => e.instrument === "piano");
        expect(hands.some((e) => e.pan < 0 && e.note < 64)).toBe(true);
        expect(hands.some((e) => e.pan > 0 && e.note > 70)).toBe(true);
        expect(events.some((e) => e.instrument === "bass" && e.velocity !== 59)).toBe(true);
        expect(events.some((e) => e.articulation === "sweep")).toBe(true);
        expect(
          events.filter((e) => e.instrument === "piano" && e.velocity > 62).length,
        ).toBeLessThan(hands.length / 8);
        expect(events.every((e) => e.at < seconds)).toBe(true);
      }
      expect(openings.size).toBe(6);
    }
    const play = () => render({ preset: "cafe", seconds: 60, seed: 307, key: 7 }, jazzBank);
    const hash = () =>
      createHash("sha256").update(new Uint8Array(play().left.buffer)).digest("hex");
    expect(hash()).toBe(hash());
    expect(() => render({ preset: "cafe", seconds: 120, seed: 307 })).toThrow(RangeError);
  });

  test("downtempo uses sustained modal voicings and occasional answers, not beatwise arpeggios", () => {
    for (const seconds of [60, 120, 180] as const) {
      const themes = new Set<string>();
      for (let seed = 600; seed < 624; seed++) {
        const plan = planDowntempo({ preset: "downtempo", seed, seconds, key: 7 });
        const beat = 60 / plan.bpm;
        const pads = plan.events.filter((e) => e.voice === "pad");
        const answers = plan.events.filter((e) => e.voice === "answer");
        expect(plan.bpm).toBeLessThan(80);
        expect(plan.bpm).toBeGreaterThan(71);
        expect(plan.key).toBe(7);
        expect(pads.some((e) => e.hold / beat > 7)).toBe(true);
        expect(answers.length).toBeLessThan(pads.length / 8);
        expect(plan.events.some((e) => e.voice === "sub" && e.note < 40)).toBe(true);
        expect(plan.events.every((e) => e.at < seconds)).toBe(true);
        themes.add(plan.form.slice(0, 8).join(","));
      }
      expect(themes.size).toBe(6);
    }
  });

  test("each style varies harmony, bass and rhythm in consecutive same-key pieces", () => {
    for (const [preset, count, bars] of [
      ["pocket", 8, 46],
      ["daylight", 6, 52],
      ["ambient", 6, 34],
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

  test("renders bounded stereo PCM at 60, 120 and 180 seconds", () => {
    const hashes = new Set();
    for (const [i, seconds] of ([60, 120, 180, 60, 60, 120] as const).entries()) {
      const audio = render({ seconds, preset: presets[i]!, seed: 307 + i, key: 7 }, jazzBank);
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
