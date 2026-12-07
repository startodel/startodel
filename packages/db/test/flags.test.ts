import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { inArray } from "drizzle-orm";
import { FlagAlreadyOpen } from "@startodel/core";
import { createDatabase, forUser } from "@startodel/db";
import { createFlagSource, forkFlagSource } from "./flag-fixtures.ts";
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

  test("feedback follows the selected Fork when a later Fork reuses its Lesson", async () => {
    const otherSource = await createFlagSource(db, owners[2]!);
    const copied = await forkFlagSource(learner, author, track.slug);
    const reused = await forkFlagSource(learner, outsider, otherSource.track.slug);
    expect(reused.lessonId).toBe(copied.lessonId);
    const input = { kind: "unclear" as const, blockId: "cost" };
    const first = (await learner.submitFlag(copied, { ...input, comment: "First Fork" }))!;
    expect(await learner.ownLessonFlags(reused)).toEqual([]);
    const second = (await learner.submitFlag(reused, { ...input, comment: "Later Fork" }))!;
    expect(second.id).not.toBe(first.id);

    const editedFirst = { ...first, comment: "Updated first Fork" };
    const editedSecond = { ...second, comment: "Updated later Fork" };
    expect(await learner.submitFlag(copied, { ...input, comment: editedFirst.comment })).toEqual(
      editedFirst,
    );
    expect(await learner.submitFlag(reused, { ...input, comment: editedSecond.comment })).toEqual(
      editedSecond,
    );
    expect(await learner.ownLessonFlags(copied)).toEqual([editedFirst]);
    expect(await learner.ownLessonFlags(reused)).toEqual([editedSecond]);
    expect(await learner.listFlags("open", copied.track)).toMatchObject([editedFirst]);
    expect(await learner.listFlags("open", reused.track)).toMatchObject([editedSecond]);
    const direct = (await learner.submitFlag(otherSource.target, {
      ...input,
      comment: "Public Track",
    }))!;
    expect(await author.listFlags()).toMatchObject([
      { ...editedFirst, trackId: track.id, lessonId: target.lessonId },
    ]);
    expect(await outsider.listFlags()).toMatchObject([
      { ...direct, trackId: otherSource.track.id, lessonId: otherSource.target.lessonId },
    ]);
    expect(await learner.openFlagCount()).toBe(2);
    expect(await author.openFlagCount()).toBe(1);
    expect(await outsider.openFlagCount()).toBe(1);

    await author.setFlagStatus(first.id, "resolved");
    expect(await author.setFlagStatus(first.id, "open")).toEqual({ id: first.id, status: "open" });
    await author.setFlagStatus(first.id, "resolved");
    const replacement = await learner.submitFlag(copied, input);
    expect(replacement!.id).not.toBe(first.id);
    await expect(author.setFlagStatus(first.id, "open")).rejects.toBeInstanceOf(FlagAlreadyOpen);
  });

  test("only the two routed authors can read and resolve feedback on copied content", async () => {
    const copy = (await learner.forkTrack((await author.getPublicHandle())!, track.slug))!;
    const forkTopic = (await learner.getTopicBySlug("plans"))!;
    const lesson = (await learner.listLessonSummaries(forkTopic.id))[0]!;
    const fork = { scope: "fork" as const, track: copy.id, lessonId: lesson.id };
    expect(await outsider.submitFlag(fork, { kind: "error" })).toBeUndefined();
    const copied = (await learner.submitFlag(fork, { kind: "error", blockId: "cost" }))!;
    await learner.submitFlag(fork, { kind: "too-hard" });
    await learner.updateLesson(lesson.id, {
      blocks: [
        { id: "cost", type: "theory", markdown: "Private edit." },
        { id: "added", type: "theory", markdown: "Private addition." },
      ],
    });
    await learner.submitFlag(fork, { kind: "outdated", blockId: "added" });
    const written = (await learner.createLesson({
      topicId: forkTopic.id,
      title: "Local",
      blocks: [],
    }))!;
    await learner.submitFlag({ ...fork, lessonId: written.id }, { kind: "unclear" });
    expect(await learner.listFlags()).toHaveLength(4);
    expect(await author.listFlags()).toHaveLength(2);
    expect(await author.listFlags()).toContainEqual(
      expect.objectContaining({
        id: copied.id,
        trackId: track.id,
        lessonId: target.lessonId,
        blockId: "cost",
        excerpt: "Estimated cost.",
        login: await learner.getPublicHandle(),
        fromFork: true,
      }),
    );
    expect(await outsider.listFlags()).toEqual([]);
    expect(await outsider.setFlagStatus(copied.id, "resolved")).toBeUndefined();
    await author.setFlagStatus(copied.id, "resolved");
    expect(await learner.listFlags("resolved")).toEqual([
      expect.objectContaining({
        id: copied.id,
        resolvedBy: owners[0],
        resolvedAt: expect.any(Date),
      }),
    ]);
    await learner.setFlagStatus(copied.id, "open");
    await learner.setFlagStatus(copied.id, "resolved");
    const fresh = await learner.submitFlag(fork, { kind: "error", blockId: "cost" });
    expect(fresh?.id).not.toEqual(copied.id);
    await expect(author.setFlagStatus(copied.id, "open")).rejects.toThrow("already open");
    await author.deleteTrack(track.id);
    expect(await author.listFlags()).toEqual([]);
    expect(await learner.listFlags()).toHaveLength(4);
    expect(await learner.submitFlag(fork, { kind: "outdated" })).toBeDefined();
  });

  test("a reused Topic with the same Lesson title and Block ID keeps feedback in the Fork", async () => {
    const localTopic = await learner.upsertTopic({ slug: "plans", title: "My plans" });
    const localLesson = (await learner.createLesson({
      topicId: localTopic.id,
      title: "Cost",
      blocks: [{ type: "theory", id: "cost", markdown: "Private planning notes." }],
    }))!;
    const fork = (await learner.forkTrack((await author.getPublicHandle())!, track.slug))!;
    const place = { scope: "fork" as const, track: fork.id, lessonId: localLesson.id };
    await learner.submitFlag(place, { kind: "error", blockId: "cost" });
    await learner.submitFlag(place, { kind: "unclear" });
    expect(await author.listFlags()).toEqual([]);
    expect(await learner.openFlagCount()).toBe(2);
  });

  test("a private source cannot receive a Flag even when the copy mapping exists", async () => {
    const privateTrack = await author.createTrack("Private source");
    await author.attachTopics(privateTrack.id, ["plans"]);
    const copy = await learner.createTrack("Existing Fork", {
      id: privateTrack.id,
      slug: privateTrack.slug,
      login: (await author.getPublicHandle())!,
    });
    const topic = await learner.upsertTopic({ slug: "plans", title: "Plans" });
    await learner.attachTopics(copy.id, [topic.slug]);
    const lesson = (await learner.createLesson({
      topicId: topic.id,
      title: "Cost",
      blocks: [{ id: "cost", type: "theory", markdown: "Estimated cost." }],
    }))!;
    await learner.recordForkLesson(copy.id, lesson.id, target.lessonId, ["cost"]);
    const flag = await learner.submitFlag(
      { scope: "fork", track: copy.id, lessonId: lesson.id },
      { kind: "unclear", blockId: "cost" },
    );
    expect(flag).toBeDefined();
    expect(await author.listFlags()).toEqual([]);
    expect(await author.setFlagStatus(flag!.id, "resolved")).toBeUndefined();
    expect(await learner.listFlags()).toHaveLength(1);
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
