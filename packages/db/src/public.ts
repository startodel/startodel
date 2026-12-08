import {
  lessonEffort,
  applyTermTranslation,
  overlayPublicBlocks,
  shownLanguage,
  studyOrder,
  TrackSources,
  type ForkedFrom,
  type PublicBlock,
  type PublicLesson,
  type PublicProfile,
  type PublicTopic,
  type PublicTrack,
} from "@startodel/core";
import { and, eq, inArray, sql, type SQL } from "drizzle-orm";
import { alias, type SelectedFields } from "drizzle-orm/pg-core";
import type { Connection } from "./index.ts";
import type { Transaction } from "./owned.ts";
import { activityHeatmap, learningProgress } from "./public-activity.ts";
import { publicLinkTargets, type PublicLinkResource } from "./public-links.ts";
import { lessonTranslationContent, readPublicTracks } from "./public-language.ts";
import {
  profiles,
  users,
  tracks,
  trackTopics,
  trackTranslations,
  topics,
  topicEdges,
  topicTranslations,
  lessons,
  lessonTranslations,
} from "./schema.ts";

const author = { login: users.handle, name: users.name, avatarUrl: users.avatarUrl };
const isFork = sql<boolean>`tracks.forked_from_track_id is not null or tracks.forked_from_login is not null`;
const visible = eq(tracks.public, true);
const fork = alias(tracks, "fork");
// Qualify both sides of correlated subqueries, including in a single-table projection.
export const forkCount = sql<number>`(select count(*)::integer from tracks as fork where fork.forked_from_track_id = tracks.id)`;
export const forkedFrom = sql<ForkedFrom | null>`case when tracks.forked_from_login is not null then
  json_build_object('login', coalesce((select source_author.handle from tracks as source join users as source_author on source_author.id = source.user_id where source.id = tracks.forked_from_track_id and source.public), tracks.forked_from_login), 'slug', tracks.forked_from_slug, 'source',
    (select json_build_object('login', source_author.handle, 'slug', source.slug)
     from tracks as source join users as source_author on source_author.id = source.user_id
     where source.id = tracks.forked_from_track_id and source.public = true)) end`;
const trackSummary = {
  language: tracks.language,
  title: tracks.title,
  description: tracks.description,
  slug: tracks.slug,
  createdAt: tracks.createdAt,
  updatedAt: tracks.updatedAt,
  forkCount,
};
const lessonSummary = {
  id: lessons.id,
  title: lessons.title,
  summary: lessons.summary,
  position: lessons.position,
};

function publicTrack(db: Connection, login: string | undefined, slug: string) {
  return and(
    visible,
    login === undefined
      ? undefined
      : eq(tracks.userId, db.select({ id: users.id }).from(users).where(eq(users.handle, login))),
    eq(tracks.slug, slug),
  );
}
// Anonymous Lesson queries discard practice keys inside PostgreSQL. WITH ORDINALITY
// preserves the authored order of both Blocks and questions.
const previewBlocks = sql<PublicBlock[]>`(select coalesce(jsonb_agg(case b->>'type'
  when 'quiz' then jsonb_strip_nulls(jsonb_build_object('type','quiz','id',b->'id','title',b->'title','questions',
    (select jsonb_agg(jsonb_build_object('prompt',q->'prompt','options',q->'options','code',q->'code','sourceHash',quiz_question_hash(q)) order by qi)
     from jsonb_array_elements(b->'questions') with ordinality as questions(q,qi))))
  when 'exercise' then b - 'solution'
  else b end order by bi),'[]'::jsonb)
  from jsonb_array_elements(${lessons.blocks}) with ordinality as blocks(b,bi))`;
function trackLessons<T extends SelectedFields>(db: Connection, fields: T) {
  return db
    .select({
      ...lessonSummary,
      ...fields,
      topic: topics.slug,
      trackTitle: tracks.title,
      language: tracks.language,
    })
    .from(tracks)
    .innerJoin(trackTopics, eq(trackTopics.trackId, tracks.id))
    .innerJoin(topics, eq(topics.id, trackTopics.topicId))
    .innerJoin(lessons, eq(lessons.topicId, topics.id));
}

