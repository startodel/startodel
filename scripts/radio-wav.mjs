import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { decodeJazzBank } from "../apps/web/app/radio/jazz-bank.ts";
import { render } from "../apps/web/app/radio/music.ts";
import { presets, sampleRate } from "../apps/web/app/radio/spec.ts";

const [preset = "pocket", seed = "307", seconds = "60", path = "radio.wav", key] =
  process.argv.slice(2);
assert(presets.includes(preset), `Choose one of: ${presets.join(", ")}.`);
const started = performance.now();
const bank =
  preset === "cafe"
    ? decodeJazzBank(
        await readFile(
          new URL("../apps/web/app/radio/assets/quiet-jazz-v1.pcm", import.meta.url),
        ).then((bytes) => new Uint8Array(bytes).buffer),
        await readFile(
          new URL("../apps/web/app/radio/assets/quiet-jazz-v1.json", import.meta.url),
          "utf8",
        ).then(JSON.parse),
      )
    : undefined;
const audio = render(
  {
    preset,
    seed: Number(seed),
    seconds: Number(seconds),
    key: key === undefined ? undefined : Number(key),
  },
  bank,
);
const rendered = performance.now() - started;
const bytes = audio.left.length * 4;
const wav = Buffer.alloc(44 + bytes);
wav.write("RIFF", 0);
wav.writeUInt32LE(36 + bytes, 4);
wav.write("WAVEfmt ", 8);
wav.writeUInt32LE(16, 16);
wav.writeUInt16LE(1, 20);
wav.writeUInt16LE(2, 22);
wav.writeUInt32LE(sampleRate, 24);
wav.writeUInt32LE(sampleRate * 4, 28);
wav.writeUInt16LE(4, 32);
wav.writeUInt16LE(16, 34);
wav.write("data", 36);
wav.writeUInt32LE(bytes, 40);
for (let i = 0; i < audio.left.length; i++) {
  wav.writeInt16LE(Math.round(audio.left[i] * 32767), 44 + i * 4);
  wav.writeInt16LE(Math.round(audio.right[i] * 32767), 46 + i * 4);
}
await writeFile(path, wav, { flag: "wx" });
console.log(
  `${path}: ${seconds}s, ${audio.bpm.toFixed(2)} BPM, key ${audio.key}, rendered in ${Math.round(rendered)}ms`,
);
