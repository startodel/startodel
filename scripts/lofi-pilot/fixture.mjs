import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const here = dirname(fileURLToPath(import.meta.url));
export const pins = JSON.parse(await readFile(join(here, "pins.json"), "utf8"));
export const chart = JSON.parse(await readFile(join(here, "after-the-rain.json"), "utf8"));
export const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

async function checked(root, path, expected) {
  const bytes = await readFile(join(root, path));
  if (sha256(bytes) !== expected) throw new Error("Unrecognized local file: " + path);
  return bytes;
}

function replaceExactly(source, from, to) {
  const at = source.indexOf(from);
  if (at < 0 || source.indexOf(from, at + from.length) !== -1)
    throw new Error("Pinned local engine seam not found");
  return source.slice(0, at) + to + source.slice(at + from.length);
}

export function preparePlayer(original) {
  const pieces = [
    [
      '  import Snare from "../lib/engine/Drums/Snare";',
      '  import Snare from "../lib/engine/Drums/Snare";\n  import { notes } from "./startodel-pilot";',
    ],
    [
      "  const pn = new Piano(() => (pianoLoaded = true)).sampler;",
      `  const pn = new Piano(() => (pianoLoaded = true)).sampler;
  const written = new Tone.Part((time, note) => {
    pn.triggerAttackRelease(Tone.Frequency(note.pitch, "midi").toNote(), note.held, time, note.gain);
  }, notes);`,
    ],
    ["      chords.start(0);", "      chords.start(0);\n      written.start(0);"],
  ];
  let output = original;
  for (const [from, to] of pieces) output = replaceExactly(output, from, to);
  const a = output.indexOf("  function playChord()");
  const b = output.indexOf("  function toggle()", a);
  if (a < 0 || b < a) throw new Error("Pinned authored-music seam not found");
  // The upstream tick keeps governing percussion dropouts and transitions.
  // Only the foreground note callbacks and displayed progression change.
  return (
    output.slice(0, a) +
    `  function playChord() {
    nextChord();
  }

  function playMelody() {}

  function generateProgression() {
    key = "A";
    progress = 0;
    progression = [1,5,6,5,4,1,2,5].map(degree => ({degree}));
    genChordsOnce = true;
  }

` +
    output.slice(b)
  );
}

export async function stage(engine, bank) {
  if (!engine || !bank)
    throw new Error("Specify an explicit local engine checkout and electric piano bank");
  engine = resolve(engine);
  bank = resolve(bank);
  const dependencies = await realpath(join(engine, "node_modules"));
  const tone = createRequire(join(engine, "package.json"))("tone/package.json");
  if (tone.version !== "14.9.17")
    throw new Error("Run pnpm install --frozen-lockfile in the pinned engine");
  const target = await mkdtemp(join(tmpdir(), "startodel-lofi-pilot-"));
  const write = async (path, data) => {
    const file = join(target, path);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, data);
  };
  try {
    // Serve only the pinned fixture files, never the source or bank folders.
    for (const [path, digest] of Object.entries(pins.upstream_sha256)) {
      await write(path, await checked(engine, path, digest));
    }
    for (const [take, digest] of Object.entries(pins.bank_sha256)) {
      await write(
        "public/assets/engine/NonStopElectric/" + take,
        await checked(bank, take, digest),
      );
    }
    await symlink(dependencies, join(target, "node_modules"), "dir");
    const palette = Object.keys(pins.bank_sha256).map((take) => [
      take.replace(/\.mp3$/, "").replace("s", "#"),
      "assets/engine/NonStopElectric/" + take,
    ]);
    await write(
      "src/lib/engine/Piano/Samples.ts",
      "export default " + JSON.stringify(Object.fromEntries(palette)) + ";\n",
    );
    await write(
      "src/lib/startodel-pilot.ts",
      "export const notes = " +
        JSON.stringify(chart.map(([time, pitch, held, gain]) => ({ time, pitch, held, gain }))) +
        ";\n",
    );
    const player = "src/lib/PlayButton.svelte";
    await write(
      player,
      preparePlayer((await checked(engine, player, pins.upstream_sha256[player])).toString()),
    );
    await write("public/startodel-pilot-bridge.js", await readFile(join(here, "bridge.js")));
    return { target, dependencies, vitePath: join(dependencies, "vite/dist/node/index.js") };
  } catch (error) {
    await rm(target, { recursive: true, force: true });
    throw error;
  }
}
