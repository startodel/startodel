import type { RunFile, RunLimits, RunRequest } from "@startodel/core";

// Local copies. The image does not install @startodel/core.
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

export const maxima: RunLimits = {
  wallMs: 5000,
  cpuMs: 3000,
  memoryBytes: 256 * 1024 * 1024,
  pids: 64,
  stdoutBytes: 65536,
  stderrBytes: 65536,
  fileBytes: 1024 * 1024,
};
export const maxFileLength = 12_000;
export const maxGroupLength = 50_000;

export type Run = Required<RunRequest> & { limits: RunLimits };

function check(condition: unknown): asserts condition {
  if (!condition) throw new Error("Invalid run request");
}

function record(value: unknown, keys: string[]): asserts value is Record<string, unknown> {
  check(value && typeof value === "object" && !Array.isArray(value));
  check(Object.keys(value).every((key) => keys.includes(key)));
}

export function parseRun(input: unknown): Run {
  record(input, ["runtime", "version", "files", "stdin", "command", "limits"]);
  const {
    runtime: id,
    version,
    stdin,
    command = "run",
    files: inputs,
    limits: requested = {},
  } = input;
  const runtime = Object.values(RUNTIMES).find((r) => r.id === id && r.version === version);
  check(runtime);
  check(command === "run" || command === "test");
  check(typeof stdin === "string" && Buffer.byteLength(stdin) <= 65536);
  record(requested, Object.keys(maxima));
  const limits = { ...maxima };
  for (const [key, value] of Object.entries(requested)) {
    check(typeof value === "number" && Number.isSafeInteger(value) && value > 0);
    const name = key as keyof typeof maxima;
    limits[name] = Math.min(value, maxima[name]);
  }
  check(Array.isArray(inputs) && inputs.length >= 1 && inputs.length <= 8);
  const paths = new Set<string>();
  let total = 0;
  const files = inputs.map((file: unknown): RunFile => {
    record(file, ["path", "content", "encoding", "role"]);
    const { path, content, encoding, role } = file;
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
    check(
      role === undefined ||
        role === "entry" ||
        (command === "test" && (role === "test" || role === "hidden")),
    );
    check(
      typeof content === "string" &&
        (encoding === undefined || encoding === "utf8" || encoding === "base64"),
    );
    const bytes = Buffer.from(content, encoding);
    if (encoding === "base64") check(bytes.toString("base64") === content);
    const length = encoding === "base64" ? bytes.length : content.length;
    total += length;
    check(length <= maxFileLength && total <= maxGroupLength && bytes.length <= limits.fileBytes);
    return { path, content, encoding, role };
  });
  if (command === "test") check(files.some((f) => f.role === "test" || f.role === "hidden"));
  else if (files.length > 1) check(files.filter((f) => f.role === "entry").length === 1);
  if (runtime.id === PYTHON_RUNTIME.id) {
    if (command === "run")
      check((files.find((f) => f.role === "entry") ?? files[0]).path.endsWith(".py"));
    for (const file of files)
      if (file.role === "test" || file.role === "hidden")
        check(/(?:^|\/)test_[A-Za-z0-9_]+\.py$/.test(file.path));
  }
  return { runtime: runtime.id, version: runtime.version, stdin, command, files, limits };
}
