import { explanation, pastAttempt, sourceExercise } from "./exercise-lesson.ts";
import { auditTrackGreen, forAuditTestUser } from "./audit-fixture.ts";
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { eq, inArray, sql } from "drizzle-orm";
import type { ExerciseAssessment } from "@startodel/core";
import { createDatabase } from "@startodel/db";
import { inviteCodes, lessons, profiles, tracks, users } from "@startodel/db/schema";

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)("Enrollments and Author Analytics", () => {
  let db: ReturnType<typeof createDatabase>;
  let members: (typeof users.$inferSelect)[];
  let author: ReturnType<typeof forAuditTestUser>, learner: typeof author, other: typeof author;
  let source: typeof tracks.$inferSelect;
  beforeEach(async () => {
    db = createDatabase(url!);
    members = await db
      .insert(users)
      .values(["author", "learner", "other"].map((login) => ({ login, handle: randomUUID() })))
      .returning();
    await db.insert(profiles).values(members.map((m) => ({ userId: m.id })));
    [author, learner, other] = members.map((m) => forAuditTestUser(db, m.id)) as [
      typeof author,
      typeof author,
      typeof author,
    ];
    [source] = (await db
      .insert(tracks)
      .values({
        userId: members[0]!.id,
        slug: "analytics-" + randomUUID(),
        title: "Query plans",
        language: "en",
        availableLanguages: ["en"],
        visibility: "public",
      })
      .returning()) as [typeof source];
  });
  afterEach(async () => {
    try {
      await db.delete(users).where(
        inArray(
          users.id,
          members.map((m) => m.id),
        ),
      );
    } finally {
      await db.$client.end();
    }
  });

  test("only the newest finished graded run of the owned Track supplies its rubric", async () => {
    const draft = (await author.startAuditRun(source.id))!;
    const later = (await author.startAuditRun(source.id))!;
    const rubric = { accuracy: 5, clarity: 4, practice: 5, pacing: 4, style: 5 };
    const previous = { ...rubric, pacing: 2 };
    expect(await other.finishAuditRun(draft.id, previous)).toBeUndefined();
    await author.finishAuditRun(later.id, previous);
    const finished = (await author.finishAuditRun(draft.id, rubric))!;
    await expect(author.finishAuditRun(draft.id, previous)).rejects.toThrow(
      "Audit Run is finished",
    );
    expect(await author.finishAuditRun(draft.id)).toEqual(finished);
    const plain = (await author.startAuditRun(source.id))!;
    const ungraded = (await author.finishAuditRun(plain.id))!;
    expect(ungraded.rubric).toBeNull();
    expect(await author.finishAuditRun(plain.id)).toEqual(ungraded);
    await expect(author.finishAuditRun(plain.id, rubric)).rejects.toThrow("Audit Run is finished");
    const second = await author.createTrack({ title: "Another Track" });
    const foreign = (await author.startAuditRun(second.id))!;
    expect((await author.getTrackAudit(second.id))!.latestRubric).toBeNull();
    await author.finishAuditRun(foreign.id, previous);
    expect(await author.listAuditRuns(source.id)).toMatchObject([
      { id: plain.id, rubric: null },
      { id: later.id, rubric: previous },
      { id: draft.id, rubric },
    ]);
    expect((await author.getTrackAudit(source.id))!.latestRubric).toEqual({
      runId: draft.id,
      finishedAt: finished.finishedAt,
      ...rubric,
      stale: true,
      staleReason: "content_changed",
    });
    expect(await other.listAuditRuns(source.id)).toBeUndefined();
    expect(await other.getTrackAudit(source.id)).toBeUndefined();
    const racing = (await author.startAuditRun(second.id))!;
    const contenders = await Promise.allSettled([
      author.finishAuditRun(racing.id, rubric),
      author.finishAuditRun(racing.id, previous),
    ]);
    const winner = contenders.find((r) => r.status === "fulfilled");
    expect(contenders.filter((r) => r.status === "rejected")).toMatchObject([
      { reason: { message: "Audit Run is finished" } },
    ]);
    expect(winner?.value).toBeDefined();
    expect(await author.finishAuditRun(racing.id)).toEqual(winner!.value);
    // PostgreSQL protects the top-level type even for writes outside the application.
    await expect(
      db.execute(sql`update audit_runs set rubric = '[]'::jsonb where id = ${draft.id}`),
    ).rejects.toMatchObject({ cause: { code: "23514", constraint: "audit_runs_rubric_object" } });
  });

  test("invite requires a Lesson and the latest green audit of every current Block", async () => {
    await expect(author.setTrackVisibility(source.id, "invite", true)).rejects.toThrow("Lesson");
    const topic = await author.upsertTopic({ slug: "plans", title: "Plans" });
    await author.attachTopics(source.id, [topic.slug]);
    const lesson = (await author.createLesson({
      topicId: topic.id,
      title: "Plans",
      blocks: ["a", "b", "c"].map((id) => ({ type: "theory", id, markdown: "An example." })),
    }))!;
    const run = (await author.startAuditRun(source.id))!;
    const audit = (await author.getTrackAudit(source.id))!;
    const [a, b, c] = audit.lessons[0]!.blocks.map(({ blockId, hash }) => ({
      lessonId: lesson.id,
      blockId,
      hash,
    }));
    await author.recordBlockAudits(run.id, [
      { ...a!, level: "red", category: "facts", comment: "Incorrect definition" },
      { ...b!, level: "yellow", category: "clarity", comment: "Explain the example in two steps" },
    ]);
    const invite = () => author.setTrackVisibility(source.id, "invite", true);
    await expect(invite()).rejects.toThrow(/a.*red[\s\S]*b.*yellow[\s\S]*c.*unchecked/);
    await author.updateLessonBlock(lesson.id, "a", { type: "theory", markdown: "Corrected." });
    const next = (await author.startAuditRun(source.id))!;
    await expect(author.recordBlockAudits(next.id, [{ ...a!, level: "green" }])).rejects.toThrow(
      /hash/i,
    );
    const changed = (await author.getTrackAudit(source.id))!.lessons[0]!.blocks[0]!;
    expect(changed).toMatchObject({ level: "unchecked", comment: "Incorrect definition" });
    await author.recordBlockAudits(
      next.id,
      [changed, b!, c!].map(({ blockId, hash }) => ({
        lessonId: lesson.id,
        blockId,
        hash,
        level: "green",
      })),
    );
    await author.moveLessonBlock(lesson.id, "c");
    await author.updateLesson(lesson.id, {
      title: "Plan selection",
      summary: "Planning a scan.",
      terms: [{ id: "scan", term: "Scan", definition: "Visiting rows." }],
    });
    await author.updateLessonBlock(lesson.id, "b", { type: "theory", markdown: "Пример." }, "ru");
    const empty = await author.upsertTopic({ slug: "empty", title: "Empty" });
    await author.attachTopics(source.id, [empty.slug]);
    await expect(invite()).rejects.toThrow(/empty/i);
    await author.detachTopicFromTrack(source.id, empty.id);
    expect(await invite()).toMatchObject({ visibility: "invite" });
    await author.updateLessonBlock(lesson.id, "c", { type: "theory", markdown: "Later." });
    expect((await author.getTrackAudit(source.id))!.lessons[0]!.blocks[0]!.level).toBe("unchecked");
    expect(await author.getTrack(source.id)).toMatchObject({ visibility: "invite" });
    expect(await author.setTrackVisibility(source.id, "public")).toMatchObject({
      visibility: "public",
    });
  });

  test("moving to invite waits for a concurrent Lesson edit and checks the committed Block", async () => {
    const topic = await author.upsertTopic({ slug: "indexes", title: "Indexes" });
    await author.attachTopics(source.id, [topic.slug]);
    const lesson = (await author.createLesson({
      topicId: topic.id,
      title: "Indexes",
      blocks: [{ type: "theory", id: "index", markdown: "Original" }],
    }))!;
    await auditTrackGreen(author, source.id);
    const ownerId = members[0]!.id;
    const waiter = Promise.withResolvers<number>();
    let transition!: Promise<void>;
    await db.transaction(async (edit) => {
      await forAuditTestUser(edit, ownerId).updateLessonBlock(lesson.id, "index", {
        type: "theory",
        markdown: "Changed",
      });
      transition = expect(
        db.transaction(async (opening) => {
          const { rows } = await opening.execute<{ pid: number }>(
            sql`select pg_backend_pid() as pid`,
          );
          waiter.resolve(rows[0]!.pid);
          return forAuditTestUser(opening, ownerId).setTrackVisibility(source.id, "invite", true);
        }),
      ).rejects.toThrow("unchecked");
      const pid = await waiter.promise;
      await expect
        .poll(
          async () =>
            (
              await edit.execute<{ blocked: boolean }>(
                sql`select pg_backend_pid() = any(pg_blocking_pids(${pid})) as blocked`,
              )
            ).rows[0]!.blocked,
        )
        .toBe(true);
    });
    await transition;
    expect((await author.getTrack(source.id))?.visibility).toBe("public");
  });

  async function auditedLesson(trackId: string) {
    const topic = await author.upsertTopic({ slug: "indexes", title: "Indexes" });
    await author.attachTopics(trackId, [topic.slug]);
    const lesson = (await author.createLesson({
      topicId: topic.id,
      title: "Scans",
      blocks: [{ id: "scan", type: "theory", markdown: "Visit each row." }],
    }))!;
    await auditTrackGreen(author, trackId);
    return lesson;
  }

  test("guide audits scope Topic flow to the Track and share current Lesson findings", async () => {
    const lesson = await auditedLesson(source.id);
    const shared = await author.createTrack("Shared");
    await author.attachTopics(shared.id, ["indexes"]);
    const report = (await author.getTrackAudit(source.id))!;
    const flow = report.subjects.topicFlows[0]!;
    const block = report.lessons[0]!.blocks[0]!;
    const run = (await author.startAuditRun(source.id))!;
    const issue = { level: "yellow", category: "clarity", comment: "Explain the cost." } as const;
    await author.recordSubjectAudits(run.id, [
      {
        kind: "track_text",
        trackId: source.id,
        hash: report.subjects.track!.currentHash,
        ...issue,
      },
      { kind: "topic_flow", topicId: flow.topicId, hash: flow.currentHash, ...issue },
      {
        kind: "lesson_flow",
        lessonId: lesson.id,
        hash: report.subjects.lessons[0]!.flow!.currentHash,
        ...issue,
      },
    ]);
    await author.recordBlockAudits(run.id, [
      { lessonId: lesson.id, blockId: block.blockId, hash: block.hash, ...issue },
    ]);
    await author.finishAuditRun(run.id);
    expect(await author.getGuideAudits(source)).toMatchObject({
      missingTopicFlows: 0,
      missingTrackFlow: true,
      subjectIssues: 3,
      blockIssues: 1,
    });
    const revised = (await author.updateTrack(source.id, { audience: "For analysts." }))!;
    expect(await author.getGuideAudits(revised)).toMatchObject({
      subject: { kind: "track_text", stale: true },
      subjectIssues: 2,
      blockIssues: 1,
    });
    expect(await author.getGuideAudits(shared)).toMatchObject({
      missingTopicFlows: 1,
      firstMissingTopicId: flow.topicId,
      missingTrackFlow: true,
      subjectIssues: 1,
      blockIssues: 1,
    });
    await author.detachTopicFromTrack(shared.id, flow.topicId);
    expect(await author.getGuideAudits(shared)).toMatchObject({
      missingTopicFlows: 0,
      subjectIssues: 0,
      blockIssues: 0,
    });
  });

  test("guide findings follow current Block and flow hashes even when another subject needs inspection", async () => {
    const topic = await author.upsertTopic({ slug: "indexes", title: "Indexes" });
    await author.attachTopics(source.id, [topic.slug]);
    const lesson = (await author.createLesson({
      topicId: topic.id,
      title: "Compare query plans",
      blocks: [
        { id: "scan", type: "theory", markdown: "Visit each row." },
        { id: "cost", type: "theory", markdown: "Compare the cost estimates." },
        { id: "seek", type: "theory", markdown: "Find the first matching key." },
      ],
    }))!;
    const lessonId = lesson.id;
    const report = (await author.getTrackAudit(source.id))!;
    const run = (await author.startAuditRun(source.id))!;
    const yellow = { level: "yellow", category: "gaps", comment: "Show the first match." } as const;
    const red = {
      level: "red",
      category: "facts",
      comment: "Distinguish costs from elapsed time.",
    } as const;
    await author.recordSubjectAudits(run.id, [
      {
        kind: "track_flow",
        trackId: source.id,
        hash: report.subjects.trackFlow.currentHash,
        ...red,
      },
      {
        kind: "topic_flow",
        topicId: topic.id,
        hash: report.subjects.topicFlows[0]!.currentHash,
        ...yellow,
      },
      {
        kind: "lesson_flow",
        lessonId,
        hash: report.subjects.lessons[0]!.flow!.currentHash,
        ...yellow,
      },
    ]);
    await author.recordBlockAudits(
      run.id,
      report.lessons[0]!.blocks.map(({ blockId, hash }) => ({
        lessonId,
        blockId,
        hash,
        ...(blockId === "cost" ? red : yellow),
      })),
    );
    await author.finishAuditRun(run.id);

    async function compare(subjectIssues: number, blockIssues: number) {
      const current = (await author.getTrack(source.id))!;
      const guide = await author.getGuideAudits(current);
      const audit = (await author.getTrackAudit(source.id))!;
      const { yellow, red } = audit.subjects.counts;
      const findings = audit.lessons
        .flatMap((row) => row.blocks)
        .filter(({ level }) => level === "red" || level === "yellow");
      expect(guide).toMatchObject({ subjectIssues, blockIssues });
      expect(yellow + red).toBe(subjectIssues);
      expect(findings).toHaveLength(blockIssues);
      return audit;
    }
    await compare(3, 3);
    expect(await other.getTrackAudit(source.id)).toBeUndefined();
    expect(await other.getGuideAudits(source)).toMatchObject({ subjectIssues: 0, blockIssues: 0 });

    await author.updateTrack(source.id, { audience: "Database administrators." });
    await compare(2, 3);
    await author.updateLesson(lessonId, { summary: "Compare two plans for the same query." });
    await compare(1, 3);
    await author.updateLessonBlock(lessonId, "scan", {
      type: "theory",
      markdown: "A sequential scan visits each row.",
    });
    const changed = await compare(0, 2);
    expect(changed.lessons[0]!.blocks[0]).toMatchObject({
      level: "unchecked",
      comment: yellow.comment,
    });
    await author.deleteLessonBlock(lessonId, "cost");
    const remaining = await compare(0, 1);
    expect(remaining.inviteReady).toBe(false);
    await auditTrackGreen(author, source.id);
    expect((await compare(0, 0)).inviteReady).toBe(true);
    expect(await author.listAuditRuns(source.id)).toHaveLength(2);
  });

  test("an unresolved Track flow beyond the guide read limit requires the full audit", async () => {
    const topic = await author.upsertTopic({ slug: "plans", title: "Plans" });
    await author.attachTopics(source.id, [topic.slug]);
    await db.insert(lessons).values(
      Array.from({ length: 101 }, (_, position) => ({
        userId: source.userId,
        topicId: topic.id,
        position,
        language: "en" as const,
        title: `Query plan ${position + 1}`,
        blocks: [
          {
            id: "plan",
            type: "theory" as const,
            markdown: "Compare the estimated cost with the previous plan.",
          },
        ],
      })),
    );
    const report = (await author.getTrackAudit(source.id))!;
    const run = (await author.startAuditRun(source.id))!;
    const issue = {
      level: "yellow",
      category: "clarity",
      comment: "Describe the first comparison.",
    } as const;
    const first = report.lessons[0]!;
    await author.recordBlockAudits(run.id, [
      { lessonId: first.id, blockId: "plan", hash: first.blocks[0]!.hash, ...issue },
    ]);
    // A single affected Lesson is still exact even when the Track is large.
    expect(await author.getGuideAudits(source)).toMatchObject({ subjectIssues: 0, blockIssues: 1 });
    await author.recordSubjectAudits(run.id, [
      {
        kind: "track_flow",
        trackId: source.id,
        hash: report.subjects.trackFlow.currentHash,
        ...issue,
      },
    ]);
    await author.finishAuditRun(run.id);
    expect(await author.getGuideAudits(source)).toMatchObject({
      subjectIssues: null,
      blockIssues: null,
    });
    expect((await author.getTrackAudit(source.id))!.subjects.counts.yellow).toBe(1);
  });

  test("Lesson flow is advisory and a changed Block requires a new inspection", async () => {
    const lesson = await auditedLesson(source.id);
    const audit = () => author.getTrackAudit(source.id);
    const initial = (await audit())!;
    expect(initial.inviteReady).toBe(true);
    const flow = initial.subjects.lessons.find((row) => row.lessonId === lesson.id)!.flow!;
    expect(flow.checked).toBe(false);
    expect(await author.setTrackVisibility(source.id, "invite", true)).toMatchObject({
      visibility: "invite",
    });
    const run = (await author.startAuditRun(source.id))!;
    const finding = {
      kind: "lesson_flow",
      lessonId: lesson.id,
      hash: flow.currentHash,
      level: "yellow",
      category: "clarity",
      comment: "Explain a scan before comparing costs.",
    } as const;
    expect(await author.recordSubjectAudits(run.id, [finding])).toEqual({ recorded: 1 });
    expect(await audit()).toMatchObject({
      inviteReady: true,
      subjects: { lessons: [{ flow: { checked: true, level: "yellow", category: "clarity" } }] },
    });
    await author.updateLessonBlock(lesson.id, "scan", {
      type: "theory",
      markdown: "Trace the scan.",
    });
    expect((await audit())!.subjects.lessons[0]!.flow).toMatchObject({
      checked: false,
      hash: finding.hash,
    });
    const next = (await author.startAuditRun(source.id))!;
    await expect(author.recordSubjectAudits(next.id, [finding])).rejects.toThrow(
      /Subject Hash changed/,
    );
    await author.deleteLessonBlock(lesson.id, "scan");
    expect((await audit())!.subjects.lessons).toEqual([]);
    await expect(author.recordSubjectAudits(next.id, [finding])).rejects.toThrow(
      new RangeError(`audits[0] (lesson_flow) lessonId ${lesson.id} has nothing to hash.`),
    );
  });

  test("a bad audit batch names the item that is missing or has nothing to hash", async () => {
    const topic = await author.upsertTopic({ slug: "plans", title: "Plans" });
    await author.attachTopics(source.id, [topic.slug]);
    const lesson = (await author.createLesson({
      topicId: topic.id,
      title: "Scans",
      blocks: [{ id: "scan", type: "theory", markdown: "Visit each row." }],
    }))!;
    const bare = (await author.createLesson({
      topicId: topic.id,
      title: "Costs",
      blocks: [{ id: "cost", type: "theory", markdown: "Compare estimates." }],
    }))!;
    const run = (await author.startAuditRun(source.id))!;
    const report = (await author.getTrackAudit(source.id))!;
    const block = report.lessons.find((row) => row.id === lesson.id)!.blocks[0]!;
    const good = {
      lessonId: lesson.id,
      blockId: block.blockId,
      hash: block.hash,
      level: "green" as const,
    };
    const missingLesson = randomUUID();
    await expect(
      author.recordBlockAudits(run.id, [
        good,
        { lessonId: missingLesson, blockId: "scan", hash: block.hash, level: "green" },
      ]),
    ).rejects.toThrow(
      new RangeError(`audits[1] lessonId ${missingLesson} was not found on this Track.`),
    );
    await expect(
      author.recordBlockAudits(run.id, [{ ...good, blockId: "missing" }]),
    ).rejects.toThrow(
      new RangeError(`audits[0] blockId missing was not found in lessonId ${lesson.id}.`),
    );
    expect(await author.recordBlockAudits(run.id, [good])).toEqual({ recorded: 1 });

    const placeholder = "ab".repeat(32);
    const flow = report.subjects.lessons.find((row) => row.lessonId === lesson.id)!.flow!;
    await expect(
      author.recordSubjectAudits(run.id, [
        { kind: "lesson_flow", lessonId: lesson.id, hash: flow.currentHash, level: "green" },
        { kind: "lesson_summary", lessonId: bare.id, hash: placeholder, level: "green" },
      ]),
    ).rejects.toThrow(
      new RangeError(`audits[1] (lesson_summary) lessonId ${bare.id} has nothing to hash.`),
    );
    expect((await author.listAuditRuns(source.id))![0]).toMatchObject({
      id: run.id,
      subjectAuditCount: 0,
    });
    const absent = randomUUID();
    await expect(
      author.recordSubjectAudits(run.id, [
        { kind: "lesson_summary", lessonId: absent, hash: placeholder, level: "green" },
      ]),
    ).rejects.toThrow(
      new RangeError(`audits[0] (lesson_summary) lessonId ${absent} was not found on this Track.`),
    );
    await expect(
      author.recordSubjectAudits(run.id, [
        {
          kind: "lesson_term",
          lessonId: lesson.id,
          termId: "scan",
          hash: placeholder,
          level: "green",
        },
      ]),
    ).rejects.toThrow(
      new RangeError(
        `audits[0] (lesson_term) termId scan on lessonId ${lesson.id} was not found on this Track.`,
      ),
    );
    expect(
      await author.recordSubjectAudits(run.id, [
        { kind: "lesson_flow", lessonId: lesson.id, hash: flow.currentHash, level: "green" },
      ]),
    ).toEqual({ recorded: 1 });
  });

  test.each(["yellow", "red", "unchecked"] as const)(
    "a single %s Block prevents invite access",
    async (level) => {
      const lesson = await auditedLesson(source.id);
      if (level === "unchecked") {
        const original = lesson.blocks[0]!;
        await author.updateLessonBlock(lesson.id, original.id, {
          type: "theory",
          markdown: "Second version",
        });
        await auditTrackGreen(author, source.id);
        // The matching green audit of the first version is no longer the latest one.
        await author.updateLessonBlock(lesson.id, original.id, original);
      } else {
        const block = (await author.getTrackAudit(source.id))!.lessons[0]!.blocks[0]!;
        const run = (await author.startAuditRun(source.id))!;
        await author.recordBlockAudits(run.id, [
          {
            lessonId: lesson.id,
            blockId: block.blockId,
            hash: block.hash,
            level,
            category: "code",
            comment: "Correct the example.",
          },
        ]);
      }
      await expect(author.setTrackVisibility(source.id, "invite", true)).rejects.toThrow(
        "Block scan: " + level,
      );
      expect((await author.getTrack(source.id))?.visibility).toBe("public");
    },
  );

  test("audit parents enforce ownership and deleting a Lesson or Track removes its Block Audits", async () => {
    const lesson = await auditedLesson(source.id);
    const [run] = (await author.listAuditRuns(source.id))!;
    const foreign = await other.createTrack({ title: "Other" });
    const theirs = (await other.startAuditRun(foreign.id))!;
    const { rows } = await db.$client.query("select * from block_audits where run_id=$1", [
      run!.id,
    ]);
    const audit = rows[0];
    const insert = (runId: string, ownerId: string) =>
      db.$client.query(
        "insert into block_audits(run_id, owner_id, lesson_id, block_id, block_hash, level) values ($1,$2,$3,'another',$4,'green')",
        [runId, ownerId, lesson.id, audit.block_hash],
      );
    await expect(insert(theirs.id, members[0]!.id)).rejects.toMatchObject({ code: "23503" });
    await expect(insert(theirs.id, members[2]!.id)).rejects.toMatchObject({ code: "23503" });
    await expect(
      other.recordBlockAudits(theirs.id, [
        { lessonId: lesson.id, blockId: "scan", hash: audit.block_hash, level: "green" },
      ]),
    ).rejects.toThrow(
      new RangeError(`audits[0] lessonId ${lesson.id} was not found on this Track.`),
    );
    await author.deleteLesson(lesson.id);
    expect(
      (await db.$client.query("select id from block_audits where id=$1", [audit.id])).rows,
    ).toEqual([]);
    const shared = await auditedLesson(source.id);
    await author.deleteTrack(source.id);
    expect(await author.getLesson(shared.id)).toBeDefined();
    expect(
      (await db.$client.query("select id from audit_runs where track_id=$1", [source.id])).rows,
    ).toEqual([]);
    expect(
      (await db.$client.query("select id from block_audits where lesson_id=$1", [shared.id])).rows,
    ).toEqual([]);
  });

  test("Subject Audits require owner-matched parents and exactly the target for their kind", async () => {
    const run = (await author.startAuditRun(source.id))!;
    const foreign = await other.createTrack({ title: "Other" });
    const foreignRun = (await other.startAuditRun(foreign.id))!;
    const topic = await other.upsertTopic({ slug: "cost", title: "Cost" });
    const lesson = (await other.createLesson({
      title: "Scan cost",
      topicId: topic.id,
      blocks: [],
    }))!;
    const insert = (
      runId: string,
      kind: string,
      trackId: string | null,
      topicId: string | null,
      lessonId: string | null,
      termId: string | null,
    ) =>
      db.$client.query(
        "insert into subject_audits(owner_id,run_id,kind,track_id,topic_id,lesson_id,term_id,content_hash,level) values ($1,$2,$3,$4,$5,$6,$7,repeat('a',64),'green')",
        [members[0]!.id, runId, kind, trackId, topicId, lessonId, termId],
      );
    for (const [runId, kind, trackId, topicId, lessonId, termId] of [
      [foreignRun.id, "track_text", source.id, null, null, null],
      [run.id, "track_text", foreign.id, null, null, null],
      [run.id, "track_flow", foreign.id, null, null, null],
      [run.id, "topic_summary", null, topic.id, null, null],
      [run.id, "topic_flow", null, topic.id, null, null],
      [run.id, "lesson_term", null, null, lesson.id, "cost"],
    ] as const) {
      await expect(insert(runId, kind, trackId, topicId, lessonId, termId)).rejects.toMatchObject({
        code: "23503",
      });
    }
    await expect(
      insert(run.id, "lesson_summary", source.id, null, null, null),
    ).rejects.toMatchObject({ constraint: "subject_audits_target" });
    await expect(insert(run.id, "track_text", source.id, null, null, "cost")).rejects.toMatchObject(
      { constraint: "subject_audits_target" },
    );
  });

  test("an Invite Code binds once, revocation keeps history, and a fresh code resumes it", async () => {
    const login = members[0]!.handle;
    const lesson = await auditedLesson(source.id);
    await expect(author.setTrackVisibility(source.id, "invite")).rejects.toThrow(
      "Publishing rules",
    );
    await author.setTrackVisibility(source.id, "invite", true);
    const batch = { count: 2, label: "December" };
    expect(await other.issueInviteCodes(source.id, batch)).toBeUndefined();
    const [first, fresh] = (await author.issueInviteCodes(source.id, batch))!;
    expect(await other.listInviteCodes(source.id)).toBeUndefined();
    expect(await other.revokeInviteCode(source.id, first!.id)).toBeUndefined();
    const list = (await author.listInviteCodes(source.id))!;
    expect(list).toHaveLength(2);
    expect(list[0]).toMatchObject({ label: batch.label, status: "unused" });
    expect(list[0]).not.toHaveProperty("code");
    expect(list[0]).not.toHaveProperty("codeHash");
    expect(first!.codeTail).toBe(first!.code.slice(-4));
    expect(await learner.enrollTrack(login, source.slug)).toBeUndefined();
    const redeem = (account: typeof learner, code?: string) =>
      account.enrollTrack(login, source.slug, code);
    const [a, b] = await Promise.all([redeem(learner, first!.code), redeem(other, first!.code)]);
    expect([a, b].filter(Boolean)).toHaveLength(1);
    const winner = a ? learner : other;
    const loser = a ? other : learner;
    const id = (a ?? b)!.id;
    expect(await redeem(loser, first!.code)).toBeUndefined();
    expect(await winner.markLessonRead(lesson.id)).toBeTruthy();
    await winner.leaveTrack(source.id);
    expect(await redeem(winner)).toMatchObject({ id, leftAt: null });
    expect(await redeem(winner, first!.code)).toMatchObject({ id, leftAt: null });
    await author.revokeInviteCode(source.id, first!.id);
    expect(await winner.getLessonDetails(lesson.id)).toBeUndefined();
    expect(await redeem(winner, first!.code)).toBeUndefined();
    expect(await redeem(winner)).toBeUndefined();
    const analytics = await author.getLearnerAnalytics(source.id, id);
    expect(analytics?.learner.revokedAt).toEqual(expect.any(String));
    expect(analytics?.learner.leftAt).toEqual(analytics?.learner.revokedAt);
    expect(analytics?.topics[0]?.read).toBe(1);
    expect(await redeem(winner, fresh!.code)).toMatchObject({ id, leftAt: null, revokedAt: null });
    await author.revokeInviteCode(source.id, first!.id);
    expect(await winner.getLessonDetails(lesson.id)).toBeTruthy();
  });

  test.each(["active", "left", "revoked"] as const)(
    "%s Enrollment: only consume a spare Invite Code if access was revoked",
    async (state) => {
      const login = members[0]!.handle;
      const lesson = await auditedLesson(source.id);
      await author.setTrackVisibility(source.id, "invite", true);
      const [first, spare, foreign] = (await author.issueInviteCodes(source.id, {
        count: 3,
        label: "Readers",
      }))!;
      const enroll = (code?: string) => learner.enrollTrack(login, source.slug, code);
      const original = (await enroll(first!.code))!;
      const resumed = { id: original.id, created: false, leftAt: null, revokedAt: null };
      if (state === "revoked") {
        await author.revokeInviteCode(source.id, first!.id);
        expect(await enroll()).toBeUndefined();
        expect(await enroll(first!.code)).toBeUndefined();
      } else {
        if (state === "left") await learner.leaveTrack(source.id);
        expect(await other.enrollTrack(login, source.slug, foreign!.code)).toBeDefined();
        expect(await enroll(foreign!.code)).toBeUndefined();
        expect(await enroll("unknown")).toBeUndefined();
      }
      expect(await enroll(spare!.code)).toMatchObject(resumed);
      const codes = (await author.listInviteCodes(source.id))!;
      const binding = await db.select().from(inviteCodes).where(eq(inviteCodes.id, spare!.id));
      if (state === "revoked") {
        expect(codes.find((c) => c.id === spare!.id)).toMatchObject({
          status: "redeemed",
          redeemer: members[1]!.handle,
        });
        expect(binding[0]).toMatchObject({
          enrollmentId: original.id,
          redeemedBy: members[1]!.id,
          redeemedAt: expect.any(Date),
        });
      } else {
        expect(codes.find((c) => c.id === first!.id)).toMatchObject({
          status: "redeemed",
          redeemer: members[1]!.handle,
        });
        expect(codes.find((c) => c.id === spare!.id)).toMatchObject({
          status: "unused",
          redeemer: null,
        });
        expect(binding[0]).toMatchObject({
          enrollmentId: null,
          redeemedBy: null,
          redeemedAt: null,
        });
        await author.revokeInviteCode(source.id, spare!.id);
        expect(await learner.getLessonDetails(lesson.id)).toBeDefined();
        if (state === "left") {
          await learner.leaveTrack(source.id);
          expect(await enroll()).toMatchObject(resumed);
        }
      }
    },
  );

  test("changing a Public Track to invite preserves current learners and codes are scoped to one Track", async () => {
    const login = members[0]!.handle;
    const batch = { label: "Readers", count: 1 };
    const [code] = (await author.issueInviteCodes(source.id, batch))!;
    expect(await other.enrollTrack(login, source.slug, code!.code)).toBeUndefined();
    await auditedLesson(source.id);
    const publicStart = await learner.enrollTrack(login, source.slug);
    await author.setTrackVisibility(source.id, "invite", true);
    expect(await learner.enrollTrack(login, source.slug)).toMatchObject({
      id: publicStart!.id,
      created: false,
    });
    const second = await author.createTrack({ title: "Another invite" });
    await author.attachTopics(second.id, ["indexes"]);
    await author.setTrackVisibility(second.id, "invite");
    expect(await other.enrollTrack(login, second.slug, code!.code)).toBeUndefined();
    expect((await author.listInviteCodes(source.id))![0]?.status).toBe("unused");
    await author.setTrackVisibility(source.id, "private");
    expect(await learner.getTrack(source.id)).toMatchObject({ id: source.id });
    expect(await other.getTrack(source.id)).toBeUndefined();
  });

  test("leaving preserves study history, and returning resumes the same Enrollment", async () => {
    const topic = await author.upsertTopic({ slug: "plans", title: "Query plans" });
    await author.attachTopics(source.id, [topic.slug]);
    const lesson = (await author.createLesson({
      topicId: topic.id,
      title: "Scans",
      blocks: [
        {
          type: "quiz",
          id: "q",
          questions: [
            {
              prompt: "Reads all rows?",
              options: [{ text: "Yes" }, { text: "No" }],
              correctIndex: 0,
            },
          ],
        },
      ],
    }))!;
    const start = () => learner.enrollTrack(members[0]!.handle, source.slug);
    await expect(author.enrollTrack(members[0]!.handle, source.slug)).rejects.toThrow("own");
    const [first, again] = await Promise.all([start(), start()]);
    expect(first?.id).toBe(again?.id);
    expect((await learner.getTrackBySlug(source.slug))?.id).toBe(source.id);
    expect((await learner.createTrack({ slug: source.slug, title: "Personal" })).slug).toBe(
      source.slug + "-2",
    );
    await author.setTrackVisibility(source.id, "private");
    expect(await start()).toMatchObject({ id: first!.id, created: false });
    expect(await other.enrollTrack(members[0]!.handle, source.slug)).toBeUndefined();
    await author.updateLesson(lesson.id, { title: "Updated scans" });
    expect((await learner.getLessonDetails(lesson.id))?.lesson.title).toBe("Updated scans");
    expect(await learner.updateLesson(lesson.id, { title: "Not mine" })).toBeUndefined();
    expect((await learner.markLessonRead(lesson.id))?.lessonOwnerId).toBe(members[0]!.id);
    expect((await learner.recordQuizAttempt(lesson.id, "q", [0], "ui"))?.lessonOwnerId).toBe(
      members[0]!.id,
    );
    const exercise = await sourceExercise(db, author, source.id, lesson.id, "ex");
    const saved = await pastAttempt(db, learner, lesson.id, "ex", "Scan rows", source.id);
    const history = () => learner.trackExerciseHistory(exercise.id);
    expect(saved).toMatchObject({
      lessonOwnerId: members[0]!.id,
      trackOwnerId: members[0]!.id,
      userId: members[1]!.id,
    });
    expect(await learner.startGrill({ title: "Scans", trackId: source.id })).toMatchObject({
      trackOwnerId: members[0]!.id,
      userId: members[1]!.id,
    });

    expect(await other.markLessonRead(lesson.id)).toBeUndefined();
    expect(await other.recordQuizAttempt(lesson.id, "q", [0], "ui")).toBeUndefined();
    expect(await other.trackExerciseHistory(exercise.id)).toBeUndefined();
    expect(await other.startGrill({ title: "Scans", trackId: source.id })).toBeUndefined();
    for (const [table, column] of [
      ["lesson_progress", "lesson_owner_id"],
      ["quiz_attempts", "lesson_owner_id"],
      ["exercise_attempts", "lesson_owner_id"],
      ["exercise_attempts", "track_owner_id"],
      ["grill_sessions", "track_owner_id"],
    ]) {
      await expect(
        db.$client.query(`update ${table} set ${column}=$1 where user_id=$1`, [members[1]!.id]),
      ).rejects.toMatchObject({ code: "23503" });
    }
    const left = await learner.leaveTrack(source.id);
    expect(left?.leftAt).toBeInstanceOf(Date);
    expect(await learner.getLesson(lesson.id)).toBeUndefined();
    expect(await history()).toBeUndefined();
    expect((await learner.getProgress()).recentExerciseAttempts).toMatchObject([
      { id: saved!.id, versionStatus: "unknown" },
    ]);
    expect(await learner.getTrackBySlug(source.slug)).toBeUndefined();
    expect(await author.getTrackAnalytics(source.id)).toMatchObject({
      counts: { learners: 1 },
      learners: [{ id: first!.id, leftAt: left!.leftAt!.toISOString(), read: 1 }],
    });
    await db.update(tracks).set({ visibility: "public" }).where(eq(tracks.id, source.id));
    expect(await start()).toMatchObject({ id: first!.id, leftAt: null });
    expect((await learner.getLessonDetails(lesson.id))?.readAt).toBeInstanceOf(Date);
    expect(await history()).toMatchObject([{ answer: "Scan rows", versionStatus: "current" }]);
  });
  test("personal Lessons stay separate and an author's Topic earns Mastery on the learner's slug", async () => {
    const t = await author.upsertTopic({ slug: "shared", title: "Author title" });
    const mine = await learner.upsertTopic({ slug: t.slug, title: "My own title" });
    const local = (await learner.createLesson({ topicId: mine.id, title: "Personal exercise" }))!;
    const shared = (await author.createLesson({
      topicId: t.id,
      title: "Read a plan",
      blocks: [
        {
          id: "q",
          type: "quiz",
          questions: [
            {
              prompt: "Which scan?",
              options: [{ text: "All rows" }, { text: "One row" }],
              correctIndex: 0,
            },
          ],
        },
      ],
    }))!;
    await author.attachTopics(source.id, [t.slug]);
    const owned = await learner.createTrack({ title: "My Track", slug: source.slug });
    await learner.enrollTrack(members[0]!.handle, source.slug);
    expect((await learner.getTrackBySlug(source.slug))?.id).toBe(owned.id);
    expect((await learner.getTrackGraph(source.id))?.topics).toMatchObject([
      { id: t.id, title: t.title, lessonCount: 1 },
    ]);
    expect(await learner.listLessonSummaries(t.id)).toMatchObject([{ id: shared.id }]);
    expect((await learner.getTopicDetails(mine.id))?.lessons).toMatchObject([{ id: local.id }]);
    await learner.markLessonRead(shared.id);
    expect(await learner.getMastery(mine.id)).toMatchObject({ level: 1 });
    const practice = await learner.getPractice(mine.id);
    expect(practice).toMatchObject({ questions: [{ lessonId: shared.id }] });
    expect(
      await learner.submitPractice(mine.id, practice!.revision, [
        { lessonId: shared.id, blockId: "q", answers: [0] },
      ]),
    ).toMatchObject({ mastery: 2 });
    expect(await learner.getMastery(t.id)).toMatchObject({ level: 2 });
    expect(await learner.getLessonDetails(local.id)).toMatchObject({ readAt: null });
  });

  test("the learner's Track Graph follows current membership and contains both endpoints of every edge", async () => {
    const intro = await author.upsertTopic({ slug: "intro", title: "Introduction" });
    const scans = await author.upsertTopic({ slug: "scans", title: "Scans" });
    const hidden = await author.upsertTopic({ slug: "internal", title: "Private prerequisite" });
    await author.attachTopics(source.id, [intro.slug, scans.slug]);
    await author.addEdge(intro.id, scans.id);
    await author.addEdge(hidden.id, scans.id);
    await learner.enrollTrack(members[0]!.handle, source.slug);
    expect((await learner.getTrackGraph(source.id))?.edges).toMatchObject([
      { fromTopicId: intro.id, toTopicId: scans.id },
    ]);
    expect((await learner.getTopicDetails(scans.id))?.prerequisites).toMatchObject([
      { id: intro.id },
    ]);
    expect(await learner.getTopic(hidden.id)).toBeUndefined();
    await author.attachTopics(source.id, [hidden.slug]);
    expect((await learner.getTrackGraph(source.id))?.edges).toHaveLength(2);
    expect((await learner.getTopic(hidden.id))?.title).toBe(hidden.title);
  });

  test("the original Owner sees their learners, excluding their own progress", async () => {
    const enrollment = (await learner.enrollTrack(members[0]!.handle, source.slug))!;
    const result = await author.getTrackAnalytics(source.id);
    expect(result?.counts).toEqual({
      learners: 1,
      started: 0,
      active7: 0,
      active30: 0,
      completed: 0,
    });
    expect(result?.learners.map((row) => row.handle)).toEqual([members[1]!.handle]);
    expect(await other.getTrackAnalytics(source.id)).toBeUndefined();
    expect(await learner.getTrackAnalytics(source.id)).toBeUndefined();
    expect(await learner.getTrackAnalytics(enrollment.id)).toBeUndefined();
    expect(await other.getLearnerAnalytics(source.id, enrollment.id)).toBeUndefined();
    expect(await author.getLearnerAnalytics(source.id, randomUUID())).toBeUndefined();
  });

  test("Author Analytics counts each attempted Exercise once", async () => {
    const topic = await author.upsertTopic({ slug: "cost", title: "Cost" });
    await author.attachTopics(source.id, [topic.slug]);
    const lesson = (await author.createLesson({ topicId: topic.id, title: "Costs" }))!;
    const extra = await sourceExercise(db, author, source.id, lesson.id, "extra");
    const required = await sourceExercise(db, author, source.id, lesson.id, "why");
    await learner.enrollTrack(members[0]!.handle, source.slug);
    const overview = async () => (await author.getTrackAnalytics(source.id))!.topics[0];
    await learner.markLessonRead(lesson.id);
    await learner.checkTrackExercise(extra.id, { answer: "Work" }, async () => {
      throw new Error("No execution");
    });
    expect(await overview()).toMatchObject({ exerciseCompletion: 0.5 });
    await pastAttempt(db, learner, lesson.id, "why", "Work", source.id, { assessment: "got-it" });
    expect(await overview()).toMatchObject({ exerciseCompletion: 1 });
    await author.updateTrackExercise(required.id, {
      body: { ...explanation, introduction: "Estimate cost" },
    });
    await pastAttempt(db, learner, lesson.id, "why", "Retry");
    expect(await overview()).toMatchObject({ exerciseCompletion: 1 });
  });

  test("Topic analytics counts native and migrated Exercises once, independent of Solve credit", async () => {
    const topic = await author.upsertTopic({ slug: "cost", title: "Cost" });
    const extra = await author.upsertTopic({ slug: "extra", title: "Extra" });
    await author.attachTopics(source.id, [topic.slug, extra.slug]);
    const first = (await author.createLesson({ topicId: topic.id, title: "Plan" }))!;
    const second = (await author.createLesson({ topicId: topic.id, title: "Scan" }))!;
    const reading = (await author.createLesson({ topicId: extra.id, title: "More" }))!;
    const native = (await author.createTrackExercise(source.id, {
      body: explanation,
      unlockedBy: [first.id, second.id],
      relatedLessons: [first.id, reading.id],
    }))!;
    const moved = await sourceExercise(db, author, source.id, first.id, "old");
    await learner.enrollTrack(members[0]!.handle, source.slug);
    await learner.markLessonRead(first.id);
    await learner.markLessonRead(second.id);
    const overview = async () => (await author.getTrackAnalytics(source.id))!.topics;
    const breakdown = async () => (await author.getTrackAnalytics(source.id, "lesson"))!.lessons;
    await pastAttempt(db, learner, first.id, "old", "Old answer", source.id, {
      assessment: "got-it",
      exerciseHash: null,
      reviewNote: "private",
    });
    expect(await overview()).toMatchObject([
      { exerciseCompletion: 0.5 },
      { exerciseCompletion: null },
    ]);
    expect(await learner.readTrackExercise(moved.id)).toMatchObject({ outcome: "not-started" });
    for (const answer of ["First try", "Retry"]) {
      await learner.checkTrackExercise(native.id, { answer }, async () => {
        throw new Error("No execution");
      });
    }
    expect(await overview()).toMatchObject([
      { exerciseCompletion: 1 },
      { exerciseCompletion: null },
    ]);
    const details = await breakdown();
    expect(details).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          lessonId: first.id,
          exercises: expect.objectContaining({ passedLearners: 1 }),
        }),
        expect.objectContaining({
          lessonId: second.id,
          exercises: expect.objectContaining({ submittedLearners: 0 }),
        }),
      ]),
    );
    expect(JSON.stringify(details)).not.toMatch(/private|Old answer|First try|Retry/);
  });

  test("Lesson breakdown follows study order and counts only the Track's Enrollment cohort", async () => {
    const plans = await author.upsertTopic({ slug: "plans", title: "Query plans" });
    const joins = await author.upsertTopic({ slug: "joins", title: "Joins" });
    await author.attachTopics(source.id, [joins.slug, plans.slug]);
    await author.addEdge(plans.id, joins.id);
    const quiz = {
      type: "quiz",
      id: "cost",
      questions: [
        {
          prompt: "What does cost estimate?",
          options: [{ text: "Time" }, { text: "Work" }],
          correctIndex: 1,
        },
      ],
    };
    const createLesson = async (topicId: string, title: string, position: number) => {
      const lesson = (await author.createLesson({ topicId, title, position, blocks: [quiz] }))!;
      for (const block of ["a", "b"]) await sourceExercise(db, author, source.id, lesson.id, block);
      return lesson.id;
    };
    const last = await createLesson(joins.id, "Hash joins", 0);
    const second = await createLesson(plans.id, "Scans", 1);
    const first = await createLesson(plans.id, "Costs", 0);
    const breakdown = () => author.getTrackAnalytics(source.id, "lesson");
    expect((await breakdown())?.lessons).toMatchObject([
      { lessonId: first, eligibleLearners: 0 },
      { lessonId: second, eligibleLearners: 0 },
      { lessonId: last, eligibleLearners: 0 },
    ]);

    const readers = await db
      .insert(users)
      .values(["third", "outside"].map((login) => ({ login, handle: randomUUID() })))
      .returning();
    members.push(...readers);
    const third = forAuditTestUser(db, readers[0]!.id);
    const outside = forAuditTestUser(db, readers[1]!.id);
    const login = members[0]!.handle;
    for (const reader of [learner, other, third]) await reader.enrollTrack(login, source.slug);
    const shared = await author.createTrack({
      title: "More plans",
      slug: "shared-" + randomUUID(),
    });
    await author.attachTopics(shared.id, [plans.slug]);
    await db.update(tracks).set({ visibility: "public" }).where(eq(tracks.id, shared.id));
    await outside.enrollTrack(login, shared.slug);
    await learner.enrollTrack(login, shared.slug);
    const target = { scope: "public", track: source.slug, lessonId: first } as const;
    for (const reader of [author, outside]) {
      expect(await reader.markLessonRead(first)).toBeDefined();
      expect(await reader.recordQuizAttempt(first, quiz.id, [1], "ui")).toBeDefined();
      await pastAttempt(db, reader, first, "a", "My answer");
      expect(await reader.submitFlag(target, { kind: "error" })).toBeDefined();
    }
    await learner.markLessonRead(first);
    await learner.markLessonRead(first);
    await third.markLessonRead(first);
    await learner.recordQuizAttempt(first, quiz.id, [{ choice: 0, confidence: "sure" }], "mcp", [
      { questionIndex: 0, variant: null, response: { choice: 1 } },
    ]);
    await learner.recordQuizAttempt(first, quiz.id, [1], "ui");
    await other.recordQuizAttempt(first, quiz.id, [{ unknown: true }], "mcp", [
      { questionIndex: 0, variant: null, response: { choice: 0 } },
    ]);
    await third.recordQuizAttempt(first, quiz.id, [1], "ui");
    await third.recordQuizAttempt(second, quiz.id, [1], "ui");

    async function submit(
      reader: typeof learner,
      lessonId: string,
      blockId: string,
      assessment?: ExerciseAssessment,
      trackId = source.id,
    ) {
      await pastAttempt(db, reader, lessonId, blockId, "Work", trackId, { assessment });
    }
    await submit(learner, first, "a", "not-yet");
    await submit(learner, first, "a", "got-it");
    await submit(learner, first, "a", "not-yet", shared.id);
    await submit(other, first, "a", "partly");
    await submit(other, first, "b", "got-it");
    await submit(third, first, "a", "partly");
    await submit(third, first, "b", "not-yet");
    await submit(learner, second, "a", "got-it");
    await submit(learner, second, "b", "got-it");
    await submit(learner, second, "b");

    await learner.submitFlag(target, { kind: "unclear" });
    await learner.submitFlag(target, { kind: "unclear", blockId: quiz.id });
    await learner.submitFlag({ ...target, track: shared.slug }, { kind: "error" });
    await learner.submitFlag({ ...target, lessonId: second }, { kind: "error" });
    await other.submitFlag(target, { kind: "too-hard" });
    await third.submitFlag(target, { kind: "outdated" });
    const resolved = await third.submitFlag(target, { kind: "error" });
    await author.setFlagStatus(resolved!.id, "resolved");
    await third.leaveTrack(source.id);

    const result = (await breakdown())!;
    expect(result.quizTotals).toMatchObject({ firstAttempts: 4, correct: 2, accuracy: 2 / 3 });
    expect(result.lessons).toMatchObject([
      {
        lessonId: first,
        topicId: plans.id,
        topicSlug: "plans",
        title: "Costs",
        position: 0,
        eligibleLearners: 3,
        readLearners: 2,
        quiz: {
          firstResponses: 3,
          correct: 1,
          accuracy: 0.5,
          dontKnow: 1,
          confidentWrong: 1,
          reAskRecovery: 0.5,
          outdatedResponses: 0,
        },
        exercises: {
          submittedLearners: 3,
          assessedLearners: 3,
          passedLearners: 1,
          partlyLearners: 1,
          notYetLearners: 1,
        },
        flags: { unclear: 2, tooHard: 1, error: 0, outdated: 1, openTotal: 4 },
      },
      {
        lessonId: second,
        topicId: plans.id,
        position: 1,
        eligibleLearners: 3,
        readLearners: 0,
        quiz: { firstResponses: 1, correct: 1, accuracy: 1, reAskRecovery: null },
        flags: { error: 1, openTotal: 1 },
        exercises: {
          submittedLearners: 1,
          assessedLearners: 0,
          passedLearners: 0,
          partlyLearners: 0,
          notYetLearners: 0,
        },
      },
      {
        lessonId: last,
        topicId: joins.id,
        topicSlug: "joins",
        eligibleLearners: 3,
        readLearners: 0,
        quiz: {
          firstResponses: 0,
          correct: 0,
          accuracy: null,
          dontKnow: 0,
          confidentWrong: 0,
          reAskRecovery: null,
          outdatedResponses: 0,
        },
        exercises: {
          submittedLearners: 0,
          assessedLearners: 0,
          passedLearners: 0,
          partlyLearners: 0,
          notYetLearners: 0,
        },
        flags: { unclear: 0, tooHard: 0, error: 0, outdated: 0, openTotal: 0 },
      },
    ]);
    await db.$client.query(
      "delete from track_exercises where id=(select exercise_id from track_exercise_sources where lesson_id=$1 and block_id='a' and track_id=$2)",
      [first, source.id],
    );
    expect((await breakdown())?.lessons?.[0]?.exercises).toMatchObject({
      submittedLearners: 2,
      passedLearners: 1,
      partlyLearners: 0,
      notYetLearners: 1,
    });
  });

  test("first answers, practice and progress follow the source Lesson", async () => {
    const topic = await author.upsertTopic({ slug: "plans", title: "Query plans" });
    await author.attachTopics(source.id, [topic.slug]);
    const q = {
      prompt: "What does cost estimate?",
      options: [{ text: "Milliseconds" }, { text: "Work" }],
      correctIndex: 1,
    };
    const quiz = { type: "quiz" as const, id: "cost", questions: [q] };
    const lesson = (await author.createLesson({
      topicId: topic.id,
      title: "Costs",
      blocks: [quiz],
    }))!;
    await author.markLessonRead(lesson.id);
    const enrollment = (await learner.enrollTrack(members[0]!.handle, source.slug))!;

    expect((await author.getTrackAnalytics(source.id))?.counts.started).toBe(0);
    await learner.markLessonRead(lesson.id);
    const copiedTopic = (await learner.getTopicBySlug(topic.slug))!;
    await learner.recordQuizAttempt(lesson.id, quiz.id, [0], "ui");
    await learner.recordQuizAttempt(lesson.id, quiz.id, [1], "ui");
    const practice = (await learner.getPractice(copiedTopic.id))!;
    await learner.submitPractice(copiedTopic.id, practice.revision, [
      { lessonId: lesson.id, blockId: quiz.id, answers: [1] },
    ]);
    const result = (await author.getTrackAnalytics(source.id))!;
    expect(result.counts).toEqual({
      learners: 1,
      started: 1,
      completed: 1,
      active7: 1,
      active30: 1,
    });
    expect(result.topics[0]).toMatchObject({ learners: 1, quizAccuracy: 0 });
    expect(result.questions[0]).toMatchObject({
      firstAttempts: 1,
      correct: 0,
      wrongOption: "Milliseconds",
      outdated: 0,
    });
    expect(result.outdated).toBe(0);
    const detail = (await author.getLearnerAnalytics(source.id, enrollment.id))!;
    expect(detail.answers.map((a) => [a.chosen, a.correct, a.context, a.outdated])).toEqual([
      ["Milliseconds", false, "lesson", false],
      ["Work", true, "lesson", false],
      ["Work", true, "practice", false],
    ]);
    expect(detail.reviews).toMatchObject([
      { verdict: "strong", practiceCorrect: 1, practiceTotal: 1 },
    ]);
  });
  test("variant edits keep recovery under one question and changed originals exclude it", async () => {
    const topic = await author.upsertTopic({ slug: "count", title: "Count" });
    await author.attachTopics(source.id, [topic.slug]);
    const q = {
      prompt: "How many?",
      options: [{ text: "One" }, { text: "Two" }],
      correctIndex: 1,
      variants: [{ prompt: "Count the pair." }],
    };
    const quiz = { type: "quiz", id: "q", questions: [q] };
    const lesson = (await author.createLesson({
      topicId: topic.id,
      title: "Pairs",
      blocks: [quiz],
    }))!;
    const enrollment = (await learner.enrollTrack(members[0]!.handle, source.slug))!;

    const repeat = { questionIndex: 0, variant: 0, response: { choice: 1 } };
    await learner.recordQuizAttempt(
      lesson.id,
      quiz.id,
      [{ choice: 0, confidence: "sure" }],
      "mcp",
      [repeat],
    );
    await learner.recordQuizAttempt(lesson.id, quiz.id, [{ unknown: true }], "mcp", [
      { ...repeat, variant: null, response: { unknown: true } },
    ]);
    await author.updateLesson(lesson.id, {
      blocks: [{ ...quiz, questions: [{ ...q, variants: [] }] }],
    });
    expect((await author.getTrackAnalytics(source.id))?.questions).toMatchObject([
      {
        firstAttempts: 1,
        correct: 0,
        accuracy: 0,
        confidentWrongRate: 1,
        dontKnowRate: 0,
        reasks: 2,
        recovered: 1,
        recoveredRate: 0.5,
        outdated: 0,
      },
    ]);
    expect((await author.getLearnerAnalytics(source.id, enrollment.id))?.answers).toMatchObject([
      { reaskCorrect: true },
      { reaskCorrect: false },
    ]);
    await author.updateLesson(lesson.id, {
      blocks: [{ ...quiz, questions: [{ ...q, prompt: "Which count?" }] }],
    });
    expect((await author.getTrackAnalytics(source.id))?.questions).toMatchObject([
      { firstAttempts: 0, reasks: 0, recovered: 0, recoveredRate: null, outdated: 2 },
    ]);
  });
  test("the original author sees only results for this Enrollment and no account or Profile fields", async () => {
    const topic = await author.upsertTopic({ slug: "estimates", title: "Estimates" });
    const lesson = (await author.createLesson({ topicId: topic.id, title: "Cardinality" }))!;
    await author.attachTopics(source.id, [topic.slug]);
    const enrollment = (await learner.enrollTrack(members[0]!.handle, source.slug))!;
    const anchor = await learner.upsertTopic({ slug: topic.slug, title: "My estimates" });
    const unrelated = await learner.createTrack({ title: "Other work" });
    await learner.attachTopics(unrelated.id, [anchor.slug]);
    const exercise = await sourceExercise(db, author, source.id, lesson.id, "explain");
    const assessment = {
      feedback: "Explain how the skew affects the estimate.",
      assessmentMethod: "agent_review" as const,
      evidence: "Identified skew without explaining the effect.",
    };
    const result = await pastAttempt(
      db,
      learner,
      lesson.id,
      "explain",
      "Uneven distribution",
      source.id,
      { ...assessment, assessment: "partly", assessedAt: new Date() },
    );
    await pastAttempt(db, learner, lesson.id, "explain", "Unrelated exercise answer", unrelated.id);
    for (const [trackId, prompt] of [
      [source.id, "How did the estimate differ?"],
      [unrelated.id, "Unrelated Grill prompt"],
    ] as const) {
      const grill = (await learner.startGrill({ trackId, title: "Estimates" }))!;
      const question = (await learner.addGrillQuestion(grill.id, {
        topicId: anchor.id,
        prompt,
      }))!;
      await learner.answerGrillQuestion(question.id, "Too low", "ui");
      await learner.judgeGrillQuestion(question.id, "strong");
    }
    await learner.updateProfile({ notes: "Personal note", goals: ["Private questionnaire"] });
    await learner.recordReviewResult(anchor.id, "partial", "Private review note");
    const detail = (await author.getLearnerAnalytics(source.id, enrollment.id))!;
    expect(detail.exercises).toMatchObject([
      {
        answer: "Uneven distribution",
        assessment: "partly",
        serverVerified: false,
        ...assessment,
        assessedAt: result.assessedAt!.toISOString(),
        versionStatus: "current",
        outdated: false,
      },
    ]);
    await author.updateTrackExercise(exercise.id, {
      body: { ...explanation, introduction: "Updated." },
    });
    expect((await author.getLearnerAnalytics(source.id, enrollment.id))?.exercises).toMatchObject([
      { ...assessment, versionStatus: "outdated", outdated: true },
    ]);
    expect(detail.grills).toMatchObject([
      { prompt: "How did the estimate differ?", verdict: "strong" },
    ]);
    expect(detail.reviews).toMatchObject([{ verdict: "partial" }]);
    const json = JSON.stringify(detail);
    expect(json).not.toMatch(
      /Personal note|Private questionnaire|Private review note|Unrelated|"login"|"email"|"userId"/,
    );
    const foreign = (await other.enrollTrack(members[0]!.handle, source.slug))!;
    expect(await author.getLearnerAnalytics(unrelated.id, foreign.id)).toBeUndefined();
    const another = await author.createTrack({ title: "Another original" });
    expect(await author.getLearnerAnalytics(another.id, enrollment.id)).toBeUndefined();
  });

  const noRunner = async () => {
    throw new Error("An explanation does not run code");
  };

  test("learner detail lists native attempts with their assessment, labels and version", async () => {
    const topic = await author.upsertTopic({ slug: "events", title: "Events" });
    await author.attachTopics(source.id, [topic.slug]);
    const send = (await author.createLesson({ topicId: topic.id, title: "Send" }))!;
    const receive = (await author.createLesson({ topicId: topic.id, title: "Receive" }))!;
    const exercise = (await author.createTrackExercise(source.id, {
      body: explanation,
      unlockedBy: [receive.id, send.id],
      relatedLessons: [send.id],
    }))!;
    const enrollment = (await learner.enrollTrack(members[0]!.handle, source.slug))!;
    await learner.markLessonRead(send.id);
    await learner.markLessonRead(receive.id);
    const answer = "Send, then receive.";
    const submitted = (await learner.checkTrackExercise(exercise.id, { answer }, noRunner))!;
    const details = {
      assessmentMethod: "agent_review" as const,
      feedback: "Correct sequence.",
      evidence: "Both events are named in order.",
    };
    await learner.assessTrackExercise(exercise.id, submitted.id, "got-it", details);
    const attempts = async () =>
      (await author.getLearnerAnalytics(source.id, enrollment.id))!.exercises;
    const entries = await attempts();
    expect(entries).toEqual([
      {
        id: submitted.id,
        lesson: receive.title,
        blockId: explanation.statement.goal,
        answer,
        ...details,
        assessment: "got-it",
        serverVerified: false,
        assessedAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/),
        at: expect.any(String),
        outdated: false,
        versionStatus: "current",
      },
    ]);
    expect((await author.getTrackAnalytics(source.id))!.topics[0]?.exerciseCompletion).toBe(1);

    // Same Exercise, different learner; same learner, different Track.
    await other.enrollTrack(members[0]!.handle, source.slug);
    await other.markLessonRead(send.id);
    await other.markLessonRead(receive.id);
    expect(
      await other.checkTrackExercise(exercise.id, { answer: "Someone else's answer" }, noRunner),
    ).toBeDefined();
    const elsewhere = await author.createTrack({ title: "Elsewhere" });
    await author.attachTopics(elsewhere.id, [topic.slug]);
    await db.update(tracks).set({ visibility: "public" }).where(eq(tracks.id, elsewhere.id));
    const foreign = (await author.createTrackExercise(elsewhere.id, {
      body: explanation,
      unlockedBy: [send.id],
      relatedLessons: [],
    }))!;
    await learner.enrollTrack(members[0]!.handle, elsewhere.slug);
    expect(
      await learner.checkTrackExercise(foreign.id, { answer: "Other track" }, noRunner),
    ).toBeDefined();
    await author.updateTrackExercise(exercise.id, {
      body: { ...explanation, title: "Trace the sequence" },
    });
    expect(await attempts()).toEqual([
      {
        ...entries[0],
        answer,
        blockId: "Trace the sequence",
        versionStatus: "outdated",
        outdated: true,
      },
    ]);
  });

  test("learner detail lists migrated and unmapped attempts once in submission order", async () => {
    const topic = await author.upsertTopic({ slug: "messages", title: "Messages" });
    const next = await author.upsertTopic({ slug: "delivery", title: "Delivery" });
    await author.attachTopics(source.id, [topic.slug, next.slug]);
    const original = (await author.createLesson({ topicId: topic.id, title: "Original" }))!;
    const replacement = (await author.createLesson({ topicId: next.id, title: "Replacement" }))!;
    const exercise = await sourceExercise(db, author, source.id, original.id, "source-block");
    await author.updateTrackExercise(exercise.id, {
      unlockedBy: [replacement.id],
      relatedLessons: [],
    });
    // The source is still the attribution, even outside the current programme.
    await author.detachTopicFromTrack(source.id, topic.id);
    const enrollment = (await learner.enrollTrack(members[0]!.handle, source.slug))!;
    await learner.markLessonRead(replacement.id);
    const past = await pastAttempt(db, learner, original.id, "source-block", "Before migration");
    const orphan = await pastAttempt(
      db,
      learner,
      replacement.id,
      "removed",
      "Original answer",
      source.id,
    );
    const current = (await learner.checkTrackExercise(
      exercise.id,
      { answer: "After migration" },
      noRunner,
    ))!;
    const retry = (await learner.checkTrackExercise(exercise.id, { answer: "Retry" }, noRunner))!;
    const rows = (await author.getLearnerAnalytics(source.id, enrollment.id))!.exercises;
    expect(rows.map((r) => [r.id, r.lesson, r.blockId, r.answer, r.versionStatus])).toEqual([
      [past.id, original.title, "source-block", "Before migration", "current"],
      [orphan.id, replacement.title, "removed", "Original answer", "outdated"],
      [current.id, original.title, "source-block", "After migration", "current"],
      [retry.id, original.title, "source-block", "Retry", "current"],
    ]);
  });

  test("changing the source version never promotes a later matching retry to first attempt", async () => {
    const topic = await author.upsertTopic({ slug: "sort", title: "Sorting" });
    await author.attachTopics(source.id, [topic.slug]);
    const quiz = {
      id: "compare",
      type: "quiz" as const,
      questions: [
        {
          prompt: "Which value comes first?",
          options: [{ text: "X" }, { text: "Y" }],
          correctIndex: 0,
          code: { language: "text", source: "X < Y" },
        },
      ],
    };
    const sourceLesson = (await author.createLesson({
      topicId: topic.id,
      title: "Comparators",
      blocks: [quiz],
    }))!;
    await learner.enrollTrack(members[0]!.handle, source.slug);
    await learner.recordQuizAttempt(sourceLesson.id, quiz.id, [{ unknown: true }], "ui");
    const newQuiz = {
      ...quiz,
      questions: [
        { ...quiz.questions[0]!, code: { language: "text", source: "Y < X" }, correctIndex: 1 },
      ],
    };
    await author.updateLesson(sourceLesson.id, { blocks: [newQuiz] });

    await learner.recordQuizAttempt(sourceLesson.id, quiz.id, [1], "ui");
    expect((await author.getTrackAnalytics(source.id))?.questions).toMatchObject([
      {
        firstAttempts: 0,
        correct: 0,
        outdated: 1,
        wrongOption: null,
        dontKnowRate: null,
        confidentWrongRate: null,
      },
    ]);
    await author.updateLesson(sourceLesson.id, { blocks: [] });
    expect(await author.getTrackAnalytics(source.id)).toMatchObject({ questions: [], outdated: 2 });
    expect(await author.getTrackAnalytics(source.id, "lesson")).toMatchObject({
      questions: [],
      outdated: 2,
      lessons: [{ quiz: { firstResponses: 0, accuracy: null, outdatedResponses: 2 } }],
    });
  });
  test("wrong-option frequency uses first answers per learner, including Practice as the first answer", async () => {
    const [third] = await db
      .insert(users)
      .values({ login: "reader", handle: randomUUID() })
      .returning();
    members.push(third!);
    const topic = await author.upsertTopic({ slug: "estimates", title: "Estimates" });
    const q = {
      prompt: "What does cost estimate?",
      options: [{ text: "Rows" }, { text: "Time" }, { text: "Work" }],
      correctIndex: 2,
    };
    await author.createLesson({
      topicId: topic.id,
      title: "Costs",
      blocks: [
        {
          type: "quiz",
          id: "cost",
          questions: [q, { ...q, prompt: "Which estimate changes with page cost?" }],
        },
      ],
    });
    await author.attachTopics(source.id, [topic.slug]);
    const copies = [learner, other, forAuditTestUser(db, third!.id)];
    for (const [i, own] of copies.entries()) {
      await own.enrollTrack(members[0]!.handle, source.slug);
      const [l] = await own.listLessonSummaries(topic.id);
      if (i === 2) {
        await own.markLessonRead(l!.id);
        const t = (await own.getTopicBySlug(topic.slug))!;
        const practice = (await own.getPractice(t.id))!;
        await own.submitPractice(t.id, practice.revision, [
          {
            lessonId: l!.id,
            blockId: "cost",
            answers: [{ choice: 1 }, { choice: 0, confidence: "sure" }],
          },
        ]);
      } else
        await own.recordQuizAttempt(
          l!.id,
          "cost",
          [{ choice: i }, i === 0 ? { unknown: true } : { choice: 2, confidence: "unsure" }],
          "ui",
        );
      await own.recordQuizAttempt(l!.id, "cost", [0, 0], "ui");
      await own.recordQuizAttempt(l!.id, "cost", [2, 2], "ui");
    }
    const overview = (await author.getTrackAnalytics(source.id))!;
    expect(overview.quizTotals).toMatchObject({
      firstAttempts: 6,
      chosenAttempts: 5,
      correct: 1,
      unknown: 1,
      confidentWrong: 1,
      dontKnowRate: 1 / 6,
      confidentWrongRate: 1 / 5,
    });
    expect(overview.topics[0]!.quizAccuracy).toBe(1 / 5);
    expect(overview.questions).toMatchObject([
      { firstAttempts: 3, correct: 0, wrongOption: "Time", outdated: 0 },
      {
        firstAttempts: 3,
        chosenAttempts: 2,
        correct: 1,
        accuracy: 0.5,
        wrongOption: "Rows",
        unknown: 1,
        confidentWrong: 1,
        dontKnowRate: 1 / 3,
        confidentWrongRate: 0.5,
      },
    ]);
    const enrollment = overview.learners.find((row) => row.handle === members[1]!.handle)!;
    const detail = await author.getLearnerAnalytics(source.id, enrollment.id);
    expect(detail?.answers[1]).toMatchObject({
      choice: null,
      chosen: null,
      unknown: true,
      correct: null,
      outdated: false,
    });
  });
});
