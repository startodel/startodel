import type { RunResult } from "@startodel/core";
import type { Run } from "./contract.ts";

type Logs = AsyncIterable<Buffer> | Iterable<Buffer>;

// Engine v1.47 non-TTY logs have an eight-byte header per frame. Neither HTTP
// chunks nor Engine frames need to coincide with the supervisor's lines.
async function* lines(logs: Logs) {
  let pending: Buffer = Buffer.alloc(0);
  let line = "";
  for await (const chunk of logs) {
    pending = Buffer.concat([pending, chunk]);
    while (pending.length >= 8) {
      const size = pending.readUInt32BE(4);
      if (pending[0] !== 1 || size > 65536) throw new Error("Invalid sandbox frame");
      if (pending.length < size + 8) break;
      line += pending.toString("utf8", 8, 8 + size);
      pending = pending.subarray(8 + size);
      let end;
      while ((end = line.indexOf("\n")) !== -1) {
        yield JSON.parse(line.slice(0, end));
        line = line.slice(end + 1);
      }
      if (line.length > 65536) throw new Error("Oversized sandbox record");
    }
  }
  if (pending.length || line) throw new Error("Incomplete logs");
}

export function emptyOutput() {
  return {
    stdout: Buffer.alloc(0) as Buffer,
    stderr: Buffer.alloc(0) as Buffer,
    stdoutTruncated: false,
    stderrTruncated: false,
    exitCode: null as number | null,
    signal: null as string | null,
    cpuExceeded: false,
    oomKilled: false,
    cpu: 0,
    memory: 0,
  };
}

export async function readOutput(logs: Logs, limits: Run["limits"], output = emptyOutput()) {
  let tag: string | undefined;
  for await (const record of lines(logs)) {
    tag ??= record.tag;
    if (typeof tag !== "string" || record.tag !== tag) throw new Error("Unexpected sandbox record");
    if (Number.isFinite(record.cpu) && Number.isFinite(record.memory)) {
      output.cpu = record.cpu;
      output.memory = record.memory;
      if (output.cpu > limits.cpuMs) {
        output.cpuExceeded = true;
        break;
      }
      if (Object.hasOwn(record, "exitCode")) output.oomKilled = record.oomKilled === true;
      if (Number.isInteger(record.exitCode)) output.exitCode = record.exitCode;
      if (typeof record.signal === "string") output.signal = record.signal;
      continue;
    }
    const key = typeof record.stdout === "string" ? "stdout" : "stderr";
    const bytes = Buffer.from(record[key], "base64");
    const remaining = limits[`${key}Bytes`] - output[key].length;
    output[key] = Buffer.concat([output[key], bytes.subarray(0, remaining)]);
    if (bytes.length > remaining) {
      output[`${key}Truncated`] = true;
      break;
    }
  }
  return output;
}

export function result(
  output: ReturnType<typeof emptyOutput>,
  wall: number,
  failure?: "memory_limit" | "timeout" | "error",
): RunResult {
  const { stdout, stderr, stdoutTruncated, stderrTruncated, cpu, memory, exitCode, signal } =
    output;
  const status =
    failure ??
    (stdoutTruncated || stderrTruncated
      ? "output_limit"
      : output.cpuExceeded || signal === "SIGXCPU"
        ? "timeout"
        : output.oomKilled
          ? "memory_limit"
          : exitCode === null
            ? "error"
            : "ok");
  const killed = status === "output_limit" || status === "timeout" || status === "memory_limit";
  return {
    status,
    stdout: stdout.toString(),
    stderr: stderr.toString(),
    stdoutTruncated,
    stderrTruncated,
    time: { wall, cpu },
    memory,
    exitCode: killed ? null : exitCode,
    signal: killed ? (signal === "SIGXCPU" ? signal : "SIGKILL") : signal,
  };
}
