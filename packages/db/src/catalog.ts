import { trackTopicOrder } from "./track-order.ts";
import { forkCount, forkedFrom } from "./public.ts";
import {
  assertTranslationLanguage,
  PREREQUISITE_MASTERY_LEVEL,
  trackNextActionWithTopic,
  contentLanguageFromTitle,
  cycleRejectionMessage,
  introducedCycles,
  isTopicComplete,
  TopicSlug,
  TrackLanguage,
  TranslationLanguage,
  type MasteryLevel,
} from "@startodel/core";
import {
  and,
  count,
  exists,
  not,
  eq,
  notExists,
  getTableColumns,
  inArray,
  isNull,
  like,
  lt,
  notInArray,
  or,
  sql,
} from "drizzle-orm";
import { alias, type AnyPgColumn } from "drizzle-orm/pg-core";
import type { Connection } from "./index.ts";
import {
  ownedCatalogRow,
  type CatalogKey,
  ownerTrackColumns,
  ownedId,
  referencedRow,
  type Transaction,
} from "./owned.ts";
import { saveTopicTranslation, presentTopics } from "./translations.ts";
import {
  lessonProgress,
  profiles,
  lessons,
  topicEdges,
  topicMastery,
  topicTranslations,
  topics,
  tracks,
  trackTopics,
  users,
} from "./schema.ts";

const edgeSource = alias(topics, "edge_source");
const edgeDest = alias(topics, "edge_dest");

function edgesFor(db: Connection | Transaction, userId: string, ids?: string[]) {
  return db
    .select()
    .from(topicEdges)
    .where(
      and(
        eq(topicEdges.userId, userId),
        ids && and(inArray(topicEdges.fromTopicId, ids), inArray(topicEdges.toTopicId, ids)),
      ),
    )
    .orderBy(topicEdges.fromTopicId, topicEdges.toTopicId);
}

const level = sql<MasteryLevel>`coalesce(${topicMastery.level},0)`;

/** In the Lesson reader, preview graph readiness after its pending mark without writing progress. */
export function effectiveReadAt(readingLessonId?: string) {
  return readingLessonId
    ? sql<Date | null>`case when ${lessons.id} = ${readingLessonId} then now() else ${lessonProgress.readAt} end`
    : lessonProgress.readAt;
}

function prerequisiteUnmet(db: Connection, userId: string, readingLessonId?: string) {
  return and(
    lt(level, PREREQUISITE_MASTERY_LEVEL),
    not(topicCompletedSql(db, userId, topicEdges.fromTopicId, readingLessonId)),
  );
}

function blockedTopics(db: Connection, userId: string, readingLessonId?: string) {
  return db
    .selectDistinct({ id: topicEdges.toTopicId })
    .from(topicEdges)
    .leftJoin(
      topicMastery,
      and(eq(topicMastery.userId, userId), eq(topicMastery.topicId, topicEdges.fromTopicId)),
    )
    .where(and(eq(topicEdges.userId, userId), prerequisiteUnmet(db, userId, readingLessonId)));
}

function topicLessons(db: Connection, userId: string, topicId: AnyPgColumn = topics.id) {
  return db
    .select({ id: lessons.id })
    .from(lessons)
    .where(and(eq(lessons.userId, userId), eq(lessons.topicId, topicId)));
}

function unreadLessons(
  db: Connection,
  userId: string,
  topicId: string | AnyPgColumn,
  readingLessonId?: string,
) {
  return db
    .select({ id: lessons.id })
    .from(lessons)
    .leftJoin(
      lessonProgress,
      and(eq(lessonProgress.userId, userId), eq(lessonProgress.lessonId, lessons.id)),
    )
    .where(
      and(
        eq(lessons.userId, userId),
        eq(lessons.topicId, topicId),
        isNull(effectiveReadAt(readingLessonId)),
      ),
    );
}

