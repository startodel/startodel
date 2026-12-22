import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { expect, test } from "vite-plus/test";
import { createDatabase } from "@startodel/db";
import * as schema from "@startodel/db/schema";
import { forAuditTestUser } from "./audit-fixture.ts";
import { fixtureIdentity } from "./fixture-identity.ts";

const url = process.env.DATABASE_URL_TEST;

test.skipIf(!url)(
  "a scorecard loads translated Lesson content once, even for an unpublished target",
  async () => {
    const db = createDatabase(url!);
    const queries: string[] = [];
    const observed = drizzle({
      client: db.$client,
      schema,
      logger: { logQuery: (sql) => queries.push(sql) },
    });
    const handle = fixtureIdentity("scorecard-reads");
    try {
      const [user] = await db.insert(schema.users).values({ handle, login: handle }).returning();
      const author = forAuditTestUser(observed, user!.id);
      const track = await author.createTrack({ title: "Учёба", language: "ru" });
      const topic = await author.upsertTopic({ slug: "events", title: "События", language: "ru" });
      await author.attachTopics(track.id, [topic.slug]);
      const lesson = (await author.createLesson({
        topicId: topic.id,
        title: "Очередь",
        blocks: [{ id: "queue", type: "theory", markdown: "Порядок событий." }],
      }))!;
      await author.updateLesson(
        lesson.id,
        { title: "Queue", blocks: [{ id: "queue", type: "theory", markdown: "Event order." }] },
        "en",
      );
      const second = (await author.createLesson({
        topicId: topic.id,
        title: "Таймер",
        blocks: [{ id: "timer", type: "theory", markdown: "Отложенный вызов." }],
      }))!;
      await author.updateLesson(
        second.id,
        { title: "Timer", blocks: [{ id: "timer", type: "theory", markdown: "Delayed call." }] },
        "en",
      );
      const preview = async () => {
        queries.length = 0;
        const score = (await author.getTrackScorecard(track.id, {
          targetLanguages: ["ru", "en"],
        }))!;
        expect(
          queries.filter((q) => q.includes('from "lesson_translations"') && q.includes('"blocks"')),
        ).toHaveLength(1);
        expect(queries.filter((q) => q.includes('from "lesson_rubrics"'))).toHaveLength(1);
        expect(score.editorial.lessonCounts.missing).toBe(2);
        return score;
      };
      const multilingual = (score: Awaited<ReturnType<typeof preview>>) =>
        score.dimensions.find((d) => d.key === "multilingual")!.metrics;
      const fresh = await preview();
      expect(fresh.unpublishedLanguages).toEqual(["en"]);
      expect(multilingual(fresh)).toMatchObject({ missing: 2, stale: 0 });
      await author.updateLesson(lesson.id, { title: "Новая очередь" });
      const stale = await preview();
      expect(multilingual(stale)).toMatchObject({ missing: 2, stale: 1 });
      await db
        .update(schema.tracks)
        .set({ availableLanguages: ["ru", "en"] })
        .where(eq(schema.tracks.id, track.id));
      const published = await preview();
      expect(published.unpublishedLanguages).toEqual([]);
      expect(multilingual(published)).toEqual(multilingual(stale));

      // More external ancestors and Lessons must not add per-item reads.
      async function prerequisite(slug: string, to: string) {
        const parent = await author.upsertTopic({ slug, title: slug });
        await author.addEdge(slug, to);
        await author.createLesson({ topicId: parent.id, title: slug, blocks: lesson.blocks });
      }
      await prerequisite("timing", topic.slug);
      await preview();
      const withOne = queries.length;
      await prerequisite("tasks", "timing");
      await prerequisite("clocks", "timing");
      await preview();
      expect(queries).toHaveLength(withOne);
      expect(queries.filter((q) => q.includes("with recursive members"))).toHaveLength(1);
    } finally {
      try {
        await db.delete(schema.users).where(eq(schema.users.handle, handle));
      } finally {
        await db.$client.end();
      }
    }
  },
);
