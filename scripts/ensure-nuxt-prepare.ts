import { spawnSync, type SpawnSyncOptions } from "node:child_process";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

type PrepareRun = (
  command: string,
  args: readonly string[],
  options: SpawnSyncOptions,
) => { status: number | null; error?: Error };

function runNuxt(command: string, args: readonly string[], options: SpawnSyncOptions) {
  console.error("Preparing Nuxt types in apps/web/.nuxt");
  const result = spawnSync(command, args, options);
  return { status: result.status, error: result.error };
}

// Vite bundles this module into the test config, so import.meta.url is not the
// source file. Walk from the working directory instead.
function workspaceRoot(start: string) {
  let dir = start;
  for (;;) {
    if (existsSync(join(dir, "pnpm-workspace.yaml"))) return dir;
    const parent = dirname(dir);
    if (parent === dir) throw new Error("nuxt prepare could not find the workspace root");
    dir = parent;
  }
}

// apps/web/tsconfig.json only references generated Nuxt projects. Vite loads
// them while transforming unit tests, so create them before that when missing.
export function ensureNuxtPrepare({
  exists = existsSync,
  spawn = runNuxt,
  cwd = process.cwd(),
}: {
  exists?: (path: string) => boolean;
  spawn?: PrepareRun;
  cwd?: string;
} = {}) {
  const webDir = join(workspaceRoot(cwd), "apps/web");
  if (exists(join(webDir, ".nuxt", "tsconfig.app.json"))) return;

  const nuxtBin = join(
    dirname(createRequire(join(webDir, "package.json")).resolve("nuxt/package.json")),
    "bin",
    "nuxt.mjs",
  );
  const result = spawn(process.execPath, [nuxtBin, "prepare"], {
    cwd: webDir,
    stdio: "inherit",
    env: { ...process.env, NUXT_TELEMETRY_DISABLED: "1" },
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error("nuxt prepare failed");
}
