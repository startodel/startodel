import { globSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

// Follow the pinned packages, including Node's own fetch types, without shipping
// browser globals, old compiler variants or a package resolver to the learner.
export function editorTypes() {
  const web = createRequire(import.meta.url);
  const node = web.resolve("@types/node/package.json");
  const undici = createRequire(node).resolve("undici-types/package.json");
  const lib = dirname(web.resolve("typescript"));
  const files = {};
  function addLib(name) {
    const file = "lib." + name + ".d.ts";
    if (files["/" + file]) return;
    const source = readFileSync(join(lib, file), "utf8");
    files["/" + file] = source;
    for (const [, ref] of source.matchAll(/\/\/\/ <reference lib="([^"]+)"/g)) addLib(ref);
  }
  addLib("es2025");
  for (const [name, manifest] of [
    ["@types/node", node],
    ["undici-types", undici],
  ]) {
    const cwd = dirname(manifest);
    for (const file of globSync("**/*.d.ts", { cwd, exclude: ["ts*/**"] })) {
      files["/node_modules/" + name + "/" + file] = readFileSync(join(cwd, file), "utf8");
    }
  }
  addLib("esnext.disposable");
  return files;
}
