import { readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { parseRun } from "./contract.ts";
import type { Run } from "./contract.ts";

export const image =
  "node:26.15.0-bookworm-slim@sha256:4a5807762790d6e489c993634938788d597859e636be4c5219f4f3690119ba2f";
export const label = "com.startodel.runner";
export type SandboxRuntime = "runsc" | "runc";
export interface EngineInfo {
  Runtimes: Record<string, unknown>;
}

export function selectRuntime(info: EngineInfo, env = process.env): SandboxRuntime {
  if (env.RUNNER_TEST_ALLOW_RUNC === "1") {
    if (env.NODE_ENV !== "test" || !Object.hasOwn(info.Runtimes, "runc"))
      throw new Error("runc is only allowed in tests");
    console.warn(
      "WARNING: TEST ONLY. Using runc without gVisor isolation. Never run untrusted code here.",
    );
    return "runc";
  }
  if (!Object.hasOwn(info.Runtimes, "runsc")) throw new Error("Required runsc runtime is missing");
  return "runsc";
}

const bootstrap = readFileSync(new URL("./sandbox.cjs", import.meta.url), "utf8");

// On de2, idle Node used 33–36 cgroup PIDs under runsc and 7 under runc.
// The runsc spawn limits fit a base of 38 plus about 2 PIDs per child.
const runcIdlePids = 7;
const runscBasePids = 38;
const runscPidsPerChild = 2;

export function createBody(run: Run, runtime: SandboxRuntime) {
  const { wallMs, cpuMs, memoryBytes, pids, fileBytes } = run.limits;
  const seconds = Math.ceil(cpuMs / 1000);
  // tmpfs exists only after start. Pass bounded data arguments below Linux's per-argument limit.
  const data = Buffer.from(JSON.stringify(run))
    .toString("base64")
    .match(/.{1,64000}/g)!;
  return {
    Image: image,
    User: "1000:1000",
    Labels: { [label]: "1" },
    WorkingDir: "/tmp",
    Entrypoint: ["/usr/local/bin/node"],
    Cmd: ["--input-type=commonjs", "-e", bootstrap, "--", ...data],
    HostConfig: {
      Runtime: runtime,
      CgroupnsMode: "private",
      Init: false,
      NetworkMode: "none",
      ReadonlyRootfs: true,
      Privileged: false,
      Tmpfs: { "/tmp": "rw,nosuid,nodev,noexec,size=16m,mode=1777" },
      CapDrop: ["ALL"],
      SecurityOpt: ["no-new-privileges"],
      PidsLimit:
        runtime === "runsc"
          ? runscBasePids + runscPidsPerChild * Math.max(0, pids - runcIdlePids)
          : pids,
      Memory: memoryBytes,
      MemorySwap: memoryBytes,
      NanoCpus: Math.max(10000000, Math.floor(1e9 * Math.min(1, cpuMs / wallMs))),
      Ulimits: [
        { Name: "fsize", Soft: fileBytes, Hard: fileBytes },
        { Name: "cpu", Soft: seconds, Hard: seconds + 1 },
      ],
      LogConfig: { Type: "json-file", Config: { "max-size": "1m", "max-file": "2" } },
    },
  };
}

// Reconstruct the entire create request. This also rejects unknown or differently cased options.
export function permittedCreate(body: unknown, runtime: SandboxRuntime) {
  try {
    const data = (body as { Cmd: string[] }).Cmd.slice(4).join("");
    const run = parseRun(JSON.parse(Buffer.from(data, "base64").toString("utf8")));
    return isDeepStrictEqual(body, createBody(run, runtime));
  } catch {
    return false;
  }
}
