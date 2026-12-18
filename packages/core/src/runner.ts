import type { ExerciseTask } from "./content.ts";
import { MAX_CODE_FILE_LENGTH, MAX_CODE_GROUP_LENGTH } from "./lesson-limits.ts";

export const NODE_RUNTIME = {
  id: "node-26",
  version: "26.15.0",
  image:
    "node:26.15.0-bookworm-slim@sha256:4a5807762790d6e489c993634938788d597859e636be4c5219f4f3690119ba2f",
  commands: ["run", "test"],
} as const;
export const PYTHON_RUNTIME = {
  id: "python-3.15",
  version: "3.15.3",
  image:
    "python:3.15.3-slim-bookworm@sha256:703fe652e2a2e47adbeaad9e7513221004a80f013c7c2e01a5ddccf2854c43cc",
  commands: ["run", "test"],
} as const;
export const RUNTIMES = { [NODE_RUNTIME.id]: NODE_RUNTIME, [PYTHON_RUNTIME.id]: PYTHON_RUNTIME };
export type RuntimeId = keyof typeof RUNTIMES;

/** Node strips erasable TypeScript syntax when the entry has a TypeScript extension. */
export function runtimeEntry(language: string) {
  const name = language.trim().toLowerCase();
  if (name === "python" || name === "py") return { runtime: PYTHON_RUNTIME.id, path: "main.py" };
  const extension = name === "typescript" ? "ts" : name === "javascript" ? "js" : name;
  if (/^[cm]?[jt]s$/.test(extension))
    return { runtime: NODE_RUNTIME.id, path: "main." + extension };
}

export function programEntry(path: string) {
  const extension = /\.([cm]?[jt]s|py)$/.exec(path)?.[1];
  return extension ? runtimeEntry(extension) : undefined;
}

export interface RunLimits {
  wallMs: number;
  cpuMs: number;
  memoryBytes: number;
  pids: number;
  stdoutBytes: number;
  stderrBytes: number;
  fileBytes: number;
}

export const RUN_LIMITS: RunLimits = {
  wallMs: 5000,
  cpuMs: 3000,
  memoryBytes: 256 * 1024 * 1024,
  pids: 64,
  stdoutBytes: 65536,
  stderrBytes: 65536,
  fileBytes: 1024 * 1024,
};

export const MAX_EXPECTED_OUTPUT_BYTES = RUN_LIMITS.stdoutBytes;

export interface RunFile {
  path: string;
  content: string;
  encoding?: "utf8" | "base64";
  role?: "entry" | "test" | "hidden";
}

export interface RunRequest {
  runtime: RuntimeId;
  version: (typeof RUNTIMES)[RuntimeId]["version"];
  stdin: string;
  command?: "run" | "test";
  files: RunFile[];
  limits?: Partial<RunLimits>;
}

export interface RunResult {
  status: "ok" | "timeout" | "memory_limit" | "output_limit" | "error";
  stdout: string;
  stderr: string;
  stdoutTruncated: boolean;
  stderrTruncated: boolean;
  exitCode: number | null;
  signal: string | null;
  time: { wall: number; cpu: number };
  memory: number;
}

export type OutputCheck =
  | { status: "match"; exitCode?: number }
  | { status: "mismatch"; diff: string; exitCode?: number }
  | { status: "not_verified"; reason?: string };

function unverifiedReason(result: RunResult): string {
  if (result.status !== "ok") return result.status;
  if (result.signal !== null) return "signal";
  if (result.stdoutTruncated) return "stdout_truncated";
  if (result.stderrTruncated) return "stderr_truncated";
  return "no_exit_code";
}

export function compareExpectedOutput(expected: string, result: RunResult): OutputCheck {
  const { stdout, exitCode } = result;
  if (
    result.status !== "ok" ||
    exitCode === null ||
    result.signal !== null ||
    result.stdoutTruncated ||
    result.stderrTruncated
  )
    return { status: "not_verified", reason: unverifiedReason(result) };
  const exit = exitCode === 0 ? {} : { exitCode };
  if (expected === stdout) return { status: "match", ...exit };

  // Keep the first difference visible even at the end of one very long line.
  let line = 1;
  let start = 0;
  let offset = 0;
  while (expected[offset] === stdout[offset]) {
    if (expected[offset] === "\n") {
      line++;
      start = offset + 1;
    }
    offset++;
  }
  function excerpt(text: string) {
    const newline = text.indexOf("\n", offset);
    const end = newline < 0 ? text.length : newline + 1;
    const left = Math.max(start, offset - 12);
    const right = Math.min(end, offset + 16);
    return (
      (left > start ? "…" : "") + JSON.stringify(text.slice(left, right)) + (right < end ? "…" : "")
    );
  }
  return {
    status: "mismatch",
    diff: `Line ${line}, expected ${excerpt(expected)}, actual ${excerpt(stdout)}`,
    ...exit,
  };
}

export function programRunRequest(runtime: RuntimeId, files: RunFile[], stdin: string): RunRequest {
  return {
    runtime,
    version: RUNTIMES[runtime].version,
    command: "run",
    files,
    stdin,
    limits: RUN_LIMITS,
  };
}

export function exerciseRunRequest(
  authored: ExerciseTask["files"],
  edits: Record<string, string>,
  runtime: RuntimeId | undefined,
): RunRequest | undefined {
  if (!runtime) return;
  const files: RunFile[] = [];
  let starters = 0;
  let length = 0;
  // Run visible tests first. No Hidden Test has entered the sandbox children
  // when the supervisor captures the visible diagnostics.
  for (const file of authored) {
    const { role, path } = file;
    if (role === "solution") continue;
    let content = file.content;
    if (role === "starter") {
      if (!Object.hasOwn(edits, path)) return;
      content = edits[path]!;
      starters++;
    }
    length += content.length;
    if (content.length > MAX_CODE_FILE_LENGTH || length > MAX_CODE_GROUP_LENGTH) return;
    if (role === "hiddenTest") continue;
    files.push({ path, content, ...(role === "test" && { role: "test" as const }) });
  }
  if (starters !== Object.keys(edits).length) return;
  for (const { role, path, content } of authored)
    if (role === "hiddenTest") files.push({ path, content, role: "hidden" });
  return {
    runtime,
    version: RUNTIMES[runtime].version,
    command: "test",
    stdin: "",
    files,
    limits: RUN_LIMITS,
  };
}
