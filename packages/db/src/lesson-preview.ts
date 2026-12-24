import { availableBoardVersions } from "./board-publications.ts";
import {
  checkLessonPreview,
  translationReport,
  type LessonBlocks,
  type LessonTerms,
} from "@startodel/core";
import { and, eq, sql } from "drizzle-orm";
import { ownedId, type Transaction } from "./owned.ts";
import { lessons, lessonTranslations, topics } from "./schema.ts";

// Read the actual proposed revision and overlays before rollback. The Tool's
// summary deliberately shows the old revision and may contain translated text.
export async function loadLessonPreview(tx: Transaction, userId: string, id: string) {
  const rows = await tx
    .select({ lesson: lessons, topic: topics, translation: lessonTranslations })
    .from(lessons)
    .innerJoin(topics, and(eq(topics.userId, userId), eq(topics.id, lessons.topicId)))
    .leftJoin(
      lessonTranslations,
      and(eq(lessonTranslations.userId, userId), eq(lessonTranslations.lessonId, lessons.id)),
    )
    .where(ownedId(lessons, userId, id));
  const { lesson, topic } = rows[0]!;
  const proposed = { ...lesson, translations: rows.flatMap((r) => r.translation ?? []) };

  // Follow incoming TopicEdges only through members of the same Track. UNION
  // visits shared ancestors once. An unattached Topic has a single null context.
  const { rows: context } = await tx.execute<{
    trackId: string | null;
    primaryLanguage: string;
    availableLanguages: string[];
    revision: number;
    blocks: LessonBlocks | null;
    terms: LessonTerms | null;
  }>(sql`with recursive needed(track_id, topic_id) as (
      select m.track_id, t.id from topics t
      left join track_topics m on m.user_id=t.user_id and m.topic_id=t.id
      where t.user_id=${userId} and t.id=${topic.id}
      union
      select n.track_id, e.from_topic_id from needed n
      join topic_edges e on e.user_id=${userId} and e.to_topic_id=n.topic_id
      join track_topics m on m.user_id=e.user_id and m.track_id=n.track_id and m.topic_id=e.from_topic_id
    )
    select n.track_id "trackId", t.language "primaryLanguage",
           t.available_languages "availableLanguages", t.revision, l.blocks, l.terms
    from needed n
    left join tracks t on t.user_id=${userId} and t.id=n.track_id
    left join lessons l on l.user_id=${userId} and l.topic_id=n.topic_id
      and (n.topic_id<>${topic.id} or (l.position,l.id)<(${lesson.position},${lesson.id}))
    order by n.track_id`);

  const available = await availableBoardVersions(tx, lesson.blocks);
  // Parse Markdown and code only after releasing the Lesson lock.
  return () =>
    Array.from(
      Map.groupBy(context, (row) => row.trackId),
      ([trackId, group]) => {
        const { primaryLanguage, availableLanguages, revision } = group[0]!;
        const earlier = group.flatMap(({ blocks, terms }) =>
          blocks ? [{ blocks, terms: terms ?? [] }] : [],
        );
        const languages = { primaryLanguage, availableLanguages, revision };
        const translations = trackId
          ? {
              ...languages,
              translations: [],
              report: translationReport({
                ...languages,
                trackTranslations: [],
                topics: [{ ...topic, translations: [], lessons: [proposed] }],
              }),
            }
          : undefined;
        const issues = checkLessonPreview(
          { slug: topic.slug, topicId: topic.id },
          proposed,
          earlier,
          translations,
          available,
        );
        return { trackId, issues };
      },
    );
}
