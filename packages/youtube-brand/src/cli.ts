#!/usr/bin/env node
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { END_CARD_PRESETS, presetCopy, type EndCardCopy } from "./copy.ts";
import { appendEndCard, overlayCaptions, renderEndCardMp4 } from "./node/ffmpeg.ts";
import { activeCaptionTime, renderCaptionStill, renderEndCardStill } from "./node/still.ts";
import { END_CARD_DURATION, INK } from "./tokens.ts";
import { readCaptionWords } from "./words.ts";

const HELP = `youtube-brand — animated captions and the light-board end card

Usage:
  youtube-brand captions --words words.json --still frame.png [--time 0.7] [--background "${INK}"]
  youtube-brand captions --words words.json --input short.mp4 --out short-captioned.mp4
  youtube-brand endcard --preset boosty --still card.png [--time 3]
  youtube-brand endcard --preset github --out endcard.mp4 [--dur 3.5]
  youtube-brand endcard --line1 "Поставь звезду" --line2 "на GitHub" --sub startodel/startodel --tag @kosarev_space --out endcard.mp4
  youtube-brand append --body short-captioned.mp4 --card endcard.mp4 --out final.mp4

words.json is an array of { "text", "start", "end" } in seconds.
Presets: ${Object.keys(END_CARD_PRESETS).join(", ")}.
--background none keeps the caption PNG transparent. The default still fills the ink board.
If --still and --out are both set, only the still is written.
`;

async function main(argv: string[]) {
  const [command, ...rest] = argv;
  if (!command || command === "--help" || command === "-h") {
    process.stdout.write(HELP);
    return;
  }
  const flags = parseFlags(rest);
  if (flags.has("help")) {
    process.stdout.write(HELP);
    return;
  }
  if (command === "captions") await captions(flags);
  else if (command === "endcard") await endcard(flags);
  else if (command === "append") await append(flags);
  else throw new Error(`Unknown command "${command}". Run youtube-brand --help.`);
}

async function captions(flags: Map<string, string | true>) {
  const wordsPath = required(flags, "words");
  const words = readCaptionWords(JSON.parse(readFileSync(wordsPath, "utf8")));
  const still = optional(flags, "still");
  const out = optional(flags, "out");
  if (still && out)
    process.stderr.write("Wrote the still only. Run again with --out to encode video.\n");
  if (still) {
    const time = numberFlag(flags, "time") ?? activeCaptionTime(words);
    const background = backgroundFlag(flags);
    const frame = await renderCaptionStill(words, time, undefined, background);
    writeFileSync(still, frame.png);
    process.stdout.write(`${still}\n`);
    return;
  }
  const input = required(flags, "input");
  if (!out) throw new Error("Pass --still frame.png or --input video.mp4 --out video.mp4.");
  await overlayCaptions(input, out, words);
  process.stdout.write(`${out}\n`);
}

async function endcard(flags: Map<string, string | true>) {
  const copy = cardCopy(flags);
  const still = optional(flags, "still");
  const out = optional(flags, "out");
  if (still && out)
    process.stderr.write("Wrote the still only. Run again with --out to encode video.\n");
  if (still) {
    const time = numberFlag(flags, "time") ?? 3;
    const frame = renderEndCardStill(copy, time);
    writeFileSync(still, frame.png);
    process.stdout.write(`${still}\n`);
    return;
  }
  if (!out) throw new Error("Pass --still card.png or --out endcard.mp4.");
  const duration = numberFlag(flags, "dur") ?? END_CARD_DURATION;
  await renderEndCardMp4(out, copy, duration);
  process.stdout.write(`${out}\n`);
}

async function append(flags: Map<string, string | true>) {
  const body = required(flags, "body");
  const card = required(flags, "card");
  const out = required(flags, "out");
  await appendEndCard(body, card, out);
  process.stdout.write(`${out}\n`);
}

function cardCopy(flags: Map<string, string | true>): EndCardCopy {
  const preset = optional(flags, "preset");
  if (preset) return presetCopy(preset);
  const line1 = optional(flags, "line1");
  const sub = optional(flags, "sub");
  if (!line1 || !sub) throw new Error("Pass --preset or both --line1 and --sub.");
  return {
    line1,
    line2: optional(flags, "line2"),
    sub,
    tag: optional(flags, "tag"),
  };
}

function backgroundFlag(flags: Map<string, string | true>) {
  const value = optional(flags, "background");
  if (!value || value === "ink") return INK;
  if (value === "none" || value === "transparent") return null;
  return value;
}

function required(flags: Map<string, string | true>, name: string) {
  const value = optional(flags, name);
  if (!value) throw new Error(`Pass --${name}.`);
  return value;
}

function optional(flags: Map<string, string | true>, name: string) {
  const value = flags.get(name);
  if (value === undefined || value === true) return undefined;
  return value;
}

function numberFlag(flags: Map<string, string | true>, name: string) {
  const value = optional(flags, name);
  if (value === undefined) return undefined;
  const number = Number(value);
  if (!Number.isFinite(number)) throw new Error(`--${name} must be a number.`);
  return number;
}

function parseFlags(argv: string[]) {
  const flags = new Map<string, string | true>();
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg?.startsWith("--")) throw new Error(`Unexpected argument "${arg ?? ""}".`);
    const body = arg.slice(2);
    const eq = body.indexOf("=");
    if (eq >= 0) {
      flags.set(body.slice(0, eq), body.slice(eq + 1));
      continue;
    }
    const next = argv[i + 1];
    if (next === undefined || next.startsWith("--")) flags.set(body, true);
    else {
      flags.set(body, next);
      i += 1;
    }
  }
  return flags;
}

const entry = process.argv[1] ? resolve(process.argv[1]) : "";
if (entry && fileURLToPath(import.meta.url) === entry) {
  main(process.argv.slice(2)).catch((error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  });
}
