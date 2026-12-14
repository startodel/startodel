export const runtime = { id: "node-26", version: "26.15.0", commands: ["run", "test"] } as const;
export const maxima = {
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
  runtime: typeof runtime.id;
  version: typeof runtime.version;
  stdin: string;
  command?: (typeof runtime.commands)[number];
  files: RunFile[];
  limits: Partial<typeof maxima>;
}

export type Run = Required<RunRequest> & { limits: typeof maxima };

function check(condition: unknown): asserts condition {
  if (!condition) throw new Error("Invalid run request");
}

function record(value: unknown, keys: string[]): asserts value is Record<string, unknown> {
  check(value && typeof value === "object" && !Array.isArray(value));
  check(Object.keys(value).every((key) => keys.includes(key)));
}

export function parseRun(input: unknown): Run {
  record(input, ["runtime", "version", "files", "stdin", "command", "limits"]);
  const { runtime: id, version, stdin, command = "run", files, limits: requested } = input;
  check(id === runtime.id && version === runtime.version);
  check(command === "run" || command === "test");
  check(typeof stdin === "string" && Buffer.byteLength(stdin) <= 65536);
  record(requested, Object.keys(maxima));
  const limits = { ...maxima };
  for (const [key, value] of Object.entries(requested)) {
    check(typeof value === "number" && Number.isSafeInteger(value) && value > 0);
    const name = key as keyof typeof maxima;
    limits[name] = Math.min(value, maxima[name]);
  }
  check(Array.isArray(files) && files.length >= 1 && files.length <= 8);
  const paths = new Set<string>();
  let total = 0;
  for (const file of files as unknown[]) {
    record(file, ["path", "content", "encoding", "role"]);
    const { path, content, encoding = "utf8", role } = file;
    check(typeof path === "string" && Buffer.byteLength(path) <= 1024 && !paths.has(path));
    check(!/^[a-z]:/i.test(path) && !path.includes("\\") && !path.includes("\0"));
    check(
      path
        .split("/")
        .every((part) => part && part !== "." && part !== ".." && Buffer.byteLength(part) <= 255),
    );
    for (const other of paths)
      check(!path.startsWith(other + "/") && !other.startsWith(path + "/"));
    paths.add(path);
    check(role === undefined || role === "entry" || (command === "test" && role === "test"));
    check(typeof content === "string" && (encoding === "utf8" || encoding === "base64"));
    const bytes = Buffer.from(content, encoding);
    if (encoding === "base64") check(bytes.toString("base64") === content);
    const length = encoding === "base64" ? bytes.length : content.length;
    total += length;
    check(length <= 12000 && total <= 50000 && bytes.length <= limits.fileBytes);
  }
  if (command === "test") check(files.some((f) => f.role === "test"));
  else if (files.length > 1) check(files.filter((f) => f.role === "entry").length === 1);
  return { runtime: id, version, stdin, command, files, limits };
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
