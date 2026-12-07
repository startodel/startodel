import { randomUUID } from "node:crypto";
import { forUser, type Database } from "@startodel/db";
import { tracks } from "@startodel/db/schema";

export async function createFlagSource(db: Database, userId: string) {
  const author = forUser(db, userId);
  const [track] = await db
    .insert(tracks)
    .values({
      userId,
      slug: "flags-" + randomUUID(),
      title: "Query plans",
      language: "en",
      availableLanguages: ["en"],
      public: true,
    })
    .returning();
  const topic = await author.upsertTopic({ slug: "plans", title: "Plans" });
  await author.attachTopics(track!.id, [topic.slug]);
  const lesson = (await author.createLesson({
    title: "Cost",
    topicId: topic.id,
    blocks: [
      { id: "cost", type: "theory", title: "Reading the plan", markdown: "Estimated cost." },
    ],
  }))!;
  return {
    track: track!,
    target: { scope: "public" as const, track: track!.slug, lessonId: lesson.id },
  };
}

export async function forkFlagSource(
  learner: ReturnType<typeof forUser>,
  author: ReturnType<typeof forUser>,
  sourceSlug: string,
) {
  const fork = (await learner.forkTrack((await author.getPublicHandle())!, sourceSlug))!;
  const topic = (await learner.getTopicBySlug("plans"))!;
  const [lesson] = await learner.listLessonSummaries(topic.id);
  return { scope: "fork" as const, track: fork.id, lessonId: lesson!.id };
}
