import { exerciseTranslations, exerciseVersionData } from "./exercise-translation.ts";
import { enrolledTrack } from "./enrollment.ts";
import {
  blockHash,
  acceptsAnswer,
  exerciseRunRequest,
  exerciseRunResults,
  executableTask,
  programEntry,
  programRunRequest,
  predictionReport,
  type ExerciseV2,
  type ExerciseV2Input,
  type MigratedExercise,
  type ExerciseTask,
  type RunRequest,
  type RunResult,
  ExerciseAnswer,
  ExerciseSubmissionId,
  type ExerciseVersionStatus,
} from "@startodel/core";
import { and, desc, eq, or } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "./schema.ts";
import type { Connection, Database } from "./index.ts";
import { exerciseAttemptColumns, submissionKey } from "./owned.ts";
import { exerciseAttempts, trackExercises } from "./schema.ts";

const newest = [desc(exerciseAttempts.createdAt), desc(exerciseAttempts.id)];

export function exerciseVersion(
  hash: string | null,
  block: ExerciseV2Input | MigratedExercise | null,
): ExerciseVersionStatus {
  if (hash === null) return "unknown";
  return block && blockHash(block) === hash ? "current" : "outdated";
}

export async function recentExerciseAttempts(db: Connection, userId: string) {
  const rows = await db
    .select({
      ...exerciseAttemptColumns,
      localized: exerciseTranslations,
      body: trackExercises.body,
    })
    .from(exerciseAttempts)
    .leftJoin(
      trackExercises,
      and(
        eq(trackExercises.id, exerciseAttempts.exerciseId),
        or(eq(trackExercises.userId, userId), enrolledTrack(userId, trackExercises.trackId)),
      ),
    )
    .where(eq(exerciseAttempts.userId, userId))
    .orderBy(...newest)
    .limit(5);
  // Do not infer a Track for old, possibly shared attempts. Only a specific
  // Track Exercise history can resolve those through track_exercise_sources.
  return rows.map(({ body, localized, trackOwnerId: _owner, ...attempt }) => ({
    ...attempt,
    versionStatus:
      !body || !attempt.exerciseHash
        ? ("unknown" as const)
        : exerciseVersionData(body, localized).hash === attempt.exerciseHash
          ? ("current" as const)
          : ("outdated" as const),
  }));
}

// A transaction lock cannot span execution. Pin one pool session for this UUID
// and use it for all queries so concurrent retries never need a second client.
export async function deliver<T>(
  db: Connection & Partial<Pick<Database, "$client">>,
  userId: string,
  submissionId: string | undefined,
  work: (connection: Connection) => Promise<T>,
) {
  if (!db.$client) throw new Error("Check requires a database pool outside a transaction");
  if (!submissionId) return work(db);
  const key = submissionKey(userId, ExerciseSubmissionId.parse(submissionId));
  const client = await db.$client.connect();
  let discard = true;
  try {
    await client.query("select pg_advisory_lock(hashtextextended($1, 0))", [key]);
    try {
      return await work(drizzle(client, { schema }));
    } finally {
      await client.query("select pg_advisory_unlock(hashtextextended($1, 0))", [key]);
      discard = false;
    }
  } finally {
    client.release(discard);
  }
}

type Submission = {
  submissionId?: string;
  stepId?: string;
};
type ExecutableAnswer = { files: Record<string, string> } | { prediction: string };
export type TrackCheckInput = Submission &
  (ExecutableAnswer | { answer: string; assessment?: "got-it" | "not-yet" });

export async function checkAnswer(
  input: TrackCheckInput,
  task: ExerciseTask,
  block: ExerciseV2 | MigratedExercise,
  execute: (request: RunRequest) => Promise<RunResult>,
) {
  if (task.kind === "answer") {
    if (!("answer" in input) || input.assessment !== undefined)
      throw new RangeError("Submit just the answer for server verification.");
    const answer = ExerciseAnswer.parse(input.answer);
    return {
      answer,
      report: null,
      assessment: acceptsAnswer(task, answer) ? "got-it" : "not-yet",
      serverVerified: true,
      assessmentMethod: "test_execution",
    } as const;
  }
  const { answer, report, assessment: self } = await runAnswer(input, task, block, execute);
  const status = report?.runResults.status;
  const assessment = self ?? (status === "pass" ? "got-it" : status === "fail" ? "not-yet" : null);
  return {
    answer,
    report,
    assessment,
    serverVerified: !!report && !!assessment,
    assessmentMethod: self ? "self" : assessment ? "test_execution" : null,
  } as const;
}

async function runAnswer(
  input: TrackCheckInput,
  task: ExerciseTask,
  block: ExerciseV2 | MigratedExercise,
  execute: (request: RunRequest) => Promise<RunResult>,
) {
  if ("answer" in input) {
    if (task.kind !== "explain") throw new RangeError("Only explanations accept self-assessment.");
    return {
      answer: ExerciseAnswer.parse(input.answer),
      report: null,
      assessment: input.assessment,
    };
  }
  if ("prediction" in input) {
    const programs = task.files.filter((f) => f.role === "test" || f.role === "readonly");
    const file = programs[0];
    const entry = file && programEntry(file.path);
    if (task.kind !== "predict" || programs.length !== 1 || !file || !entry)
      throw new RangeError("A prediction requires one visible Node or Python program.");
    const result = await execute(
      programRunRequest(
        entry.runtime,
        [{ path: file.path, content: file.content, role: "entry" }],
        "",
      ),
    );
    return {
      answer: JSON.stringify(input.prediction),
      report: predictionReport(block.statement.goal, input.prediction, result),
    };
  }
  if (!executableTask(task)) throw new RangeError("This Step has no executable Checks.");
  const request = exerciseRunRequest(task.files, input.files, block.runtime);
  if (!request) throw new RangeError("Submit exactly the starter files within the source limits.");
  return {
    answer: JSON.stringify(input.files),
    report: exerciseRunResults(await execute(request), task),
  };
}
