import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { inArray } from "drizzle-orm";
import { createDatabase, forUser } from "@startodel/db";
import { createFlagSource } from "./flag-fixtures.ts";
import { profiles, type tracks, users } from "@startodel/db/schema";

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)("Lesson flags", () => {
  let db: ReturnType<typeof createDatabase>;
  let owners: string[];
  let author: ReturnType<typeof forUser>, learner: typeof author, outsider: typeof author;
  let track: typeof tracks.$inferSelect;
  let target: { scope: "public"; track: string; lessonId: string };
  beforeEach(async () => {
    db = createDatabase(url!);
    const members = await db
      .insert(users)
      .values(["author", "reader", "other"].map((login) => ({ login, handle: randomUUID() })))
      .returning();
    await db.insert(profiles).values(members.map((m) => ({ userId: m.id })));
    owners = members.map((m) => m.id);
    [author, learner, outsider] = members.map((m) => forUser(db, m.id)) as [
      typeof author,
      typeof author,
      typeof author,
    ];
    ({ track, target } = await createFlagSource(db, members[0]!.id));
  });
  afterEach(async () => {
    try {
      await db.delete(users).where(inArray(users.id, owners));
    } finally {
      await db.$client.end();
    }
  });

  test("separate Lesson and Block flags, concurrent deduplication and private withdrawal", async () => {
    const [first, second] = await Promise.all([
      learner.submitFlag(target, { kind: "unclear" }),
      learner.submitFlag(target, { kind: "unclear" }),
    ]);
    expect(first?.id).toBe(second?.id);
    expect(
      await learner.submitFlag(target, { kind: "unclear", comment: "  Relative to what?  " }),
    ).toEqual({ ...first, comment: "Relative to what?" });
    const block = await learner.submitFlag(target, { kind: "unclear", blockId: "cost" });
    expect(block?.id).not.toBe(first?.id);
    expect(await learner.ownLessonFlags(target)).toHaveLength(2);
    expect(await author.ownLessonFlags(target)).toEqual([]);
    expect(await author.withdrawFlag(block!.id)).toBeUndefined();
    expect(await learner.withdrawFlag(block!.id)).toEqual({ id: block!.id });
    expect(await learner.submitFlag(target, { kind: "error", blockId: "missing" })).toBeUndefined();
  });

  test("audit counts only open clarity Flags on the selected Owner's Track", async () => {
    const shared = await author.createTrack({ title: "Another path", language: "en" });
    await author.attachTopics(shared.id, ["plans"]);
    await author.setTrackVisibility(shared.id, "public", true);
    const foreign = await createFlagSource(db, owners[2]!);
    await learner.submitFlag(foreign.target, { kind: "too-hard" });
    await learner.submitFlag({ ...target, track: shared.slug }, { kind: "too-hard" });
    const first = (await learner.submitFlag(target, { kind: "unclear" }))!;
    await learner.submitFlag(target, { kind: "unclear", blockId: "cost" });
    await learner.submitFlag(target, { kind: "too-hard" });
    await learner.submitFlag(target, { kind: "outdated" });
    const counts = async () => (await author.getTrackAudit(track.id))!.lessons[0]!.learnerFlags;
    expect(await counts()).toEqual({ unclear: 2, tooHard: 1 });
    await author.setFlagStatus(first.id, "resolved");
    expect(await counts()).toEqual({ unclear: 1, tooHard: 1 });
    expect(await author.getTrackAudit(foreign.track.id)).toBeUndefined();
    expect(await outsider.getTrackAudit(track.id)).toBeUndefined();
  });

  test("learners can flag an unpublished Track they study and only its author can resolve feedback", async () => {
    await learner.enrollTrack((await author.getPublicHandle())!, track.slug);
    await author.setTrackVisibility(track.id, "private");
    const place = { scope: "workspace" as const, track: track.id, lessonId: target.lessonId };
    expect(await outsider.submitFlag(place, { kind: "error" })).toBeUndefined();
    const flag = (await learner.submitFlag(place, { kind: "error", blockId: "cost" }))!;
    expect(await learner.listFlags()).toEqual([]);
    expect(await author.listFlags()).toMatchObject([
      { id: flag.id, trackId: track.id, lessonId: target.lessonId },
    ]);
    expect(await learner.setFlagStatus(flag.id, "resolved")).toBeUndefined();
    expect(await author.setFlagStatus(flag.id, "resolved")).toEqual({
      id: flag.id,
      status: "resolved",
    });
    const newer = await learner.submitFlag(place, { kind: "error", blockId: "cost" });
    await expect(author.setFlagStatus(flag.id, "open")).rejects.toThrow();
    await learner.leaveTrack(track.id);
    expect(await learner.ownLessonFlags(place)).toMatchObject([{ id: newer!.id }]);
    expect(await outsider.ownLessonFlags(place)).toBeUndefined();
    expect(await learner.withdrawFlag(newer!.id)).toEqual({ id: newer!.id });
  });
  test("each learner can submit 20 times per hour including updates and withdrawals", async () => {
    await expect(
      learner.submitFlag(target, { kind: "error", comment: "x".repeat(501) }),
    ).rejects.toThrow();
    for (let i = 0; i < 20; i++) {
      const flag = await learner.submitFlag(target, { kind: "unclear", comment: "x".repeat(500) });
      if (i % 2 === 0) await learner.withdrawFlag(flag!.id);
    }
    await expect(learner.submitFlag(target, { kind: "outdated" })).rejects.toThrow(
      "20 flags per hour",
    );
    expect(await outsider.submitFlag(target, { kind: "outdated" })).toBeDefined();
  });
});
