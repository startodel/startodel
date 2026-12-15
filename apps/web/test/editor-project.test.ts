import { expect, test } from "vite-plus/test";
import { editorTypes } from "../build-editor-types.mjs";
import { createProject } from "../app/editor/project";

const types = editorTypes();

test("Node imports, ESM top-level await and relative TypeScript files share one project", () => {
  const project = createProject(types, {
    "main.ts": `import { readFileSync } from 'node:fs'
import { statSync } from 'fs'
import { Worker } from 'node:worker_threads'
import { Readable } from 'node:stream'
import { size } from './lib/size.ts'
const stream: Readable = Readable.from([readFileSync('input')])
const bytes: number = await size(statSync('input'))
new Worker(new URL('./worker.js', import.meta.url))`,
    "lib/size.ts":
      "import type { Stats } from 'node:fs'\nexport const size = (file: Stats) => file.size",
    input: "data",
  });
  expect(project.diagnostics("main.ts")).toEqual([]);
  project.update("lib/size.ts", "export const size = (file: unknown) => 'large'");
  expect(project.diagnostics("main.ts")).toMatchObject([
    { severity: "error", message: expect.stringMatching(/string.*number/) },
  ]);
});

test("hover gives the signature, JSDoc and UTF-16 destination of an imported function", () => {
  const project = createProject(types, {
    "main.ts": "import { twice } from './math.ts'\ntwice(3)",
    "math.ts": "/** Double 🎲 */\r\nexport function twice(n: number) { return n * 2 }",
  });
  const info = project.inspect("main.ts", 35);
  expect(info?.signature).toContain("twice(n: number): number");
  expect(info?.documentation).toBe("Double 🎲");
  expect(info?.definition).toEqual({ path: "math.ts", position: 33 });
  expect(info).toMatchObject({ from: 34, to: 39 });
});

test("TypeScript completions use CodeMirror icons for local names and members", () => {
  const file = "main.ts";
  const code = "const total = 42\n";
  const project = createProject(types, { [file]: code });
  expect(project.complete(file, code.length)).toContainEqual({ label: "total", type: "variable" });
  const member = code + "total.";
  project.update(file, member);
  expect(project.complete(file, member.length)).toContainEqual({
    label: "toFixed",
    type: "method",
  });
});

test("JavaScript infers members across files and reports syntax errors without strict type checks", () => {
  const project = createProject(types, {
    "main.mjs": "import { title } from './lib.js'\nlet value = 0; value = title;\ntitle.trim()",
    "lib.js": "export const title = 'Hello'",
  });
  expect(project.diagnostics("main.mjs")).toEqual([]);
  project.update("main.mjs", "import { title } from './lib.js'\ntitle.");
  expect(project.complete("main.mjs", 39)).toContainEqual({ label: "trim", type: "method" });
  expect(project.diagnostics("main.mjs")).toMatchObject([{ from: 39, to: 39, source: "TS1003" }]);
});

test("CommonJS sees Node declarations and can opt into type diagnostics", () => {
  const file = "main.cjs";
  const code = "const fs = require('fs')\nfs.readFileSync(42, 'utf8')";
  const project = createProject(types, { [file]: code });
  expect(project.inspect(file, 31)?.signature).toContain("readFileSync");
  expect(project.diagnostics(file)).toEqual([]);
  project.update(file, "// @ts-check\n" + code.replace("42", "false"));
  expect(project.diagnostics(file)).toMatchObject([{ message: expect.stringMatching(/overload/) }]);
});
