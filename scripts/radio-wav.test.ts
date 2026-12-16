import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vite-plus/test";
import { presets, sampleRate } from "../apps/web/app/radio/spec.ts";

const cli = promisify(execFile);

test("Node CLI exports deterministic 24 kHz stereo WAV audio and lists every supported preset", async () => {
  const dir = await mkdtemp(join(tmpdir(), "startodel-radio-"));
  const first = join(dir, "first.wav");
  const second = join(dir, "second.wav");
  const invalid = join(dir, "invalid.wav");
  const run = (preset: string, path: string) =>
    cli(process.execPath, ["scripts/radio-wav.mjs", preset, "307", "60", path, "7"]);
  try {
    const { stdout } = await run("downtempo", first);
    expect(stdout).toMatch(/60s, .* BPM, key 7/);
    await run("downtempo", second);
    const wav = await readFile(first);
    const identical = await readFile(second);
    expect(wav.equals(identical)).toBe(true);
    expect(wav.toString("ascii", 0, 4)).toBe("RIFF");
    expect(wav.readUInt32LE(4)).toBe(wav.length - 8);
    expect(wav.toString("ascii", 8, 16)).toBe("WAVEfmt ");
    expect(wav.readUInt16LE(20)).toBe(1); // PCM
    expect(wav.readUInt16LE(22)).toBe(2); // Stereo
    expect(wav.readUInt32LE(24)).toBe(sampleRate);
    expect(wav.readUInt16LE(34)).toBe(16);
    expect(wav.toString("ascii", 36, 40)).toBe("data");
    expect(wav.readUInt32LE(40)).toBe(60 * sampleRate * 4);
    expect(wav.length).toBe(44 + 60 * sampleRate * 4);
    let audible = false;
    let stereo = false;
    for (let i = 44; i < wav.length && !(audible && stereo); i += 4) {
      const left = wav.readInt16LE(i);
      const right = wav.readInt16LE(i + 2);
      audible ||= left !== 0 || right !== 0;
      stereo ||= left !== right;
    }
    expect(audible && stereo).toBe(true);

    await expect(run("unknown", invalid)).rejects.toThrow(
      "Choose one of: " + presets.join(", ") + ".",
    );
    await expect(readFile(invalid)).rejects.toMatchObject({ code: "ENOENT" });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}, 30_000);
