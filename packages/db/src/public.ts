import {
  BoardSnapshot,
  lessonEffort,
  publicLessonBlock,
  applyTermTranslation,
  overlayPublicBlocks,
  shownLanguage,
  publicReadingLanguage,
  studyOrder,
  TrackSources,
  type PublicBlock,
  type PublicLesson,
  type PublicProfile,
  type PublicTopic,
  type PublicTrack,
} from "@startodel/core";
import { and, eq, isNull, or, sql, type SQL } from "drizzle-orm";
import { alias, type SelectedFields } from "drizzle-orm/pg-core";
import type { Connection } from "./index.ts";
import { readableTrack } from "./enrollment.ts";
import { activityHeatmap, learningProgress } from "./public-activity.ts";
import { publicLinkTargets, type PublicLinkResource } from "./public-links.ts";
import { lessonTranslationContent, readPublicTracks } from "./public-language.ts";
import {
  boardPublications,
  profiles,
  users,
  tracks,
  trackTopics,
  topics,
  topicEdges,
  lessons,
  lessonTranslations,
} from "./schema.ts";

const author = { login: users.handle, name: users.name, avatarUrl: users.avatarUrl };
const visible = eq(tracks.visibility, "public");
const trackSummary = {
  language: tracks.language,
  title: tracks.title,
  description: tracks.description,
  audience: tracks.audience,
  slug: tracks.slug,
  createdAt: tracks.createdAt,
  updatedAt: tracks.updatedAt,
};
const lessonSummary = {
  id: lessons.id,
  title: lessons.title,
  summary: lessons.summary,
  position: lessons.position,
};

function publicTrack(db: Connection, login: string | undefined, slug: string, audience: SQL) {
  return and(
    audience,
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
    (select jsonb_agg(jsonb_build_object('prompt',q->'prompt','options',jsonb_path_query_array(q,'$.options[*].text'),'code',q->'code','sourceHash',quiz_translation_hash(q)) order by qi)
     from jsonb_array_elements(b->'questions') with ordinality as questions(q,qi))))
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

async function readTrack(
  db: Connection,
  login: string | undefined,
  slug: string,
  urlLocale: "en" | "ru" | undefined,
  audience: SQL,
): Promise<PublicTrack | undefined> {
  const where = publicTrack(db, login, slug, audience);
  const [track] = await db
    .select({
      id: tracks.id,
      ...trackSummary,
      visibility: tracks.visibility,
      sources: tracks.sources,
      author: { ...author, profileEnabled: profiles.publicProfileEnabled },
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
        effort: lessonEffort(blocks.map(publicLessonBlock)),
      });
    }
  }
  const edges = await publicEdges(db, where);
  const { id: _trackId, ...published } = track;
  return {
    ...published,
    title: reading?.title ?? track.title,
    description: reading?.description ?? track.description,
    audience: reading?.audience ?? track.audience,
    visibleLanguages: reading?.visibleLanguages ?? [track.language],
    availableLanguages: reading?.availableLanguages ?? [track.language],
    readingLanguage: reading?.readingLanguage ?? track.language,
    shownLanguage: reading?.shownLanguage ?? track.language,
    translation: reading?.translation ?? "original",
    sources: TrackSources.parse(track.sources),
    topics: [...members.values()],
    edges,
  };
}

