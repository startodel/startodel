import {
  BlockAudit,
  blockHash,
  inviteAuditIssues,
  type SubjectAudit,
  type LessonBlocks,
} from "@startodel/core";
import { and, desc, eq, getTableColumns, inArray, sql } from "drizzle-orm";
import type { Connection } from "./index.ts";
import { trackChecks } from "./track-check.ts";
import { questionsAtRisk, countQuestionAnswers } from "./question-answers.ts";
import { ownedId, referencedRow } from "./owned.ts";
import {
  auditTrackText,
  auditTopics,
  recordSubjectAudits,
  subjectVerdicts,
} from "./subject-audits.ts";
import { subjectAudits, auditRuns, blockAudits, lessons, trackTopics, tracks } from "./schema.ts";

type AuditLesson = { id: string; title: string; blocks: LessonBlocks };

function memberLessons(db: Connection, ownerId: string, trackId: string, lessonIds?: string[]) {
  return db
    .select({
      id: lessons.id,
      title: lessons.title,
      blocks: lessons.blocks,
      summary: lessons.summary,
      terms: lessons.terms,
    })
    .from(trackTopics)
    .innerJoin(lessons, and(eq(lessons.userId, ownerId), eq(lessons.topicId, trackTopics.topicId)))
    .where(
      and(
        eq(trackTopics.userId, ownerId),
        eq(trackTopics.trackId, trackId),
        lessonIds && inArray(lessons.id, lessonIds),
      ),
    );
}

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
      const topicRows = await auditTopics(db, ownerId, trackId).orderBy(
        trackTopics.position,
        trackTopics.topicId,
      );
      const verdicts = await subjectVerdicts(
        db,
        ownerId,
        trackId,
        topicRows.map((t) => t.id),
        rows.map((l) => l.id),
      );
      const counts = { green: 0, yellow: 0, red: 0, unchecked: 0 };
      function count(finding: ReturnType<typeof verdicts.term>) {
        counts[finding.checked ? finding.level! : "unchecked"]++;
        return finding;
      }
      const trackText = verdicts.track(track);
      const subjects = {
        track: trackText && { trackId, ...count(trackText) },
        topics: topicRows.flatMap((topic) => {
          const finding = verdicts.topic(topic);
          return finding ? [{ topicId: topic.id, title: topic.title, ...count(finding) }] : [];
        }),
        lessons: rows.flatMap((lesson) => {
          const summary = verdicts.lesson(lesson);
          const terms = lesson.terms.map((term) => ({
            termId: term.id,
            term: term.term,
            ...count(verdicts.term(lesson.id, term)),
          }));
          if (!summary && !terms.length) return [];
          return [
            { lessonId: lesson.id, title: lesson.title, summary: summary && count(summary), terms },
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
      const byLesson = Map.groupBy(answers, (answer) => answer.lessonId);
      return {
        subjects,
        inviteReady: report.ok && summary.length > 0 && !inviteAuditIssues(summary).length,
        lessons: summary.map((lesson) => ({ ...lesson, answers: byLesson.get(lesson.id) ?? [] })),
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
