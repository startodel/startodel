import {
  BlockAudit,
  blockHash,
  inviteAuditIssues,
  type SubjectAudit,
  type LessonBlocks,
  type Track,
} from "@startodel/core";
import { and, desc, eq, getTableColumns, inArray, sql } from "drizzle-orm";
import type { Connection } from "./index.ts";
import { edgesFor } from "./catalog.ts";
import { trackTopicOrder } from "./track-order.ts";
import { clarityFlagCounts } from "./flags.ts";
import { trackChecks } from "./track-check.ts";
import { questionsAtRisk, countQuestionAnswers } from "./question-answers.ts";
import { ownedId, referencedRow } from "./owned.ts";
import {
  auditTrackText,
  memberLessons,
  auditTopics,
  recordSubjectAudits,
  subjectVerdicts,
} from "./subject-audits.ts";
import { subjectAudits, auditRuns, blockAudits, lessons, trackTopics, tracks } from "./schema.ts";

type AuditLesson = { id: string; title: string; blocks: LessonBlocks };

export function auditsForOwner(db: Connection, ownerId: string) {
  const ownRun = (id: string) => and(eq(auditRuns.id, id), eq(auditRuns.ownerId, ownerId));

  async function lessonBlockAudits(rows: AuditLesson[]) {
    const latest = rows.length
      ? await db
          .selectDistinctOn([blockAudits.lessonId, blockAudits.blockId], {
            lessonId: blockAudits.lessonId,
            blockId: blockAudits.blockId,
            hash: blockAudits.blockHash,
            level: blockAudits.level,
            category: blockAudits.category,
            comment: blockAudits.comment,
          })
          .from(blockAudits)
          .where(
            and(
              eq(blockAudits.ownerId, ownerId),
              inArray(
                blockAudits.lessonId,
                rows.map((row) => row.id),
              ),
            ),
          )
          .orderBy(
            blockAudits.lessonId,
            blockAudits.blockId,
            desc(blockAudits.createdAt),
            desc(blockAudits.id),
          )
      : [];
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
      subjectVerdicts(db, ownerId, trackId, topicIds, lessonIds),
    recordSubjectAudits: (runId: string, input: SubjectAudit[]) =>
      recordSubjectAudits(db, ownerId, runId, input),
    async nextSubjectAudit(track: Pick<Track, "id" | "title" | "description" | "audience">) {
      const topics = await auditTopics(db, ownerId, track.id).orderBy(
        trackTopics.position,
        trackTopics.topicId,
      );
      const topicIds = topics.map((t) => t.id);
      const verdicts = await subjectVerdicts(db, ownerId, track.id, topicIds, []);
      const text = verdicts.track(track);
      if (text && !text.checked) return { kind: "track_text", stale: !!text.hash };
      if (!topicIds.length) return;
      for (const topic of topics) {
        const summary = verdicts.topic(topic);
        if (summary && !summary.checked)
          return { kind: "topic_summary", topicId: topic.id, stale: !!summary.hash };
      }

      const rows = await db
        .select({
          id: lessons.id,
          summary: lessons.summary,
          terms: lessons.terms,
          updatedAt: lessons.updatedAt,
        })
        .from(lessons)
        .where(and(eq(lessons.userId, ownerId), inArray(lessons.topicId, topicIds)))
        .orderBy(desc(lessons.updatedAt), lessons.id);
      if (!rows.length) return;
      const findings = await subjectVerdicts(
        db,
        ownerId,
        track.id,
        [],
        rows.map((l) => l.id),
      );
      const flowIds = [];
      for (const lesson of rows) {
        const lessonId = lesson.id;
        const summary = findings.lesson(lesson);
        if (summary && !summary.checked)
          return { kind: "lesson_summary", lessonId, stale: !!summary.hash };
        for (const term of lesson.terms) {
          const result = findings.term(lessonId, term);
          if (!result.checked)
            return { kind: "lesson_term", lessonId, termId: term.id, stale: !!result.hash };
        }
        // Recording checks the hash under lock. Only a subsequent edit can invalidate it.
        const inspected = findings.flowInspectedAt(lessonId);
        if (!inspected || lesson.updatedAt >= inspected) flowIds.push(lessonId);
      }
      if (!flowIds.length) return;
      // Fetch one extra candidate so a bounded guide never implies a complete report.
      const flowLimit = 5;
      const flows = await db
        .select({ id: lessons.id, title: lessons.title, blocks: lessons.blocks })
        .from(lessons)
        .where(
          and(
            eq(lessons.userId, ownerId),
            inArray(lessons.id, flowIds),
            sql`jsonb_array_length(${lessons.blocks}) > 0`,
          ),
        )
        .limit(flowLimit + 1);
      for (const lesson of flows.slice(0, flowLimit)) {
        const flow = findings.flow(lesson);
        if (flow && !flow.checked)
          return { kind: "lesson_flow", lessonId: lesson.id, stale: !!flow.hash };
      }
      if (flows.length > flowLimit) return "more" as const;
    },
    async getTrackAudit(trackId: string) {
      const [track] = await auditTrackText(db, ownerId, trackId);
      if (!track) return;
      const report = await trackChecks(db, ownerId).checkTrack(trackId);
      if (!report) return;
      const rows = await memberLessons(db, ownerId, trackId).orderBy(
        trackTopics.position,
        lessons.position,
        lessons.id,
      );
      const topicRows = await auditTopics(db, ownerId, trackId).orderBy(trackTopicOrder);
      const topicIds = topicRows.map((t) => t.id);
      const edges = await edgesFor(db, ownerId, topicIds);
      const verdicts = await subjectVerdicts(
        db,
        ownerId,
        trackId,
        topicIds,
        rows.map((l) => l.id),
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
        trackFlow: { trackId, ...count(flows.track(track, edges)) },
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
      const summary = await lessonBlockAudits(rows);
      const answers = await countQuestionAnswers(
        db,
        ownerId,
        rows.flatMap((row) => questionsAtRisk(row.id, row.blocks)),
      );
      const flags = await clarityFlagCounts(db, ownerId, trackId);
      const byLesson = Map.groupBy(answers, (answer) => answer.lessonId);
      return {
        subjects,
        inviteReady: report.ok && summary.length > 0 && !inviteAuditIssues(summary).length,
        lessons: summary.map((lesson) => ({
          ...lesson,
          learnerFlags: flags.get(lesson.id) ?? { unclear: 0, tooHard: 0 },
          answers: byLesson.get(lesson.id) ?? [],
        })),
      };
    },
    startAuditRun(trackId: string, connectionId?: string) {
      return referencedRow(
        db.insert(auditRuns).values({ trackId, ownerId, connectionId }).returning(),
      );
    },
    async listAuditRuns(trackId: string) {
      if (!(await db.$count(tracks, ownedId(tracks, ownerId, trackId)))) return;
      return db
        .select({
          ...getTableColumns(auditRuns),
          subjectAuditCount: db.$count(
            subjectAudits,
            and(eq(subjectAudits.ownerId, ownerId), eq(subjectAudits.runId, auditRuns.id)),
          ),
        })
        .from(auditRuns)
        .where(and(eq(auditRuns.ownerId, ownerId), eq(auditRuns.trackId, trackId)))
        .orderBy(desc(auditRuns.createdAt), desc(auditRuns.id));
    },
    async finishAuditRun(runId: string) {
      return (
        await db
          .update(auditRuns)
          .set({ finishedAt: sql`coalesce(${auditRuns.finishedAt}, clock_timestamp())` })
          .where(ownRun(runId))
          .returning()
      )[0];
    },
    recordBlockAudits(runId: string, input: BlockAudit[]) {
      return db.transaction(async (tx) => {
        const [run] = await tx.select().from(auditRuns).where(ownRun(runId)).for("update");
        if (!run) return;
        if (run.finishedAt) throw new RangeError("Audit Run is finished");
        const audits = BlockAudit.array().nonempty().parse(input);
        const rows = await memberLessons(
          tx,
          ownerId,
          run.trackId,
          audits.map((a) => a.lessonId),
        )
          .orderBy(lessons.id)
          .for("update", { of: lessons });
        const byLesson = new Map(rows.map((row) => [row.id, row.blocks]));
        for (const audit of audits) {
          const block = byLesson.get(audit.lessonId)?.find((b) => b.id === audit.blockId);
          if (!block) return;
          if (blockHash(block) !== audit.hash)
            throw new RangeError(
              `Block ${audit.blockId} has a different Block Hash. Read its current content and audit it again.`,
            );
        }
        const inserted = await tx
          .insert(blockAudits)
          .values(
            audits.map(({ hash, ...audit }) => ({
              ...audit,
              ownerId,
              runId,
              blockHash: hash,
            })),
          )
          .onConflictDoNothing()
          .returning({ id: blockAudits.id });
        if (inserted.length !== audits.length)
          throw new RangeError("A Block can be audited only once per Audit Run");
        return { recorded: inserted.length };
      });
    },
  };
}
