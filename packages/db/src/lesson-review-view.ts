import {
  canonicalHash,
  projectReviewLesson,
  studyOrder,
  translationStatus,
  visibleLanguages,
  type LessonBlocks,
  type LessonTerms,
  type LessonTranslationBlocks,
  type LessonTranslationTerms,
} from "@startodel/core";
import { and, eq, inArray, ne, sql } from "drizzle-orm";
import type { Connection } from "./index.ts";
import { edgesFor } from "./catalog.ts";
import { externalPrerequisites } from "./external-prerequisites.ts";
import { rubricVersions } from "./lesson-rubrics.ts";
import { ownedId } from "./owned.ts";
import {
  lessons,
  lessonTranslations,
  topics,
  topicTranslations,
  tracks,
  trackTopics,
  trackTranslations,
} from "./schema.ts";
import { trackTopicOrder } from "./track-order.ts";

export interface LessonReviewRequest {
  trackId: string;
  lessonId: string;
  blockId: string;
  side: "before" | "after";
  language?: string;
}

const earlierLimit = 6;
const byteLimit = 96 * 1024;

// Membership and the stable boundary must both match. Only after resolving
// them fetch bodies for the window. Keep the current suffix, end glossary
// and their overlays out of the application process.
async function readingWindow(
  db: Connection,
  owner: string,
  ids: string[],
  language: string,
  { lessonId, blockId, side }: LessonReviewRequest,
) {
  const [target] = await db
    .select({
      matches: sql<number[]>`array(select n::int from jsonb_array_elements(${lessons.blocks})
        with ordinality as x(b,n) where b->>'id' = ${blockId})`,
    })
    .from(lessons)
    .where(ownedId(lessons, owner, lessonId));
  if (target?.matches.length !== 1)
    throw new RangeError("Expected one matching Block in this Lesson.");
  const length = target.matches[0]! - (side === "before" ? 1 : 0);
  const prefix = sql`select b from jsonb_array_elements(${lessons.blocks}) with ordinality as x(b,n) where n <= ${length} order by n`;
  const current = eq(lessons.id, lessonId);
  const t = lessonTranslations;
  return db
    .select({
      id: lessons.id,
      topicId: lessons.topicId,
      position: lessons.position,
      revision: lessons.revision,
      language: lessons.language,
      title: lessons.title,
      blocks: sql<LessonBlocks>`case when ${current} then to_jsonb(array(${prefix})) else ${lessons.blocks} end`,
      terms: sql<LessonTerms>`case when ${current} then '[]'::jsonb else ${lessons.terms} end`,
      translatedTitle: t.title,
      sourceRevision: t.sourceRevision,
      translatedBlocks: sql<LessonTranslationBlocks | null>`case when ${current} then (
      select jsonb_object_agg(b->>'id', ${t.blocks}->(b->>'id'))
      from (${prefix}) shown where ${t.blocks} ? (b->>'id')
    ) else ${t.blocks} end`,
      translatedTerms: sql<LessonTranslationTerms | null>`case when not ${current} then ${t.terms} end`,
    })
    .from(lessons)
    .leftJoin(
      t,
      and(
        eq(t.userId, owner),
        eq(t.lessonId, lessons.id),
        sql`${t.language} = ${language}`,
        ne(lessons.language, language),
      ),
    )
    .where(and(eq(lessons.userId, owner), inArray(lessons.id, ids)));
}

