import { exerciseRunRequest, type ExerciseTask } from "@startodel/core";

export const workerTask: Pick<ExerciseTask, "files" | "checks"> = {
  files: [
    { path: "main.mjs", role: "starter", content: "" },
    {
      path: "worker.mjs",
      role: "readonly",
      content: `import { parentPort } from "node:worker_threads";
        parentPort.postMessage(process.execArgv);`,
    },
    {
      path: "check.mjs",
      role: "test",
      content: `import test from "node:test";
        import assert from "node:assert/strict";
        import { once } from "node:events";
        import { start } from "./main.mjs";
        test("worker", async () => {
          const [args] = await once(start(), "message");
          assert.deepEqual(process.execArgv, []);
          assert.deepEqual(args, []);
        });`,
    },
  ],
  checks: [{ id: "worker", visibility: "visible", title: "Worker", onFail: "Check the worker." }],
};

export const workerRequest = exerciseRunRequest(
  workerTask.files,
  {
    "main.mjs": `import { Worker } from "node:worker_threads";
      export const start = () => new Worker(new URL("./worker.mjs", import.meta.url));`,
  },
  "node-26",
)!;
