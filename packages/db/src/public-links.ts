import { isUuid } from "@startodel/core";
import { and, eq, ne, sql } from "drizzle-orm";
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
          ne(tracks.visibility, "private"),
          "slug" in ref ? eq(tracks.slug, ref.slug) : eq(tracks.id, ref.trackId),
        ),
      );
    return rows.map((row) => ({ ...row, lesson: null }));
  }
  const preferred = ref.preferredTrack;
  const direct = await memberLessons(db)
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
