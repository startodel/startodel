import { expect, test } from "vite-plus/test";
import { readOutput, result } from "../src/output.ts";
import { maxima } from "../src/contract.ts";

function frame(message: object) {
  const data = Buffer.from(JSON.stringify({ tag: "fixture", ...message }) + "\n");
  const header = Buffer.alloc(8);
  header[0] = 1;
  header.writeUInt32BE(data.length, 4);
  return Buffer.concat([header, data]);
}
const usage = { cpu: 23, memory: 50000, exitCode: 17, signal: null };

test("a nonzero exit is normal, including exits that resemble signals", async () => {
  const stream = Buffer.concat([
    frame({ stdout: "aGk=" }),
    frame({ stderr: "YQ==" }),
    frame({ ...usage, exitCode: 137 }),
  ]);
  const output = await readOutput(
    [stream.subarray(0, 5), stream.subarray(5, 14), stream.subarray(14)],
    maxima,
  );
  expect(result(output, 50)).toEqual({
    status: "ok",
    exitCode: 137,
    signal: null,
    stdout: "hi",
    stderr: "a",
    stdoutTruncated: false,
    stderrTruncated: false,
    time: { wall: 50, cpu: 23 },
    memory: 50000,
  });
});

test("signals, missing evidence, wall time and Engine OOM take distinct paths", async () => {
  const output = await readOutput([frame({ ...usage, exitCode: null, signal: "SIGTERM" })], maxima);
  expect(result(output, 100)).toMatchObject({ status: "error", exitCode: null, signal: "SIGTERM" });
  expect(result(output, 100, "timeout")).toMatchObject({ status: "timeout", signal: "SIGKILL" });
  expect(result(output, 100, "memory_limit")).toMatchObject({
    status: "memory_limit",
    signal: "SIGKILL",
  });
  expect(result(await readOutput([], maxima), 100).status).toBe("error");
});

test("only explicit OOM evidence in the final supervisor record explains SIGKILL", async () => {
  const end = { ...usage, exitCode: null, signal: "SIGKILL" };
  for (const [extra, expected] of [
    [{ oomKilled: true }, "memory_limit"],
    [{}, "error"],
    [{ oomKilled: false }, "error"],
  ] as const) {
    const output = await readOutput([frame({ ...end, ...extra })], maxima);
    expect(result(output, 100)).toMatchObject({
      status: expected,
      exitCode: null,
      signal: "SIGKILL",
    });
  }
  const timed = await readOutput([frame({ ...end, signal: "SIGXCPU", oomKilled: true })], maxima);
  expect(result(timed, 100)).toMatchObject({ status: "timeout", signal: "SIGXCPU" });
});

test.each(["stdout", "stderr"] as const)("stops consuming logs at the %s byte cap", async (key) => {
  function* logs() {
    yield frame({ [key]: Buffer.from("toolong").toString("base64") });
    throw new Error("read after truncation");
  }
  const output = await readOutput(logs(), { ...maxima, [key + "Bytes"]: 3 });
  expect(result(output, 10)).toMatchObject({
    status: "output_limit",
    [key]: "too",
    [key + "Truncated"]: true,
  });
});

test("the aggregate CPU budget also stops a command before wall time", async () => {
  function* logs() {
    yield frame({ cpu: 51, memory: 40000 });
    throw new Error("read after CPU limit");
  }
  const output = await readOutput(logs(), { ...maxima, cpuMs: 50 });
  expect(result(output, 120)).toMatchObject({ status: "timeout", signal: "SIGKILL" });
});

test("a foreign record in the log stream cannot supply a termination result", async () => {
  const stream = [frame({ cpu: 1, memory: 40000 }), frame({ ...usage, tag: "other" })];
  await expect(readOutput(stream, maxima)).rejects.toThrow("Unexpected sandbox record");
});
