import {
  canonicalHash,
  REVIEW_EARLIER_LIMIT as earlierLimit,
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
  cursor?: { offset: number; binding: string };
  earlierLessonIds?: string[];
}

const reviewVersion = 2;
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
      overlayVersion: sql<string | null>`${t}.xmin::text`,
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

// The scorecard has already loaded these owned Lesson bodies in the same
// transaction. Select the same prefix as readingWindow without refetching
// each boundary. Never use this path for blind dispatch.
export type ReviewContent = {
  lessons: Map<
    string,
    Parameters<typeof projectReviewLesson>[0] & {
      translations: (NonNullable<Parameters<typeof projectReviewLesson>[2]> & {
        overlayVersion: string;
      })[];
    }
  >;
  external: Awaited<ReturnType<typeof externalPrerequisites>>;
};

function savedWindow(
  content: ReviewContent,
  ids: string[],
  language: string,
  input: LessonReviewRequest,
) {
  return ids.map((id) => {
    const row = content.lessons.get(id)!;
    const overlay =
      row.language === language ? undefined : row.translations.find((t) => t.language === language);
    let { blocks, terms } = row;
    let translatedBlocks = overlay?.blocks;
    if (id === input.lessonId) {
      const index = blocks.findIndex((b) => b.id === input.blockId);
      if (index < 0 || blocks.findIndex((b, i) => i > index && b.id === input.blockId) >= 0)
        throw new RangeError("Expected one matching Block in this Lesson.");
      blocks = blocks.slice(0, index + Number(input.side === "after"));
      terms = [];
      if (overlay)
        translatedBlocks = Object.fromEntries(
          blocks.flatMap((b) =>
            Object.hasOwn(overlay.blocks, b.id) ? [[b.id, overlay.blocks[b.id]!]] : [],
          ),
        );
    }
    return {
      ...row,
      blocks,
      terms,
      translatedTitle: overlay?.title ?? null,
      overlayVersion: overlay?.overlayVersion ?? null,
      sourceRevision: overlay?.sourceRevision ?? null,
      translatedBlocks: translatedBlocks ?? null,
      translatedTerms: id === input.lessonId ? null : (overlay?.terms ?? null),
    };
  });
}

// A batch lives only for the caller's transaction. Serialize writers on the
// Track, then lock the graph in the same order as Lesson rubrics. Parent
// locks exclude new children. Existing Translation rows need their own locks.
export async function reviewBatch(
  db: Connection,
  owner: string,
  trackId: string,
  lock = false,
  content?: ReviewContent,
) {
  const query = db
    .select({
      language: tracks.language,
      availableLanguages: tracks.availableLanguages,
      audience: tracks.audience,
      revision: tracks.revision,
    })
    .from(tracks)
    .where(ownedId(tracks, owner, trackId));
  const [track] = await (lock ? query.for("update") : query);
  if (!track) return;

  const membership = and(eq(trackTopics.userId, owner), eq(trackTopics.trackId, trackId));
  if (lock)
    await db
      .select({ id: trackTopics.topicId })
      .from(trackTopics)
      .where(membership)
      .orderBy(trackTopics.topicId)
      .for("share");
  const external = content?.external ?? (await externalPrerequisites(db, owner, trackId, lock));
  const topicIds = db.select({ id: trackTopics.topicId }).from(trackTopics).where(membership);
  const edges = edgesFor(db, owner, topicIds);
  const internal = await (lock ? edges.for("share") : edges);
  const revisions = rubricVersions(db, owner, trackId);
  const versions = await (lock ? revisions.for("update", { of: lessons }) : revisions);
  if (lock) {
    const t = trackTranslations,
      m = topicTranslations,
      l = lessonTranslations;
    await db
      .select({ id: t.trackId })
      .from(t)
      .where(and(eq(t.userId, owner), eq(t.trackId, trackId)))
      .orderBy(t.language)
      .for("share");
    await db
      .select({ id: m.topicId })
      .from(m)
      .where(and(eq(m.userId, owner), inArray(m.topicId, topicIds)))
      .orderBy(m.topicId, m.language)
      .for("share");
    await db
      .select({ id: l.lessonId })
      .from(l)
      .where(
        and(
          eq(l.userId, owner),
          inArray(
            l.lessonId,
            versions.map((v) => v.id),
          ),
        ),
      )
      .orderBy(l.lessonId, l.language)
      .for("share");
  }
  // Also part of the list_track_probes continuation identity.
  const route = { track, external, internal, versions, reviewVersion };
  const languages = new Map<string, Awaited<ReturnType<typeof reviewLanguage>>>();
  const views = new Map<string, Awaited<ReturnType<typeof review>>>();
  const read = async (input: Omit<LessonReviewRequest, "trackId">) => {
    const { lessonId, blockId, side, language, cursor, earlierLessonIds } = input;
    const selector = { trackId, lessonId, blockId, side, cursor, earlierLessonIds };
    const requestedLanguage = language ?? track.language;
    if (content && !track.availableLanguages.includes(requestedLanguage)) return;
    const key = canonicalHash({ ...selector, requestedLanguage });
    if (!views.has(key)) {
      let context = languages.get(requestedLanguage);
      if (!context) {
        context = await reviewLanguage(db, owner, trackId, track, requestedLanguage);
        languages.set(requestedLanguage, context);
      }
      if (views.size >= 32) views.clear();
      views.set(key, await review(db, owner, selector, route, context, content));
    }
    return views.get(key);
  };
  return Object.assign(read, { route });
}

