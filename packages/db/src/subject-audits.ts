import {
  SubjectAudit,
  subjectHash,
  type ExternalPrerequisites,
  type Lesson,
  type LessonTerm,
  type Topic,
  type TopicEdge,
  type Track,
} from "@startodel/core";
import { and, desc, eq, inArray, ne, or } from "drizzle-orm";
import { exerciseSequence, type ExerciseAuditHash } from "./track-exercise-audits.ts";
import { externalPrerequisites } from "./external-prerequisites.ts";
import { edgesFor } from "./catalog.ts";
import type { Connection } from "./index.ts";
import { ownedId, type Transaction } from "./owned.ts";
import { auditRuns, lessons, subjectAudits, topics, tracks, trackTopics } from "./schema.ts";

export function memberLessons(
  db: Connection,
  ownerId: string,
  trackId: string,
  lessonIds?: string[],
  topicIds?: string[],
) {
  return db
    .select({
      id: lessons.id,
      revision: lessons.revision,
      language: lessons.language,
      position: lessons.position,
      topicId: lessons.topicId,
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
        or(
          lessonIds && inArray(lessons.id, lessonIds),
          topicIds && inArray(lessons.topicId, topicIds),
        ),
      ),
    );
}

export function auditTrackText(db: Connection, ownerId: string, trackId: string) {
  return db
    .select({
      id: tracks.id,
      revision: tracks.revision,
      language: tracks.language,
      sources: tracks.sources,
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
      revision: topics.revision,
      language: topics.language,
      slug: topics.slug,
      position: trackTopics.position,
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

type FlowTopic = Pick<Topic, "id" | "slug" | "title" | "summary" | "objectives">;
type FlowLesson = Pick<Lesson, "topicId" | "title" | "summary" | "blocks">;

function topicFlowHashes(topicRows: FlowTopic[], lessonRows: FlowLesson[]) {
  const byTopic = Map.groupBy(lessonRows, (lesson) => lesson.topicId);
  return topicRows.map((topic) => ({
    id: topic.id,
    slug: topic.slug,
    flowHash: subjectHash.topicFlow(topic, byTopic.get(topic.id) ?? []),
  }));
}

export async function subjectVerdicts(
  db: Connection,
  ownerId: string,
  trackId: string,
  topicIds: string[],
  lessonIds: string[],
  exerciseAuditHash: ExerciseAuditHash,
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
    .innerJoin(auditRuns, and(eq(auditRuns.ownerId, ownerId), eq(auditRuns.id, a.runId)))
    .where(
      and(
        eq(a.ownerId, ownerId),
        or(ne(a.kind, "topic_flow"), eq(auditRuns.trackId, trackId)),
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
    flows(topicRows: FlowTopic[], lessonRows: FlowLesson[]) {
      const hashes = topicFlowHashes(topicRows, lessonRows);
      return {
        topics: new Map(
          hashes.map(({ id, flowHash }) => [id, verdict("topic_flow", id, flowHash)]),
        ),
        track: async (
          track: Pick<Track, "title" | "description" | "audience">,
          edges: Pick<TopicEdge, "fromTopicId" | "toTopicId">[],
          external: ExternalPrerequisites,
        ) =>
          verdict(
            "track_flow",
            trackId,
            subjectHash.trackFlow(
              track,
              hashes,
              edges,
              await exerciseSequence(db, ownerId, trackId, exerciseAuditHash),
              external,
            ),
          ),
      };
    },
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
    latestFlow: (kind: "lesson_flow" | "topic_flow" | "track_flow", id: string) =>
      latest.get(key(kind, id)),
    term: (lessonId: string, term: LessonTerm) =>
      verdict("lesson_term", lessonId, subjectHash.term(term), term.id),
  };
}

// Consistent with Exercise audits and cascading deletes: lock the Track
// before its Run, then recheck the Run in case a concurrent finish won.
export async function lockAuditContext(
  tx: Transaction,
  ownerId: string,
  runId: string,
  lock: "update" | "share",
) {
  const ownRun = and(eq(auditRuns.id, runId), eq(auditRuns.ownerId, ownerId));
  const [parent] = await tx.select({ trackId: auditRuns.trackId }).from(auditRuns).where(ownRun);
  if (!parent) return;
  const [track] = await auditTrackText(tx, ownerId, parent.trackId).for(lock);
  if (!track) return;
  const [run] = await tx.select().from(auditRuns).where(ownRun).for("update");
  if (!run) return;
  if (run.finishedAt) throw new RangeError("Audit Run is finished");
  return { run, track };
}

export function recordSubjectAudits(
  db: Connection,
  ownerId: string,
  runId: string,
  input: SubjectAudit[],
  exerciseAuditHash: ExerciseAuditHash,
) {
  return db.transaction(async (tx) => {
    const trackFlow = Array.isArray(input) && input.some((a) => a?.kind === "track_flow");
    const context = await lockAuditContext(tx, ownerId, runId, trackFlow ? "update" : "share");
    if (!context) return;
    const { run, track } = context;
    const audits = SubjectAudit.array().nonempty().parse(input);
    const requestedFlows = new Set(
      audits.flatMap((a) => (a.kind === "topic_flow" ? [a.topicId] : [])),
    );
    const external = trackFlow
      ? await externalPrerequisites(tx, ownerId, run.trackId, true)
      : undefined;
    // Parent locks also exclude new memberships, Lessons and TopicEdges via their FKs.
    const topicIds = audits.flatMap((a) => ("topicId" in a ? [a.topicId] : []));
    // Shared Topics can appear in opposite orders. Lock by ID before reading in Track order.
    const locked = auditTopics(tx, ownerId, run.trackId, trackFlow ? undefined : topicIds)
      .orderBy(topics.id)
      .for(trackFlow || requestedFlows.size ? "update" : "share")
      .as("locked_topics");
    const topicRows =
      trackFlow || topicIds.length
        ? await tx.select().from(locked).orderBy(locked.position, locked.slug)
        : [];
    const flowTopics = trackFlow ? topicRows : topicRows.filter((t) => requestedFlows.has(t.id));
    const flowIds = flowTopics.map((topic) => topic.id);
    const lessonIds = audits.flatMap((a) => ("lessonId" in a ? [a.lessonId] : []));
    const lessonRows =
      flowIds.length || lessonIds.length
        ? await memberLessons(tx, ownerId, run.trackId, lessonIds, flowIds)
            .orderBy(lessons.position, lessons.id)
            .for("share")
        : [];
    const flows = topicFlowHashes(flowTopics, lessonRows);
    const edges = trackFlow ? await edgesFor(tx, ownerId, flowIds).for("share") : [];
    const exercises = trackFlow
      ? await exerciseSequence(tx, ownerId, run.trackId, exerciseAuditHash, true)
      : [];
    const byTopic = new Map(topicRows.map((t) => [t.id, t]));
    const byLesson = new Map(lessonRows.map((l) => [l.id, l]));
    for (const [index, audit] of audits.entries()) {
      // undefined: the target is not on this Track. null: it is present and has nothing to hash.
      let hash: string | null | undefined;
      let target: string;
      switch (audit.kind) {
        case "track_text":
          target = `trackId ${audit.trackId}`;
          if (track.id === audit.trackId) hash = subjectHash.track(track);
          break;
        case "track_flow":
          target = `trackId ${audit.trackId}`;
          if (track.id === audit.trackId)
            hash = subjectHash.trackFlow(track, flows, edges, exercises, external);
          break;
        case "topic_flow":
          target = `topicId ${audit.topicId}`;
          hash = flows.find((t) => t.id === audit.topicId)?.flowHash;
          break;
        case "topic_summary": {
          target = `topicId ${audit.topicId}`;
          const topic = byTopic.get(audit.topicId);
          if (topic) hash = subjectHash.topic(topic);
          break;
        }
        case "lesson_flow":
        case "lesson_summary": {
          target = `lessonId ${audit.lessonId}`;
          const lesson = byLesson.get(audit.lessonId);
          if (lesson)
            hash =
              audit.kind === "lesson_flow" ? subjectHash.flow(lesson) : subjectHash.lesson(lesson);
          break;
        }
        case "lesson_term": {
          const lesson = byLesson.get(audit.lessonId);
          const term = lesson?.terms.find((t) => t.id === audit.termId);
          target = lesson
            ? `termId ${audit.termId} on lessonId ${audit.lessonId}`
            : `lessonId ${audit.lessonId}`;
          if (term) hash = subjectHash.term(term);
          break;
        }
      }
      if (hash === undefined)
        throw new RangeError(
          `audits[${index}] (${audit.kind}) ${target} was not found on this Track.`,
        );
      if (hash === null)
        throw new RangeError(`audits[${index}] (${audit.kind}) ${target} has nothing to hash.`);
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
