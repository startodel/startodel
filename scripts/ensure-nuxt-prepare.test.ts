import type { SpawnSyncOptions } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, test, vi } from "vite-plus/test";
import { ensureNuxtPrepare } from "./ensure-nuxt-prepare.ts";

const webDir = fileURLToPath(new URL("../apps/web", import.meta.url));

test("nuxt prepare does not run when the generated tsconfig exists", () => {
  const spawn = vi.fn();
  ensureNuxtPrepare({ exists: () => true, spawn });
  expect(spawn).not.toHaveBeenCalled();
});

test("nuxt prepare runs with telemetry disabled when the generated tsconfig is missing", () => {
  const spawn = vi.fn((_command: string, _args: readonly string[], _options: SpawnSyncOptions) => ({
    status: 0,
  }));
  ensureNuxtPrepare({ exists: () => false, spawn });
  expect(spawn).toHaveBeenCalledExactlyOnceWith(
    process.execPath,
    [expect.stringMatching(/nuxt\.mjs$/), "prepare"],
    expect.objectContaining({
      cwd: expect.stringMatching(/[/\\]apps[/\\]web$/),
      stdio: "inherit",
      env: expect.objectContaining({ NUXT_TELEMETRY_DISABLED: "1" }),
    }),
  );
});

test("nuxt prepare finds the app when the command starts inside it", () => {
  const spawn = vi.fn((_command: string, _args: readonly string[], _options: SpawnSyncOptions) => ({
    status: 0,
  }));
  ensureNuxtPrepare({ cwd: webDir, exists: () => false, spawn });
  expect(spawn).toHaveBeenCalledExactlyOnceWith(
    process.execPath,
    [expect.stringMatching(/nuxt\.mjs$/), "prepare"],
    expect.objectContaining({ cwd: webDir }),
  );
});

test("a failed nuxt prepare stops the test run", () => {
  expect(() => ensureNuxtPrepare({ exists: () => false, spawn: () => ({ status: 1 }) })).toThrow(
    /nuxt prepare failed/,
  );
});