async function readLesson(
  db: Connection,
  login: string | undefined,
  slug: string,
  id: string,
  urlLocale: "en" | "ru" | undefined,
  audience: SQL,
): Promise<PublicLesson | undefined> {
  const where = publicTrack(db, login, slug, audience);
  const [lesson] = await trackLessons(db, {
    visibility: tracks.visibility,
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
  const { trackId: _trackId, revision: _revision, ...published } = lesson;
  return {
    ...published,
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

export function sharedTrackReader(db: Connection, viewer?: string) {
  const audience = viewer
    ? or(visible, and(eq(tracks.visibility, "invite"), readableTrack(viewer)))!
    : visible;
  return {
    async inviteStory(login: string | undefined, slug: string) {
      const [story] = await db
        .select({
          title: tracks.title,
          description: tracks.description,
          audience: tracks.audience,
          language: tracks.language,
          author: { ...author, profileEnabled: profiles.publicProfileEnabled },
          visibility: sql<"invite">`'invite'`,
        })
        .from(tracks)
        .innerJoin(users, eq(users.id, tracks.userId))
        .innerJoin(profiles, eq(profiles.userId, users.id))
        .where(publicTrack(db, login, slug, eq(tracks.visibility, "invite")));
      return story;
    },
    track(login: string | undefined, slug: string, locale?: "en" | "ru") {
      return db.transaction((tx) => readTrack(tx, login, slug, locale, audience), publicSnapshot);
    },
    // A cover already has its localized syllabus. Read just the selected Lesson and its
    // published Translation, not the whole Track's language context or Lesson navigation.
    async lessonPreview(slug: string, id: string, locale?: "en" | "ru") {
      const [row] = await db
        .select({
          id: lessons.id,
          title: lessons.title,
          original: lessons.language,
          primary: tracks.language,
          revision: lessons.revision,
          blocks: previewBlocks,
          translated: {
            sourceRevision: lessonTranslations.sourceRevision,
            title: lessonTranslations.title,
            blocks: lessonTranslations.blocks,
          },
        })
        .from(tracks)
        .innerJoin(trackTopics, eq(trackTopics.trackId, tracks.id))
        .innerJoin(lessons, eq(lessons.topicId, trackTopics.topicId))
        .leftJoin(
          lessonTranslations,
          and(
            eq(lessonTranslations.lessonId, lessons.id),
            eq(lessonTranslations.language, locale ?? tracks.language),
            sql`${lessonTranslations.language} <> ${lessons.language} and ${lessonTranslations.language} = any(${tracks.availableLanguages})`,
          ),
        )
        .where(and(publicTrack(db, undefined, slug, audience), eq(lessons.id, id)));
      if (!row) return;
      const reading = publicReadingLanguage(locale, row.primary);
      return {
        id: row.id,
        title: row.translated?.title ?? row.title,
        lang: row.translated ? reading : row.original,
        blocks: overlayPublicBlocks(
          row.blocks,
          row.translated?.blocks,
          row.translated?.sourceRevision === row.revision,
          {
            original: row.original,
            reading,
          },
        ),
      };
    },
    lesson(login: string | undefined, slug: string, id: string, locale?: "en" | "ru") {
      return db.transaction(
        (tx) => readLesson(tx, login, slug, id, locale, audience),
        publicSnapshot,
      );
    },
  };
}

export function publicReader(db: Connection) {
  return {
    ...sharedTrackReader(db),
    async boardVersion(versionId: string) {
      const [row] = await db
        .select({ snapshot: boardPublications.snapshot })
        .from(boardPublications)
        .where(
          and(eq(boardPublications.versionId, versionId), isNull(boardPublications.revokedAt)),
        );
      if (!row) return;
      // Fail closed on unknown schema versions or unexpected fields, including nested fields.
      const parsed = BoardSnapshot.safeParse(row.snapshot);
      if (parsed.success) return parsed.data;
    },
    linkTargets(ref: PublicLinkResource, locale?: "en" | "ru") {
      return db.transaction((tx) => publicLinkTargets(tx, ref, locale), publicSnapshot);
    },
    async featuredTrack(login: string, slug: string) {
      // The Landing offers the first Lesson of the first Topic, not the first non-empty Topic.
      const firstTopic = db
        .select({ id: topics.id })
        .from(trackTopics)
        .innerJoin(topics, eq(topics.id, trackTopics.topicId))
        .where(eq(trackTopics.trackId, tracks.id))
        .orderBy(trackTopics.position, topics.slug)
        .limit(1);
      const firstLesson = db
        .select({ id: lessons.id })
        .from(lessons)
        .where(eq(lessons.topicId, firstTopic))
        .orderBy(lessons.position, lessons.id)
        .limit(1);
      const [track] = await db
        .select({ slug: tracks.slug, firstLessonId: sql<string | null>`${firstLesson}` })
        .from(tracks)
        .innerJoin(users, eq(users.id, tracks.userId))
        .innerJoin(profiles, eq(profiles.userId, users.id))
        .where(and(visible, eq(tracks.slug, slug), eq(users.handle, login)));
      return track;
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
              audience: reading?.audience ?? track.audience,
              visibleLanguages: reading?.visibleLanguages ?? [track.language],
            };
          }),
          ...(showHeatmap && { heatmap: await activityHeatmap(tx, id, includePrivate) }),
          ...(showProgress && { learningProgress: await learningProgress(tx, id) }),
        };
      }, publicSnapshot);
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
