import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { blockHash, TrackExerciseInput } from "@startodel/core";
import { createDatabase, forUser } from "@startodel/db";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { migrateLegacyExercises } from "../src/migrate-legacy-exercises.ts";
import { seedExerciseLesson } from "./exercise-lesson.ts";

const authored: TrackExerciseInput["body"] = {
  type: "exercise",
  kind: "explain",
  introduction: "Explain the sequence.",
  statement: {
    goal: "Describe the events.",
    requirements: [],
    examples: [],
    constraints: [],
    estimatedMinutes: 5,
  },
  difficulty: "easy",
  capstone: false,
  files: [],
  checks: [],
  hints: [],
  rubric: ["Names both events."],
  explanation: "Send then receive.",
};
const write = {
  type: "exercise",
  id: "send",
  prompt: "Send one message.",
  solution: "send()",
} as const;
const explain = {
  ...write,
  id: "explain",
  kind: "explain",
  solution: "This invokes send.",
} as const;
const predict = {
  ...write,
  id: "predict",
  kind: "predict",
  starterCode: "console.log(5)",
  solution: "5",
} as const;
const v2 = { ...authored, id: "v2" };

describe.skipIf(!process.env.DATABASE_URL_TEST)("operator migration (ADR 0058)", () => {
  // Never run an unscoped job in public: other suites create Legacy Exercises concurrently.
  const schema = "legacy_" + randomUUID().replaceAll("-", "");
  const alice = randomUUID();
  const bob = randomUUID();
  let db: ReturnType<typeof createDatabase>;
  let owner: ReturnType<typeof forUser>;
  let url: string;
  beforeAll(async () => {
    const testUrl = new URL(process.env.DATABASE_URL_TEST!);
    testUrl.searchParams.set("options", "-c search_path=" + schema);
    url = testUrl.href;
    db = createDatabase(url);
    await db.$client.query("create schema " + schema);
    const migrations = new URL("../migrations/", import.meta.url);
    for (const file of (await readdir(migrations)).filter((file) => file.endsWith(".sql")).sort()) {
      const sql = await readFile(new URL(file, migrations), "utf8");
      await db.$client.query(sql.replaceAll('"public".', '"' + schema + '".'));
    }
    owner = forUser(db, alice);
  });
  beforeEach(async () => {
    await db.$client.query("delete from users");
    await db.$client.query(
      "insert into users(id,handle,login) values ($1,'alice','alice'),($2,'bob','bob')",
      [alice, bob],
    );
  });
  afterAll(async () => {
    try {
      await db.$client.query("drop schema " + schema + " cascade");
    } finally {
      await db.$client.end();
    }
  });

  async function seed(blocks: unknown[], author = owner) {
    const topic = await author.upsertTopic({ slug: "events", title: "Events", language: "en" });
    const track = await author.createTrack("Queues");
    await author.attachTopics(track.id, [topic.slug]);
    const lesson = await seedExerciseLesson(db, author, {
      topicId: topic.id,
      title: "Send",
      blocks,
    });
    return { lesson, topic, track };
  }
  async function snapshot() {
    const tables = [
      "lessons",
      "lesson_translations",
      "track_exercises",
      "track_exercise_translations",
      "track_exercise_lessons",
      "track_exercise_sources",
      "exercise_attempts",
      "track_exercise_outcomes",
    ];
    return Promise.all(
      tables.map(
        async (table) =>
          (await db.$client.query("select to_jsonb(t) as data from " + table + " t order by data"))
            .rows,
      ),
    );
  }

  test("CLI previews private and public destinations, applies a fresh plan, keeps v2 and stale Translations, then does nothing", async () => {
    const cli = async (...args: string[]) => {
      const entry = fileURLToPath(new URL("../migrate-legacy-exercises.ts", import.meta.url));
      const { stdout } = await promisify(execFile)(process.execPath, [entry, ...args], {
        env: { ...process.env, DATABASE_URL: url },
      });
      return JSON.parse(stdout);
    };
    const { lesson, topic, track } = await seed([write, v2, explain]);
    await owner.setTrackVisibility(track.id, "public", true);
    const other = await owner.createTrack("More queues");
    await owner.attachTopics(other.id, [topic.slug]);
    await owner.createTrackExercise(track.id, { body: authored, unlockedBy: [lesson.id] });
    const second = await seedExerciseLesson(db, owner, {
      topicId: topic.id,
      title: "Receive",
      blocks: [predict],
    });
    const foreign = await seed([write], forUser(db, bob));
    await db.$client.query("update lessons set revision=3 where id=$1", [lesson.id]);
    await db.$client.query(
      "insert into lesson_translations(user_id,lesson_id,language,source_revision,blocks,title) values ($1,$2,'ru',3,$3,null),($1,$2,'en',1,$4,'Keep this title')",
      [
        alice,
        lesson.id,
        JSON.stringify({
          send: { type: "exercise", prompt: "Translated prompt" },
          v2: { type: "exercise", exercise: { title: "Keep" } },
        }),
        JSON.stringify({
          explain: {
            type: "exercise",
            exercise: { title: "Copy" },
            sourceHash: blockHash(explain),
          },
        }),
      ],
    );
    const before = await snapshot();
    await expect(cli("apply", alice)).rejects.toMatchObject({ code: 2 });
    const preview = await cli("dry-run");
    expect(preview.counts).toEqual({ write: 2, explain: 1, predict: 1 });
    expect(preview.remainingV2).toEqual([{ userId: alice, lessonId: lesson.id, blockId: "v2" }]);
    expect(preview.blocks).toContainEqual(
      expect.objectContaining({
        userId: alice,
        lessonId: second.id,
        blockId: "predict",
        kind: "predict",
        notes: [],
        blocked: false,
        destinations: [
          { trackId: track.id, trackTitle: track.title, position: 3 },
          { trackId: other.id, trackTitle: other.title, position: 2 },
        ],
        body: expect.objectContaining({ kind: "predict", checks: [] }),
      }),
    );
    expect(await snapshot()).toEqual(before);
    // A real change between modes must affect apply, not replay the preview.
    await owner.createTrackExercise(other.id, { body: authored, unlockedBy: [lesson.id] });
    expect(await cli("apply")).toEqual({ mode: "apply", counts: preview.counts, lessons: 3 });
    for (const parent of [track, other]) {
      const list = (await owner.listTrackExercises(parent.id))!;
      expect(list).toMatchObject([
        { migration: null, position: 0 },
        {
          migration: "legacy",
          position: 1,
          body: { kind: "write" },
          unlockedBy: [lesson.id],
          relatedLessons: [lesson.id],
        },
        { migration: "legacy", position: 2, body: { kind: "explain" } },
        {
          migration: "legacy",
          position: 3,
          body: { kind: "predict" },
          unlockedBy: [second.id],
          relatedLessons: [second.id],
        },
      ]);
      for (const row of list.slice(1)) {
        expect(row.hash).toBe(blockHash(row.body));
        expect(row.body).not.toHaveProperty("id");
        expect(row.body).not.toHaveProperty("runtime");
      }
    }
    expect(await forUser(db, bob).listTrackExercises(foreign.track.id)).toMatchObject([
      { position: 0, migration: "legacy" },
    ]);
    expect(await owner.getLesson(lesson.id)).toMatchObject({ revision: 4, blocks: [v2] });
    expect(await owner.getLesson(second.id)).toMatchObject({ revision: 2, blocks: [] });
    expect(
      (
        await db.$client.query(
          "select language,source_revision,blocks from lesson_translations order by language",
        )
      ).rows,
    ).toEqual([
      { language: "en", source_revision: 1, blocks: {} },
      {
        language: "ru",
        source_revision: 4,
        blocks: { v2: { type: "exercise", exercise: { title: "Keep" } } },
      },
    ]);
    expect(
      (
        await db.$client.query(
          "select language,source_hash,exercise from track_exercise_translations",
        )
      ).rows,
    ).toEqual(
      Array(2).fill({
        language: "en",
        source_hash: blockHash(explain),
        exercise: { title: "Copy" },
      }),
    );
    const after = await snapshot();
    expect(await cli("apply")).toEqual({
      mode: "apply",
      lessons: 0,
      counts: { explain: 0, write: 0, predict: 0 },
    });
    expect(await snapshot()).toEqual(after);
  }, 20_000);

  test.each([
    ["blankSolution", "solution"],
    ["blankIntroduction", "prompt"],
    ["invalidBlock", "kind"],
  ] as const)("%s blocks the whole batch", async (reason, key) => {
    const { lesson } = await seed([write, explain]);
    await db.$client.query("update lessons set blocks=$1 where id=$2", [
      JSON.stringify([write, { ...explain, [key]: "  " }]),
      lesson.id,
    ]);
    const before = await snapshot();
    expect(await migrateLegacyExercises(db, "dry-run")).toMatchObject({
      blocks: [{ blocked: false }, { blocked: true, notes: [reason] }],
    });
    await expect(migrateLegacyExercises(db, "apply")).rejects.toThrow(reason);
    expect(await snapshot()).toEqual(before);
  });

  test("missing Track and a failure after writing the first Lesson both leave every row unchanged", async () => {
    const { track } = await seed([write]);
    const topic = await owner.upsertTopic({ slug: "other", title: "Other" });
    await seedExerciseLesson(db, owner, { topicId: topic.id, title: "Second", blocks: [explain] });
    const before = await snapshot();
    await expect(migrateLegacyExercises(db, "apply")).rejects.toThrow("noDestinationTrack");
    expect(await snapshot()).toEqual(before);
    await owner.attachTopics(track.id, [topic.slug]);
    await db.$client.query(
      "alter table track_exercise_sources add constraint fail_second check (block_id <> 'explain')",
    );
    try {
      await expect(migrateLegacyExercises(db, "apply")).rejects.toThrow();
      expect(await snapshot()).toEqual(before);
    } finally {
      await db.$client.query("alter table track_exercise_sources drop constraint fail_second");
    }
  });

  test("concurrent applies serialize; warnings and the mark survive placement only", async () => {
    const { track, lesson, topic } = await seed([
      write,
      explain,
      predict,
      { type: "theory", id: "text", markdown: "Explain events." },
    ]);
    const next = await owner.createLesson({
      topicId: topic.id,
      title: "Follow-up",
      blocks: [{ type: "theory", id: "more", markdown: "Next." }],
    });
    const runs = await Promise.all([
      migrateLegacyExercises(db, "apply"),
      migrateLegacyExercises(db, "apply"),
    ]);
    expect(runs.map((r) => r.counts.write).sort((a, b) => a - b)).toEqual([0, 1]);
    const [first, second, third] = (await owner.listTrackExercises(track.id))!;
    const report = (await owner.checkTrack(track.id))!;
    expect(report.ok).toBe(true);
    const warnings = report.issues.filter(({ code }) => code === "exercise_auto_migrated");
    expect(warnings).toHaveLength(3);
    for (const row of [first!, second!, third!]) {
      const writing = row.id === first!.id;
      expect(warnings).toContainEqual(
        expect.objectContaining({
          exerciseId: row.id,
          severity: "warning",
          patchPath: writing ? "checks" : "statement.goal",
          message: writing
            ? "This Exercise was auto-migrated from a legacy Block and has no executable Checks. Add Checks so the server can assess it."
            : "This Exercise was auto-migrated from a legacy Block. It is still assessed against the reference. Checks do not apply to this kind.",
        }),
      );
    }
    const codes = report.issues.filter((i) => i.exerciseId === first!.id).map((i) => i.code);
    expect(codes).toEqual(
      expect.arrayContaining([
        "exercise_too_few_checks",
        "exercise_no_hints",
        "exercise_without_examples",
      ]),
    );
    expect(codes).not.toContain("exercise_too_long");
    await expect(
      db.$client.query("update track_exercises set migration='other'"),
    ).rejects.toMatchObject({ code: "23514" });
    expect(
      TrackExerciseInput.safeParse({ body: authored, migration: "legacy", unlockedBy: [lesson.id] })
        .success,
    ).toBe(false);
    expect(TrackExerciseInput.shape.body.safeParse(first!.body).success).toBe(false);
    await expect(
      owner.updateTrackExercise(first!.id, { body: { ...authored, rubric: [] } }),
    ).rejects.toThrow();
    expect(await owner.updateTrackExercise(first!.id, { position: 1 })).toMatchObject({
      migration: "legacy",
      hash: first!.hash,
      position: 1,
    });
    expect(
      await owner.updateTrackExercise(first!.id, { unlockedBy: [next!.id], relatedLessons: [] }),
    ).toMatchObject({ migration: "legacy", hash: first!.hash });
    expect(await owner.updateTrackExercise(first!.id, { body: authored })).toMatchObject({
      migration: null,
      body: authored,
    });
    expect(
      (await owner.checkTrack(track.id))!.issues.some(
        (i) => i.exerciseId === first!.id && i.code === "exercise_auto_migrated",
      ),
    ).toBe(false);
  });

  test("old assessments, notes and views remain history; all migrated kinds use text before assessment", async () => {
    const topic = await owner.upsertTopic({ slug: "events", title: "Events" });
    const lesson = await seedExerciseLesson(db, owner, {
      topicId: topic.id,
      title: "Send",
      blocks: [write, explain, predict],
    });
    const prior = (await owner.saveExerciseAttempt(lesson.id, write.id, "old"))!;
    await owner.assessExerciseAttempt(lesson.id, write.id, prior.id, "got-it", {
      assessmentMethod: "agent_review",
    });
    await owner.saveExerciseReviewNote(lesson.id, write.id, prior.id, "private");
    const partly = (await owner.saveExerciseAttempt(lesson.id, explain.id, "old"))!;
    await owner.assessExerciseAttempt(lesson.id, explain.id, partly.id, "partly");
    await db.$client.query("update exercise_attempts set solution_viewed=true");
    const track = await owner.createTrack("Queues");
    await owner.attachTopics(track.id, [topic.slug]);
    await owner.markLessonRead(lesson.id);
    await migrateLegacyExercises(db, "apply");
    const list = (await owner.listTrackExercises(track.id))!;
    expect(await owner.trackExerciseHistory(list[0]!.id)).toMatchObject([
      { id: prior.id, assessment: "got-it", reviewNote: "private", versionStatus: "outdated" },
    ]);
    expect(await owner.trackExerciseHistory(list[1]!.id)).toMatchObject([
      { id: partly.id, assessment: "partly", versionStatus: "outdated" },
    ]);
    expect(
      (
        await db.$client.query(
          "select * from exercise_attempts where exercise_id is null and track_id is null and solution_viewed",
        )
      ).rowCount,
    ).toBe(2);
    const run = vi.fn();
    for (const { id, body } of list) {
      const read = () => owner.readTrackExercise(id);
      const initial = await read();
      expect(initial).toMatchObject({
        migration: "legacy",
        steps: [{ solved: false }],
        outcome: "not-started",
      });
      expect(initial!.body).not.toHaveProperty("explanation");
      expect(await forUser(db, bob).readTrackExercise(id)).toBeUndefined();
      for (const input of [{ files: { "main.js": "send()" } }, { prediction: "5" }])
        await expect(owner.checkTrackExercise(id, input, run)).rejects.toThrow(
          "This Step has no executable Checks.",
        );
      const submission = { answer: "my answer", submissionId: randomUUID() };
      const attempt = (await owner.checkTrackExercise(id, submission, run))!;
      if ("steps" in body) throw Error("Unexpected Steps");
      expect(attempt).toMatchObject({
        assessment: null,
        serverVerified: false,
        solution: {
          explanation: body.explanation,
          files: body.files.filter((f) => f.role === "solution"),
        },
      });
      expect(await owner.checkTrackExercise(id, submission, run)).toEqual(attempt);
      expect((await read())!.outcome).toBe("not-started");
      expect(
        (
          await db.$client.query("select run_results from exercise_attempts where id=$1", [
            attempt.id,
          ])
        ).rows,
      ).toEqual([{ run_results: null }]);
      if (body.kind === "predict") {
        expect(await owner.revealTrackExerciseSolution(id)).toMatchObject({
          outcome: "solved-with-help",
        });
        await expect(owner.assessTrackExercise(id, attempt.id, "got-it")).rejects.toThrow();
      } else {
        await owner.assessTrackExercise(id, attempt.id, "not-yet");
        expect((await read())!.outcome).toBe("not-started");
        await owner.assessTrackExercise(id, attempt.id, "got-it", {
          assessmentMethod: body.kind === "write" ? "agent_review" : "self",
        });
        expect(await read()).toMatchObject({ outcome: "solved", steps: [{ solved: true }] });
      }
    }
    expect(run).not.toHaveBeenCalled();
  });
});