function publicEdges(db: Connection, where: SQL | undefined) {
  const dest = alias(trackTopics, "dest");
  const target = alias(topics, "target");
  return db
    .select({ from: topics.slug, to: target.slug })
    .from(tracks)
    .innerJoin(trackTopics, eq(trackTopics.trackId, tracks.id))
    .innerJoin(topicEdges, eq(topicEdges.fromTopicId, trackTopics.topicId))
    .innerJoin(dest, and(eq(dest.trackId, tracks.id), eq(dest.topicId, topicEdges.toTopicId)))
    .innerJoin(topics, eq(topics.id, trackTopics.topicId))
    .innerJoin(target, eq(target.id, dest.topicId))
    .where(where)
    .orderBy(topics.slug, target.slug);
}

// The private Fork and viewer queries resolve the same public source. The Fork locks it for copying.
export function forkSource(
  tx: Connection,
  login: string | undefined,
  slug: string,
  recipient: string,
) {
  return tx
    .select({ id: tracks.id, isOwner: eq(tracks.userId, recipient), isFork })
    .from(tracks)
    .where(publicTrack(tx, login, slug));
}
export function forkLessons(tx: Transaction, login: string, slug: string, topic: string) {
  return trackLessons(tx, { blocks: lessons.blocks, terms: lessons.terms })
    .where(and(publicTrack(tx, login, slug), eq(topics.slug, topic)))
    .orderBy(lessons.position, lessons.id);
}

/** Fork-only. Copies Available Languages, revisions and Translations without publishing them. */
export async function forkTranslations(tx: Transaction, trackId: string) {
  const [track] = await tx
    .select({
      availableLanguages: tracks.availableLanguages,
      revision: tracks.revision,
    })
    .from(tracks)
    .where(eq(tracks.id, trackId));
  if (!track) return undefined;
  const trackRows = await tx
    .select({
      language: trackTranslations.language,
      title: trackTranslations.title,
      description: trackTranslations.description,
      sourceRevision: trackTranslations.sourceRevision,
    })
    .from(trackTranslations)
    .where(eq(trackTranslations.trackId, trackId));
  const topicRows = await tx
    .select({
      id: topics.id,
      slug: topics.slug,
      title: topics.title,
      summary: topics.summary,
      language: topics.language,
      revision: topics.revision,
    })
    .from(trackTopics)
    .innerJoin(topics, eq(topics.id, trackTopics.topicId))
    .where(eq(trackTopics.trackId, trackId));
  const topicIds = topicRows.map((topic) => topic.id);
  const topicTranslationRows = topicIds.length
    ? await tx
        .select({
          topicId: topicTranslations.topicId,
          language: topicTranslations.language,
          title: topicTranslations.title,
          summary: topicTranslations.summary,
          sourceRevision: topicTranslations.sourceRevision,
        })
        .from(topicTranslations)
        .where(inArray(topicTranslations.topicId, topicIds))
    : [];
  const lessonRows = topicIds.length
    ? await tx
        .select({ id: lessons.id, language: lessons.language, revision: lessons.revision })
        .from(lessons)
        .where(inArray(lessons.topicId, topicIds))
    : [];
  const lessonIds = lessonRows.map((lesson) => lesson.id);
  const lessonTranslationRows = lessonIds.length
    ? await tx
        .select({
          lessonId: lessonTranslations.lessonId,
          language: lessonTranslations.language,
          title: lessonTranslations.title,
          summary: lessonTranslations.summary,
          blocks: lessonTranslations.blocks,
          terms: lessonTranslations.terms,
          sourceRevision: lessonTranslations.sourceRevision,
        })
        .from(lessonTranslations)
        .where(inArray(lessonTranslations.lessonId, lessonIds))
    : [];
  return { track, trackRows, topicRows, topicTranslationRows, lessonRows, lessonTranslationRows };
}

