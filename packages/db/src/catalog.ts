import { guardExperimentDeletion } from "./code-experiments.ts";
import { assertProgressDeletion, type DeleteProgressOptions } from "./delete-progress.ts";
import { linkedExerciseList } from "./linked-exercises.ts";
import { trackExerciseList } from "./track-exercise-practice.ts";
import { isDeepStrictEqual } from "node:util";
import {
  checkRevision,
  contentWrite,
  previewVersion,
  type ContentWriteOptions,
} from "./content-write.ts";
import { trackTopicOrder } from "./track-order.ts";
import {
  readableTrack,
  workspaceTrack,
  readableTopic,
  enrolledTrack,
  anchorIdForSlug,
} from "./enrollment.ts";
import {
  assertTranslationLanguage,
  resolveReadingLanguage,
  PREREQUISITE_MASTERY_LEVEL,
  trackNextActionWithTopic,
  contentLanguageFromTitle,
  cycleRejectionMessage,
  introducedCycles,
  isTopicComplete,
  isCodeLanguage,
  TopicObjectives,
  TopicSlug,
  TrackLanguage,
  TranslationLanguage,
  type MasteryLevel,
} from "@startodel/core";
import {
  and,
  type SQLWrapper,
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
  or,
  sql,
} from "drizzle-orm";
import { alias, type AnyPgColumn } from "drizzle-orm/pg-core";
import type { Connection } from "./index.ts";
import {
  ownedCatalogRow,
  visibleTo,
  type CatalogKey,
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
  trackExercises,
  trackTopics,
  users,
} from "./schema.ts";

const edgeSource = alias(topics, "edge_source");
const edgeDest = alias(topics, "edge_dest");

export function edgesFor(
  db: Connection | Transaction,
  userId: string,
  ids?: string[] | SQLWrapper,
) {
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

/** Topics whose prerequisite is unmet. An enrolled Track also applies the author's edges between its own members. */
function blockedTopics(
  db: Connection,
  userId: string,
  readingLessonId: string | undefined,
  trackId: AnyPgColumn,
) {
  return db
    .selectDistinct({ id: topicEdges.toTopicId })
    .from(topicEdges)
    .innerJoin(edgeSource, eq(edgeSource.id, topicEdges.fromTopicId))
    .leftJoin(
      topicMastery,
      and(
        eq(topicMastery.userId, userId),
        eq(topicMastery.topicId, anchorIdForSlug(userId, edgeSource.slug)),
      ),
    )
    .where(
      and(
        or(
          eq(topicEdges.userId, userId),
          and(
            enrolledTrack(userId, trackId),
            sql`exists (select 1 from track_topics a join track_topics b on b.track_id=a.track_id
              where a.track_id=${trackId} and a.topic_id=${topicEdges.fromTopicId} and b.topic_id=${topicEdges.toTopicId})`,
          ),
        ),
        prerequisiteUnmet(db, userId, readingLessonId),
      ),
    );
}

function topicLessons(db: Connection, userId: string, topicId: AnyPgColumn = topics.id) {
  return db
    .select({ id: lessons.id })
    .from(lessons)
    .where(
      and(readableTopic(userId, lessons.userId, lessons.topicId), eq(lessons.topicId, topicId)),
    );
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
        readableTopic(userId, lessons.userId, lessons.topicId),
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
      blocked: sql<boolean>`${inArray(topics.id, blockedTopics(db, userId, readingLessonId, trackTopics.trackId))}`,
    })
    .from(trackTopics)
    .innerJoin(
      topics,
      and(eq(topics.userId, trackTopics.userId), eq(topics.id, trackTopics.topicId)),
    )
    .leftJoin(
      topicMastery,
      and(
        eq(topicMastery.userId, userId),
        eq(topicMastery.topicId, anchorIdForSlug(userId, topics.slug)),
      ),
    )
    .leftJoin(lessons, and(eq(lessons.userId, topics.userId), eq(lessons.topicId, topics.id)))
    .leftJoin(
      lessonProgress,
      and(eq(lessonProgress.userId, userId), eq(lessonProgress.lessonId, lessons.id)),
    )
    .where(
      and(
        or(eq(trackTopics.userId, userId), enrolledTrack(userId, trackTopics.trackId)),
        inArray(trackTopics.trackId, trackIds),
      ),
    )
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

