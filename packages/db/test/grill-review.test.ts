import { randomInt, randomUUID } from "node:crypto";
import { REVIEW_INTERVAL_DAYS, type Verdict } from "@startodel/core";
import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { createDatabase, forUser, signInWithGitHub } from "@startodel/db";
import { reviewItems, users } from "@startodel/db/schema";

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)("Grill verdicts and ReviewItems", () => {
  let db: ReturnType<typeof createDatabase>;
  let ownerId: string;

  beforeEach(async () => {
    db = createDatabase(url!);
    const user = await signInWithGitHub(db, {
      githubId: BigInt(-randomInt(1, 2 ** 46)) * 2n,
      login: "grill-" + randomUUID(),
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

  function reviewFor(topicId: string) {
    return db
      .select()
      .from(reviewItems)
      .where(and(eq(reviewItems.userId, ownerId), eq(reviewItems.topicId, topicId)))
      .then((rows) => rows[0]);
  }

  async function answeredQuestion() {
    const own = forUser(db, ownerId);
    const topic = await own.upsertTopic({ slug: "locks", title: "Locks" });
    const session = (await own.startGrill({ title: "Locks" }))!;
    const question = (await own.addGrillQuestion(session.id, {
      topicId: topic.id,
      prompt: "Why lock a row?",
    }))!;
    await own.answerGrillQuestion(question.id, "To serialize writers", "ui");
    return { own, topic, session, question };
  }

  test("a first strong Grill verdict creates no ReviewItem", async () => {
    const { own, topic, question } = await answeredQuestion();
    expect(await own.judgeGrillQuestion(question.id, "strong", "Names the wait")).toMatchObject({
      verdict: "strong",
    });
    expect(await reviewFor(topic.id)).toBeUndefined();
  });

  test.each(["weak", "partial"] as const)(
    "re-judging a %s Grill answer strong advances the existing ReviewItem",
    async (verdict: Verdict) => {
      const { own, topic, question } = await answeredQuestion();
      const judged = await own.judgeGrillQuestion(question.id, verdict, "Missing the lock");
      const created = (await reviewFor(topic.id))!;
      expect(created).toMatchObject({ box: 0, lastResult: verdict, reason: "Missing the lock" });
      expect(created.lastReviewedAt).toEqual(judged?.judgedAt);
      await own.judgeGrillQuestion(question.id, "strong", "Names the wait");
      const item = (await reviewFor(topic.id))!;
      expect(item).toMatchObject({ box: 1, lastResult: "strong", reason: "Names the wait" });
      expect(item.dueAt.getTime() - item.lastReviewedAt!.getTime()).toBe(
        REVIEW_INTERVAL_DAYS[1] * 86_400_000,
      );
    },
  );

  test("a strong re-judgment does not create a ReviewItem that was removed", async () => {
    const { own, topic, question } = await answeredQuestion();
    await own.judgeGrillQuestion(question.id, "weak");
    await db
      .delete(reviewItems)
      .where(and(eq(reviewItems.userId, ownerId), eq(reviewItems.topicId, topic.id)));
    await own.judgeGrillQuestion(question.id, "strong", "Names the wait");
    expect(await reviewFor(topic.id)).toBeUndefined();
  });

  test("a strong re-judgment leaves a ReviewItem a later Grill judgment already moved", async () => {
    const { own, topic, session, question } = await answeredQuestion();
    const first = await own.judgeGrillQuestion(question.id, "weak", "Missing the lock");
    const next = (await own.addGrillQuestion(session.id, {
      topicId: topic.id,
      prompt: "What does the lock cover?",
    }))!;
    await own.answerGrillQuestion(next.id, "The row", "mcp");
    const second = await own.judgeGrillQuestion(next.id, "partial", "Covers the row only");
    const moved = (await reviewFor(topic.id))!;
    expect(moved).toMatchObject({
      box: 0,
      lastResult: "partial",
      reason: "Covers the row only",
    });
    expect(moved.lastReviewedAt).toEqual(second?.judgedAt);
    // A later write can share a millisecond with judgedAt. Place the stamp
    // after the earlier judgment so this asserts the guard, not the clock.
    const afterEarlier = new Date(first!.judgedAt!.getTime() + 60_000);
    await db
      .update(reviewItems)
      .set({ lastReviewedAt: afterEarlier, updatedAt: afterEarlier })
      .where(eq(reviewItems.id, moved.id));
    await own.judgeGrillQuestion(question.id, "strong", "Names the wait");
    expect(await reviewFor(topic.id)).toMatchObject({
      box: 0,
      lastResult: "partial",
      reason: "Covers the row only",
      dueAt: moved.dueAt,
      lastReviewedAt: afterEarlier,
    });
  });
});
