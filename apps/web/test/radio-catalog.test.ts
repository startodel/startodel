import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import manifest from "../../../docs/radio/recordings.json";
import { bank } from "../app/radio/bank";
import { loadScore } from "../app/radio/sampler";
import { lofiSampleIds } from "../app/radio/lofi";
import { dampPianoChord } from "../app/radio/score-model";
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

  test("rotates the two distinct Lo-fi charts, not two aliases for one recording", async () => {
    const played = new Set<string>();
    const first = choosePiece(["lofi"], played);
    played.add(first.id);
    const second = choosePiece(["lofi"], played, first);
    expect(new Set([first.id, second.id])).toEqual(new Set(["lofi-preview", "noon-lane"]));
    expect(await loadScore(first.id)).not.toBe(await loadScore(second.id));
    played.add(second.id);
    expect(choosePiece(["lofi"], played, second)).toBe(first);
    await expect(loadScore("not-in-catalog")).rejects.toThrow(RangeError);
  });

  test("discarding a pending Jazz repeat preserves history for mixed playback", () => {
    const first = choosePiece(["jazz"], new Set());
    const played = new Set([first.id]);
    expect(choosePiece(["jazz"], played, first)).toBe(first);
    expect(played.has(first.id)).toBe(true);
    const next = choosePiece(stations, played, first);
    played.add(next.id);
    const last = choosePiece(stations, played, next);
    expect(last.station).toBe("lofi");
    expect(last.id).not.toBe(next.id);
  });

  test("all lo-fi sample map entries exist, including unused pitches", () => {
    for (const id of lofiSampleIds) expect(Object.hasOwn(bank, id)).toBe(true);
  });

  test("damps sustained piano chords without shortening quick comping", () => {
    expect(dampPianoChord(0.35)).toBe(0.35);
    expect(dampPianoChord(0.55)).toBe(0.55);
    expect(dampPianoChord(1.7)).toBeCloseTo(1.033, 3);
    expect(dampPianoChord(1.9)).toBeCloseTo(1.117, 3);
  });

  test("ties every scored event to a shipped recording and bounded playback", async () => {
    const ids = new Set<string>();
    const voices = new Map([
      ["jazz-preview", 905],
      ["lofi-preview", 677],
      ["noon-lane", 909],
    ]);
    expect(new Set(catalog.map((p) => p.id)).size).toBe(catalog.length);
    for (const piece of catalog) {
      const score = await loadScore(piece.id);
      expect(score.seconds).toBe(piece.seconds);
      expect(score.seconds).toBeGreaterThanOrEqual(120);
      expect(score.seconds).toBeLessThanOrEqual(180);
      const notes = score.parts.flatMap((p) => p.notes);
      expect(notes.length).toBe(voices.get(piece.id));
      if (piece.id === "noon-lane") {
        const used = new Set(notes.map((note) => note[1]));
        expect(used.size).toBe(48);
        expect([...used].filter((id) => id.startsWith("guitar_"))).toHaveLength(21);
        expect([...used].filter((id) => id.startsWith("shaker_"))).toHaveLength(6);
        expect([...used].filter((id) => id.startsWith("rim_"))).toHaveLength(3);
        expect([...used].some((id) => /^(hat|ride|upright)_/.test(id))).toBe(false);
        for (const part of score.parts) {
          for (const [at, id, held, , shift = 0] of part.notes) {
            expect(at + held + part.release).toBeLessThan(score.seconds);
            if (id.startsWith("guitar_")) {
              expect(Math.abs(shift)).toBeLessThanOrEqual(2);
              expect(held + part.release).toBeLessThanOrEqual(1.6 / 2 ** (shift / 12));
            }
          }
        }
      }
      for (const [at, id, held, level, shift = 0] of notes) {
        expect([at, held, level, shift].every(Number.isFinite)).toBe(true);
        expect(at >= 0 && at < score.seconds && held > 0 && level > 0).toBe(true);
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
      expect(info.channels).toBe(/^(upright|guitar)_/.test(id) ? 2 : 1);
    }
  });
});