async function workspaceStudyTopics(db: Connection, userId: string, trackId?: string) {
  const available = await db
    .select({ id: tracks.id, slug: tracks.slug })
    .from(tracks)
    .where(and(readableTrack(userId), trackId ? eq(tracks.id, trackId) : undefined))
    .orderBy(tracks.createdAt, tracks.id);
  const slugs = new Map(available.map((t) => [t.id, t.slug]));
  const members = await trackStudyTopics(db, userId, [...slugs.keys()]);
  const rank = new Map(available.map((track, index) => [track.id, index]));
  return members
    .filter((member) => !member.blocked)
    .sort(
      (a, b) =>
        a.position - b.position ||
        a.topic.slug.localeCompare(b.topic.slug) ||
        rank.get(a.trackId)! - rank.get(b.trackId)!,
    )
    .map((m) => ({
      id: m.topic.id,
      slug: m.topic.slug,
      title: m.topic.title,
      level: m.level,
      lessonCount: m.lessonCount,
      firstLessonId: m.firstUnreadId,
      trackId: m.trackId,
      trackSlug: slugs.get(m.trackId)!,
    }));
}

async function eligibleTopics(db: Connection, userId: string, trackId?: string) {
  const members = await workspaceStudyTopics(db, userId, trackId);
  return members.flatMap(({ lessonCount: _count, firstLessonId, ...topic }) =>
    firstLessonId ? [{ ...topic, firstLessonId, hasUnreadLesson: true }] : [],
  );
}

export async function nextStudyTopic(db: Connection, userId: string, trackId?: string) {
  return (await eligibleTopics(db, userId, trackId))[0];
}

export async function nextUnwrittenTopic(db: Connection, userId: string, trackId?: string) {
  const members = await workspaceStudyTopics(db, userId, trackId);
  const topic = members.find((member) => member.lessonCount === 0);
  if (topic)
    return {
      id: topic.id,
      slug: topic.slug,
      title: topic.title,
      trackId: topic.trackId,
      trackSlug: topic.trackSlug,
    };
}

async function topicsBySlug(tx: Transaction, userId: string, slugs: string[]) {
  const rows = await tx
    .select({ slug: topics.slug, id: topics.id, title: topics.title })
    .from(topics)
    .where(and(eq(topics.userId, userId), inArray(topics.slug, slugs)))
    .for("key share");
  return new Map(rows.map((row) => [row.slug, row]));
}