export function topicCompletedSql(
  db: Connection,
  userId: string,
  topicId: AnyPgColumn,
  readingLessonId?: string,
) {
  return and(
    exists(topicLessons(db, userId, topicId)),
    notExists(unreadLessons(db, userId, topicId, readingLessonId)),
  )!;
}

function firstStudyLesson(
  db: Connection,
  userId: string,
  topicId: string | AnyPgColumn,
  readingLessonId?: string,
) {
  return unreadLessons(db, userId, topicId, readingLessonId)
    .orderBy(lessons.position, lessons.id)
    .limit(1);
}

export function trackStudyTopics(
  db: Connection,
  userId: string,
  trackIds: string[],
  readingLessonId?: string,
) {
  return db
    .select({
      trackId: trackTopics.trackId,
      position: trackTopics.position,
      topic: topics,
      level,
      readCount: count(effectiveReadAt(readingLessonId)),
      lessonCount: count(lessons.id),
      firstUnreadId: sql<
        string | null
      >`(${firstStudyLesson(db, userId, topics.id, readingLessonId)})`,
      blocked: sql<boolean>`${inArray(topics.id, blockedTopics(db, userId, readingLessonId))}`,
    })
    .from(trackTopics)
    .innerJoin(topics, and(eq(topics.userId, userId), eq(topics.id, trackTopics.topicId)))
    .leftJoin(
      topicMastery,
      and(eq(topicMastery.userId, userId), eq(topicMastery.topicId, topics.id)),
    )
    .leftJoin(lessons, and(eq(lessons.userId, userId), eq(lessons.topicId, topics.id)))
    .leftJoin(
      lessonProgress,
      and(eq(lessonProgress.userId, userId), eq(lessonProgress.lessonId, lessons.id)),
    )
    .where(and(eq(trackTopics.userId, userId), inArray(trackTopics.trackId, trackIds)))
    .groupBy(trackTopics.trackId, trackTopics.position, topics.id, topicMastery.level)
    .orderBy(trackTopics.trackId, trackTopicOrder);
}

export function unmetLessonSources(db: Connection, userId: string, topicId: string) {
  return db
    .select({
      id: topics.id,
      title: topics.title,
      lessonId: sql<string | null>`(${firstStudyLesson(db, userId, topics.id)})`,
    })
    .from(topicEdges)
    .innerJoin(topics, and(eq(topics.userId, userId), eq(topics.id, topicEdges.fromTopicId)))
    .leftJoin(
      topicMastery,
      and(eq(topicMastery.userId, userId), eq(topicMastery.topicId, topics.id)),
    )
    .where(
      and(
        eq(topicEdges.userId, userId),
        eq(topicEdges.toTopicId, topicId),
        prerequisiteUnmet(db, userId),
      ),
    )
    .orderBy(topics.slug);
}

function eligibleTopics(
  db: Connection,
  userId: string,
  trackId?: string,
  readingLessonId?: string,
) {
  const study = firstStudyLesson(db, userId, topics.id, readingLessonId).as("study");
  return db
    .select({
      id: topics.id,
      slug: topics.slug,
      title: topics.title,
      level: level.as("level"),
      firstLessonId: sql<string>`${study.id}`.as("first_lesson_id"),
      hasUnreadLesson: sql<boolean>`true`.as("has_unread_lesson"),
    })
    .from(topics)
    .innerJoin(trackTopics, and(eq(trackTopics.userId, userId), eq(trackTopics.topicId, topics.id)))
    .leftJoin(
      topicMastery,
      and(eq(topicMastery.userId, userId), eq(topicMastery.topicId, topics.id)),
    )
    .innerJoinLateral(study, sql`true`)
    .where(
      and(
        eq(topics.userId, userId),
        trackId ? eq(trackTopics.trackId, trackId) : undefined,
        notInArray(topics.id, blockedTopics(db, userId, readingLessonId)),
      ),
    )
    .groupBy(topics.id, topicMastery.level, study.id)
    .orderBy(sql`min(${trackTopics.position})`, topics.slug);
}

