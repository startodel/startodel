import { randomInt, randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { eq } from "drizzle-orm";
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