async function reviewLanguage(
  db: Connection,
  owner: string,
  trackId: string,
  track: Pick<
    typeof tracks.$inferSelect,
    "language" | "availableLanguages" | "audience" | "revision"
  >,
  requestedLanguage: string,
) {
  const available = track.availableLanguages.includes(requestedLanguage);
  const members = await db
    .select({
      id: topics.id,
      revision: topics.revision,
      objectives: topics.objectives,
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
            overlayVersion: sql<string>`${t}.xmin::text`,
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

  return {
    requestedLanguage,
    readingLanguage,
    available,
    visible,
    members,
    overlay,
    audience,
    trackTranslation,
  };
}

async function review(
  db: Connection,
  owner: string,
  input: LessonReviewRequest,
  routeData: {
    track: Pick<typeof tracks.$inferSelect, "language" | "revision" | "audience">;
    versions: Awaited<ReturnType<typeof rubricVersions>>;
    internal: Awaited<ReturnType<typeof edgesFor>>;
    external: Awaited<ReturnType<typeof externalPrerequisites>>;
  },
  language: Awaited<ReturnType<typeof reviewLanguage>>,
  content?: ReviewContent,
) {
  const { trackId, lessonId, blockId, side } = input;
  const { track, versions, internal, external } = routeData;
  const {
    requestedLanguage,
    readingLanguage,
    available,
    visible,
    members,
    overlay,
    audience,
    trackTranslation,
  } = language;
  const target = versions.find((row) => row.id === lessonId);
  if (!target) return;
  const targetTopic = target.topicId;
  // Enrollment follows internal edges only. A path through an external
  // prerequisite is relevant for freshness but cannot grant extra reading.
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
  const { cursor, earlierLessonIds } = input;
  const end = required.length - (cursor?.offset ?? 0);
  // A probe may include a particular earlier explanation. Never let a list of
  // IDs extend the prerequisite closure, change its order or include the target.
  const windowSize = cursor ? earlierLimit : earlierLimit + 1;
  let window = required.slice(Math.max(0, end - windowSize), end);
  if (earlierLessonIds) {
    const chosen = required.slice(0, -1).filter((row) => earlierLessonIds.includes(row.id));
    if (
      cursor ||
      !chosen.length ||
      chosen.length > earlierLimit ||
      chosen.length !== earlierLessonIds.length ||
      chosen.some((row, i) => row.id !== earlierLessonIds[i])
    )
      throw new RangeError(
        "Choose distinct earlier required Lessons in reading order, without cursor.",
      );
    window = [...chosen, target];
  }
  const dependencies = canonicalHash({
    route,
    links,
    required,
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
  const scope = {
    version: reviewVersion,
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
  };
  // Each page gets a separate transaction. Bind every page to the same
  // versions, including an edit and undo in a Translation on another page.
  const scanIdentity = async () => {
    const overlays = content
      ? required
          .flatMap(({ id }) => {
            const translation = content.lessons
              .get(id)!
              .translations.find((t) => t.language === readingLanguage);
            return translation ? [{ id, version: translation.overlayVersion }] : [];
          })
          .sort((a, b) => a.id.localeCompare(b.id))
      : await db
          .select({
            id: lessonTranslations.lessonId,
            version: sql<string>`${lessonTranslations}.xmin::text`,
          })
          .from(lessonTranslations)
          .where(
            and(
              eq(lessonTranslations.userId, owner),
              sql`${lessonTranslations.language} = ${readingLanguage}`,
              inArray(
                lessonTranslations.lessonId,
                required.map((row) => row.id),
              ),
            ),
          )
          .orderBy(lessonTranslations.lessonId);
    return canonicalHash({ owner, scope, audience, track: overlay?.overlayVersion, overlays });
  };
  let scan = cursor ? await scanIdentity() : undefined;
  const bind = (offset: number) => canonicalHash({ scan, offset, owner });
  if (cursor && (end < 1 || end >= required.length || cursor.binding !== bind(cursor.offset)))
    throw new RangeError(
      "Reading changed or invalid cursor. Restart get_lesson_review_view without cursor.",
    );

  const ids = window.map((row) => row.id);
  const rows = content
    ? savedWindow(content, ids, readingLanguage, input)
    : await readingWindow(db, owner, ids, readingLanguage, input);
  const issues = new Set<string>();
  if (!audience) issues.add("missing_audience");
  if (!visible) issues.add(available ? "language_hidden" : "language_unavailable");
  if (overlay && !overlay.audience && track.audience) issues.add("language_fallback");
  if (trackTranslation === "stale") issues.add("stale_translation");
  if (all.size !== needed.size) issues.add("external_prerequisite");
  const populated = new Set(required.map((v) => v.topicId));
  if (route.some((t) => !populated.has(t.id))) issues.add("empty_prerequisite");

  const pages: ReturnType<typeof projectReviewLesson>[] = [];
  const oversizedLessonIds: string[] = [];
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
    const size = Buffer.byteLength(JSON.stringify({ reading: page.reading, source: page.source }));
    if (bytes + size > byteLimit) {
      if (id === lessonId)
        throw new RangeError("Lesson prefix exceeds 96 KiB. Choose an earlier boundary.");
      if (earlierLessonIds)
        throw new RangeError("Selected reading exceeds 96 KiB. Choose fewer earlier Lessons.");
      if (pages.length) break;
      // Even an otherwise empty page cannot fit this Lesson. Name the
      // omission and advance so older instruction remains reachable.
      oversizedLessonIds.unshift(id);
      issues.add("oversized_lesson");
      continue;
    }
    bytes += size;
    const { source } = page;
    if (id !== lessonId && !page.reading.blocks.length) issues.add("empty_lesson");
    if (source.translation === "stale") issues.add("stale_translation");
    if (source.translation === "missing" || source.fallbacks.length)
      issues.add("language_fallback");
    if (page.unsupportedMarkdown) issues.add("unsupported_markdown");
    if (source.unsupportedDiagrams.length) issues.add("unsupported_diagram");
    pages.unshift(page);
  }

  const earlierLessonCount = required.length - 1;
  const omittedEarlierLessons = earlierLessonCount - (cursor ? pages.length : pages.length - 1);
  if (cursor) issues.add("history_page");
  if (omittedEarlierLessons) issues.add(earlierLessonIds ? "history_selection" : "history_limit");
  if (cursor || omittedEarlierLessons) scan ??= await scanIdentity();
  const offset = (cursor?.offset ?? 0) + pages.length + oversizedLessonIds.length;
  const nextCursor =
    !earlierLessonIds && offset < required.length ? { offset, binding: bind(offset) } : undefined;
  const learner = { audience, lessons: pages.map((page) => page.reading) };
  const admin = {
    ...scope,
    earlierLessonIds,
    earlierLessonCount,
    omittedEarlierLessons,
    oversizedLessonIds,
    historyOnly: !!cursor,
    scan,
    nextCursor,
    partial: issues.size > 0,
    issues: [...issues],
    lessons: pages.map((page) => page.source),
  };
  const structure = pages.map((page) => page.structure);
  // Private binding for probes. Translation edits can leave the original
  // revision and even the projected text unchanged (edit followed by undo).
  const translations = canonicalHash({
    track: overlay?.overlayVersion,
    lessons: rows
      .filter((row) => row.overlayVersion)
      .map((row) => [row.id, row.overlayVersion])
      .sort((a, b) => a[0]!.localeCompare(b[0]!)),
  });
  return {
    view: { admin: { ...admin, snapshot: canonicalHash({ admin, learner, structure }) }, learner },
    // Private comparison data, never part of the learner or admin packet.
    legacyFlowcharts: new Map(pages.flatMap((page) => Object.entries(page.legacyFlowcharts))),
    objectives: members.find((m) => m.id === targetTopic)!.objectives,
    translations,
  };
}

export function lessonReviewView(db: Connection, owner: string, input: LessonReviewRequest) {
  return db.transaction(
    async (tx) => {
      const read = await reviewBatch(tx, owner, input.trackId);
      return (await read?.(input))?.view;
    },
    {
      isolationLevel: "repeatable read",
      accessMode: "read only",
    },
  );
}
