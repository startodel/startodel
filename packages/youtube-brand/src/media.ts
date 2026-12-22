import { existsSync } from "node:fs";
import { realpath, writeFile } from "node:fs/promises";
import { dirname, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { type BoardCopy, POST_LABELS } from "./draw-board.ts";
import { builtInArt, renderBoard } from "./node/board.ts";

const help = `pnpm media <format> --lines "First|Second" --art timer --out board.png

Formats: thumbnail, short-thumbnail, opener (add --label), ${Object.keys(POST_LABELS).join(", ")}.
Use --art timer, --art worker, --art layer.png and/or --portrait cutout.png.
For a Short use a 2–4 word hook and only one of --portrait or --art.
Keep external PNGs and their outputs outside this repository.
Writes a native PNG and a -360.png proof. See docs/design/MEDIA.md.`;

function copy(kind: string, lines: string[], label?: string): BoardCopy {
  if (kind === "opener") {
    if (!label) throw new Error("Pass --label for an opener.");
    return { kind, lines, label };
  }
  if (label !== undefined) throw new Error("--label applies only to openers.");
  if (kind === "thumbnail" || kind === "short-thumbnail") return { kind, lines };
  if (Object.hasOwn(POST_LABELS, kind)) return { kind: kind as keyof typeof POST_LABELS, lines };
  throw new Error("Unknown format. No Shorts on Boosty. Run pnpm media --help.");
}

async function outsideRepo(path: string) {
  const root = fileURLToPath(new URL("../../../", import.meta.url));
  const rel = relative(root, await realpath(path));
  if (rel !== ".." && !rel.startsWith(".." + sep))
    throw new Error("Keep external layers and renders outside the repository.");
}

async function main() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      help: { type: "boolean" },
      lines: { type: "string" },
      label: { type: "string" },
      art: { type: "string" },
      portrait: { type: "string" },
      out: { type: "string" },
    },
  });
  if (values.help || !positionals.length) return console.log(help);
  const { art, portrait, out } = values;
  if (positionals.length !== 1 || !values.lines || !out?.endsWith(".png")) throw new Error(help);
  const board = copy(positionals[0], values.lines.split("|"), values.label);
  const customArt = art && !builtInArt(art);
  if (customArt) await outsideRepo(art);
  if (portrait) await outsideRepo(portrait);
  if (customArt || portrait) await outsideRepo(dirname(out));
  const phone = out.slice(0, -4) + "-360.png";
  if (existsSync(phone)) throw new Error("The phone proof already exists. Choose a new --out.");
  const result = await renderBoard(board, art, portrait);
  // Never overwrite an original, even through a symlink.
  await writeFile(out, result.png, { flag: "wx" });
  await writeFile(phone, result.phone, { flag: "wx" });
  console.log(out, phone);
}

main().catch((error: Error) => {
  console.error(error.message);
  process.exitCode = 1;
});