type TopicInput = {
  slug: string;
  title: string;
  summary?: string | null;
  objectives?: string[];
  language?: string;
};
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
  // Attach and publish can hold a Track while waiting for this Topic. Never
  // wait on a Track with the Topic locked. A partial set is a retry, not permission
  // to check links. The Topic lock prevents a new membership during these reads.
  async function lockMemberTracks(tx: Transaction, topicId: string) {
    const members = await tx
      .select({ id: trackTopics.trackId })
      .from(trackTopics)
      .where(and(eq(trackTopics.userId, userId), eq(trackTopics.topicId, topicId)))
      .orderBy(trackTopics.trackId);
    if (!members.length) return;
    const ids = members.map(({ id }) => id);
    const locked = await tx
      .select({ id: tracks.id })
      .from(tracks)
      .where(and(eq(tracks.userId, userId), sql`${tracks.id}=any(${sql.param(ids)}::uuid[])`))
      .orderBy(tracks.id)
      .for("update", { skipLocked: true });
    const acquired = new Set(locked.map(({ id }) => id));
    return ids.find((id) => !acquired.has(id));
  }

  function tryDeleteTopic(key: CatalogKey, options?: DeleteProgressOptions, expectedId?: string) {
    return db.transaction(async (tx) => {
      await tx.execute(sql`set local lock_timeout = '2s'`);
      const [topic] = await tx
        .select({ id: topics.id, slug: topics.slug, revision: topics.revision })
        .from(topics)
        .where(ownedCatalogRow(topics, userId, key))
        .for("update");
      // A slug may have been reused while we waited.
      if (!topic || (expectedId && topic.id !== expectedId)) return;
      const waitFor = await lockMemberTracks(tx, topic.id);
      if (waitFor) return { waitFor, topicId: topic.id };

      const list = await linkedExerciseList(tx, userId, { topicId: topic.id });
      if (list) {
        throw new RangeError(
          `Cannot delete Topic ${topic.slug}. Linked Track Exercises: ${list}. ` +
            "Use update_track_exercise to relink each listed field to Lessons of other Topics on that Exercise's Track " +
            "(unlockedBy needs at least one Lesson), or use delete_track_exercise only if you intend to delete the Exercises. Then retry delete_topic.",
        );
      }
      await guardExperimentDeletion(tx, userId, { topicId: topic.id });
      await assertProgressDeletion(tx, userId, "Topic", topic, options);
      const [deleted] = await tx
        .delete(topics)
        .where(ownedId(topics, userId, topic.id))
        .returning({ id: topics.id });
      return deleted;
    });
  }

  async function getTopic(key: CatalogKey) {
    const [topic] = await db
      .select()
      .from(topics)
      .where(
        typeof key === "string"
          ? and(eq(topics.id, key), readableTopic(userId, topics.userId, topics.id))
          : ownedCatalogRow(topics, userId, key),
      );
    return topic && visibleTo(userId, topic);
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
    // Serialize edge writers on the Owner row through commit.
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
      .map(({ slug, title, summary, objectives, language }) => {
        const parsed = TopicSlug.parse(slug);
        if (language !== undefined) explicit.set(parsed, TrackLanguage.parse(language));
        return {
          slug: parsed,
          title,
          summary,
          objectives: TopicObjectives.optional().parse(objectives),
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
    const preserveObjectives = inArray(
      topics.slug,
      values.filter((t) => t.objectives === undefined).map((t) => t.slug),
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
          objectives: sql`case when ${preserveObjectives} then ${topics.objectives} else excluded.objectives end`,
          language: languageUpdate,
          revision: sql`case
            when ${topics.title} is distinct from excluded.title
              or (not (${preserveSummary}) and ${topics.summary} is distinct from excluded.summary)
              or (not (${preserveObjectives}) and ${topics.objectives} is distinct from excluded.objectives)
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
            eq(topics.userId, topicEdges.userId),
            or(
              and(eq(topicEdges.fromTopicId, id), eq(topics.id, topicEdges.toTopicId)),
              and(eq(topicEdges.toTopicId, id), eq(topics.id, topicEdges.fromTopicId)),
            ),
          ),
        )
        .where(
          and(
            or(
              eq(topicEdges.userId, userId),
              sql`exists(select 1 from enrollments e join track_topics a on a.track_id=e.track_id join track_topics b on b.track_id=e.track_id where e.user_id=${userId} and e.left_at is null and a.topic_id=${topicEdges.fromTopicId} and b.topic_id=${topicEdges.toTopicId})`,
            ),
            or(eq(topicEdges.fromTopicId, id), eq(topicEdges.toTopicId, id)),
          ),
        )
        .orderBy(topics.slug);
      return {
        prerequisites: rows.filter((r) => r.fromId !== id).map((r) => visibleTo(userId, r.topic)),
        dependents: rows.filter((r) => r.fromId === id).map((r) => visibleTo(userId, r.topic)),
      };
    },
    async suggestedTopics(limit: number, trackId?: string) {
      const rows = await eligibleTopics(db, userId, trackId);
      return [...Map.groupBy(rows, (row) => row.id).values()]
        .slice(0, limit)
        .map((group) => group[0]!);
    },
    nextTopicsToAuthor: (trackId: string, limit = 5) => nextTopicsToAuthor(db, trackId, limit),
    // A guide needs evidence of programming, not Lesson contents or Exercise solutions.
    async getGuideSubject(trackId: string) {
      // Preserve the distinction used by check_track: a Code Block is explicit,
      // but free-form Comparison and Quiz tags must name a real code language.
      const examples = db
        .selectDistinct({
          example: sql`jsonb_build_object('type', item->>'type', 'language', item->>'language')`,
        })
        .from(trackTopics)
        .innerJoin(
          lessons,
          and(eq(lessons.userId, trackTopics.userId), eq(lessons.topicId, trackTopics.topicId)),
        )
        .crossJoin(sql`lateral (
          select value as item from jsonb_array_elements(${lessons.blocks})
            where value->>'type' in ('code', 'comparison')
          union all select jsonb_path_query(${lessons.blocks}, '$[*].questions[*].code')
          union all select jsonb_path_query(${lessons.blocks}, '$[*].questions[*].variants[*].code')
        ) as examples`)
        .where(and(eq(trackTopics.userId, tracks.userId), eq(trackTopics.trackId, tracks.id)));
      const codeExercise = db
        .select({ id: trackExercises.id })
        .from(trackExercises)
        .where(
          and(
            eq(trackExercises.userId, tracks.userId),
            eq(trackExercises.trackId, tracks.id),
            isNull(trackExercises.migration),
            or(
              sql`${trackExercises.body} ->> 'kind' in ('write', 'fix', 'predict')`,
              sql`${trackExercises.body} @? '$.steps[*] ? (@.kind == "write" || @.kind == "fix" || @.kind == "predict")'`,
            ),
          ),
        );
      const [subject] = await db
        .select({
          title: tracks.title,
          repo: sql<boolean>`${tracks.sources} ->> 'repo' is not null`,
          hasCodeExercise: sql<boolean>`${exists(codeExercise)}`,
          tags: sql<{ type: string | null; language: string }[]>`array(${examples})`,
        })
        .from(tracks)
        .where(and(eq(tracks.id, trackId), readableTrack(userId)));
      if (!subject) return;
      const { title, repo, hasCodeExercise, tags } = subject;
      return {
        title,
        repo,
        hasCode:
          hasCodeExercise ||
          tags.some(({ type, language }) => type === "code" || isCodeLanguage(language)),
      };
    },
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
      patch: {
        title?: string | null;
        summary?: string | null;
        objectives?: string[] | null;
        language?: string;
      },
      options?: ContentWriteOptions,
    ) {
      return contentWrite(db, options?.dryRun, async (tx) => {
        const [current] = await tx
          .select()
          .from(topics)
          .where(ownedCatalogRow(topics, userId, key))
          .for("update");
        if (!current) return undefined;
        checkRevision("Topic", current, options?.expectedRevision);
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
        if (patch.objectives === null)
          throw new RangeError("Pass [] to clear original Topic objectives.");
        const objectives = TopicObjectives.optional().parse(patch.objectives);
        const changed =
          title !== current.title ||
          summary !== current.summary ||
          (objectives !== undefined && !isDeepStrictEqual(objectives, current.objectives));
        const [topic] = await tx
          .update(topics)
          .set({
            title,
            summary,
            objectives,
            revision: changed ? current.revision + 1 : current.revision,
            updatedAt: new Date(),
          })
          .where(ownedId(topics, userId, current.id))
          .returning();
        return topic && { ...topic, ...previewVersion(current, options?.dryRun) };
      });
    },
    async deleteTopic(key: CatalogKey, options?: DeleteProgressOptions) {
      // Finish the read-only attempt, wait on one Track alone, then recheck the
      // Topic and all current memberships from scratch. Bound sustained contention.
      try {
        let result = await tryDeleteTopic(key, options);
        for (let retry = 0; result && "waitFor" in result && retry < 2; retry++) {
          const { waitFor, topicId } = result;
          await db.transaction(async (tx) => {
            await tx.execute(sql`set local lock_timeout = '2s'`);
            await tx
              .select({ id: tracks.id })
              .from(tracks)
              .where(ownedId(tracks, userId, waitFor))
              .for("update");
          });
          result = await tryDeleteTopic(key, options, topicId);
        }
        if (!result || !("waitFor" in result)) return result;
      } catch (error) {
        const cause = error instanceof Error ? error.cause : undefined;
        if (!cause || typeof cause !== "object" || !("code" in cause) || cause.code !== "55P03")
          throw error;
      }
      throw new RangeError("The Topic or a member Track is busy. Retry delete_topic.");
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
    detachTopicFromTrack(trackId: string, topicId: string) {
      return db.transaction(async (tx) => {
        // Exercise writers lock the Track first. Check links only after acquiring that lock.
        const [track] = await tx
          .select({ id: tracks.id })
          .from(tracks)
          .where(ownedId(tracks, userId, trackId))
          .for("update");
        if (!track) return undefined;
        const membership = and(
          eq(trackTopics.userId, userId),
          eq(trackTopics.trackId, trackId),
          eq(trackTopics.topicId, topicId),
        );
        const [topic] = await tx
          .select({ slug: topics.slug })
          .from(trackTopics)
          .innerJoin(topics, and(owned, eq(topics.id, trackTopics.topicId)))
          .where(membership)
          .for("update", { of: trackTopics });
        if (!topic) return undefined;

        const list = await linkedExerciseList(tx, userId, { trackId, topicId });
        if (list) {
          throw new RangeError(
            `Cannot detach Topic ${topic.slug} from Track ${trackId}. Linked Track Exercises: ${list}. ` +
              "Use update_track_exercise to relink each listed field to Lessons of Topics that stay on this Track " +
              "(unlockedBy needs at least one Lesson), or use delete_track_exercise only if you intend to delete the Exercises. Then retry detach_topic_from_track.",
          );
        }
        return (await tx.delete(trackTopics).where(membership).returning())[0];
      });
    },
    getTrackGraph(ref: CatalogKey, uiLocale?: string, options?: { includeExerciseGoal?: boolean }) {
      return db.transaction(
        async (tx) => {
          const [track] = await workspaceTrack(tx, userId, ref);
          if (!track) return undefined;
          const reading = uiLocale && resolveReadingLanguage(track, uiLocale);
          const members = await trackStudyTopics(tx, userId, [track.id]);
          const ids = members.map((m) => m.topic.id);
          const ownerId = members[0]?.topic.userId;
          const edges = ownerId ? await edgesFor(tx, ownerId, ids) : [];
          const { action: nextAction, topic: member } = trackNextActionWithTopic(members);
          return {
            exercises: await trackExerciseList(
              tx,
              userId,
              track.id,
              reading === track.language ? undefined : reading,
              options?.includeExerciseGoal,
            ),
            nextAction,
            nextTopicId: member?.topic.id,
            nextLesson:
              nextAction.kind === "lesson"
                ? { id: nextAction.lessonId, started: nextAction.started }
                : null,
            suggestedNextTopics: members
              .filter((t) => !t.blocked && !isTopicComplete(t))
              .map((m) => visibleTo(userId, m.topic)),
            track,
            topics: members.map(({ topic, position, level, readCount, lessonCount, blocked }) => ({
              ...visibleTo(userId, topic),
              position,
              level,
              readCount,
              lessonCount,
              blocked,
            })),
            edges: edges.map((edge) => visibleTo(userId, edge)),
          };
        },
        { isolationLevel: "repeatable read", accessMode: "read only" },
      );
    },
  };
}
