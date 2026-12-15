import type { RunFile, RunLimits, RunRequest } from "@startodel/core";

export const runtime = { id: "node-26", version: "26.15.0", commands: ["run", "test"] } as const;
export const maxima: RunLimits = {
  wallMs: 5000,
  cpuMs: 3000,
  memoryBytes: 256 * 1024 * 1024,
  pids: 64,
  stdoutBytes: 65536,
  stderrBytes: 65536,
  fileBytes: 1024 * 1024,
};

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
    check(role === undefined || role === "entry" || (command === "test" && role === "test"));
    check(
      typeof content === "string" &&
        (encoding === undefined || encoding === "utf8" || encoding === "base64"),
    );
    const bytes = Buffer.from(content, encoding);
    if (encoding === "base64") check(bytes.toString("base64") === content);
    const length = encoding === "base64" ? bytes.length : content.length;
    total += length;
    check(length <= 12000 && total <= 50000 && bytes.length <= limits.fileBytes);
    return { path, content, encoding, role };
  });
  if (command === "test") check(files.some((f) => f.role === "test"));
  else if (files.length > 1) check(files.filter((f) => f.role === "entry").length === 1);
  return { runtime: id, version, stdin, command, files, limits };
}