async function readTrack(
  db: Connection,
  login: string | undefined,
  slug: string,
  urlLocale?: "en" | "ru",
): Promise<PublicTrack | undefined> {
  const where = publicTrack(db, login, slug);
  const [track] = await db
    .select({
      id: tracks.id,
      ...trackSummary,
      sources: tracks.sources,
      author: { ...author, profileEnabled: profiles.publicProfileEnabled },
      forkedFrom,
      isFork,
    })
    .from(tracks)
    .innerJoin(users, eq(users.id, tracks.userId))
    .innerJoin(profiles, eq(profiles.userId, users.id))
    .where(where);
  if (!track) return undefined;
  const rows = await db
    .select({
      slug: topics.slug,
      title: topics.title,
      summary: topics.summary,
      position: trackTopics.position,
      lesson: { ...lessonSummary, blocks: lessons.blocks },
    })
    .from(tracks)
    .innerJoin(trackTopics, eq(trackTopics.trackId, tracks.id))
    .innerJoin(topics, eq(topics.id, trackTopics.topicId))
    .leftJoin(lessons, eq(lessons.topicId, topics.id))
    .where(where)
    .orderBy(trackTopics.position, topics.slug, lessons.position, lessons.id);
  const readings = await readPublicTracks(db, [track.id], urlLocale);
  const reading = readings.get(track.id);
  const topicText = new Map(reading?.topics.map((topic) => [topic.slug, topic]));
  const members = new Map<string, PublicTopic>();
  for (const { lesson, ...topic } of rows) {
    let member = members.get(topic.slug);
    if (!member) {
      const text = topicText.get(topic.slug);
      member = {
        ...topic,
        title: text?.title ?? topic.title,
        summary: text?.summary ?? topic.summary,
        originalLanguage: text?.originalLanguage ?? track.language,
        translation: text?.translation ?? "original",
        lessons: [],
      };
      members.set(topic.slug, member);
    }
    if (lesson) {
      // Only the effort leaves the query. The Blocks keep their answers and stay here.
      const { blocks, ...summary } = lesson;
      const text = topicText.get(topic.slug)?.lessons.find((item) => item.id === lesson.id);
      member.lessons.push({
        ...summary,
        title: text?.title ?? lesson.title,
        summary: text?.summary ?? lesson.summary,
        originalLanguage: text?.originalLanguage ?? track.language,
        translation: text?.translation ?? "original",
        translationLanguages: text?.translationLanguages ?? [],
        effort: lessonEffort(blocks),
      });
    }
  }
  const edges = await publicEdges(db, where);
  const forkRows = await db
    .select({
      id: fork.id,
      login: users.handle,
      profileEnabled: profiles.publicProfileEnabled,
      slug: fork.slug,
      title: fork.title,
      language: fork.language,
      createdAt: fork.createdAt,
    })
    .from(tracks)
    .innerJoin(fork, and(eq(fork.forkedFromTrackId, tracks.id), eq(fork.public, true)))
    .innerJoin(users, eq(users.id, fork.userId))
    .innerJoin(profiles, eq(profiles.userId, users.id))
    .where(where)
    .orderBy(fork.createdAt, fork.id);
  const forkReadings = await readPublicTracks(
    db,
    forkRows.map((row) => row.id),
    urlLocale ?? "en",
  );
  const { id: _trackId, isFork: forked, ...published } = track;
  return {
    ...published,
    ...(forked && { isFork: true as const }),
    title: reading?.title ?? track.title,
    description: reading?.description ?? track.description,
    visibleLanguages: reading?.visibleLanguages ?? [track.language],
    availableLanguages: reading?.availableLanguages ?? [track.language],
    readingLanguage: reading?.readingLanguage ?? track.language,
    shownLanguage: reading?.shownLanguage ?? track.language,
    translation: reading?.translation ?? "original",
    sources: TrackSources.parse(track.sources),
    topics: [...members.values()],
    edges,
    forks: forkRows.map(({ id, ...row }) => {
      const forkReading = forkReadings.get(id);
      return {
        ...row,
        title: forkReading?.title ?? row.title,
        visibleLanguages: forkReading?.visibleLanguages ?? [row.language],
      };
    }),
  };
}

