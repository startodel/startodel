import { execFileSync } from "node:child_process";
import { expect, test } from "vite-plus/test";

test("the screenshot fixture loads the database package in native Node", () => {
  expect(() =>
    execFileSync(process.execPath, ["--input-type=module", "-e", 'import "@startodel/db"'], {
      cwd: new URL("../apps/web", import.meta.url),
      stdio: "pipe",
    }),
  ).not.toThrow();
});