export async function nextStudyTopic(
  db: Connection,
  userId: string,
  trackId?: string,
  readingLessonId?: string,
) {
  const ready = eligibleTopics(db, userId, trackId, readingLessonId).limit(1).as("ready");
  const [topic] = await db
    .select({
      id: ready.id,
      slug: ready.slug,
      title: ready.title,
      firstLessonId: ready.firstLessonId,
      trackId: tracks.id,
      trackSlug: tracks.slug,
    })
    .from(ready)
    .innerJoin(trackTopics, and(eq(trackTopics.userId, userId), eq(trackTopics.topicId, ready.id)))
    .innerJoin(tracks, and(eq(tracks.userId, userId), eq(tracks.id, trackTopics.trackId)))
    .where(trackId ? eq(tracks.id, trackId) : undefined)
    .orderBy(trackTopics.position, tracks.createdAt, tracks.id)
    .limit(1);
  return topic;
}

export async function nextUnwrittenTopic(
  db: Connection,
  userId: string,
  trackId?: string,
  readingLessonId?: string,
) {
  const [topic] = await db
    .select({
      id: topics.id,
      slug: topics.slug,
      title: topics.title,
      trackId: tracks.id,
      trackSlug: tracks.slug,
    })
    .from(trackTopics)
    .innerJoin(topics, and(eq(topics.userId, userId), eq(topics.id, trackTopics.topicId)))
    .innerJoin(tracks, and(eq(tracks.userId, userId), eq(tracks.id, trackTopics.trackId)))
    .where(
      and(
        eq(trackTopics.userId, userId),
        trackId ? eq(tracks.id, trackId) : undefined,
        notExists(topicLessons(db, userId)),
        notInArray(topics.id, blockedTopics(db, userId, readingLessonId)),
      ),
    )
    .orderBy(trackTopicOrder, tracks.createdAt, tracks.id)
    .limit(1);
  return topic;
}

async function topicsBySlug(tx: Transaction, userId: string, slugs: string[]) {
  const rows = await tx
    .select({ slug: topics.slug, id: topics.id, title: topics.title })
    .from(topics)
    .where(and(eq(topics.userId, userId), inArray(topics.slug, slugs)))
    .for("key share");
  return new Map(rows.map((row) => [row.slug, row]));
}

type TopicInput = { slug: string; title: string; summary?: string | null; language?: string };
type TopicWriteOptions = { language?: string; trackLanguage?: string };

