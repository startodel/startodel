export const NODE_RUNTIME = { id: "node-26", version: "26.15.0" } as const;

/** Node strips erasable TypeScript syntax when the entry has a TypeScript extension. */
export function nodeEntryPath(language: string) {
  const name = language.trim().toLowerCase();
  if (name === "typescript") return "main.ts";
  if (name === "javascript") return "main.js";
  if (/^[cm]?[jt]s$/.test(name)) return "main." + name;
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
  role?: "entry" | "test";
}

export interface RunRequest {
  runtime: typeof NODE_RUNTIME.id;
  version: typeof NODE_RUNTIME.version;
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
  | { status: "not_verified" };

export function compareExpectedOutput(expected: string, result: RunResult): OutputCheck {
  const { stdout, exitCode } = result;
  if (
    result.status !== "ok" ||
    exitCode === null ||
    result.signal !== null ||
    result.stdoutTruncated ||
    result.stderrTruncated
  )
    return { status: "not_verified" };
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
