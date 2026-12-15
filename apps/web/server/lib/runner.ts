import { createHmac } from "node:crypto";
import { createError, type RequestEvent } from "nuxt/server";
import { z } from "zod";
import {
  MAX_CODE_GROUP_LENGTH,
  MAX_CODE_FILE_LENGTH,
  programRunRequest,
  runtimeEntry,
  type Block,
  type RunFile,
  type RunRequest,
  type RunResult,
} from "@startodel/core";
import { perMinute } from "./rate-limit";
import { requireUser } from "../utils/require-user";

// Preserve every own key, including paths such as "__proto__" skipped by z.record.
export const runnerFiles = z.custom<Record<string, string>>(
  (value) =>
    !!value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.values(value).every(
      (code) => typeof code === "string" && code.length <= MAX_CODE_FILE_LENGTH,
    ),
);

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

export type RunPurpose = "learn" | "author";

interface Config {
  runnerUrl: string;
  runnerSecret: string;
  runnerConcurrency: number;
  runnerPerMinute: number;
  runnerAuthorPerMinute: number;
}

export function runnerConfigured(config: Config) {
  return Boolean(config.runnerUrl && config.runnerSecret);
}

export class RunnerError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
  }
}

function failure(status: number) {
  if (status === 503) return new RunnerError(503, "runner_busy", "Runner busy", 2);
  if ([400, 413, 415].includes(status))
    return new RunnerError(400, "runner_invalid", "Runner request invalid");
  return new RunnerError(503, "runner_unavailable", "Runner unavailable");
}

export function createRunnerClient(config: Config, send: typeof fetch = fetch) {
  const { runnerUrl, runnerSecret } = config;
  for (const key of ["runnerConcurrency", "runnerPerMinute", "runnerAuthorPerMinute"] as const) {
    if (!Number.isSafeInteger(config[key]) || config[key] < 1)
      throw new Error(key + " must be a positive integer");
  }
  const allow = {
    learn: perMinute(config.runnerPerMinute),
    author: perMinute(config.runnerAuthorPerMinute),
  };
  let active = 0;
  function subjectFor(userId: string, purpose: RunPurpose) {
    return createHmac("sha256", runnerSecret)
      .update(purpose === "author" ? "author:" + userId : userId)
      .digest("hex");
  }
  async function run(
    userId: string,
    request: RunRequest,
    purpose: RunPurpose,
    signal?: AbortSignal,
  ): Promise<RunResult> {
    if (!runnerConfigured(config))
      throw new RunnerError(503, "runner_unavailable", "Runner not configured");
    const subject = subjectFor(userId, purpose);
    function rateLimited(response?: Response) {
      const seconds = Number(response?.headers.get("Retry-After"));
      const retryAfterSeconds =
        Number.isSafeInteger(seconds) && seconds > 0
          ? seconds
          : Math.max(1, allow[purpose].budget(subject).resetsInSeconds);
      return new RunnerError(
        429,
        "runner_rate_limited",
        "Runner rate limit exceeded",
        retryAfterSeconds,
      );
    }
    if (active >= config.runnerConcurrency) throw failure(503);
    if (!allow[purpose](subject)) throw rateLimited();
    active++;
    try {
      const response = await send(runnerUrl + "/v1/runs", {
        method: "POST",
        redirect: "error",
        signal: signal ?? AbortSignal.timeout(30000),
        headers: {
          authorization: "Bearer " + runnerSecret,
          "x-runner-subject": subject,
          "content-type": "application/json",
        },
        body: JSON.stringify(request),
      }).catch(() => null);
      if (response?.status === 429) throw rateLimited(response);
      if (!response?.ok) throw failure(response?.status ?? 0);
      const parsed = result.safeParse(await response.json().catch(() => null));
      if (!parsed.success) throw failure(502);
      return parsed.data;
    } finally {
      active--;
    }
  }
  run.authorBudget = (userId: string) => {
    if (runnerConfigured(config)) return allow.author.budget(subjectFor(userId, "author"));
  };
  return run;
}

let run: ReturnType<typeof createRunnerClient> | undefined;

function runnerClient() {
  return (run ??= createRunnerClient(useRuntimeConfig()));
}

export function authorRunnerBudget(userId: string) {
  return runnerClient().authorBudget(userId);
}

export function runForUser(
  userId: string,
  request: RunRequest,
  purpose: RunPurpose,
  signal?: AbortSignal,
) {
  return runnerClient()(userId, request, purpose, signal);
}

export async function runForSession(event: RequestEvent, request: RunRequest) {
  try {
    return await runForUser(await requireUser(event), request, "learn");
  } catch (error) {
    if (!(error instanceof RunnerError)) throw error;
    const { status, message, code, retryAfterSeconds } = error;
    if (retryAfterSeconds) event.res.headers.set("Retry-After", String(retryAfterSeconds));
    throw createError({ status, message, data: { code, retryAfterSeconds } });
  }
}

/** Run the authored program or a Session's edits to exactly the same files. */
export function codeRunRequest(
  block: Extract<Block, { type: "code" }>,
  edits?: ({ code: string } | { files: Record<string, string> }) & { stdin?: string },
): RunRequest | undefined {
  const entry = runtimeEntry(block.language);
  if (!block.runnable || !entry || entry.runtime !== block.runtime) return;
  const files: RunFile[] = [];
  if (block.files) {
    if (edits && (!("files" in edits) || Object.keys(edits.files).length !== block.files.length))
      return;
    for (const { path, code } of block.files) {
      if (edits && !Object.hasOwn(edits.files, path)) return;
      files.push({
        path,
        content: edits ? edits.files[path]! : code,
        ...(path === block.entry && { role: "entry" as const }),
      });
    }
    if (files.reduce((sum, file) => sum + file.content.length, 0) > MAX_CODE_GROUP_LENGTH) return;
  } else {
    if (block.code === undefined || (edits && !("code" in edits))) return;
    files.push({ path: entry.path, content: edits?.code ?? block.code, role: "entry" });
  }
  return programRunRequest(block.runtime, files, edits?.stdin ?? "");
}