export function catalogForUser(db: Connection, userId: string) {
  const owned = eq(topics.userId, userId);
  function nextTopicsToAuthor(connection: Connection, trackId: string, limit: number) {
    return connection
      .select({ id: topics.id, slug: topics.slug, title: topics.title })
      .from(trackTopics)
      .innerJoin(topics, and(owned, eq(topics.id, trackTopics.topicId)))
      .where(
        and(
          eq(trackTopics.userId, userId),
          eq(trackTopics.trackId, trackId),
          notExists(topicLessons(connection, userId)),
        ),
      )
      .orderBy(trackTopicOrder)
      .limit(limit);
  }
  async function getTopic(key: CatalogKey) {
    const [topic] = await db
      .select()
      .from(topics)
      .where(ownedCatalogRow(topics, userId, key));
    return topic;
  }
  async function resolveTopic(tx: Transaction, ref: string) {
    const slug = eq(topics.slug, ref);
    const isId = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(ref);
    const [match] = await tx
      .select({ id: topics.id })
      .from(topics)
      .where(and(owned, isId ? or(eq(topics.id, ref), slug) : slug))
      .orderBy(isId ? sql`(${topics.id} = ${ref}) desc` : topics.id)
      .limit(1);
    return match?.id;
  }
  async function rejectIntroducedCycle(tx: Transaction, proposed: { from: string; to: string }[]) {
    // Both edge writers hold the Owner row through commit. Writing a row version also
    // makes a repeatable-read Fork retry if its snapshot missed a committed writer.
    await tx
      .update(users)
      .set({ updatedAt: sql`${users.updatedAt}` })
      .where(eq(users.id, userId));
    const existing = await tx
      .select({ from: edgeSource.slug, to: edgeDest.slug })
      .from(topicEdges)
      .innerJoin(
        edgeSource,
        and(eq(edgeSource.userId, userId), eq(edgeSource.id, topicEdges.fromTopicId)),
      )
      .innerJoin(edgeDest, and(eq(edgeDest.userId, userId), eq(edgeDest.id, topicEdges.toTopicId)))
      .where(eq(topicEdges.userId, userId));
    const cycles = introducedCycles(existing, proposed);
    if (cycles.length) throw new RangeError(cycleRejectionMessage(cycles));
  }
  async function preferredLanguage() {
    const [profile] = await db
      .select({ preference: profiles.preferredLanguage })
      .from(profiles)
      .where(eq(profiles.userId, userId));
    return profile?.preference ?? null;
  }
  function resolveTopicLanguage(
    title: string,
    explicit: string | undefined,
    preference: string | null,
    trackLanguage?: string,
  ) {
    if (explicit) return TrackLanguage.parse(explicit);
    if (trackLanguage) return TrackLanguage.parse(trackLanguage);
    return preference ?? contentLanguageFromTitle(title);
  }
  async function upsertTopics(inputs: TopicInput[], options: TopicWriteOptions = {}) {
    // Validate even when called directly, and acquire conflicting rows in a stable order.
    const preference = await preferredLanguage();
    const explicit = new Map<string, string>();
    const values = inputs
      .map(({ slug, title, summary, language }) => {
        const parsed = TopicSlug.parse(slug);
        if (language !== undefined) explicit.set(parsed, TrackLanguage.parse(language));
        return {
          slug: parsed,
          title,
          summary,
          userId,
          language: resolveTopicLanguage(
            title,
            language ?? options.language,
            preference,
            options.trackLanguage,
          ),
          revision: 1,
        };
      })
      .sort((a, b) => a.slug.localeCompare(b.slug));
    const explicitSlugs = [...explicit.keys()];
    if (explicitSlugs.length) {
      const existing = await db
        .select({ id: topics.id, slug: topics.slug, language: topics.language })
        .from(topics)
        .where(and(owned, inArray(topics.slug, explicitSlugs)));
      for (const row of existing) {
        const next = explicit.get(row.slug);
        if (!next || next === row.language || !TranslationLanguage.safeParse(next).success)
          continue;
        const [clash] = await db
          .select({ language: topicTranslations.language })
          .from(topicTranslations)
          .where(
            and(
              eq(topicTranslations.userId, userId),
              eq(topicTranslations.topicId, row.id),
              eq(topicTranslations.language, TranslationLanguage.parse(next)),
            ),
          );
        if (clash) {
          throw new RangeError(
            `Remove the Topic Translation in ${next} before changing the original language`,
          );
        }
      }
    }
    const preserveSummary = inArray(
      topics.slug,
      values.filter((t) => t.summary === undefined).map((t) => t.slug),
    );
    const languageUpdate = explicitSlugs.length
      ? sql`case when ${inArray(topics.slug, explicitSlugs)} then excluded.language else ${topics.language} end`
      : sql`${topics.language}`;
    return db
      .insert(topics)
      .values(values)
      .onConflictDoUpdate({
        target: [topics.userId, topics.slug],
        setWhere: owned,
        set: {
          title: sql`excluded.title`,
          summary: sql`case when ${preserveSummary} then ${topics.summary} else excluded.summary end`,
          language: languageUpdate,
          revision: sql`case
            when ${topics.title} is distinct from excluded.title
              or (not (${preserveSummary}) and ${topics.summary} is distinct from excluded.summary)
            then ${topics.revision} + 1
            else ${topics.revision}
          end`,
          updatedAt: new Date(),
        },
      })
      .returning();
  }
  return {
    upsertTopics,
    async reuseOrCreateTopic(input: TopicInput & { revision?: number }) {
      const preference = await preferredLanguage();
      const language = resolveTopicLanguage(input.title, input.language, preference);
      const inserted = await db
        .insert(topics)
        .values({
          userId,
          slug: TopicSlug.parse(input.slug),
          title: input.title,
          summary: input.summary,
          language,
          revision: input.revision ?? 1,
        })
        .onConflictDoNothing({ target: [topics.userId, topics.slug] })
        .returning({ id: topics.id });
      const [row] = await db
        .select({ id: topics.id })
        .from(topics)
        .where(and(owned, eq(topics.slug, input.slug)))
        .for("update");
      if (!row) throw new Error("Topic unavailable");
      return { id: row.id, created: inserted.length > 0 };
    },
    async upsertTopic(input: TopicInput) {
      const [row] = await upsertTopics([input]);
      if (!row) throw new Error("Topic upsert did not return a Topic");
      return row;
    },
    listTopicsWithMastery(prefix = "") {
      return db
        .select({
          ...getTableColumns(topics),
          level,
          lessonCount: db.$count(
            lessons,
            and(eq(lessons.userId, userId), eq(lessons.topicId, topics.id)),
          ),
        })
        .from(topics)
        .leftJoin(
          topicMastery,
          and(eq(topicMastery.userId, userId), eq(topicMastery.topicId, topics.id)),
        )
        .where(and(owned, like(topics.slug, prefix + "%")))
        .orderBy(topics.slug);
    },
    async relatedTopics(id: string) {
      const rows = await db
        .select({ topic: topics, fromId: topicEdges.fromTopicId })
        .from(topicEdges)
        .innerJoin(
          topics,
          and(
            owned,
            or(
              and(eq(topicEdges.fromTopicId, id), eq(topics.id, topicEdges.toTopicId)),
              and(eq(topicEdges.toTopicId, id), eq(topics.id, topicEdges.fromTopicId)),
            ),
          ),
        )
        .where(
          and(
            eq(topicEdges.userId, userId),
            or(eq(topicEdges.fromTopicId, id), eq(topicEdges.toTopicId, id)),
          ),
        )
        .orderBy(topics.slug);
      return {
        prerequisites: rows.filter((r) => r.fromId !== id).map((r) => r.topic),
        dependents: rows.filter((r) => r.fromId === id).map((r) => r.topic),
      };
    },
    suggestedTopics(limit: number, trackId?: string) {
      return eligibleTopics(db, userId, trackId).limit(limit);
    },
    nextTopicsToAuthor: (trackId: string, limit = 5) => nextTopicsToAuthor(db, trackId, limit),
    getTrackAuthoring(trackId: string, limit = 5) {
      return db.transaction(
        async (tx) => {
          const [counts] = await tx
            .select({
              id: tracks.id,
              slug: tracks.slug,
              totalTopics: count(topics.id),
              emptyTopics: sql<number>`count(${topics.id}) filter (where ${notExists(topicLessons(tx, userId))})::int`,
            })
            .from(tracks)
            .leftJoin(
              trackTopics,
              and(eq(trackTopics.userId, userId), eq(trackTopics.trackId, tracks.id)),
            )
            .leftJoin(topics, and(owned, eq(topics.id, trackTopics.topicId)))
            .where(ownedId(tracks, userId, trackId))
            .groupBy(tracks.id);
          if (!counts) return;
          const { id, slug, totalTopics, emptyTopics } = counts;
          const next = emptyTopics ? await nextTopicsToAuthor(tx, trackId, limit) : [];
          return { track: { id, slug }, totalTopics, emptyTopics, next };
        },
        { isolationLevel: "repeatable read", accessMode: "read only" },
      );
    },
    addEdges(edges: { from: string; to: string }[]) {
      return db.transaction(async (tx) => {
        const slugs = [...new Set(edges.flatMap(({ from, to }) => [from, to]))];
        const matches = await topicsBySlug(tx, userId, slugs);
        const missing = slugs.filter((slug) => !matches.has(slug));
        if (missing.length) throw new RangeError("Missing Topic slugs: " + missing.join(", "));
        await rejectIntroducedCycle(tx, edges);
        const values = edges.map(({ from, to }) => ({
          userId,
          fromTopicId: matches.get(from)!.id,
          toTopicId: matches.get(to)!.id,
        }));
        await tx.insert(topicEdges).values(values).onConflictDoNothing();
        return { count: values.length };
      });
    },
    attachTopics(trackId: string, slugs: string[]) {
      return db.transaction(async (tx) => {
        const [track] = await tx
          .select({ id: tracks.id })
          .from(tracks)
          .where(ownedId(tracks, userId, trackId))
          .for("update");
        if (!track) return undefined;
        const requested = await topicsBySlug(tx, userId, slugs);
        if (requested.size !== slugs.length) return undefined;
        const existing = await tx
          .select({ id: topics.id, slug: topics.slug, title: topics.title })
          .from(trackTopics)
          .innerJoin(topics, and(owned, eq(topics.id, trackTopics.topicId)))
          .where(and(eq(trackTopics.userId, userId), eq(trackTopics.trackId, trackId)))
          .orderBy(trackTopics.position, trackTopics.topicId)
          .for("update", { of: trackTopics });
        const ordered = [
          ...slugs.map((slug) => requested.get(slug)!),
          ...existing.filter((topic) => !requested.has(topic.slug)),
        ];
        const values = ordered.map(({ id: topicId }, position) => ({
          userId,
          trackId,
          topicId,
          position,
        }));
        await tx
          .insert(trackTopics)
          .values(values)
          .onConflictDoUpdate({
            target: [trackTopics.trackId, trackTopics.topicId],
            set: { position: sql`excluded.position`, updatedAt: new Date() },
            setWhere: and(
              eq(trackTopics.userId, userId),
              sql`${trackTopics.position} <> excluded.position`,
            ),
          });
        return ordered.map((topic, position) => ({
          ...topic,
          trackId,
          topicId: topic.id,
          position,
        }));
      });
    },
    async updateTopic(
      key: CatalogKey,
      patch: { title?: string | null; summary?: string | null; language?: string },
    ) {
      return db.transaction(async (tx) => {
        const [current] = await tx
          .select()
          .from(topics)
          .where(ownedCatalogRow(topics, userId, key))
          .for("update");
        if (!current) return undefined;
        if (patch.language && patch.language !== current.language) {
          assertTranslationLanguage(current.language, patch.language);
          await saveTopicTranslation(
            tx,
            userId,
            current.id,
            patch.language,
            current.revision,
            patch,
          );
          return (await presentTopics(tx, userId, [current], patch.language))[0];
        }
        const title =
          patch.title === undefined || patch.title === null ? current.title : patch.title;
        const summary = patch.summary === undefined ? current.summary : patch.summary;
        const changed = title !== current.title || summary !== current.summary;
        const [topic] = await tx
          .update(topics)
          .set({
            title,
            summary,
            revision: changed ? current.revision + 1 : current.revision,
            updatedAt: new Date(),
          })
          .where(ownedId(topics, userId, current.id))
          .returning();
        return topic;
      });
    },
    async deleteTopic(key: CatalogKey) {
      const [deleted] = await db
        .delete(topics)
        .where(ownedCatalogRow(topics, userId, key))
        .returning({ id: topics.id });
      return deleted;
    },
    getTopic,
    getTopicBySlug: (slug: string) => getTopic({ slug }),
    listTopics() {
      return db.select().from(topics).where(owned).orderBy(topics.slug);
    },
    addEdge(from: string, to: string) {
      return referencedRow(
        db.transaction(async (tx) => {
          const fromTopicId = await resolveTopic(tx, from);
          const toTopicId = await resolveTopic(tx, to);
          if (!fromTopicId || !toTopicId || fromTopicId === toTopicId) return [];
          const endpoints = await tx
            .select({ id: topics.id, slug: topics.slug })
            .from(topics)
            .where(and(eq(topics.userId, userId), inArray(topics.id, [fromTopicId, toTopicId])))
            .for("key share");
          const slug = new Map(endpoints.map((row) => [row.id, row.slug]));
          await rejectIntroducedCycle(tx, [
            { from: slug.get(fromTopicId)!, to: slug.get(toTopicId)! },
          ]);
          return tx
            .insert(topicEdges)
            .values({ userId, fromTopicId, toTopicId })
            .onConflictDoUpdate({
              target: [topicEdges.userId, topicEdges.fromTopicId, topicEdges.toTopicId],
              set: { updatedAt: new Date() },
            })
            .returning();
        }),
      );
    },
    removeEdge(from: string, to: string) {
      return db.transaction(async (tx) => {
        const fromId = await resolveTopic(tx, from);
        const toId = await resolveTopic(tx, to);
        if (!fromId || !toId) return undefined;
        return (
          await tx
            .delete(topicEdges)
            .where(
              and(
                eq(topicEdges.userId, userId),
                eq(topicEdges.fromTopicId, fromId),
                eq(topicEdges.toTopicId, toId),
              ),
            )
            .returning()
        )[0];
      });
    },
    listEdges(topicIds?: string[]) {
      return edgesFor(db, userId, topicIds);
    },
    attachTopicToTrack(trackId: string, topicId: string, position: number) {
      return referencedRow(
        db
          .insert(trackTopics)
          .values({ userId, trackId, topicId, position })
          .onConflictDoUpdate({
            target: [trackTopics.trackId, trackTopics.topicId],
            set: { position, updatedAt: new Date() },
            setWhere: eq(trackTopics.userId, userId),
          })
          .returning(),
      );
    },
    async detachTopicFromTrack(trackId: string, topicId: string) {
      return (
        await db
          .delete(trackTopics)
          .where(
            and(
              eq(trackTopics.userId, userId),
              eq(trackTopics.topicId, topicId),
              eq(trackTopics.trackId, trackId),
            ),
          )
          .returning()
      )[0];
    },
    getTrackGraph(ref: CatalogKey) {
      return db.transaction(
        async (tx) => {
          const [track] = await tx
            .select({ ...ownerTrackColumns, forkCount, forkedFrom })
            .from(tracks)
            .where(ownedCatalogRow(tracks, userId, ref));
          if (!track) return undefined;
          const members = await trackStudyTopics(tx, userId, [track.id]);
          const edges = await edgesFor(
            tx,
            userId,
            members.map((m) => m.topic.id),
          );
          const { action: nextAction, topic: member } = trackNextActionWithTopic(members);
          return {
            nextAction,
            nextTopicId: member?.topic.id,
            nextLesson:
              nextAction.kind === "lesson"
                ? { id: nextAction.lessonId, started: nextAction.started }
                : null,
            suggestedNextTopics: members
              .filter((t) => !t.blocked && !isTopicComplete(t))
              .map((m) => m.topic),
            track,
            topics: members.map(({ topic, position, level, readCount, lessonCount, blocked }) => ({
              ...topic,
              position,
              level,
              readCount,
              lessonCount,
              blocked,
            })),
            edges,
          };
        },
        { isolationLevel: "repeatable read", accessMode: "read only" },
      );
    },
  };
}
