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
      visibility: "public",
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

export async function startFlagTrack(
  learner: ReturnType<typeof forUser>,
  author: ReturnType<typeof forUser>,
  source: Awaited<ReturnType<typeof createFlagSource>>,
) {
  await learner.enrollTrack((await author.getPublicHandle())!, source.track.slug);
  return { scope: "workspace" as const, track: source.track.id, lessonId: source.target.lessonId };
}
