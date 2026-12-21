import { inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { expect, test } from "vite-plus/test";
import { createDatabase } from "@startodel/db";
import * as schema from "@startodel/db/schema";
import { forAuditTestUser } from "./audit-fixture.ts";
import { fixtureIdentity } from "./fixture-identity.ts";

const url = process.env.DATABASE_URL_TEST;

test.skipIf(!url)(
  "Programme actions preserve personal next steps without loading detailed progress",
  async () => {
    const db = createDatabase(url!);
    const queries: string[] = [];
    const observed = drizzle({
      client: db.$client,
      schema,
      logger: { logQuery: (q) => queries.push(q) },
    });
    const handles = ["programme-author", "programme-reader"].map(fixtureIdentity);
    try {
      const [a, b] = await db
        .insert(schema.users)
        .values(handles.map((handle) => ({ handle, login: handle })))
        .returning();
      const author = forAuditTestUser(observed, a!.id);
      const reader = forAuditTestUser(observed, b!.id);
      const track = await author.createTrack("Queues");
      const topic = await author.upsertTopic({ slug: "events", title: "Events" });
      const next = await author.upsertTopic({ slug: "streams", title: "Streams" });
      await author.attachTopics(track.id, [topic.slug, next.slug]);
      const quiz = (await author.createLesson({
        topicId: topic.id,
        title: "Read",
        blocks: [
          {
            type: "quiz",
            id: "q",
            questions: [
              { prompt: "When?", options: [{ text: "Now" }, { text: "Later" }], correctIndex: 1 },
            ],
          },
        ],
      }))!;
      await author.createLesson({
        topicId: next.id,
        title: "Continue",
        blocks: [{ type: "theory", markdown: "Next." }],
      });
      // Public visibility alone does not grant access to personal progress.
      await author.setTrackVisibility(track.id, "public", true);
      expect(await reader.getProgrammeProgress({ slug: track.slug })).toBeUndefined();
      await reader.enrollTrack(a!.handle!, track.slug);
      async function compare(who: typeof reader, kind: string) {
        const full = (await who.getTrackProgress(track.id))!;
        expect(full.nextStep.kind).toBe(kind);
        queries.length = 0;
        const actual = await who.getProgrammeProgress({ slug: track.slug });
        expect(actual).toEqual({
          trackSlug: full.perTrack[0]!.trackSlug,
          nextStep: full.nextStep,
          dueReviews: full.dueReviews.map(({ topicId, title, hasQuiz }) => ({
            topicId,
            title,
            hasQuiz,
          })),
        });
        // Review eligibility may check whether a quiz exists. Do not fetch quiz JSON or attempt history.
        expect(queries.join("\n")).not.toMatch(
          /jsonb_path_query_array|from "quiz_attempts"|from "track_exercise_attempts"|from "track_exercises"/i,
        );
        return actual!;
      }
      await compare(reader, "study");
      await reader.markLessonRead(quiz.id);
      await reader.recordQuizAttempt(quiz.id, "q", [0], "ui");
      const outside = await reader.upsertTopic({ slug: "outside", title: "Not in Queues" });
      await db
        .insert(schema.reviewItems)
        .values({ userId: b!.id, topicId: outside.id, dueAt: new Date(0), box: 0 });
      const reviewed = await compare(reader, "review");
      expect(reviewed.dueReviews).toMatchObject([{ title: "Events", hasQuiz: true }]);
      expect((await compare(author, "study")).dueReviews).toEqual([]);
      await reader.startGrill({ trackId: track.id, title: "Recall" });
      await compare(reader, "grill");
      await reader.leaveTrack(track.id);
      expect(await reader.getProgrammeProgress(track.id)).toBeUndefined();
    } finally {
      try {
        await db.delete(schema.users).where(inArray(schema.users.handle, handles));
      } finally {
        await db.$client.end();
      }
    }
  },
);
