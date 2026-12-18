import { defineConfig } from "vite-plus";
import { ensureNuxtPrepare } from "./scripts/ensure-nuxt-prepare.ts";

// Workers load this file after the main process has prepared .nuxt.
if (process.env.VITEST === "true" && process.env.VITEST_WORKER_ID === undefined)
  ensureNuxtPrepare();

export default defineConfig({
  test: { globalSetup: ["./packages/db/test/setup.ts"] },
  lint: { options: { typeAware: true, typeCheck: true } },
});
