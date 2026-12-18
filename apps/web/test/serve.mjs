// Run the app in its own process so the built server reads the test environment at startup.
import "./mail-capture.mjs";
import { createServer } from "node:http";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isAbsolute, join } from "node:path";
import { mock } from "node:test";
import { buildNuxt, loadNuxt } from "nuxt/kit";

function flagValue(name) {
  const index = process.argv.indexOf(name);
  if (index === -1) return;
  const value = process.argv[index + 1];
  if (!value || value.startsWith("-")) throw new Error(name + " requires a path");
  return value;
}

const rootDir = fileURLToPath(new URL("../", import.meta.url));
const requestedBuildDir = flagValue("--build-dir");
let buildDir = join(rootDir, ".nuxt-integration");
if (requestedBuildDir)
  buildDir = isAbsolute(requestedBuildDir) ? requestedBuildDir : join(rootDir, requestedBuildDir);
const outputDir = join(buildDir, "output");
if (!process.argv.includes("--built")) {
  const nuxt = await loadNuxt({
    cwd: rootDir,
    dev: false,
    overrides: {
      buildDir,
      appConfig: { featuredTrack: JSON.parse(process.env.TEST_FEATURED_TRACK ?? "{}") },
      nitro: { preset: "node-listener", serveStatic: true, output: { dir: outputDir } },
    },
  });
  try {
    await buildNuxt(nuxt);
  } finally {
    await nuxt.close();
  }
}
if (process.argv.includes("--build-only")) process.exit(0);
// Keep homepage renders in the HTTP suite independent of GitHub.
const request = globalThis.fetch;
globalThis.fetch = (input, init) =>
  input === "https://api.github.com/repos/startodel/startodel"
    ? Promise.resolve(Response.json({ stargazers_count: 42 }))
    : request(input, init);

const { listener } = await import(pathToFileURL(join(outputDir, "server/index.mjs")).href);
const server = createServer(listener);
process.on("message", ({ clock }) => {
  mock.timers.reset();
  if (clock) mock.timers.enable({ apis: ["Date"], now: new Date(clock) });
  process.send({ clock });
});
server.listen(0, "127.0.0.1", () => process.send({ port: server.address().port }));
process.on("disconnect", () => server.close(() => process.exit(0)));
