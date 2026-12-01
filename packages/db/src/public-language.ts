import {
  publicReadingLanguage,
  shownLanguage,
  translationStatus,
  visibleLanguages,
  type TranslationStatus,
} from "@startodel/core";
import { and, eq, inArray } from "drizzle-orm";
import type { Connection } from "./index.ts";
import {
  lessons,
  lessonTranslations,
  topics,
  topicTranslations,
  tracks,
  trackTopics,
  trackTranslations,
} from "./schema.ts";

export interface PublicLessonReading {
  id: string;
  title: string;
  summary: string | null;
  originalLanguage: string;
  translation: TranslationStatus;
  translationLanguages: string[];
  updatedAt: Date;
}

export interface PublicTopicReading {
  id: string;
  slug: string;
  title: string;
  summary: string | null;
  originalLanguage: string;
  translation: TranslationStatus;
  lessons: PublicLessonReading[];
}

/** Track text in one Reading Language, plus the facts public URLs need. */
export interface PublicTrackReading {
  primaryLanguage: string;
  visibleLanguages: string[];
  availableLanguages: string[];
  readingLanguage: string;
  shownLanguage: string;
  translation: TranslationStatus;
  title: string;
  description: string | null;
  topics: PublicTopicReading[];
}

type RequestedReading = {
  /** track: the URL's language, with a non-UI Primary Language on the unprefixed path.
   * list: the page's UI language, used for profiles and fork lists. */
  kind: "track" | "list";
  urlLocale?: "en" | "ru";
};

function readingLanguage(primary: string, request: RequestedReading) {
  if (!request.urlLocale) return primary;
  return request.kind === "track"
    ? publicReadingLanguage(request.urlLocale, primary)
    : request.urlLocale;
}

/**
 * Visible Languages and Reading Language text for the given Tracks.
 * Lesson Blocks are not loaded; the public Lesson query overlays those separately.
 */
