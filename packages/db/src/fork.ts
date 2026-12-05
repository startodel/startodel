import type { Connection } from "./index.ts";
import type { tracks } from "./schema.ts";
import { forUser } from "./for-user.ts";
import { forkLessons, forkTranslations, forkSource, publicReader } from "./public.ts";

// Serializable isolation covers the missing Fork row too. A concurrent creator retries the lookup.
export async function forkTrack(
  db: Connection,
  userId: string,
  login: string,
  slug: string,
): Promise<
  (Omit<typeof tracks.$inferSelect, "publishedTermsVersion"> & { created: boolean }) | undefined
> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await db.transaction(
        async (tx) => {
          const [source] = await forkSource(tx, login, slug, userId).for("share");
          if (!source) return undefined;
          if (source.isFork) throw new RangeError("A Fork cannot be forked.");
          if (source.isOwner) throw new RangeError("You already own this Track.");
          const own = forUser(tx, userId);
          const existing = await own.getFork(source.id);
          if (existing) return { ...existing, created: false };
          const track = await publicReader(tx).track(login, slug);
          const bundle = await forkTranslations(tx, source.id);
          if (!track || !bundle) return undefined;
          const copy = await own.createTrack(
            {
              title: track.title,
              description: track.description,
              language: track.language,
              sources: track.sources,
              slug: track.slug,
              availableLanguages: bundle.track.availableLanguages,
              revision: bundle.track.revision,
            },
            { id: source.id, login, slug },
          );
          await own.copyTrackTranslations(copy.id, bundle.trackRows);
          const topicsBySlug = new Map(bundle.topicRows.map((topic) => [topic.slug, topic]));
          const lessonsById = new Map(bundle.lessonRows.map((lesson) => [lesson.id, lesson]));
          for (const topic of track.topics) {
            const sourceTopic = topicsBySlug.get(topic.slug)!;
            const { id, created } = await own.reuseOrCreateTopic(sourceTopic);
            if (created) {
              await own.copyTopicTranslations(
                id,
                bundle.topicTranslationRows.filter((row) => row.topicId === sourceTopic.id),
              );
            }
            if (topic.lessons.length && !(await own.listLessonSummaries(id)).length) {
              for (const lesson of await forkLessons(tx, login, slug, topic.slug)) {
                const sourceLesson = lessonsById.get(lesson.id);
                try {
                  const createdLesson = await own.createLesson({
                    title: lesson.title,
                    summary: lesson.summary,
                    blocks: lesson.blocks,
                    terms: lesson.terms,
                    position: lesson.position,
                    topicId: id,
                    language: sourceLesson?.language,
                    revision: sourceLesson?.revision,
                  });
                  if (!createdLesson) continue;
                  await own.recordForkLesson(
                    copy.id,
                    createdLesson.id,
                    lesson.id,
                    createdLesson.blocks.map((block) => block.id),
                  );
                  await own.copyLessonTranslations(
                    createdLesson.id,
                    bundle.lessonTranslationRows.filter((row) => row.lessonId === lesson.id),
                  );
                } catch (error) {
                  if (error instanceof RangeError)
                    throw new RangeError(`Fork of lessonId ${lesson.id}: ${error.message}`, {
                      cause: error,
                    });
                  throw error;
                }
              }
            }
            await own.attachTopicToTrack(copy.id, id, topic.position);
          }
          if (track.edges.length) await own.addEdges(track.edges);
          return { ...copy, created: true };
        },
        { isolationLevel: "serializable" },
      );
    } catch (error) {
      const cause = error instanceof Error ? error.cause : undefined;
      if (
        attempt >= 4 ||
        !cause ||
        typeof cause !== "object" ||
        !("code" in cause) ||
        !["40001", "40P01"].includes(String(cause.code))
      )
        throw error;
    }
  }
}
