import { createHmac } from "node:crypto";
import type { RequestEvent } from "nuxt/server";
import { z } from "zod";
import { admission } from "../../../runner/src/admission";
import type { RunRequest, RunResult } from "../../../runner/src/contract";
import { requireUser } from "../utils/require-user";

const result = z.object({
  status: z.enum(["ok", "error", "timeout", "memory_limit", "output_limit"]),
  stdout: z.string(),
  stderr: z.string(),
  stdoutTruncated: z.boolean(),
  stderrTruncated: z.boolean(),
  exitCode: z.int().nullable(),
  signal: z.string().nullable(),
  time: z.object({ wall: z.number().nonnegative(), cpu: z.number().nonnegative() }),
  memory: z.number().nonnegative(),
});

interface Config {
  runnerUrl: string;
  runnerSecret: string;
  runnerConcurrency: number;
  runnerPerMinute: number;
}

function failure(status: number) {
  if (status === 429) return new Error("Runner rate limit exceeded");
  if (status === 503) return new Error("Runner busy");
  if ([400, 413, 415].includes(status)) return new Error("Runner request invalid");
  return new Error("Runner unavailable");
}

export function createRunnerClient(config: Config, send: typeof fetch = fetch) {
  const { runnerUrl, runnerSecret } = config;
  const admit = admission(config.runnerConcurrency, config.runnerPerMinute);
  return async (userId: string, request: RunRequest): Promise<RunResult> => {
    if (!runnerUrl || !runnerSecret) throw new Error("Runner not configured");
    const subject = createHmac("sha256", runnerSecret).update(userId).digest("hex");
    const release = admit(subject);
    if (typeof release === "number") throw failure(release);
    try {
      const response = await send(runnerUrl + "/v1/runs", {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(30000),
        headers: {
          authorization: "Bearer " + runnerSecret,
          "x-runner-subject": subject,
          "content-type": "application/json",
        },
        body: JSON.stringify(request),
      }).catch(() => null);
      if (!response?.ok) throw failure(response?.status ?? 0);
      const parsed = result.safeParse(await response.json().catch(() => null));
      if (!parsed.success) throw failure(502);
      return parsed.data;
    } finally {
      release();
    }
  };
}

let run: ReturnType<typeof createRunnerClient> | undefined;

export async function runForSession(event: RequestEvent, request: RunRequest) {
  const userId = await requireUser(event);
  run ??= createRunnerClient(useRuntimeConfig());
  return run(userId, request);
}
