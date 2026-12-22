import { setTimeout as sleep } from "node:timers/promises";
import type { UserData } from "./register";
import { authorRunnerBudget } from "../lib/runner";
import { outputCandidates, verifyOutputCandidate } from "./expected-output";
import { addProbeCounts, verifyExerciseTarget } from "./validate-exercise";
import type { Interruption } from "./track-validation";

type Jobs = UserData["verificationJobs"];
type Job = NonNullable<Awaited<ReturnType<Jobs["get"]>>>;
type Work = {
  data: UserData;
  row: Job;
  control: AbortController;
  running?: Promise<void>;
  heartbeat: ReturnType<typeof setInterval>;
  timeout: ReturnType<typeof setTimeout>;
};
function publicSummary(summary: Job["summary"]) {
  const { waiting: _waiting, ...rest } = summary;
  return rest;
}
function snapshot(row: Job) {
  const stored = row.summary.waiting;
  const waiting =
    row.status === "running" &&
    stored &&
    (stored.reason === "runner_rate_limited" || stored.reason === "runner_busy") &&
    typeof stored.resumeAt === "string"
      ? {
          reason: stored.reason,
          resumeAt: stored.resumeAt,
          retryAfterSeconds: Math.max(
            0,
            Math.ceil((Date.parse(stored.resumeAt) - Date.now()) / 1000),
          ),
        }
      : null;
  return {
    jobId: row.id,
    trackId: row.trackId,
    status: row.status,
    recheck: row.recheck,
    progress: {
      totalCodeBlocks: row.totalCodeBlocks,
      completedCodeBlocks: row.completedCodeBlocks,
      totalExercises: row.totalExercises,
      completedExercises: row.completedExercises,
    },
    currentTarget: row.currentTarget,
    summary: publicSummary(row.summary),
    waiting,
    error: row.error,
    createdAt: row.createdAt,
    startedAt: row.startedAt,
    heartbeatAt: row.heartbeatAt,
    finishedAt: row.finishedAt,
  };
}
async function waitForRunner(
  stop: Interruption,
  signal: AbortSignal,
  persist: (waiting: Job["summary"]["waiting"] | null) => Promise<void>,
) {
  signal.throwIfAborted();
  if (stop.budgetCanFit === false) throw new Error("step_exceeds_runner_budget");
  if (stop.reason !== "runner_rate_limited" && stop.reason !== "runner_busy")
    throw new Error(stop.reason);
  const waitMs = Math.max(1, stop.retryAfterSeconds ?? 1) * 1000;
  await persist({
    reason: stop.reason,
    resumeAt: new Date(Date.now() + waitMs).toISOString(),
  });
  try {
    await sleep(waitMs, undefined, { signal });
  } finally {
    if (!signal.aborted) await persist(null);
  }
}
async function runWork({ data, row, control }: Work) {
  const { signal } = control,
    jobs = data.verificationJobs;
  signal.throwIfAborted();
  if (!(await jobs.claim(row.id))) return;
  const [track, targets] = await Promise.all([
    data.checkTrackWithContent(row.trackId),
    data.verifications.trackTargets(row.trackId),
  ]);
  if (!track || !targets) throw new Error("track_removed");
  const blocks = outputCandidates(track.topics);
  const blockRows = row.recheck
    ? undefined
    : await data.verifications.blocks(blocks.map((b) => b.lessonId));
  const { summary } = row;
  const progress = {
    totalCodeBlocks: blocks.length,
    totalExercises: targets.length,
    completedCodeBlocks: 0,
    completedExercises: 0,
  };
  summary.codeBlocks.total = blocks.length;
  summary.exercises.total = targets.length;
  async function report(currentTarget: Job["currentTarget"]) {
    signal.throwIfAborted();
    if (!(await jobs.progress(row.id, { ...progress, summary, currentTarget })))
      throw new Error("job_ended");
  }
  async function persistWait(waiting: Job["summary"]["waiting"] | null) {
    if (waiting) summary.waiting = waiting;
    else delete summary.waiting;
    signal.throwIfAborted();
    if (!(await jobs.progress(row.id, { summary }))) throw new Error("job_ended");
  }
  await report(null);
  for (const block of blocks) {
    await report({ kind: "code_block_output", lessonId: block.lessonId, blockId: block.block.id });
    for (;;) {
      signal.throwIfAborted();
      const result = await verifyOutputCandidate(data, block, signal, blockRows);
      if (result.stopped) {
        await waitForRunner(result.stopped, signal, persistWait);
        continue;
      }
      if (result.cached) summary.codeBlocks.cached++;
      const bucket =
        result.status === "match"
          ? "matched"
          : result.status === "mismatch"
            ? "mismatched"
            : "notVerified";
      summary.codeBlocks[bucket]++;
      summary.codeBlocks.issues.push(...result.issues.map((issue) => ({ ...issue })));
      break;
    }
    progress.completedCodeBlocks++;
    await report(null);
  }
  const exerciseRows = row.recheck ? undefined : await data.verifications.exercises(row.trackId);
  for (const item of targets) {
    const show = (stepId?: string) =>
      report({ kind: "track_exercise", exerciseId: item.id, ...(stepId && { stepId }) });
    await show();
    const cache = exerciseRows?.get(item.id),
      s = summary.exercises;
    let findings: Record<string, unknown>[], probes, status: "passed" | "failed" | "not_verified";
    if (cache?.contentHash === item.contentHash) {
      s.cached++;
      ({ findings, probes, status } = cache);
    } else {
      let fresh = row.recheck;
      for (;;) {
        signal.throwIfAborted();
        const { result, stopped, restart } = await verifyExerciseTarget(
          data,
          item,
          signal,
          fresh,
          show,
        );
        fresh = restart;
        if (stopped) {
          await waitForRunner(stopped, signal, persistWait);
          continue;
        }
        findings = result?.findings ?? [];
        probes = result?.probes ?? [];
        status = findings.some((f) => f.code !== "exercise_not_verified")
          ? "failed"
          : findings.length
            ? "not_verified"
            : "passed";
        break;
      }
    }
    s[status === "not_verified" ? "notVerified" : status]++;
    addProbeCounts(s.probes, probes);
    if (findings.length || probes?.some((p) => p.status === "inconclusive"))
      s.findings.push({
        exerciseId: item.id,
        position: item.position,
        status,
        findings,
        probes,
        ...(cache?.contentHash === item.contentHash && { cached: true }),
      });
    progress.completedExercises++;
    await report(null);
  }
  signal.throwIfAborted();
  await jobs.finish(row.id, "completed");
}