async function readLesson(
  db: Connection,
  login: string | undefined,
  slug: string,
  id: string,
  urlLocale?: "en" | "ru",
): Promise<PublicLesson | undefined> {
  const where = publicTrack(db, login, slug);
  const [lesson] = await trackLessons(db, {
    isFork,
    blocks: previewBlocks,
    revision: lessons.revision,
    terms: lessons.terms,
    trackId: tracks.id,
    login: sql<string>`(select handle from users where id = tracks.user_id)`,
    profileEnabled: sql<boolean>`(select public_profile_enabled from profiles where user_id = tracks.user_id)`,
    topicTitle: topics.title,
    lessonOrdinal: sql<number>`(select count(*)::int from lessons as sibling
      where sibling.topic_id = ${lessons.topicId}
      and (sibling.position, sibling.id) <= (${lessons.position}, ${lessons.id}))`,
  }).where(and(where, eq(lessons.id, id)));
  if (!lesson) return;
  const readings = await readPublicTracks(db, [lesson.trackId], urlLocale);
  const reading = readings.get(lesson.trackId);
  const topic = reading?.topics.find((item) => item.slug === lesson.topic);
  const text = topic?.lessons.find((item) => item.id === lesson.id);
  const translation = text?.translation ?? "original";
  const content =
    reading && translation !== "original" && translation !== "missing"
      ? await lessonTranslationContent(db, lesson.id, reading.readingLanguage)
      : undefined;
  const originalLanguage = text?.originalLanguage ?? lesson.language;
  const readingLanguage = reading?.readingLanguage ?? lesson.language;
  const blocks = overlayPublicBlocks(
    lesson.blocks,
    content?.blocks,
    content?.sourceRevision === lesson.revision,
    { original: originalLanguage, reading: readingLanguage },
  );
  const effort = lessonEffort(lesson.blocks);
  const terms = content ? applyTermTranslation(lesson.terms, content.terms) : lesson.terms;
  // The Public Track numbers its syllabus in prerequisite order, retaining membership order on ties.
  const [members, edges] = await Promise.all([
    db
      .select({ id: topics.slug })
      .from(tracks)
      .innerJoin(trackTopics, eq(trackTopics.trackId, tracks.id))
      .innerJoin(topics, eq(topics.id, trackTopics.topicId))
      .where(where)
      .orderBy(trackTopics.position, topics.slug),
    publicEdges(db, where),
  ]);
  const index = studyOrder(members, edges).findIndex((member) => member.id === lesson.topic);
  if (index < 0) return;
  const { trackId: _trackId, revision: _revision, isFork: forked, ...published } = lesson;
  return {
    ...published,
    ...(forked && { isFork: true as const }),
    title: text?.title ?? lesson.title,
    summary: text?.summary ?? lesson.summary,
    originalLanguage,
    translation,
    translationLanguages: text?.translationLanguages ?? [],
    effort,
    topicTitle: topic?.title ?? lesson.topicTitle,
    trackTitle: reading?.title ?? lesson.trackTitle,
    readingLanguage,
    shownLanguage: shownLanguage(originalLanguage, readingLanguage, translation),
    trackShownLanguage: reading?.shownLanguage ?? lesson.language,
    availableLanguages: reading?.availableLanguages ?? [lesson.language],
    visibleLanguages: reading?.visibleLanguages ?? [lesson.language],
    topicOrdinal: index + 1,
    terms,
    blocks,
  };
}

const publicSnapshot = { isolationLevel: "repeatable read", accessMode: "read only" } as const;