async function review(db: Connection, owner: string, input: LessonReviewRequest) {
  const { trackId, lessonId, blockId, side } = input;
  const [track] = await db
    .select({
      language: tracks.language,
      availableLanguages: tracks.availableLanguages,
      audience: tracks.audience,
      revision: tracks.revision,
    })
    .from(tracks)
    .where(ownedId(tracks, owner, trackId));
  if (!track) return;
  const versions = await rubricVersions(db, owner, trackId);
  const target = versions.find((row) => row.id === lessonId);
  if (!target) return;

  const targetTopic = target.topicId;
  const requestedLanguage = input.language ?? track.language;
  const available = track.availableLanguages.includes(requestedLanguage);
  const members = await db
    .select({
      id: topics.id,
      revision: topics.revision,
      position: trackTopics.position,
      language: topics.language,
      translatedTitle: topicTranslations.title,
    })
    .from(trackTopics)
    .innerJoin(topics, and(eq(topics.userId, owner), eq(topics.id, trackTopics.topicId)))
    .leftJoin(
      topicTranslations,
      and(
        eq(topicTranslations.userId, owner),
        eq(topicTranslations.topicId, topics.id),
        sql`${topicTranslations.language} = ${requestedLanguage}`,
      ),
    )
    .where(and(eq(trackTopics.userId, owner), eq(trackTopics.trackId, trackId)))
    .orderBy(trackTopicOrder);
  const t = trackTranslations;
  const [translation] =
    available && requestedLanguage !== track.language
      ? await db
          .select({
            language: t.language,
            title: t.title,
            description: t.description,
            audience: t.audience,
            sourceRevision: t.sourceRevision,
          })
          .from(t)
          .where(
            and(
              eq(t.userId, owner),
              eq(t.trackId, trackId),
              sql`${t.language} = ${requestedLanguage}`,
            ),
          )
      : [];
  const visible = visibleLanguages({
    primaryLanguage: track.language,
    availableLanguages: track.availableLanguages,
    trackTranslations: translation ? [translation] : [],
    topics: members.map((row) => ({
      language: row.language,
      translations: [{ language: requestedLanguage, title: row.translatedTitle }],
    })),
  }).includes(requestedLanguage);
  const readingLanguage = visible ? requestedLanguage : track.language;
  const overlay = visible ? translation : undefined;
  const audience = overlay?.audience ?? track.audience;
  const trackTranslation = translationStatus(
    track.language,
    readingLanguage,
    overlay?.sourceRevision,
    track.revision,
  );

  // Enrollment follows internal edges only. A path through an external
  // prerequisite is relevant for freshness but cannot grant extra reading.
  const internal = await edgesFor(
    db,
    owner,
    members.map((m) => m.id),
  );
  const external = await externalPrerequisites(db, owner, trackId);
  function ancestors(edges: typeof external.edges) {
    const incoming = Map.groupBy(edges, (edge) => edge.toTopicId);
    const ids = new Set([targetTopic]);
    for (const id of ids) for (const edge of incoming.get(id) ?? []) ids.add(edge.fromTopicId);
    return ids;
  }
  const needed = ancestors(internal);
  const all = ancestors([...internal, ...external.edges]);
  const links = internal
    .filter((e) => needed.has(e.toTopicId))
    .map((e) => ({ from: e.fromTopicId, to: e.toTopicId }));
  const route = studyOrder(
    members
      .filter((t) => needed.has(t.id))
      .map(({ id, revision, position, language }) => ({ id, revision, position, language })),
    links,
  );
  const rank = new Map(route.map((topic, i) => [topic.id, i]));
  if (links.some((e) => !rank.has(e.from) || rank.get(e.from)! >= rank.get(e.to)!))
    throw new RangeError("Cannot establish prerequisite order.");
  const sequence = versions
    .filter((v) => needed.has(v.topicId))
    .sort(
      (a, b) =>
        rank.get(a.topicId)! - rank.get(b.topicId)! ||
        a.position - b.position ||
        a.id.localeCompare(b.id),
    );
  const required = sequence.slice(0, sequence.indexOf(target) + 1);
  const window = required.slice(-earlierLimit - 1);
  const rows = await readingWindow(
    db,
    owner,
    window.map((row) => row.id),
    readingLanguage,
    input,
  );
  const issues = new Set<string>();
  if (!audience) issues.add("missing_audience");
  if (!visible) issues.add(available ? "language_hidden" : "language_unavailable");
  if (overlay && !overlay.audience && track.audience) issues.add("language_fallback");
  if (trackTranslation === "stale") issues.add("stale_translation");
  if (all.size !== needed.size) issues.add("external_prerequisite");
  const populated = new Set(required.map((v) => v.topicId));
  if (route.some((t) => !populated.has(t.id))) issues.add("empty_prerequisite");

  const pages: ReturnType<typeof projectReviewLesson>[] = [];
  let bytes = 0;
  for (const { id } of window.toReversed()) {
    const row = rows.find((row) => row.id === id)!;
    const page = projectReviewLesson(
      row,
      readingLanguage,
      row.sourceRevision === null
        ? undefined
        : {
            language: readingLanguage,
            title: row.translatedTitle,
            sourceRevision: row.sourceRevision,
            blocks: row.translatedBlocks ?? {},
            terms: row.translatedTerms ?? {},
          },
    );
    bytes += Buffer.byteLength(JSON.stringify({ reading: page.reading, source: page.source }));
    if (bytes > byteLimit) {
      if (!pages.length)
        throw new RangeError("Lesson prefix exceeds 96 KiB. Choose an earlier boundary.");
      break;
    }
    const { source } = page;
    if (id !== lessonId && !page.reading.blocks.length) issues.add("empty_lesson");
    if (source.translation === "stale") issues.add("stale_translation");
    if (source.translation === "missing" || source.fallbacks.length)
      issues.add("language_fallback");
    if (page.unsupportedMarkdown) issues.add("unsupported_markdown");
    if (source.unsupportedDiagrams.length) issues.add("unsupported_diagram");
    pages.unshift(page);
  }

  const omitted = required.slice(0, required.length - pages.length);
  if (omitted.length) issues.add("history_limit");
  // Omitted bodies stay out of memory. Their versions still invalidate the
  // partial snapshot. A Translation does not increment the original revision.
  const omittedTranslations = omitted.length
    ? await db
        .select({
          id: lessonTranslations.lessonId,
          updated: sql<string>`extract(epoch from ${lessonTranslations.updatedAt})::text`,
        })
        .from(lessonTranslations)
        .where(
          and(
            eq(lessonTranslations.userId, owner),
            sql`${lessonTranslations.language} = ${readingLanguage}`,
            inArray(
              lessonTranslations.lessonId,
              omitted.map((row) => row.id),
            ),
          ),
        )
        .orderBy(lessonTranslations.lessonId)
    : [];
  const dependencies = canonicalHash({
    route,
    links,
    required,
    omittedTranslations,
    external: {
      topics: external.topics.filter((row) => all.has(row.id)),
      links: external.edges.filter((e) => all.has(e.toTopicId)),
      versions: external.versions.filter((row) => all.has(row.topicId)),
      returning: versions.filter((row) => all.has(row.topicId) && !needed.has(row.topicId)),
      incoming: internal
        .filter((e) => all.has(e.toTopicId) && !needed.has(e.toTopicId))
        .map((e) => [e.fromTopicId, e.toTopicId]),
    },
  });
  const learner = { audience, lessons: pages.map((page) => page.reading) };
  const admin = {
    version: 1,
    profile: "cold-narrow",
    trackId,
    lessonId,
    blockId,
    side,
    requestedLanguage,
    readingLanguage,
    available,
    visible,
    primaryLanguage: track.language,
    trackRevision: track.revision,
    trackTranslation,
    trackTranslationSourceRevision: overlay?.sourceRevision,
    audienceLanguage: overlay?.audience ? readingLanguage : track.language,
    dependencies,
    omittedEarlierLessons: omitted.length,
    partial: issues.size > 0,
    issues: [...issues],
    lessons: pages.map((page) => page.source),
  };
  const structure = pages.map((page) => page.structure);
  return { admin: { ...admin, snapshot: canonicalHash({ admin, learner, structure }) }, learner };
}

export function lessonReviewView(db: Connection, owner: string, input: LessonReviewRequest) {
  return db.transaction((tx) => review(tx, owner, input), {
    isolationLevel: "repeatable read",
    accessMode: "read only",
  });
}
