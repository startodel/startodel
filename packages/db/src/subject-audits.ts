import {
  SubjectAudit,
  subjectHash,
  type Lesson,
  type LessonTerm,
  type Topic,
  type Track,
} from "@startodel/core";
import { and, desc, eq, inArray, or } from "drizzle-orm";
import type { Connection } from "./index.ts";
import { ownedId } from "./owned.ts";
import { auditRuns, lessons, subjectAudits, topics, tracks, trackTopics } from "./schema.ts";

export function memberLessons(
  db: Connection,
  ownerId: string,
  trackId: string,
  lessonIds?: string[],
) {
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

export function auditTrackText(db: Connection, ownerId: string, trackId: string) {
  return db
    .select({
      id: tracks.id,
      title: tracks.title,
      description: tracks.description,
      audience: tracks.audience,
    })
    .from(tracks)
    .where(ownedId(tracks, ownerId, trackId));
}

export function auditTopics(db: Connection, ownerId: string, trackId: string, ids?: string[]) {
  return db
    .select({
      id: topics.id,
      title: topics.title,
      summary: topics.summary,
      objectives: topics.objectives,
    })
    .from(trackTopics)
    .innerJoin(topics, and(eq(topics.userId, ownerId), eq(topics.id, trackTopics.topicId)))
    .where(
      and(
        eq(trackTopics.userId, ownerId),
        eq(trackTopics.trackId, trackId),
        ids && inArray(topics.id, ids),
      ),
    );
}

export async function subjectVerdicts(
  db: Connection,
  ownerId: string,
  trackId: string,
  topicIds: string[],
  lessonIds: string[],
) {
  const a = subjectAudits;
  const target = [a.kind, a.trackId, a.topicId, a.lessonId, a.termId];
  const rows = await db
    .selectDistinctOn(target, {
      kind: a.kind,
      trackId: a.trackId,
      topicId: a.topicId,
      lessonId: a.lessonId,
      termId: a.termId,
      inspectedAt: a.createdAt,
      hash: a.contentHash,
      level: a.level,
      category: a.category,
      comment: a.comment,
    })
    .from(a)
    .where(
      and(
        eq(a.ownerId, ownerId),
        or(eq(a.trackId, trackId), inArray(a.topicId, topicIds), inArray(a.lessonId, lessonIds)),
      ),
    )
    .orderBy(...target, desc(a.createdAt), desc(a.id));
  const key = (kind: SubjectAudit["kind"], id: string, termId?: string | null) =>
    [kind, id, termId].join("/");
  const latest = new Map(
    rows.map((row) => [
      key(row.kind, (row.trackId ?? row.topicId ?? row.lessonId)!, row.termId),
      row,
    ]),
  );
  function verdict(kind: SubjectAudit["kind"], id: string, currentHash: string, termId?: string) {
    const row = latest.get(key(kind, id, termId));
    return {
      currentHash,
      hash: row?.hash ?? null,
      checked: row?.hash === currentHash,
      level: row?.level ?? null,
      category: row?.category ?? null,
      comment: row?.comment ?? null,
    };
  }
  return {
    track: (track: Pick<Track, "id" | "title" | "description" | "audience">) => {
      const hash = subjectHash.track(track);
      return hash ? verdict("track_text", track.id, hash) : null;
    },
    topic: (topic: Pick<Topic, "id" | "title" | "summary" | "objectives">) => {
      const hash = subjectHash.topic(topic);
      return hash ? verdict("topic_summary", topic.id, hash) : null;
    },
    lesson: (lesson: Pick<Lesson, "id" | "summary">) => {
      const hash = subjectHash.lesson(lesson);
      return hash ? verdict("lesson_summary", lesson.id, hash) : null;
    },
    flow: (lesson: Pick<Lesson, "id" | "title" | "blocks">) => {
      const hash = subjectHash.flow(lesson);
      return hash ? verdict("lesson_flow", lesson.id, hash) : null;
    },
    flowInspectedAt: (lessonId: string) => latest.get(key("lesson_flow", lessonId))?.inspectedAt,
    term: (lessonId: string, term: LessonTerm) =>
      verdict("lesson_term", lessonId, subjectHash.term(term), term.id),
  };
}

export function recordSubjectAudits(
  db: Connection,
  ownerId: string,
  runId: string,
  input: SubjectAudit[],
) {
  return db.transaction(async (tx) => {
    const [run] = await tx
      .select()
      .from(auditRuns)
      .where(and(eq(auditRuns.ownerId, ownerId), eq(auditRuns.id, runId)))
      .for("update");
    if (!run) return;
    if (run.finishedAt) throw new RangeError("Audit Run is finished");
    const audits = SubjectAudit.array().nonempty().parse(input);
    // Keep both the inspected text and its Track membership stable until the batch commits.
    const [track] = await auditTrackText(tx, ownerId, run.trackId).for("share");
    const topicIds = audits.flatMap((a) => (a.kind === "topic_summary" ? [a.topicId] : []));
    const topicRows = topicIds.length
      ? await auditTopics(tx, ownerId, run.trackId, topicIds).orderBy(topics.id).for("share")
      : [];
    const lessonIds = audits.flatMap((a) => ("lessonId" in a ? [a.lessonId] : []));
    const lessonRows = lessonIds.length
      ? await memberLessons(tx, ownerId, run.trackId, lessonIds).orderBy(lessons.id).for("share")
      : [];
    const byTopic = new Map(topicRows.map((t) => [t.id, t]));
    const byLesson = new Map(lessonRows.map((l) => [l.id, l]));
    for (const [index, audit] of audits.entries()) {
      let hash;
      switch (audit.kind) {
        case "track_text":
          if (track?.id === audit.trackId) hash = subjectHash.track(track);
          break;
        case "topic_summary": {
          const topic = byTopic.get(audit.topicId);
          if (topic) hash = subjectHash.topic(topic);
          break;
        }
        case "lesson_flow":
        case "lesson_summary": {
          const lesson = byLesson.get(audit.lessonId);
          if (lesson)
            hash =
              audit.kind === "lesson_flow" ? subjectHash.flow(lesson) : subjectHash.lesson(lesson);
          break;
        }
        case "lesson_term": {
          const term = byLesson.get(audit.lessonId)?.terms.find((t) => t.id === audit.termId);
          if (term) hash = subjectHash.term(term);
          break;
        }
      }
      if (!hash) return;
      if (hash !== audit.hash)
        throw new RangeError(
          `Subject Hash changed for audits[${index}] (${audit.kind}). Read the current content and audit it again.`,
        );
    }
    const inserted = await tx
      .insert(subjectAudits)
      .values(audits.map(({ hash, ...audit }) => ({ ...audit, ownerId, runId, contentHash: hash })))
      .onConflictDoNothing()
      .returning({ id: subjectAudits.id });
    if (inserted.length !== audits.length)
      throw new RangeError("A subject can be audited only once per Audit Run");
    return { recorded: inserted.length };
  });
}