// PostgreSQL owns the lifecycle. This process only owns the controls and a bounded queue.
export function createVerificationScheduler() {
  const live = new Map<string, Work>();
  let closing = false;
  function forget(w: Work) {
    clearInterval(w.heartbeat);
    clearTimeout(w.timeout);
    live.delete(w.row.id);
  }
  function pump() {
    if (closing) return;
    const owners = new Set([...live.values()].filter((w) => w.running).map((w) => w.data.userId));
    for (const w of live.values()) {
      if (owners.size >= 2) break;
      if (w.running || w.control.signal.aborted || owners.has(w.data.userId)) continue;
      owners.add(w.data.userId);
      w.running = runWork(w)
        .catch(async (e: unknown) => {
          const reason = w.control.signal.aborted
            ? String(w.control.signal.reason)
            : e instanceof Error &&
                ["step_exceeds_runner_budget", "runner_unavailable", "track_removed"].includes(
                  e.message,
                )
              ? e.message
              : "verification_failed";
          await w.data.verificationJobs.finish(
            w.row.id,
            reason === "canceled" ? "canceled" : "failed",
            reason === "canceled" ? null : reason,
          );
        })
        .catch(() => {
          /* Recovery marks an unavailable database row stale on the next read. */
        })
        .finally(() => {
          forget(w);
          pump();
        });
    }
  }
  async function stop(w: Work, reason: "server_restarted" | "canceled" | "job_timeout") {
    w.control.abort(reason);
    try {
      return await w.data.verificationJobs.finish(
        w.row.id,
        reason === "canceled" ? "canceled" : "failed",
        reason === "canceled" ? null : reason,
      );
    } finally {
      if (!w.running) {
        forget(w);
        pump();
      }
    }
  }
  return {
    async start(data: UserData, trackId: string, recheck = false) {
      const db = data.verificationJobs;
      await db.recover(trackId, [...live.keys()]);
      const record = await db.create(trackId, recheck);
      if (!record) return;
      const { row, deduplicated } = record;
      if (!deduplicated) {
        const w: Work = {
          row,
          data,
          control: new AbortController(),
          heartbeat: setInterval(() => {
            void db.progress(row.id).catch(() => {});
          }, 15000),
          timeout: setTimeout(() => {
            void stop(w, "job_timeout").catch(() => {});
          }, 15 * 60_000),
        };
        live.set(row.id, w);
        if (closing) await stop(w, "server_restarted");
        else pump();
      }
      return { ...snapshot(row), deduplicated };
    },
    async get(data: UserData, by: { jobId?: string; trackId?: string }) {
      const db = data.verificationJobs;
      const row = by.jobId ? await db.get(by.jobId) : await db.latest(by.trackId!);
      if (!row) return row;
      await db.recover(row.trackId, [...live.keys()]);
      const current = await db.get(row.id);
      if (current) return { ...snapshot(current), runnerBudget: authorRunnerBudget(data.userId) };
    },
    async cancel(data: UserData, id: string) {
      const db = data.verificationJobs;
      const row = await db.get(id);
      if (!row) return;
      const w = live.get(id);
      const stopped = w ? await stop(w, "canceled") : await db.finish(id, "canceled");
      return snapshot(stopped ?? (await db.get(id)) ?? row);
    },
    async close() {
      closing = true;
      const work = [...live.values()];
      await Promise.allSettled(work.map((w) => stop(w, "server_restarted")));
      await Promise.allSettled(work.flatMap((w) => (w.running ? [w.running] : [])));
    },
  };
}
export const verificationScheduler = createVerificationScheduler();
