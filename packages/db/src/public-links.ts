import { isUuid } from "@startodel/core";
import { and, eq, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { Connection } from "./index.ts";
import { readPublicTracks } from "./public-language.ts";
import { forkLessonSources, lessons, tracks, trackTopics } from "./schema.ts";

export type PublicLinkResource =
  | { slug: string }
  | { trackId: string }
  | { lessonId: string; memberId?: string; preferredTrack?: string };

const trackFields = {
  trackId: tracks.id,
  slug: tracks.slug,
  title: tracks.title,
  language: tracks.language,
  availableLanguages: tracks.availableLanguages,
};
const lessonFields = { id: lessons.id, title: lessons.title, originalLanguage: lessons.language };

function memberLessons(db: Connection) {
  return db
    .select({ ...trackFields, lesson: lessonFields })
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
          eq(tracks.public, true),
          "slug" in ref ? eq(tracks.slug, ref.slug) : eq(tracks.id, ref.trackId),
        ),
      );
    return rows.map((row) => ({ ...row, lesson: null }));
  }
  const preferred = ref.preferredTrack;
  const direct = await memberLessons(db)
    .where(
      and(
        eq(tracks.public, true),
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
  if (ref.memberId && direct.length) return direct;

  // Follow provenance only while both Lessons still belong to the respective Fork and source.
  const copy = alias(tracks, "copy");
  const copiedLesson = alias(lessons, "copied_lesson");
  const membership = alias(trackTopics, "copy_membership");
  const mapped = await memberLessons(db)
    .innerJoin(forkLessonSources, eq(forkLessonSources.sourceLessonId, lessons.id))
    .innerJoin(
      copy,
      and(eq(copy.id, forkLessonSources.trackId), eq(copy.forkedFromTrackId, tracks.id)),
    )
    .innerJoin(copiedLesson, eq(copiedLesson.id, forkLessonSources.lessonId))
    .innerJoin(
      membership,
      and(eq(membership.trackId, copy.id), eq(membership.topicId, copiedLesson.topicId)),
    )
    .where(
      and(
        eq(tracks.public, true),
        eq(copy.public, false),
        eq(copiedLesson.id, ref.lessonId),
        ref.memberId ? eq(copy.id, ref.memberId) : undefined,
      ),
    )
    .orderBy(tracks.createdAt, tracks.id);
  return [...direct, ...mapped];
}

/** Only the public destination and its language choices leave the public reader. */
export async function publicLinkTargets(
  db: Connection,
  ref: PublicLinkResource,
  locale?: "en" | "ru",
) {
  const candidates = await linkCandidates(db, ref);
  const readings = await readPublicTracks(
    db,
    candidates
      .filter(
        (row) =>
          row.availableLanguages.length > 1 ||
          (row.lesson && row.lesson.originalLanguage !== row.language),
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
      visibleLanguages: reading?.visibleLanguages ?? [row.language],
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
