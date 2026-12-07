import { randomInt, randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { eq } from "drizzle-orm";
import { isReviewDue } from "@startodel/core";
import { createDatabase, forUser, signInWithGitHub } from "@startodel/db";
import { reviewItems, users } from "@startodel/db/schema";

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)("Reviews due on the learner's calendar day", () => {
  let db: ReturnType<typeof createDatabase>;
  let ownerId: string;

  beforeEach(async () => {
    db = createDatabase(url!);
    const user = await signInWithGitHub(db, {
      githubId: BigInt(-randomInt(1, 2 ** 46)) * 2n,
      login: "due-" + randomUUID(),
      name: null,
      avatarUrl: null,
    });
    ownerId = user.id;
  });

  afterEach(async () => {
    try {
      await db.delete(users).where(eq(users.id, ownerId));
    } finally {
      await db.$client.end();
    }
  });

  async function topicDueAt(dueAt: Date, timeZone: string) {
    const own = forUser(db, ownerId, timeZone);
    const topic = await own.upsertTopic({ slug: "event-loop", title: "Event loop" });
    await own.recordReviewResult(topic.id, "partial", "from memory");
    await db.update(reviewItems).set({ dueAt }).where(eq(reviewItems.userId, ownerId));
    return { own, topic };
  }

  test("a Review scheduled later today in Europe/Berlin is due", async () => {
    const now = new Date("2026-12-04T08:20:00Z");
    const dueAt = new Date("2026-12-04T14:00:00Z");
    const { own, topic } = await topicDueAt(dueAt, "Europe/Berlin");
    expect(await own.listReviews(now)).toMatchObject({
      due: [{ topicId: topic.id, title: "Event loop" }],
      upcoming: [],
    });
    expect(await own.listDueReviews(now, 10)).toMatchObject([{ topicId: topic.id }]);
  });

  test("the due list and seven-day window include microseconds before their midnight cutoffs", async () => {
    const now = new Date("2026-12-04T08:20:00Z");
    const own = forUser(db, ownerId, "UTC");
    async function reviewAt(slug: string, dueAt: string) {
      const topic = await own.upsertTopic({ slug, title: slug });
      await db.$client.query(
        "insert into review_items(user_id, topic_id, box, due_at) values ($1,$2,0,$3)",
        [ownerId, topic.id, dueAt],
      );
      return { topicId: topic.id };
    }
    const today = await reviewAt("today", "2026-12-04T23:59:59.999500Z");
    const tomorrow = await reviewAt("tomorrow", "2026-12-05T00:00:00Z");
    const lastDay = await reviewAt("last-day", "2026-12-10T23:59:59.999500Z");
    await reviewAt("outside", "2026-12-11T00:00:00Z");

    expect(await own.listDueReviews(now, 10)).toMatchObject([today]);
    const { due, upcoming } = await own.listReviews(now);
    expect(due).toMatchObject([today]);
    expect(upcoming).toMatchObject([tomorrow, lastDay]);
    expect(isReviewDue(due[0]!.dueAt, now, "UTC")).toBe(true);
    expect(isReviewDue(upcoming[0]!.dueAt, now, "UTC")).toBe(false);
  });

  test("the active Track's Review later today takes priority over an older Review outside it", async () => {
    const { own, topic } = await topicDueAt(
      new Date("2026-12-05T05:00:00Z"),
      "America/Los_Angeles",
    );
    await own.updateProfile({ onboardedAt: new Date() });
    const other = await own.createTrack("JavaScript");
    const track = await own.createTrack("Node");
    const older = await own.upsertTopic({ slug: "closures", title: "Closures" });
    await own.attachTopics(other.id, [topic.slug, older.slug]);
    await own.attachTopics(track.id, [topic.slug]);
    await own.recordReviewResult(older.id, "weak");
    await db.$client.query("update review_items set due_at=$3 where user_id=$1 and topic_id=$2", [
      ownerId,
      older.id,
      "2026-12-01T12:00:00Z",
    ]);
    const first = (await own.createLesson({ topicId: topic.id, title: "Tasks" }))!;
    const next = (await own.createLesson({ topicId: topic.id, title: "Microtasks" }))!;
    await own.markLessonRead(first.id);
    // Both Tracks share the read Lesson. The newer Track wins the activity tie.
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date("2026-12-04T22:00:00Z"));
      expect(await own.getDashboard()).toMatchObject({
        continueTrack: { slug: track.slug, lessonId: next.id },
        nextStep: { kind: "review", topicId: topic.id },
        secondaryReview: { count: 1, href: "/reviews" },
      });
      expect(await own.getNextStepState()).toMatchObject({
        state: { dueReviews: 2 },
        nextStep: { kind: "review", topicId: topic.id },
        secondaryReview: { count: 1, href: "/reviews" },
      });
    } finally {
      vi.useRealTimers();
    }
  });

  test("a Review just after local midnight stays upcoming the previous evening", async () => {
    const evening = new Date("2026-12-04T07:30:00Z");
    const afterMidnight = new Date("2026-12-04T08:30:00Z");
    const { own, topic } = await topicDueAt(afterMidnight, "America/Los_Angeles");
    expect(await own.listReviews(evening)).toMatchObject({
      due: [],
      upcoming: [{ topicId: topic.id }],
    });
    expect(await own.listDueReviews(evening, 10)).toEqual([]);
    expect(await own.listReviews(afterMidnight)).toMatchObject({
      due: [{ topicId: topic.id }],
      upcoming: [],
    });
  });

  test("UTC midnight would treat that Los Angeles evening Review as already due", async () => {
    const evening = new Date("2026-12-04T07:30:00Z");
    const afterMidnight = new Date("2026-12-04T08:30:00Z");
    const { own, topic } = await topicDueAt(afterMidnight, "UTC");
    expect(await own.listReviews(evening)).toMatchObject({
      due: [{ topicId: topic.id }],
      upcoming: [],
    });
  });
});