export function publicReader(db: Connection) {
  return {
    linkTargets(ref: PublicLinkResource, locale?: "en" | "ru") {
      return db.transaction((tx) => publicLinkTargets(tx, ref, locale), publicSnapshot);
    },
    async profile(login: string, urlLocale?: "en" | "ru"): Promise<PublicProfile | undefined> {
      return db.transaction(async (tx) => {
        const [user] = await tx
          .select({
            ...author,
            id: users.id,
            bio: profiles.bio,
            headline: profiles.headline,
            links: profiles.links,
            showHeatmap: profiles.showActivityHeatmap,
            includePrivate: profiles.includePrivateActivity,
            showProgress: profiles.showLearningProgress,
          })
          .from(users)
          .innerJoin(profiles, eq(profiles.userId, users.id))
          .where(and(eq(users.handle, login), eq(profiles.publicProfileEnabled, true)));
        if (!user) return;
        const { id, showHeatmap, includePrivate, showProgress, ...identity } = user;
        const list = await tx
          .select({
            id: tracks.id,
            ...trackSummary,
            pinOrder: tracks.pinOrder,
            topicCount: sql<number>`(select count(*)::int from track_topics where track_id = tracks.id)`,
          })
          .from(tracks)
          .where(and(visible, eq(tracks.userId, id)))
          .orderBy(tracks.pinOrder, tracks.title, tracks.slug);
        const readings = await readPublicTracks(
          tx,
          list.map((track) => track.id),
          urlLocale,
        );
        return {
          ...identity,
          tracks: list.map(({ id: trackId, ...track }) => {
            const reading = readings.get(trackId);
            return {
              ...track,
              title: reading?.title ?? track.title,
              description: reading?.description ?? track.description,
              visibleLanguages: reading?.visibleLanguages ?? [track.language],
            };
          }),
          ...(showHeatmap && { heatmap: await activityHeatmap(tx, id, includePrivate) }),
          ...(showProgress && { learningProgress: await learningProgress(tx, id) }),
        };
      }, publicSnapshot);
    },
    track(login: string | undefined, slug: string, locale?: "en" | "ru") {
      return db.transaction((tx) => readTrack(tx, login, slug, locale), publicSnapshot);
    },
    lesson(login: string | undefined, slug: string, id: string, locale?: "en" | "ru") {
      return db.transaction((tx) => readLesson(tx, login, slug, id, locale), publicSnapshot);
    },
    sitemap() {
      return db.transaction(async (tx) => {
        const rows = await tx
          .select({
            login: users.handle,
            profileEnabled: profiles.publicProfileEnabled,
            trackId: tracks.id,
            slug: tracks.slug,
            updatedAt: tracks.updatedAt,
          })
          .from(users)
          .innerJoin(profiles, eq(profiles.userId, users.id))
          .leftJoin(tracks, and(eq(tracks.userId, users.id), visible))
          .orderBy(users.handle, tracks.slug);
        const readings = await readPublicTracks(
          tx,
          rows.flatMap((row) => (row.trackId ? [row.trackId] : [])),
        );
        const byLogin = new Map<
          string,
          {
            login: string;
            profileEnabled: boolean;
            tracks: {
              slug: string;
              updatedAt: Date;
              language: string;
              availableLanguages: string[];
              visibleLanguages: string[];
              lessons: {
                id: string;
                updatedAt: Date;
                originalLanguage: string;
                translationLanguages: string[];
              }[];
            }[];
          }
        >();
        for (const row of rows) {
          let entry = byLogin.get(row.login);
          if (!entry) {
            entry = { login: row.login, profileEnabled: row.profileEnabled, tracks: [] };
            byLogin.set(row.login, entry);
          }
          if (!row.trackId || !row.slug || !row.updatedAt) continue;
          const reading = readings.get(row.trackId);
          const language = reading?.primaryLanguage ?? "en";
          entry.tracks.push({
            slug: row.slug,
            updatedAt: row.updatedAt,
            language,
            availableLanguages: reading?.availableLanguages ?? [language],
            visibleLanguages: reading?.visibleLanguages ?? [language],
            lessons: (reading?.topics ?? []).flatMap((topic) =>
              topic.lessons.map((lesson) => ({
                id: lesson.id,
                updatedAt: lesson.updatedAt,
                originalLanguage: lesson.originalLanguage,
                translationLanguages: lesson.translationLanguages,
              })),
            ),
          });
        }
        return [...byLogin.values()];
      }, publicSnapshot);
    },
  };
}
