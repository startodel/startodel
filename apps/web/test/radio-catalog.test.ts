import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import manifest from "../../../docs/radio/recordings.json";
import { bank } from "../app/radio/bank";
import { learningRadioMode } from "../app/radio/mode";
import { jazz } from "../app/radio/jazz";
import { lofi, lofiSampleIds } from "../app/radio/lofi";
import { pianoSample } from "../app/radio/piano-samples";
import { describe, expect, test } from "vite-plus/test";
import { catalog, choosePiece, readStations, stations, type Piece } from "../app/radio/catalog";

describe("authored study music", () => {
  test("maps both retained genres, drops retired ones and keeps a playable selection", () => {
    expect(readStations(["pocket", "house"])).toEqual(["lofi"]);
    expect(readStations(["cafe", "jazz"])).toEqual(["jazz"]);
    expect(readStations(["cafe", "lofi", "pocket"])).toEqual(stations);
    for (const value of ["unknown", [], null, ["ambient", "daylight"], [true, {}]]) {
      expect(readStations(value)).toEqual(stations);
    }
  });

  test("plays every selected piece once before recycling; never reshuffles inside a piece", () => {
    const songs: Piece[] = [...catalog, { id: "other", station: "lofi", seconds: 163 }];
    const played = new Set<string>();
    let previous: Piece | undefined;
    for (let cycle = 0; cycle < 30; cycle++) {
      const ids = new Set<string>();
      for (let i = 0; i < songs.length; i++) {
        const chosen = choosePiece(stations, played, previous, songs);
        expect(chosen.id).not.toBe(previous?.id);
        expect(songs).toContain(chosen);
        previous = chosen;
        ids.add(chosen.id);
        played.add(chosen.id);
      }
      expect(ids.size).toBe(songs.length);
    }
  });

  test("a single available piece repeats only after it becomes current", () => {
    const first = choosePiece(["jazz"], new Set());
    const played = new Set([first.id]);
    expect(choosePiece(["jazz"], played, first)).toBe(first);
    expect(choosePiece(stations, played, first).station).toBe("lofi");
    expect(() => choosePiece([], played)).toThrow(RangeError);
  });

  test("all lo-fi sample map entries exist, including unused pitches", () => {
    for (const id of lofiSampleIds) expect(Object.hasOwn(bank, id)).toBe(true);
  });

  test("uses a native E4 and preserves the written piano sustain", () => {
    expect(pianoSample(1, 64)).toEqual(["upright_1_E4", 0]);
    expect(pianoSample(1, 63)).toEqual(["upright_1_D4", 1]);
    expect(() => pianoSample(1, 52 - 1)).toThrow(RangeError);
    expect(() => pianoSample(2, 64)).toThrow(RangeError);
    for (const [parts, openingHold] of [
      [lofi.parts, 1.88],
      [jazz.parts, 1.68],
    ] as const) {
      expect(
        parts
          .flatMap((part) => part.notes)
          .some(
            ([at, sample, held]) => at < 0.2 && sample === "upright_1_E4" && held > openingHold,
          ),
      ).toBe(true);
    }
  });

  test("ties every scored event to a shipped recording and bounded playback", () => {
    const ids = new Set<string>();
    const scores = { jazz, lofi };
    for (const piece of catalog) {
      const score = scores[piece.station];
      expect(score.seconds).toBe(piece.seconds);
      expect(score.seconds).toBeGreaterThanOrEqual(120);
      expect(score.seconds).toBeLessThanOrEqual(180);
      const notes = score.parts.flatMap((p) => p.notes);
      expect(notes.length).toBe(piece.station === "jazz" ? 905 : 677);
      for (const [at, id, held, level, shift = 0] of notes) {
        expect([at, held, level, shift].every(Number.isFinite)).toBe(true);
        expect(at >= 0 && at < score.seconds && held > 0 && level > 0).toBe(true);
        if (id.startsWith("upright_")) expect(Math.abs(shift)).toBeLessThanOrEqual(1);
        ids.add(id);
      }
    }
    expect([...ids].sort()).toEqual(Object.keys(bank).sort());
  });

  test("shipped bytes and immutable names match the pinned CC0 manifest", () => {
    const paths = new URL("../public/radio/", import.meta.url);
    expect(readdirSync(paths).sort()).toEqual(Object.values(bank).sort());
    expect(manifest.license).toBe("CC0-1.0");
    expect(Object.keys(manifest.samples).sort()).toEqual(Object.keys(bank).sort());
    const sources = Object.values(manifest.licenses).map((url) =>
      url.slice(0, url.lastIndexOf("/") + 1),
    );
    for (const [id, info] of Object.entries(manifest.samples)) {
      const path = bank[id]!;
      expect(info.sourceSha256).toMatch(/^[a-f0-9]{64}$/);
      expect(info.url).toMatch(/\/[a-f0-9]{40}\//);
      expect(sources.some((base) => info.url.startsWith(base))).toBe(true);
      const bytes = readFileSync(new URL(path, paths));
      expect(createHash("sha256").update(bytes).digest("hex")).toBe(info.sha256);
      expect(path.endsWith("-" + info.sha256.slice(0, 12) + ".ogg")).toBe(true);
      expect(info.channels).toBe(id.startsWith("upright_") ? 2 : 1);
      if (id.startsWith("upright_")) {
        expect(info.url.startsWith(manifest.licenses.piano.replace(/LICENSE$/, "UC/A/"))).toBe(
          true,
        );
        expect("gainDb" in info && Number.isFinite(info.gainDb)).toBe(true);
      }
    }
  });
});

test("local Lo-fi pilot never enables production radio", () => {
  expect(learningRadioMode("scored-local", false)).toEqual({
    flag: false,
    scored: false,
    localPilot: false,
  });
  expect(learningRadioMode("scored-local", true)).toEqual({
    flag: true,
    scored: true,
    localPilot: true,
  });
  expect(learningRadioMode("scored", false)).toEqual({
    flag: true,
    scored: true,
    localPilot: false,
  });
  expect(learningRadioMode(true, true)).toEqual({ flag: true, scored: false, localPilot: false });
  expect(learningRadioMode(false, true)).toEqual({ flag: false, scored: false, localPilot: false });
});