export async function readPublicTracks(
  db: Connection,
  trackIds: string[],
  request: RequestedReading,
): Promise<Map<string, PublicTrackReading>> {
  const result = new Map<string, PublicTrackReading>();
  if (!trackIds.length) return result;
  const trackRows = await db
    .select({
      id: tracks.id,
      language: tracks.language,
      availableLanguages: tracks.availableLanguages,
      revision: tracks.revision,
      title: tracks.title,
      description: tracks.description,
    })
    .from(tracks)
    .where(inArray(tracks.id, trackIds));
  const trackTranslationRows = await db
    .select({
      trackId: trackTranslations.trackId,
      language: trackTranslations.language,
      title: trackTranslations.title,
      description: trackTranslations.description,
      sourceRevision: trackTranslations.sourceRevision,
    })
    .from(trackTranslations)
    .where(inArray(trackTranslations.trackId, trackIds));
  const topicRows = await db
    .select({
      trackId: trackTopics.trackId,
      id: topics.id,
      slug: topics.slug,
      language: topics.language,
      revision: topics.revision,
      title: topics.title,
      summary: topics.summary,
    })
    .from(trackTopics)
    .innerJoin(topics, eq(topics.id, trackTopics.topicId))
    .where(inArray(trackTopics.trackId, trackIds));
  const topicIds = [...new Set(topicRows.map((topic) => topic.id))];
  const topicTranslationRows = topicIds.length
    ? await db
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
    ? await db
        .select({
          id: lessons.id,
          topicId: lessons.topicId,
          language: lessons.language,
          revision: lessons.revision,
          title: lessons.title,
          summary: lessons.summary,
          updatedAt: lessons.updatedAt,
        })
        .from(lessons)
        .where(inArray(lessons.topicId, topicIds))
        .orderBy(lessons.position, lessons.id)
    : [];
  const lessonIds = lessonRows.map((lesson) => lesson.id);
  const lessonTranslationRows = lessonIds.length
    ? await db
        .select({
          lessonId: lessonTranslations.lessonId,
          language: lessonTranslations.language,
          title: lessonTranslations.title,
          summary: lessonTranslations.summary,
          sourceRevision: lessonTranslations.sourceRevision,
        })
        .from(lessonTranslations)
        .where(inArray(lessonTranslations.lessonId, lessonIds))
    : [];

  const translationsByTrack = Map.groupBy(trackTranslationRows, (row) => row.trackId);
  const topicsByTrack = Map.groupBy(topicRows, (row) => row.trackId);
  const translationsByTopic = Map.groupBy(topicTranslationRows, (row) => row.topicId);
  const lessonsByTopic = Map.groupBy(lessonRows, (row) => row.topicId);
  const translationsByLesson = Map.groupBy(lessonTranslationRows, (row) => row.lessonId);
  for (const track of trackRows) {
    const trackTranslationsForTrack = (translationsByTrack.get(track.id) ?? []).filter((row) =>
      track.availableLanguages.includes(row.language),
    );
    const topicsForTrack = topicsByTrack.get(track.id) ?? [];
    const reading = readingLanguage(track.language, request);
    const trackStatus = translationStatus(
      track.language,
      reading,
      trackTranslationsForTrack.find((row) => row.language === reading)?.sourceRevision,
      track.revision,
    );
    const trackTranslation = trackTranslationsForTrack.find((row) => row.language === reading);
    const useTrackText = trackStatus === "up_to_date" || trackStatus === "stale";
    const presentedTopics = topicsForTrack.map((topic) => {
      const translations = (translationsByTopic.get(topic.id) ?? []).filter((row) =>
        track.availableLanguages.includes(row.language),
      );
      const status = translationStatus(
        topic.language,
        reading,
        translations.find((row) => row.language === reading)?.sourceRevision,
        topic.revision,
      );
      const translation = translations.find((row) => row.language === reading);
      const useText = status === "up_to_date" || status === "stale";
      const topicLessons = (lessonsByTopic.get(topic.id) ?? []).map((lesson) => {
        const rows = (translationsByLesson.get(lesson.id) ?? []).filter((row) =>
          track.availableLanguages.includes(row.language),
        );
        const lessonStatus = translationStatus(
          lesson.language,
          reading,
          rows.find((row) => row.language === reading)?.sourceRevision,
          lesson.revision,
        );
        const lessonTranslation = rows.find((row) => row.language === reading);
        const useLesson = lessonStatus === "up_to_date" || lessonStatus === "stale";
        return {
          id: lesson.id,
          title: useLesson ? (lessonTranslation?.title ?? lesson.title) : lesson.title,
          summary: useLesson ? (lessonTranslation?.summary ?? lesson.summary) : lesson.summary,
          originalLanguage: lesson.language,
          translation: lessonStatus,
          translationLanguages: rows.map((row) => row.language),
          updatedAt: lesson.updatedAt,
        };
      });
      return {
        id: topic.id,
        slug: topic.slug,
        title: useText ? (translation?.title ?? topic.title) : topic.title,
        summary: useText ? (translation?.summary ?? topic.summary) : topic.summary,
        originalLanguage: topic.language,
        translation: status,
        lessons: topicLessons,
      };
    });
    result.set(track.id, {
      primaryLanguage: track.language,
      visibleLanguages: visibleLanguages({
        primaryLanguage: track.language,
        availableLanguages: track.availableLanguages,
        trackTranslations: trackTranslationsForTrack,
        topics: topicsForTrack.map((topic) => ({
          language: topic.language,
          translations: translationsByTopic.get(topic.id) ?? [],
        })),
      }),
      availableLanguages: track.availableLanguages,
      readingLanguage: reading,
      shownLanguage: shownLanguage(track.language, reading, trackStatus),
      translation: trackStatus,
      title: useTrackText ? (trackTranslation?.title ?? track.title) : track.title,
      description: useTrackText
        ? (trackTranslation?.description ?? track.description)
        : track.description,
      topics: presentedTopics,
    });
  }
  return result;
}

export async function lessonTranslationContent(db: Connection, lessonId: string, language: string) {
  if (language !== "en" && language !== "ru") return undefined;
  const [row] = await db
    .select({
      title: lessonTranslations.title,
      summary: lessonTranslations.summary,
      blocks: lessonTranslations.blocks,
      sourceRevision: lessonTranslations.sourceRevision,
    })
    .from(lessonTranslations)
    .where(
      and(eq(lessonTranslations.lessonId, lessonId), eq(lessonTranslations.language, language)),
    );
  return row;
}
