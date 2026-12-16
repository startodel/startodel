import { blockHash, MigratedExercise, type TrackExerciseInput } from "@startodel/core";
import { type Database, type forUser } from "@startodel/db";
import { exerciseAttempts, trackExerciseSources } from "@startodel/db/schema";

export const explanation: TrackExerciseInput["body"] = {
  type: "exercise",
  kind: "explain",
  difficulty: "easy",
  introduction: "Explain the sequence.",
  statement: {
    goal: "Describe the events.",
    requirements: [],
    examples: [],
    constraints: [],
    estimatedMinutes: 5,
  },
  capstone: false,
  files: [],
  checks: [],
  hints: [],
  rubric: ["Names both events."],
  explanation: "Send then receive.",
};

export function referenceBody({
  kind = "write",
  prompt,
  solution,
  starterCode,
}: {
  kind?: string;
  prompt: string;
  solution: string;
  starterCode?: string;
}) {
  return MigratedExercise.parse({
    type: "exercise",
    kind,
    introduction: prompt,
    statement: { goal: prompt, requirements: [], constraints: [], examples: [] },
    capstone: false,
    hints: [],
    checks: [],
    files: [
      ...(starterCode || kind === "write"
        ? [
            {
              path: "main.js",
              role: kind === "write" ? "starter" : "readonly",
              content: starterCode ?? "",
            },
          ]
        : []),
      {
        path: kind === "write" ? "solution.js" : "solution.txt",
        role: "solution",
        content: solution,
      },
    ],
    explanation: solution,
  });
}

// The same source can have copies in different Tracks. No Lesson JSON is needed to reproduce it.
export async function sourceExercise(
  db: Database,
  owner: ReturnType<typeof forUser>,
  trackId: string,
  lessonId: string,
  blockId: string,
  body = explanation,
) {
  const exercise = (await owner.createTrackExercise(trackId, {
    unlockedBy: [lessonId],
    relatedLessons: [lessonId],
    body,
  }))!;
  await db
    .insert(trackExerciseSources)
    .values({ trackId, lessonId, blockId, userId: exercise.userId, exerciseId: exercise.id });
  return exercise;
}

// Seed a pre-0051 row, including its original Track context when recorded.
export async function pastAttempt(
  db: Database,
  reader: ReturnType<typeof forUser>,
  lessonId: string,
  blockId: string,
  answer: string,
  trackId?: string,
  details: Partial<typeof exerciseAttempts.$inferInsert> = {},
) {
  const {
    rows: [row],
  } = await db.$client.query(
    "select u.id as learner,l.user_id as author,t.user_id as owner from users u cross join lessons l left join tracks t on t.id=$3 where u.handle=$1 and l.id=$2",
    [await reader.getPublicHandle(), lessonId, trackId ?? null],
  );
  const [attempt] = await db
    .insert(exerciseAttempts)
    .values({
      userId: row.learner,
      lessonOwnerId: row.author,
      trackOwnerId: row.owner,
      lessonId,
      blockId,
      answer,
      trackId,
      exerciseHash: blockHash(explanation),
      ...details,
    })
    .returning();
  return attempt!;
}
