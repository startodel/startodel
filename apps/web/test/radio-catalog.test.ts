import { mkdtemp, mkdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vite-plus/test";
import { shuffleCycle } from "../app/radio/playlist";
import { listRadioTracks, openRadioTrack, radioRange } from "../server/lib/radio-catalog";

test("the radio reads only bounded, unique, locally available manifest entries", async () => {
  const parent = await mkdtemp(join(tmpdir(), "radio-catalog-"));
  const directory = join(parent, "radio");
  const playlist = join(directory, "playlist.json");
  const track = {
    id: "SDR-001",
    title: { en: "Track", ru: "Трек" },
    file: "a.mp3",
    durationMs: 3000,
  };
  const manifest = (...tracks: unknown[]) =>
    writeFile(playlist, JSON.stringify({ version: 1, tracks }));
  try {
    expect(await listRadioTracks(directory)).toEqual([]);
    await mkdir(directory);
    await writeFile(join(directory, "a.mp3"), "fixture");
    await writeFile(join(parent, "out.mp3"), "outside");
    await symlink(join(parent, "out.mp3"), join(directory, "link.mp3"));
    await symlink(join(parent, "out.mp3"), playlist);
    expect(await listRadioTracks(directory)).toEqual([]);
    await rm(playlist);
    await manifest(track, { ...track, id: "SDR-002", file: "link.mp3" });
    expect(await listRadioTracks(directory)).toEqual([
      { id: "SDR-001", title: { en: "Track", ru: "Трек" }, durationMs: 3000 },
    ]);
    const result = await openRadioTrack(directory, "SDR-001");
    expect(await result?.handle.readFile("utf8")).toBe("fixture");
    await result?.handle.close();
    expect(await openRadioTrack(directory, "SDR-002")).toBeUndefined();
    expect(await openRadioTrack(directory, "a.mp3")).toBeUndefined();
    for (const bad of [
      [track, track],
      [{ ...track, file: "missing.mp3" }],
      [{ ...track, file: "../out.mp3" }],
      [{ ...track, file: "not-an-mp3.wav" }],
      [{ ...track, title: { en: "x".repeat(300_000), ru: "Трек" } }],
    ]) {
      await manifest(...bad);
      expect(await listRadioTracks(directory)).toEqual([]);
    }
    await writeFile(playlist, "{");
    expect(await listRadioTracks(directory)).toEqual([]);
  } finally {
    await rm(parent, { recursive: true, force: true });
  }
});

test("supports inclusive, open-ended, clamped and suffix byte ranges", () => {
  expect(radioRange("bytes=0-9", 100)).toEqual({ start: 0, end: 9 });
  expect(radioRange("bytes=10-", 100)).toEqual({ start: 10, end: 99 });
  expect(radioRange("bytes=10-200", 100)).toEqual({ start: 10, end: 99 });
  expect(radioRange("bytes=-12", 100)).toEqual({ start: 88, end: 99 });
  for (const header of ["bytes=-0", "bytes=-", "bytes=100-", "bytes=10-1", "bytes=0-1,2-3", "foo"])
    expect(radioRange(header, 100)).toBeUndefined();
});

test("a shuffled cycle includes every track once without repeating the prior cycle's end", () => {
  const tracks = ["one", "two", "three"];
  for (const random of [() => 0, () => 0.4, () => 0.99]) {
    for (const last of tracks) {
      const result = shuffleCycle(tracks, last, random);
      expect(result[0]).not.toBe(last);
      expect([...result].sort()).toEqual([...tracks].sort());
    }
  }
  expect(shuffleCycle(["one"], "one")).toEqual(["one"]);
});
