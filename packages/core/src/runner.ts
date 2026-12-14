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
