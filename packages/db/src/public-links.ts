import {
  isUuid,
  publicReadingLanguage,
  visibleLanguages,
  type VisibleLanguageInput,
} from "@startodel/core";
import { and, eq, ne, sql } from "drizzle-orm";
import type { SelectedFields } from "drizzle-orm/pg-core";
import type { Connection } from "./index.ts";
import { readPublicTracks } from "./public-language.ts";
import { lessons, tracks, trackTopics } from "./schema.ts";

export type PublicLinkResource =
  | { slug: string }
  | { trackId: string }
  | { lessonId: string; memberId?: string; preferredTrack?: string };

const trackFields = {
  trackId: tracks.id,
  visibility: tracks.visibility,
  slug: tracks.slug,
  title: tracks.title,
  language: tracks.language,
  availableLanguages: tracks.availableLanguages,
};
const lessonFields = { id: lessons.id, title: lessons.title, originalLanguage: lessons.language };

function memberLessons<T extends SelectedFields>(db: Connection, fields: T) {
  return db
    .select({ ...trackFields, lesson: lessonFields, ...fields })
    .from(tracks)
    .innerJoin(trackTopics, eq(trackTopics.trackId, tracks.id))
    .innerJoin(lessons, eq(lessons.topicId, trackTopics.topicId));
}

async function linkCandidates(db: Connection, ref: PublicLinkResource) {
  if (!("lessonId" in ref)) {
    const rows = await db
      .select(trackFields)
      .from(tracks)
      .where(
        and(
          ne(tracks.visibility, "private"),
          "slug" in ref ? eq(tracks.slug, ref.slug) : eq(tracks.id, ref.trackId),
        ),
      );
    return rows.map((row) => ({ ...row, lesson: null }));
  }
  const preferred = ref.preferredTrack;
  const direct = await memberLessons(db, {})
    .where(
      and(
        eq(tracks.visibility, "public"),
        eq(lessons.id, ref.lessonId),
        ref.memberId ? eq(tracks.id, ref.memberId) : undefined,
      ),
    )
    .orderBy(
      ...(preferred && isUuid(preferred) ? [sql`(${tracks.id} = ${preferred}) desc`] : []),
      ...(preferred ? [sql`(${tracks.slug} = ${preferred}) desc`] : []),
      tracks.createdAt,
      tracks.id,
    );
  return direct;
}

/** An exact member needs Track language coverage, but text from only this Lesson. */
async function memberLessonLink(
  db: Connection,
  lessonId: string,
  memberId: string,
  locale?: "en" | "ru",
) {
  const localized = sql<boolean>`(cardinality(${tracks.availableLanguages}) > 1 or ${lessons.language} <> ${tracks.language})`;
  const [row] = await memberLessons(db, {
    localized,
    trackTranslations: sql<VisibleLanguageInput["trackTranslations"]>`array_to_json(array(
      select json_build_object('language', tr.language, 'title', tr.title, 'description', tr.description)
      from track_translations tr where tr.track_id = ${tracks.id}
      and tr.language = any(${tracks.availableLanguages}) and ${localized}
    ))`,
    topics: sql<VisibleLanguageInput["topics"]>`array_to_json(array(
      select json_build_object('language', p.language, 'translations', array(
        select json_build_object('language', pt.language, 'title', pt.title)
        from topic_translations pt where pt.topic_id = p.id and pt.language = any(${tracks.availableLanguages})
      )) from track_topics member join topics p on p.id = member.topic_id
      where member.track_id = ${tracks.id} and ${localized}
    ))`,
    lessonTranslations: sql<{ language: string; title: string | null }[]>`array_to_json(array(
      select json_build_object('language', lt.language, 'title', lt.title)
      from lesson_translations lt where lt.lesson_id = ${lessons.id}
      and lt.language = any(${tracks.availableLanguages}) and ${localized}
    ))`,
  }).where(and(eq(tracks.visibility, "public"), eq(tracks.id, memberId), eq(lessons.id, lessonId)));
  if (!row) return [];
  const { lesson, language, availableLanguages } = row;
  const reading = publicReadingLanguage(locale, language);
  const title =
    reading === lesson.originalLanguage
      ? lesson.title
      : (row.lessonTranslations.find((item) => item.language === reading)?.title ?? lesson.title);
  return [
    {
      slug: row.slug,
      visibleLanguages: row.localized
        ? visibleLanguages({
            primaryLanguage: language,
            availableLanguages,
            trackTranslations: row.trackTranslations,
            topics: row.topics,
          })
        : [language],
      title: lesson.title,
      translatedTitle: row.localized ? title : undefined,
      lesson: {
        id: lesson.id,
        originalLanguage: lesson.originalLanguage,
        translationLanguages: row.lessonTranslations.map((item) => item.language),
      },
    },
  ];
}

/** Only the public destination and its language choices leave the public reader. */
export async function publicLinkTargets(
  db: Connection,
  ref: PublicLinkResource,
  locale?: "en" | "ru",
) {
  if ("lessonId" in ref && ref.memberId)
    return memberLessonLink(db, ref.lessonId, ref.memberId, locale);
  const candidates = await linkCandidates(db, ref);
  const readings = await readPublicTracks(
    db,
    candidates
      .filter(
        (row) =>
          row.visibility === "public" &&
          (row.availableLanguages.length > 1 ||
            (row.lesson && row.lesson.originalLanguage !== row.language)),
      )
      .map((row) => row.trackId),
    locale,
  );
  return candidates.map((row) => {
    const reading = readings.get(row.trackId);
    const lesson = row.lesson;
    const text =
      lesson &&
      reading?.topics.flatMap((topic) => topic.lessons).find((item) => item.id === lesson.id);
    return {
      slug: row.slug,
      visibleLanguages:
        row.visibility === "invite" ? ["en", "ru"] : (reading?.visibleLanguages ?? [row.language]),
      title: lesson?.title ?? row.title,
      translatedTitle: lesson ? text?.title : reading?.title,
      lesson: lesson && {
        id: lesson.id,
        originalLanguage: lesson.originalLanguage,
        translationLanguages: text?.translationLanguages ?? [],
      },
    };
  });
}
