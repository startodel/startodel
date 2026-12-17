import type { RunResult } from "@startodel/core";
import type { Run } from "./contract.ts";
import { RUNTIMES } from "./contract.ts";
import {
  MissingImageError,
  engine,
  inspectImage,
  jsonBody,
  listSandboxes,
  logPath,
} from "./engine.ts";
import { emptyOutput, readOutput, result } from "./output.ts";
import { createBody } from "./policy.ts";
import type { SandboxRuntime } from "./policy.ts";

export async function checkImage(host: string, id: Run["runtime"]) {
  const { image } = RUNTIMES[id];
  try {
    (await engine(host, "GET", inspectImage(id))).resume();
    return "ready";
  } catch (error) {
    // Log the configured pin only, never raw Engine errors or request details.
    if (error instanceof MissingImageError) {
      console.error("Missing pinned sandbox image: " + image);
      return "missing";
    }
    console.error("Cannot inspect pinned sandbox image: " + image);
    return "unavailable";
  }
}

async function removeContainer(host: string, base: string) {
  try {
    (await engine(host, "DELETE", base + "?force=true")).resume();
    return true;
  } catch (error) {
    console.error(error instanceof Error ? error.name : "Error");
    return false;
  }
}

export async function sweep(host: string) {
  const containers: { Id: string }[] = await jsonBody(await engine(host, "GET", listSandboxes));
  let removed = 0;
  for (const { Id } of containers) {
    if (/^[a-f0-9]{64}$/.test(Id) && (await removeContainer(host, "/containers/" + Id))) removed++;
  }
  return removed;
}

export async function execute(host: string, runtime: SandboxRuntime, run: Run): Promise<RunResult> {
  const output = emptyOutput();
  const controller = new AbortController();
  const { signal } = controller;
  let base: string | undefined;
  let timer: NodeJS.Timeout | undefined;
  let start = performance.now();
  const elapsed = () => Math.round(performance.now() - start);
  try {
    if ((await checkImage(host, run.runtime)) !== "ready")
      return result(output, elapsed(), "error");
    const body = Buffer.from(JSON.stringify(createBody(run, runtime)));
    const { Id } = await jsonBody(await engine(host, "POST", "/containers/create", body));
    if (typeof Id !== "string" || !/^[a-f0-9]{64}$/.test(Id))
      throw new Error("Missing container ID");
    base = "/containers/" + Id;
    (await engine(host, "POST", base + "/start")).resume();
    start = performance.now();
    timer = setTimeout(() => controller.abort(), run.limits.wallMs);

    const wait = engine(host, "POST", base + "/wait", undefined, signal).then(async (response) => {
      const { StatusCode, Error: failure } = await jsonBody(response);
      if (response.headers["x-runner-oom-killed"] === "1") return "memory_limit";
      if (StatusCode !== 0 || failure) return "error";
    });
    const logs = engine(host, "GET", base + logPath, undefined, signal).then((response) =>
      readOutput(response, run.limits, output),
    );
    // Stop immediately on overflow, even if the command never exits.
    const first = await Promise.race([logs, wait]);
    if (first === "memory_limit") return result(output, elapsed(), first);
    await logs;
    if (output.stdoutTruncated || output.stderrTruncated || output.cpuExceeded || output.oomKilled)
      return result(output, elapsed());
    const failure = await wait;
    return result(output, elapsed(), failure);
  } catch (error) {
    console.error(error instanceof Error ? error.name : "Error");
    return result(output, elapsed(), signal.aborted ? "timeout" : "error");
  } finally {
    clearTimeout(timer);
    controller.abort();
    if (base) await removeContainer(host, base);
  }
}
