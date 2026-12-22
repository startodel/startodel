import {
  AuditRubric,
  summarizeLessonRubrics,
  type ExternalPrerequisites,
  type LessonRubricEntry,
  BlockAudit,
  blockHash,
  inviteAuditIssues,
  type SubjectAudit,
  type LessonBlocks,
  type Track,
  type TrackCheckReport,
} from "@startodel/core";
import { and, desc, eq, getTableColumns, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import type { Connection } from "./index.ts";
import {
  exerciseRows,
  exerciseFindings,
  latestExerciseAudits,
  type ExerciseAuditHash,
} from "./track-exercise-audits.ts";
import { externalPrerequisites } from "./external-prerequisites.ts";
import { edgesFor } from "./catalog.ts";
import {
  auditSnapshot,
  loadRubricContent,
  readLessonRubrics,
  rubricVersions,
  recordLessonRubrics,
} from "./lesson-rubrics.ts";
import { trackTopicOrder } from "./track-order.ts";
import { clarityFlagCounts } from "./flags.ts";
import { trackChecks } from "./track-check.ts";
import { questionsAtRisk, countQuestionAnswers } from "./question-answers.ts";
import { ownedId, referencedRow } from "./owned.ts";
import {
  memberLessons,
  auditTopics,
  recordSubjectAudits,
  subjectVerdicts,
} from "./subject-audits.ts";
import {
  subjectAudits,
  auditRuns,
  blockAudits,
  trackExerciseAudits,
  lessons,
  lessonRubrics,
  tracks,
} from "./schema.ts";

const { snapshotHash: _snapshotHash, ...runColumns } = getTableColumns(auditRuns);

type GuideSubject = {
  kind: SubjectAudit["kind"];
  topicId?: string;
  lessonId?: string;
  termId?: string;
};

type AuditLesson = { id: string; title: string; blocks: LessonBlocks };

export function auditsForOwner(
  db: Connection,
  ownerId: string,
  exerciseAuditHash: ExerciseAuditHash,
) {
  const audits = auditQueries(db, ownerId, exerciseAuditHash);
  return {
    ...audits,
    getTrackAudit(trackId: string, checked?: TrackCheckReport, external?: ExternalPrerequisites) {
      // The scorecard already supplies its check from a repeatable-read transaction.
      if (checked) return audits.getTrackAudit(trackId, checked, external);
      return db.transaction(
        (tx) => auditQueries(tx, ownerId, exerciseAuditHash).getTrackAudit(trackId),
        { isolationLevel: "repeatable read", accessMode: "read only" },
      );
    },
  };
}

function auditQueries(db: Connection, ownerId: string, exerciseAuditHash: ExerciseAuditHash) {
  const ownRun = (id: string) => and(eq(auditRuns.id, id), eq(auditRuns.ownerId, ownerId));

  function latestBlockAudits(lessonIds: string[]) {
    return db
      .selectDistinctOn([blockAudits.lessonId, blockAudits.blockId], {
        lessonId: blockAudits.lessonId,
        blockId: blockAudits.blockId,
        hash: blockAudits.blockHash,
        level: blockAudits.level,
        category: blockAudits.category,
        comment: blockAudits.comment,
      })
      .from(blockAudits)
      .where(and(eq(blockAudits.ownerId, ownerId), inArray(blockAudits.lessonId, lessonIds)))
      .orderBy(
        blockAudits.lessonId,
        blockAudits.blockId,
        desc(blockAudits.createdAt),
        desc(blockAudits.id),
      );
  }

  async function lessonBlockAudits(rows: AuditLesson[]) {
    const latest = rows.length ? await latestBlockAudits(rows.map((row) => row.id)) : [];
    const byBlock = new Map(latest.map((a) => [a.lessonId + "/" + a.blockId, a]));
    return rows.map(({ id, title, blocks }) => ({
      id,
      title,
      blocks: blocks.map((block) => {
        const hash = blockHash(block);
        const previous = byBlock.get(id + "/" + block.id);

        return {
          blockId: block.id,
          hash,
          level: previous?.hash === hash ? previous.level : ("unchecked" as const),
          category: previous?.category ?? null,
          comment: previous?.comment ?? null,
        };
      }),
    }));
  }
  return {
    lessonBlockAudits,
    subjectVerdicts: (trackId: string, topicIds: string[], lessonIds: string[]) =>
      subjectVerdicts(db, ownerId, trackId, topicIds, lessonIds, exerciseAuditHash),
    externalPrerequisites: (trackId: string) => externalPrerequisites(db, ownerId, trackId),
    lessonRubricVersions: (trackId: string) => rubricVersions(db, ownerId, trackId),
    recordLessonRubrics: (runId: string, input: LessonRubricEntry[]) =>
      recordLessonRubrics(db, ownerId, runId, input),
    recordSubjectAudits: (runId: string, input: SubjectAudit[]) =>
      recordSubjectAudits(db, ownerId, runId, input, exerciseAuditHash),
    async getGuideAudits(track: Pick<Track, "id" | "title" | "description" | "audience">) {
      const topics = await auditTopics(db, ownerId, track.id).orderBy(trackTopicOrder);
      const topicIds = topics.map((t) => t.id);
      const rows = await db
        .select({
          id: lessons.id,
          topicId: lessons.topicId,
          summary: lessons.summary,
          terms: lessons.terms,
          updatedAt: lessons.updatedAt,
          hasBlocks: sql<boolean>`jsonb_array_length(${lessons.blocks}) > 0`,
        })
        .from(lessons)
        .where(and(eq(lessons.userId, ownerId), inArray(lessons.topicId, topicIds)))
        .orderBy(desc(lessons.updatedAt), lessons.id);
      const lessonIds = rows.map((lesson) => lesson.id);
      const topicsWithLessons = new Set(rows.map((lesson) => lesson.topicId));
      // Bound original Lesson reads. Select candidates only after taking the latest
      // verdict per Block so a newer green supersedes any earlier finding.
      const limit = 100;
      const latest = latestBlockAudits(lessonIds).as("latest");
      const [verdicts, candidates] = await Promise.all([
        subjectVerdicts(db, ownerId, track.id, topicIds, lessonIds, exerciseAuditHash),
        db
          .selectDistinct({ lessonId: latest.lessonId })
          .from(latest)
          .where(inArray(latest.level, ["yellow", "red"]))
          .limit(limit + 1),
      ]);

      let subject: (GuideSubject & { stale: boolean }) | "more" | undefined;
      let subjectIssues = 0;
      function inspect(target: GuideSubject, finding: ReturnType<typeof verdicts.track>) {
        if (!finding) return;
        if (!finding.checked) subject ??= { ...target, stale: !!finding.hash };
        else if (finding.level !== "green") subjectIssues++;
      }

      const trackFlow = verdicts.latestFlow("track_flow", track.id);
      const checkTrackFlow = trackFlow && trackFlow.level !== "green";
      const flowTopics = [];
      let missingTopicFlows = 0;
      let firstMissingTopicId: string | undefined;
      inspect({ kind: "track_text" }, verdicts.track(track));
      for (const topic of topics) {
        inspect({ kind: "topic_summary", topicId: topic.id }, verdicts.topic(topic));
        const flow = verdicts.latestFlow("topic_flow", topic.id);
        if (checkTrackFlow || (flow && flow.level !== "green")) flowTopics.push(topic);
        if (!flow && topicsWithLessons.has(topic.id)) {
          firstMissingTopicId ??= topic.id;
          missingTopicFlows++;
        }
      }

      const blockLessons = new Set(candidates.map((row) => row.lessonId));
      const flowTopicIds = new Set(flowTopics.map((topic) => topic.id));
      const required = new Set(blockLessons);
      const pending: string[] = [];
      for (const lesson of rows) {
        const lessonId = lesson.id;
        inspect({ kind: "lesson_summary", lessonId }, verdicts.lesson(lesson));
        for (const term of lesson.terms) {
          inspect(
            { kind: "lesson_term", lessonId, termId: term.id },
            verdicts.term(lessonId, term),
          );
        }
        // A draft without Blocks still contributes its title and position to Topic flow.
        if (flowTopicIds.has(lesson.topicId)) required.add(lessonId);
        if (!lesson.hasBlocks) continue;
        const flow = verdicts.latestFlow("lesson_flow", lessonId);
        if (flow && flow.level !== "green") required.add(lessonId);
        else if (!required.has(lessonId) && (!flow || lesson.updatedAt >= flow.inspectedAt))
          pending.push(lessonId);
      }

      const coverage = {
        hasLessonContent: rows.some((lesson) => lesson.hasBlocks),
        missingTopicFlows,
        firstMissingTopicId,
        missingTrackFlow:
          !trackFlow && topics.length > 0 && topicsWithLessons.size === topics.length,
      };
      // Only the search for an unchecked Lesson is sampled. Every possible finding
      // needs its original content, including all Lessons of an enclosing flow.
      if (required.size > limit) {
        return { ...coverage, subject, subjectIssues: null, blockIssues: null };
      }
      const sample = subject ? [] : pending.slice(0, Math.min(5, limit - required.size));
      const ids = [...required, ...sample];
      const originals = ids.length
        ? await memberLessons(db, ownerId, track.id, ids).orderBy(lessons.position, lessons.id)
        : [];
      for (const lesson of originals) {
        inspect({ kind: "lesson_flow", lessonId: lesson.id }, verdicts.flow(lesson));
      }
      if (flowTopics.length || checkTrackFlow) {
        const flows = verdicts.flows(flowTopics, originals);
        for (const [topicId, flow] of flows.topics) {
          if (verdicts.latestFlow("topic_flow", topicId)) {
            inspect({ kind: "topic_flow", topicId }, flow);
          }
        }
        if (checkTrackFlow) {
          inspect(
            { kind: "track_flow" },
            await flows.track(
              track,
              await edgesFor(db, ownerId, topicIds),
              await externalPrerequisites(db, ownerId, track.id),
            ),
          );
        }
      }
      if (pending.length > sample.length) subject ??= "more";

      const checked = await lessonBlockAudits(originals.filter((row) => blockLessons.has(row.id)));
      const latestExercises = await latestExerciseAudits(db, ownerId, track.id);
      const candidatesById = [...latestExercises.values()].filter((e) => e.level !== "green");
      // Only fetch original Exercise bodies that might still have an open finding.
      const candidateBodies = candidatesById.length
        ? await exerciseRows(
            db,
            ownerId,
            track.id,
            candidatesById.map((e) => e.id),
          )
        : [];
      const exerciseIssues = candidateBodies.filter(
        (e) => latestExercises.get(e.id)?.hash === exerciseAuditHash(e.body),
      );
      const blockIssues = checked.reduce(
        (sum, lesson) =>
          sum +
          lesson.blocks.filter((block) => block.level === "yellow" || block.level === "red").length,
        exerciseIssues.length,
      );
      return { ...coverage, subject, subjectIssues, blockIssues };
    },
    async getTrackAudit(
      trackId: string,
      checked?: TrackCheckReport,
      external?: ExternalPrerequisites,
    ) {
      const snapshot = checked
        ? undefined
        : await trackChecks(db, ownerId).checkTrackWithContent(trackId);
      const report = checked ?? snapshot?.report;
      if (!report) return;
      const content = await loadRubricContent(db, ownerId, trackId, external ?? snapshot?.external);
      if (!content) return;
      const { track, rows, topicRows, edges, hashes, context } = content;
      const topicIds = topicRows.map((t) => t.id);
      const verdicts = await subjectVerdicts(
        db,
        ownerId,
        trackId,
        topicIds,
        rows.map((l) => l.id),
        exerciseAuditHash,
      );
      const counts = { green: 0, yellow: 0, red: 0, unchecked: 0 };
      function count(finding: ReturnType<typeof verdicts.term>) {
        counts[finding.checked ? finding.level! : "unchecked"]++;
        return finding;
      }
      const trackText = verdicts.track(track);
      const flows = verdicts.flows(topicRows, rows);
      const subjects = {
        track: trackText && { trackId, ...count(trackText) },
        trackFlow: { trackId, ...count(await flows.track(track, edges, content.external)) },
        topicFlows: topicRows.map(({ id, title }) => ({
          topicId: id,
          title,
          ...count(flows.topics.get(id)!),
        })),
        topics: topicRows.flatMap((topic) => {
          const finding = verdicts.topic(topic);
          return finding ? [{ topicId: topic.id, title: topic.title, ...count(finding) }] : [];
        }),
        lessons: rows.flatMap((lesson) => {
          const summary = verdicts.lesson(lesson);
          const flow = verdicts.flow(lesson);
          const terms = lesson.terms.map((term) => ({
            termId: term.id,
            term: term.term,
            ...count(verdicts.term(lesson.id, term)),
          }));
          if (!summary && !flow && !terms.length) return [];
          return [
            {
              lessonId: lesson.id,
              title: lesson.title,
              summary: summary && count(summary),
              flow: flow && count(flow),
              terms,
            },
          ];
        }),
        counts,
      };
      const rubrics = await readLessonRubrics(db, ownerId, track.id, rows, hashes);
      const summary = (await lessonBlockAudits(rows)).map((lesson, i) => ({
        ...lesson,
        topicId: rows[i]!.topicId,
        originalLanguage: rows[i]!.language,
        revision: rows[i]!.revision,
        rubric: rubrics[i]!,
      }));
      const exercises = await exerciseFindings(db, ownerId, trackId, exerciseAuditHash);
      const answers = await countQuestionAnswers(
        db,
        ownerId,
        rows.flatMap((row) => questionsAtRisk(row.id, row.blocks)),
      );
      const flags = await clarityFlagCounts(db, ownerId, trackId);
      const [graded] = await db
        .select({
          runId: auditRuns.id,
          finishedAt: auditRuns.finishedAt,
          rubric: auditRuns.rubric,
          snapshotHash: auditRuns.snapshotHash,
        })
        .from(auditRuns)
        .where(
          and(
            eq(auditRuns.ownerId, ownerId),
            eq(auditRuns.trackId, trackId),
            isNotNull(auditRuns.finishedAt),
            isNotNull(auditRuns.rubric),
          ),
        )
        .orderBy(desc(auditRuns.finishedAt), desc(auditRuns.id))
        .limit(1);
      const byLesson = Map.groupBy(answers, (answer) => answer.lessonId);
      const currentGrade =
        !!graded?.snapshotHash &&
        graded.snapshotHash === (await auditSnapshot(db, ownerId, track.id, context, hashes)) &&
        summary.every((lesson) => lesson.blocks.every((block) => block.level === "green")) &&
        exercises.every((exercise) => exercise.level === "green") &&
        counts.yellow === 0 &&
        counts.red === 0 &&
        counts.unchecked === 0;
      return {
        rubricScope: "original" as const,
        lessonRubrics: summarizeLessonRubrics(summary),
        latestRubric:
          graded?.finishedAt && graded.rubric
            ? {
                runId: graded.runId,
                finishedAt: graded.finishedAt,
                ...graded.rubric,
                stale: !currentGrade,
                staleReason: currentGrade ? null : ("content_changed" as const),
              }
            : null,
        subjects,
        exercises,
        inviteReady:
          report.ok && summary.length > 0 && !inviteAuditIssues(summary, exercises).length,
        lessons: summary.map((lesson) => ({
          ...lesson,
          learnerFlags: flags.get(lesson.id) ?? { unclear: 0, tooHard: 0 },
          answers: byLesson.get(lesson.id) ?? [],
        })),
      };
    },
    startAuditRun(trackId: string, connectionId?: string) {
      // Pin the original content before inspection. Finishing an older run
      // must never silently sign off a later edit, even after a green recheck.
      return db.transaction(
        async (tx) => {
          const content = await loadRubricContent(tx, ownerId, trackId);
          if (!content) return;
          const snapshotHash = await auditSnapshot(
            tx,
            ownerId,
            trackId,
            content.context,
            content.hashes,
          );
          return referencedRow(
            tx
              .insert(auditRuns)
              .values({ trackId, ownerId, connectionId, snapshotHash })
              .returning(runColumns),
          );
        },
        { isolationLevel: "repeatable read" },
      );
    },
    async listAuditRuns(trackId: string) {
      if (!(await db.$count(tracks, ownedId(tracks, ownerId, trackId)))) return;
      return db
        .select({
          ...runColumns,
          lessonRubricCount: db.$count(
            lessonRubrics,
            and(eq(lessonRubrics.ownerId, ownerId), eq(lessonRubrics.runId, auditRuns.id)),
          ),
          subjectAuditCount: db.$count(
            subjectAudits,
            and(eq(subjectAudits.ownerId, ownerId), eq(subjectAudits.runId, auditRuns.id)),
          ),
        })
        .from(auditRuns)
        .where(and(eq(auditRuns.ownerId, ownerId), eq(auditRuns.trackId, trackId)))
        .orderBy(desc(auditRuns.createdAt), desc(auditRuns.id));
    },
    async finishAuditRun(runId: string, rubric?: AuditRubric) {
      const [closed] = await db
        .update(auditRuns)
        .set({ finishedAt: sql`clock_timestamp()`, rubric: AuditRubric.optional().parse(rubric) })
        .where(and(ownRun(runId), isNull(auditRuns.finishedAt)))
        .returning(runColumns);
      if (closed) return closed;
      const [existing] = await db.select(runColumns).from(auditRuns).where(ownRun(runId));
      if (existing && rubric !== undefined) throw new RangeError("Audit Run is finished");
      return existing;
    },
    recordBlockAudits(runId: string, input: BlockAudit[]) {
      return db.transaction(async (tx) => {
        if (
          Array.isArray(input) &&
          input.some((a) => a && typeof a === "object" && "exerciseId" in a)
        ) {
          // A Track deletion takes the parent lock first and cascades to its Audit Runs.
          // Locate the parent without locking the child, then recheck the run below.
          const [parent] = await tx
            .select({ id: tracks.id })
            .from(tracks)
            .where(
              and(
                eq(tracks.userId, ownerId),
                inArray(
                  tracks.id,
                  tx.select({ id: auditRuns.trackId }).from(auditRuns).where(ownRun(runId)),
                ),
              ),
            )
            .for("share");
          if (!parent) return;
        }
        const [run] = await tx.select().from(auditRuns).where(ownRun(runId)).for("update");
        if (!run) return;
        if (run.finishedAt) throw new RangeError("Audit Run is finished");
        const audits = BlockAudit.array().nonempty().parse(input);
        const lessonAudits = audits.filter((a) => "lessonId" in a);
        const exerciseAudits = audits.filter((a) => "exerciseId" in a);
        const exerciseBodies = exerciseAudits.length
          ? await exerciseRows(
              tx,
              ownerId,
              run.trackId,
              exerciseAudits.map((a) => a.exerciseId),
            )
          : [];
        const hashes = new Map(exerciseBodies.map((row) => [row.id, exerciseAuditHash(row.body)]));
        const rows = lessonAudits.length
          ? await memberLessons(
              tx,
              ownerId,
              run.trackId,
              lessonAudits.map((a) => a.lessonId),
            )
              .orderBy(lessons.id)
              .for("update", { of: lessons })
          : [];
        const byLesson = new Map(rows.map((row) => [row.id, row.blocks]));
        for (const [index, audit] of audits.entries()) {
          if ("exerciseId" in audit) {
            const hash = hashes.get(audit.exerciseId);
            if (!hash)
              throw new RangeError(
                `audits[${index}] exerciseId ${audit.exerciseId} was not found on this Track.`,
              );
            if (hash !== audit.hash)
              throw new RangeError(
                `Exercise ${audit.exerciseId} has a different Block Hash. Read its current content and audit it again.`,
              );
            continue;
          }
          const blocks = byLesson.get(audit.lessonId);
          if (!blocks)
            throw new RangeError(
              `audits[${index}] lessonId ${audit.lessonId} was not found on this Track.`,
            );
          const block = blocks.find((b) => b.id === audit.blockId);
          if (!block)
            throw new RangeError(
              `audits[${index}] blockId ${audit.blockId} was not found in lessonId ${audit.lessonId}.`,
            );
          if (blockHash(block) !== audit.hash)
            throw new RangeError(
              `Block ${audit.blockId} has a different Block Hash. Read its current content and audit it again.`,
            );
        }
        const inserted = lessonAudits.length
          ? await tx
              .insert(blockAudits)
              .values(
                lessonAudits.map(({ hash, ...audit }) => ({
                  ...audit,
                  ownerId,
                  runId,
                  blockHash: hash,
                })),
              )
              .onConflictDoNothing()
              .returning({ id: blockAudits.id })
          : [];
        if (inserted.length !== lessonAudits.length)
          throw new RangeError("A Block can be audited only once per Audit Run");
        if (exerciseAudits.length) {
          const saved = await tx
            .insert(trackExerciseAudits)
            .values(
              exerciseAudits.map(({ hash, ...audit }) => ({
                ...audit,
                runId,
                ownerId,
                trackId: run.trackId,
                blockHash: hash,
              })),
            )
            .onConflictDoNothing()
            .returning({ id: trackExerciseAudits.id });
          if (saved.length !== exerciseAudits.length)
            throw new RangeError("An Exercise can be audited only once per Audit Run");
        }
        return { recorded: audits.length };
      });
    },
  };
}
