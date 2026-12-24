import { canonicalHash } from "@startodel/core";
import { reviewBatch } from "../src/lesson-review-view.ts";
import { repairIdentity } from "../src/probe-evidence.ts";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { createDatabase, forUser } from "@startodel/db";
import * as schema from "@startodel/db/schema";
import { fixtureIdentity } from "./fixture-identity.ts";

const text = (markdown: string) => [{ type: "theory" as const, id: "same", markdown }];
describe.skipIf(!process.env.DATABASE_URL_TEST)("Lesson review snapshot", () => {
  let db: ReturnType<typeof createDatabase>;
  let userId: string;
  let author: ReturnType<typeof forUser>;
  beforeEach(async () => {
    db = createDatabase(process.env.DATABASE_URL_TEST!);
    const handle = fixtureIdentity("review-view");
    const [user] = await db.insert(schema.users).values({ handle, login: handle }).returning();
    userId = user!.id;
    author = forUser(db, userId);
  });
  afterEach(async () => {
    try {
      await db.delete(schema.users).where(eq(schema.users.id, userId));
    } finally {
      await db.$client.end();
    }
  });

  async function fixture() {
    const track = await author.createTrack({
      title: "Runtime",
      language: "en",
      audience: "New readers",
    });
    const topic = await author.upsertTopic({ slug: "queue", title: "Queue", language: "en" });
    await author.attachTopics(track.id, [topic.slug]);
    const add = async (title: string, topicId = topic.id) =>
      (await author.createLesson({ topicId, title, blocks: text(title) }))!;
    const current = await add("Current");
    const args = {
      trackId: track.id,
      lessonId: current.id,
      blockId: "same",
      side: "after" as const,
    };
    const read = async () => (await author.getLessonReviewView(args))!;
    return { track, topic, add, args, read };
  }

  test("a v1 repair compares the cited preview and transition before accepting v2 retests", async () => {
    const { args, topic } = await fixture();
    const { trackId, lessonId } = args;
    const program = {
      type: "code",
      language: "js",
      runtime: "node-26",
      runnable: true,
      mode: "edit-code",
    };
    const content = (
      explanation: string,
      worker = "run(job)",
      source = "flowchart LR\nA[Next   job] --> B[Next   job]",
    ) => [
      { ...program, id: "single", code: "send(job)", explanation },
      {
        ...program,
        id: "group",
        entry: "main.js",
        files: [
          { path: "worker.js", code: worker, notes: [{ line: 1, text: "Work here." }] },
          { path: "main.js", code: "start()" },
        ],
      },
      { type: "diagram", id: "same", title: "Queue", caption: "In order.", source },
    ];
    await author.updateLesson(lessonId, { blocks: content("Send.") });
    const read = async (language = "en") => {
      const batch = await reviewBatch(db, userId, trackId);
      return (await batch!({ ...args, language }))!;
    };
    // v1 stored just these field maps in the target hash. In particular,
    // repeated labels and spaces had no v2 disambiguation or normalization.
    const single = (explanation: string) => ({
      type: "code",
      fields: { language: "js", code: "send(job)", explanation },
    });
    const group = { type: "code", fields: { language: "js", entry: "main.js", code: "start()" } };
    const diagram = {
      type: "diagram",
      fields: { title: "Queue", caption: "In order.", source: "Next   job → Next   job" },
    };
    const legacy = (block: object) => canonicalHash({ at: "block", block, neighbor: null });
    const target = (blockId: string) => ({ lessonId, blockId, at: "block" as const });
    const join = { lessonId, blockId: "group", at: "before" as const };
    const before = canonicalHash({ at: "before", block: group, neighbor: single("Send.") });
    const check = async () => {
      const reading = await read();
      expect(reading.view.admin.partial).toBe(false);
      expect(() => repairIdentity(reading, target("single"), legacy(single("Send.")))).toThrow(
        /visibly/,
      );
      expect(() => repairIdentity(reading, target("group"), legacy(group))).toThrow(/visibly/);
      expect(() => repairIdentity(reading, target("same"), legacy(diagram))).toThrow(/visibly/);
      expect(() => repairIdentity(reading, join, before)).toThrow(/visibly/);
    };
    await check();
    await author.updateLesson(lessonId, {
      title: "Unrelated revision",
      blocks: content("Send.", "run(newJob)"),
    });
    await check();
    await author.updateLesson(lessonId, { blocks: content("Transfer ownership.") });
    const changed = await read();
    expect(repairIdentity(changed, join, before).targetHash).not.toBe(before);
    await author.updateTrack(trackId, {
      availableLanguages: ["en", "ru"],
      translation: {
        language: "ru",
        title: "Очередь",
        description: "Задачи",
        audience: "Начинающие",
      },
    });
    await author.updateTopic(topic.id, { language: "ru", title: "Очередь" });
    const translate = (explanation: string) =>
      author.updateLesson(lessonId, { title: "Задание", blocks: content(explanation) }, "ru");
    const prior = legacy(single("Отправьте."));
    await translate("Отправьте.");
    const ru = await read("ru");
    expect(ru.view.admin.partial).toBe(false);
    expect(() => repairIdentity(ru, target("single"), prior)).toThrow(/visibly/);
    await translate("Передайте владение.");
    const edited = repairIdentity(await read("ru"), target("single"), prior);
    expect(edited.revision).toBe(ru.view.admin.lessons[0]!.revision);
    await author.updateLesson(lessonId, {
      blocks: content("Send.", "run(job)", "flowchart LR\nA[Next] --> B{Ready?}"),
    });
    const different = await read();
    expect(() => repairIdentity(different, target("same"), legacy(diagram))).toThrow(
      /cannot compare/i,
    );
  });

  test("binds only the ordered prerequisite closure, including missing instruction and external routes", async () => {
    const { track, topic, add, args, read } = await fixture();
    const [root, mid, other, external] = await Promise.all(
      ["root", "mid", "other", "external"].map((slug) =>
        author.upsertTopic({ slug, title: slug, language: "en" }),
      ),
    );
    await author.attachTopics(track.id, [root!.slug, mid!.slug, other!.slug]);
    const first = await add("First", root!.id);
    const second = await add("Second", root!.id);
    const independent = await add("Unrelated", other!.id);
    const later = await add("Later");
    await author.addEdge(mid!.id, topic.id);
    expect((await read()).admin.issues).toEqual(["empty_prerequisite"]);
    await add("Middle", mid!.id);
    const direct = await read();
    await author.addEdge(root!.id, mid!.id);
    const chain = await read();
    expect(chain.admin.partial).toBe(false);
    expect(chain.admin.snapshot).not.toBe(direct.admin.snapshot);
    expect(chain.learner.lessons.map((l) => l.title)).toEqual([
      "First",
      "Second",
      "Middle",
      "Current",
    ]);
    await author.updateLesson(independent.id, { title: "Independent edit" });
    await author.updateLesson(later.id, { title: "Later edit" });
    expect(await read()).toEqual(chain);
    await author.updateLesson(first.id, { blocks: text("Edited") });
    const edit = await read();
    expect(edit.admin.snapshot).not.toBe(chain.admin.snapshot);
    expect(edit.learner.lessons[0]!.blocks[0]!.ref).toBe(chain.learner.lessons[0]!.blocks[0]!.ref);
    await author.moveLesson(first.id, second.id);
    const moved = await read();
    expect(moved.admin.snapshot).not.toBe(edit.admin.snapshot);
    expect(moved.learner.lessons.map((l) => l.title)).toEqual([
      "Second",
      "First",
      "Middle",
      "Current",
    ]);
    await author.updateTrack(track.id, { audience: "Advanced readers" });
    const audience = await read();
    expect(audience.admin.snapshot).not.toBe(moved.admin.snapshot);
    await author.addEdge(root!.id, topic.id);
    const shortcut = await read();
    expect(shortcut.learner).toEqual(audience.learner);
    expect(shortcut.admin.snapshot).not.toBe(audience.admin.snapshot);
    await author.addEdge(external!.id, mid!.id);
    const privateLesson = await add("ExternalSecret", external!.id);
    await author.addEdge(other!.id, external!.id);
    const outside = await read();
    // An Enrollment cannot follow an external edge back into a sibling Topic.
    expect(outside.learner).toEqual(shortcut.learner);
    expect(outside.admin.issues).toEqual(["external_prerequisite"]);
    expect(JSON.stringify(outside)).not.toContain("ExternalSecret");
    await author.updateLesson(privateLesson.id, { title: "Changed outside" });
    expect((await read()).admin.snapshot).not.toBe(outside.admin.snapshot);
    const shared = await author.createTrack({ title: "Shared", audience: "Advanced readers" });
    await author.attachTopics(shared.id, [topic.slug]);
    const alternate = await author.getLessonReviewView({ ...args, trackId: shared.id });
    expect(alternate!.admin.snapshot).not.toBe(outside.admin.snapshot);
    expect(alternate!.learner.lessons).toHaveLength(1);
  });

  test("a concurrent original and Translation commit cannot tear the reading snapshot", async () => {
    const { track, topic, args } = await fixture();
    await author.updateTrack(track.id, {
      availableLanguages: ["en", "ru"],
      translation: {
        language: "ru",
        title: "Трек",
        description: "Текст",
        audience: "Начинающие",
      },
    });
    await author.updateTopic(topic.id, { language: "ru", title: "Тема" });
    await author.updateLesson(args.lessonId, { title: "Начало", blocks: text("Начало") }, "ru");
    const request = { ...args, language: "ru" };
    const before = await author.getLessonReviewView(request);
    const overlay = (await author.getPresentedLesson(args.lessonId, "ru"))!;
    if (!("translationHash" in overlay) || typeof overlay.translationHash !== "string")
      throw new Error("Missing Owner Translation");
    const expectedHash = overlay.translationHash;

    // Pause just the reader connection at the body query. Both transactions
    // use real PostgreSQL and the normal paired edit commits on a second connection.
    const client = await db.$client.connect();
    let edited = false;
    try {
      const connection = new Proxy(client, {
        get(target, key) {
          if (key !== "query") return Reflect.get(target, key);
          return async (query: { text: string }, params: unknown[]) => {
            if (query.text.includes("jsonb_object_agg")) {
              await author.updateLesson(
                args.lessonId,
                { title: "Edited", blocks: text("Edited") },
                undefined,
                {
                  expectedRevision: 1,
                  translation: {
                    expectedHash,
                    language: "ru",
                    title: "Правка",
                    blocks: text("Правка"),
                  },
                },
              );
              edited = true;
            }
            return target.query(query, params);
          };
        },
      });
      const reader = forUser(drizzle({ client: connection, schema }), userId);
      expect(await reader.getLessonReviewView(request)).toEqual(before);
      expect(edited).toBe(true);
    } finally {
      client.release();
    }
    const after = (await author.getLessonReviewView(request))!;
    expect(after.admin.snapshot).not.toBe(before!.admin.snapshot);
    expect(after.admin.lessons[0]).toMatchObject({ revision: 2, translationSourceRevision: 2 });
    expect(after.learner.lessons[0]!.blocks[0]!.fields.markdown).toBe("Правка");
  });

  test("unsupported drawings and the byte limit cannot yield a silently truncated read", async () => {
    const { add, args, read } = await fixture();
    const diagram = {
      type: "diagram",
      id: "same",
      title: "Steps",
      caption: "Order matters.",
      source: "sequenceDiagram\nNote over A: Hidden",
    };
    await author.updateLesson(args.lessonId, { blocks: [diagram] });
    const incomplete = await read();
    expect(incomplete.admin).toMatchObject({ partial: true, issues: ["unsupported_diagram"] });
    expect(JSON.stringify(incomplete)).not.toContain("Hidden");
    const large = await add("Large");
    const blocks = Array.from({ length: 3 }, (_, i) => ({
      ...text("a".repeat(40000))[0],
      id: "part" + i,
    }));
    await author.updateLesson(large.id, { blocks });
    const next = await add("Next");
    const limited = await author.getLessonReviewView({ ...args, lessonId: next.id });
    expect(limited!.admin).toMatchObject({
      partial: true,
      omittedEarlierLessons: 2,
      issues: ["history_limit"],
    });
    expect(limited!.learner.lessons).toHaveLength(1);
    const history = (await author.getLessonReviewView({
      ...args,
      lessonId: next.id,
      cursor: limited!.admin.nextCursor!,
    }))!;
    expect(history.admin).toMatchObject({
      partial: true,
      historyOnly: true,
      oversizedLessonIds: [large.id],
      omittedEarlierLessons: 1,
      scan: limited!.admin.scan,
      issues: expect.arrayContaining(["oversized_lesson", "unsupported_diagram"]),
    });
    expect(history.admin.nextCursor).toBeUndefined();
    expect(history.learner).toEqual(incomplete.learner);
    await expect(
      author.getLessonReviewView({
        ...args,
        lessonId: next.id,
        earlierLessonIds: [large.id],
      }),
    ).rejects.toThrow("96 KiB");
    await expect(
      author.getLessonReviewView({ ...args, lessonId: large.id, blockId: "part2" }),
    ).rejects.toThrow("96 KiB");
    const prefix = await author.getLessonReviewView({
      ...args,
      lessonId: large.id,
      blockId: "part0",
    });
    expect(prefix!.learner.lessons.at(-1)!.blocks).toHaveLength(1);
  });

  test("bounds query count, body window and response even on a long route", async () => {
    const { topic, args } = await fixture();
    const rows = await db
      .insert(schema.lessons)
      .values(
        Array.from({ length: 66 }, (_, i) => ({
          userId,
          topicId: topic.id,
          position: i + 1,
          title: "Stage " + i,
          language: "en",
          blocks: text("a".repeat(3000)),
        })),
      )
      .returning({ id: schema.lessons.id });
    const queries: string[] = [];
    const reader = forUser(
      drizzle({ client: db.$client, schema, logger: { logQuery: (q) => queries.push(q) } }),
      userId,
    );
    async function read(index: number) {
      queries.length = 0;
      const view = (await reader.getLessonReviewView({ ...args, lessonId: rows[index]!.id }))!;
      expect(queries[0]).toMatch(/begin isolation level repeatable read read only/i);
      expect(queries.at(-1)).toBe("commit");
      expect(queries.length).toBeLessThanOrEqual(12);
      expect(queries.filter((q) => q.includes("jsonb_object_agg"))).toHaveLength(1);
      expect(queries.join(" ")).not.toMatch(
        /\b(insert|update|delete|runner_verifications|lesson_progress|audit_runs)\b/i,
      );
      expect(view.learner.lessons).toHaveLength(7);
      expect(Buffer.byteLength(JSON.stringify(view))).toBeLessThan(30000);
      return view;
    }
    const last = await read(65);
    expect(last.admin).toMatchObject({
      partial: true,
      issues: ["history_limit"],
      omittedEarlierLessons: 60,
    });
    const n = queries.length;
    const ids = last.admin.lessons.map((row) => row.lessonId);
    let cursor = last.admin.nextCursor;
    while (cursor) {
      queries.length = 0;
      const older = (await reader.getLessonReviewView({
        ...args,
        lessonId: rows[65]!.id,
        cursor,
      }))!;
      expect(queries.length).toBe(n);
      expect(older.admin.historyOnly && older.admin.partial).toBe(true);
      expect(older.admin.scan).toBe(last.admin.scan);
      expect(older.admin.lessons).toHaveLength(6);
      ids.unshift(...older.admin.lessons.map((row) => row.lessonId));
      cursor = older.admin.nextCursor;
    }
    expect(ids).toEqual([args.lessonId, ...rows.map((row) => row.id)]);
    expect((await read(9)).admin.omittedEarlierLessons).toBe(4);
    expect(queries.length).toBe(n);
    await author.updateLesson(rows[1]!.id, { title: "Earlier revision" });
    const revised = await read(65);
    expect(revised.learner).toEqual(last.learner);
    expect(revised.admin.snapshot).not.toBe(last.admin.snapshot);
  });

  test("visible Translation structure invalidates equal plain text without hashing private link targets", async () => {
    const { track, topic, args, read } = await fixture();
    await author.updateTrack(track.id, {
      availableLanguages: ["en", "ru"],
      translation: { language: "ru", title: "Трек", description: "Текст", audience: "Начинающие" },
    });
    await author.updateTopic(topic.id, { language: "ru", title: "Тема" });
    const original = await read();
    async function translate(markdown: string) {
      await author.updateLesson(args.lessonId, { title: "Команды", blocks: text(markdown) }, "ru");
      return (await author.getLessonReviewView({ ...args, language: "ru" }))!;
    }
    const plain = await translate("Затем [пуск](https://example.org/Hidden)");
    const heading = await translate("# Затем [пуск](https://example.org/Hidden)");
    const otherLink = await translate("# Затем [пуск](https://example.org/Changed)");
    expect(plain.learner).toEqual(heading.learner);
    expect(plain.admin.snapshot).not.toBe(heading.admin.snapshot);
    expect(otherLink).toEqual(heading);
    expect(await read()).toEqual(original);
  });
});
