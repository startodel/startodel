import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { createDatabase, forUser } from "@startodel/db";
import type { ProbeChallenge, ProbeProposal, ProbeReceipts } from "@startodel/core";
import * as schema from "@startodel/db/schema";
import { fixtureIdentity } from "./fixture-identity.ts";

type Receipt = ProbeReceipts["receipts"][number];
const blocks = (markdown: string) => [{ type: "theory" as const, id: "first", markdown }];
const objective = "Distinguish a lower bound from an observed start.";
const part: ProbeProposal["parts"][number] = {
  partId: "capacity",
  scope: "core",
  aim: "Reason about an unknown starting time",
  target: { kind: "objective", position: 0, text: objective },
  stem: "Three slots are occupied until 48, 84 and 120 ms. There are exactly three. One file step submitted at 16 has its callback at 72. What delay, if any, is forced? Is its start known?",
  problemFacts: "All times use the same clock. Slot count is total.",
  principle: "The file job shares the pool.",
  acceptance:
    "At least 32 ms if shared. Accept any consistent pair of histories establishing uncertainty.",
};
function challenge(
  { versionId, commitment }: Receipt,
  decision: "valid" | "defect" | "uncertain" = "valid",
): ProbeChallenge {
  return {
    versionId,
    commitment,
    isolation: "reported_fresh",
    parts: [
      {
        partId: part.partId,
        assumptions: "One shared pool if the rule applies.",
        principle: "A slot must be free.",
        alternative: "With another facility, start at 18 and finish at 28 also works.",
        reasoning: "50–60 and 60–70 permit delivery at 72. Both wait at least 32.",
        premiseComparison: "No exact dispatch assumed.",
        decision,
      },
    ],
  };
}

describe.skipIf(!process.env.DATABASE_URL_TEST)("Owner probe versions", () => {
  let db: ReturnType<typeof createDatabase>;
  let userId: string, otherId: string, trackId: string, topicId: string, lessonId: string;
  let author: ReturnType<typeof forUser>;
  const queries: string[] = [];
  beforeEach(async () => {
    db = createDatabase(process.env.DATABASE_URL_TEST!);
    const users = await db
      .insert(schema.users)
      .values(
        ["probe", "other"].map((name) => {
          const handle = fixtureIdentity(name);
          return { login: handle, handle };
        }),
      )
      .returning();
    userId = users[0]!.id;
    otherId = users[1]!.id;
    author = forUser(
      drizzle({ client: db.$client, schema, logger: { logQuery: (q) => queries.push(q) } }),
      userId,
    );
    trackId = (
      await author.createTrack({ title: "Runtime", language: "en", audience: "Basic arithmetic" })
    ).id;
    const topic = await author.upsertTopic({
      slug: "pool",
      title: "Pool",
      language: "en",
      objectives: [objective, "Compare policies.", "Describe delivery."],
    });
    topicId = topic.id;
    await author.attachTopics(trackId, [topic.slug]);
    lessonId = (await author.createLesson({
      topicId,
      title: "Jobs",
      blocks: blocks("File work shares the pool."),
    }))!.id;
  });
  afterEach(async () => {
    try {
      await db.delete(schema.users).where(inArray(schema.users.id, [userId, otherId]));
    } finally {
      await db.$client.end();
    }
  });

  async function proposal(language?: string): Promise<ProbeProposal> {
    const selector = { lessonId, blockId: "first", side: "after" as const, language };
    const view = await author.getLessonReviewView({ trackId, ...selector });
    return {
      ...selector,
      snapshot: view!.admin.snapshot,
      allowedPriors: ["Subtraction"],
      parts: [part],
    };
  }
  async function propose(entries: ProbeProposal[], retryKey: string = randomUUID()) {
    return (await author.recordProbeValidity({
      trackId,
      retryKey,
      batch: { operation: "propose", entries },
    }))!.receipts;
  }
  async function check(entries: ProbeChallenge[], retryKey: string = randomUUID()) {
    return (await author.recordProbeValidity({
      trackId,
      retryKey,
      batch: { operation: "challenge", entries },
    }))!.receipts;
  }
  const validity = ({ versionId }: Receipt) => author.getProbeValidity({ trackId, versionId });
  const packet = ({ versionId, challengeId }: Receipt) =>
    author.getProbePacket({ trackId, versionId, challengeId: challengeId! });
  async function eligible(language?: string) {
    const [receipt] = await propose([await proposal(language)]);
    return (await check([challenge(receipt!)]))[0]!;
  }

  test("atomic proposals, commitments, ordered parts, challenge races and immutable replay", async () => {
    const entry = await proposal();
    await expect(propose([entry, { ...entry, snapshot: "0".repeat(64) }])).rejects.toThrow(
      "snapshot",
    );
    await expect(propose([{ ...entry, parts: [part, part] }])).rejects.toThrow("distinct");
    await expect(
      propose([
        {
          ...entry,
          parts: [{ ...part, target: { kind: "objective", position: 1, text: objective } }],
        },
      ]),
    ).rejects.toThrow("Objective");
    expect(
      await db.select().from(schema.probeVersions).where(eq(schema.probeVersions.userId, userId)),
    ).toEqual([]);
    const [one, two] = await Promise.all([
      propose([entry, entry], "batch"),
      propose([entry, entry], "batch"),
    ]);
    expect(one).toEqual(two);
    await expect(
      propose([{ ...entry, allowedPriors: ["different"] }, entry], "batch"),
    ).rejects.toThrow("Retry");
    const a = challenge(one[0]!);
    const b = challenge(one[1]!);
    await expect(check([a, { ...b, commitment: a.commitment }])).rejects.toThrow("commitment");
    await expect(check([a, { ...b, parts: [...b.parts, ...b.parts] }])).rejects.toThrow(
      "every part",
    );
    expect((await validity(one[0]!))!.challenges).toEqual([]);
    const [first, duplicate] = await Promise.all([check([a], "retry"), check([a], "retry")]);
    expect(first).toEqual(duplicate);
    const before = await packet(first[0]!);
    expect(before).toEqual(await packet(first[0]!));
    await Promise.all([check([a]), check([challenge(one[0]!, "defect")])]);
    await expect(packet(first[0]!)).rejects.toThrow("unavailable");
    expect(await check([a], "retry")).toEqual(first);
    await expect(check([b], "retry")).rejects.toThrow("Retry");
    expect((await check([a]))[0]!.eligible).toBe(false);
    const history = (await validity(one[0]!))!;
    expect(history.challenges.map((c) => c.ordinal)).toEqual([1, 2, 3, 4]);
    expect(history.challenges.every((c) => !c.eligible)).toBe(true);
    expect(history.disputed).toBe(true);
    expect((await check([b]))[0]!.eligible).toBe(true);
    const [next] = await propose([{ ...entry, predecessorId: a.versionId }]);
    expect((await validity(one[0]!))!.superseded).toBe(true);
    expect((await validity(next!))!.proposal.predecessorId).toBe(a.versionId);
    expect((await check([challenge(next!)]))[0]!.eligible).toBe(true);
  });

  test("same Lesson on another Track and cross-Owner keys cannot authorize a probe", async () => {
    const entry = await proposal();
    const receipt = await eligible();
    const { versionId, challengeId } = receipt;
    const other = forUser(db, otherId);
    const foreign = await other.createTrack({ title: "Other" });
    const shared = await author.createTrack({ title: "Shared", language: "en", audience: "Same" });
    await author.attachTopics(shared.id, ["pool"]);
    for (const id of [trackId, foreign.id, shared.id]) {
      expect(await other.getProbeValidity({ trackId: id, versionId })).toBeUndefined();
      expect(
        await other.getProbePacket({ trackId: id, versionId, challengeId: challengeId! }),
      ).toBeUndefined();
      expect(
        await other.recordProbeValidity({
          trackId: id,
          retryKey: "foreign",
          batch: { operation: "challenge", entries: [challenge(receipt)] },
        }),
      ).toBeUndefined();
    }
    expect(await author.getProbeValidity({ trackId: shared.id, versionId })).toBeUndefined();
    await expect(
      author.recordProbeValidity({
        trackId: shared.id,
        retryKey: "copy",
        batch: { operation: "propose", entries: [entry] },
      }),
    ).rejects.toThrow("snapshot");
    const [stored] = await db
      .select()
      .from(schema.probeChallenges)
      .where(eq(schema.probeChallenges.id, challengeId!));
    for (const [owner, id] of [
      [otherId, foreign.id],
      [userId, shared.id],
    ] as const) {
      await expect(
        db
          .insert(schema.probeChallenges)
          .values({ ...stored!, id: randomUUID(), userId: owner, trackId: id }),
      ).rejects.toMatchObject({ cause: { code: "23503" } });
    }
    await expect(
      db.insert(schema.probeRetries).values({
        userId: otherId,
        trackId,
        retryKey: "bad",
        requestHash: "bad",
        result: { receipts: [] },
      }),
    ).rejects.toMatchObject({ cause: { code: "23503" } });
    const [record] = await db
      .select()
      .from(schema.probeVersions)
      .where(eq(schema.probeVersions.id, versionId));
    await expect(
      db.insert(schema.probeVersions).values({ ...record!, id: randomUUID(), userId: otherId }),
    ).rejects.toMatchObject({ cause: { code: "23503" } });
    await db
      .update(schema.probeChallenges)
      .set({ packetHash: "0".repeat(64) })
      .where(eq(schema.probeChallenges.id, challengeId!));
    await expect(packet(receipt)).rejects.toThrow("unavailable");
    await db
      .update(schema.probeVersions)
      .set({ proposal: { ...entry, parts: [{ ...part, stem: "Changed" }] } })
      .where(eq(schema.probeVersions.id, versionId));
    expect((await validity(receipt))!.stale).toBe("commitment_mismatch");
    await expect(check([challenge(receipt)])).rejects.toThrow("Stale");
  });

  test("translation fallback, restored wording, independent branches, movement and edit/revert", async () => {
    await author.updateTrack(trackId, {
      availableLanguages: ["en", "ru"],
      translation: { language: "ru", title: "Трек", description: "Текст", audience: "Начинающие" },
    });
    await author.updateTopic(topicId, { language: "ru", title: "Пул" });
    const fallback = await eligible("ru");
    expect(await validity(fallback)).toMatchObject({
      partial: true,
      issues: ["language_fallback"],
    });
    const translate = (s: string) =>
      author.updateLesson(lessonId, { title: "Шаг", blocks: blocks(s) }, "ru");
    await translate("Пул");
    await expect(packet(fallback)).rejects.toThrow("unavailable");
    const ru = await eligible("ru");
    const en = await eligible();
    await translate("Правка");
    await translate("Пул");
    expect((await validity(ru))!.stale).toBe("translation_changed");
    expect(await packet(en)).toBeDefined();
    const prior = await author.upsertTopic({ slug: "prior", title: "Earlier", language: "en" });
    const unrelated = await author.upsertTopic({
      slug: "other",
      title: "Independent",
      language: "en",
    });
    await author.attachTopics(trackId, [prior.slug, unrelated.slug]);
    await author.addEdge(prior.id, topicId);
    const add = (id: string, title: string) =>
      author.createLesson({ topicId: id, title, blocks: blocks(title) });
    const first = await add(prior.id, "First");
    const second = await add(prior.id, "Second");
    const sibling = await add(unrelated.id, "Other");
    const ordered = await eligible();
    await author.updateLesson(sibling!.id, { title: "Updated" });
    expect(await packet(ordered)).toBeDefined();
    await author.moveLesson(first!.id, second!.id);
    expect((await validity(ordered))!.stale).toBe("snapshot_changed");
    const moved = await eligible();
    await author.updateLesson(first!.id, { title: "Revised" });
    await author.updateLesson(first!.id, { title: "First" });
    await expect(packet(moved)).rejects.toThrow("unavailable");
    await expect(check([challenge(moved)])).rejects.toThrow("Stale");
    const latest = await eligible();
    await author.updateTrack(trackId, { audience: "Experts" });
    await expect(packet(latest)).rejects.toThrow("unavailable");
  });

  test("a simultaneous objection cannot tear a packet, and an edit before locking rejects the batch", async () => {
    const receipt = await eligible();
    const before = await packet(receipt);
    const client = await db.$client.connect();
    let disputed = false;
    let edited = false;
    try {
      const connection = new Proxy(client, {
        get(target, key) {
          if (key !== "query") return Reflect.get(target, key);
          return async (query: { text: string }, params: unknown[]) => {
            if (!disputed && query.text.includes("jsonb_object_agg")) {
              await check([challenge(receipt, "uncertain")]);
              disputed = true;
            }
            if (
              !edited &&
              query.text.includes('from "tracks"') &&
              query.text.includes("for update")
            ) {
              await author.updateLesson(lessonId, { title: "Changed before lock" });
              edited = true;
            }
            return target.query(query, params);
          };
        },
      });
      const concurrent = forUser(drizzle({ client: connection, schema }), userId);
      expect(
        await concurrent.getProbePacket({
          trackId,
          versionId: receipt.versionId,
          challengeId: receipt.challengeId!,
        }),
      ).toEqual(before);
      expect(disputed).toBe(true);
      await expect(packet(receipt)).rejects.toThrow("unavailable");
      const entry = await proposal();
      await expect(
        concurrent.recordProbeValidity({
          trackId,
          retryKey: "racing",
          batch: { operation: "propose", entries: [entry] },
        }),
      ).rejects.toThrow("snapshot");
      expect(edited).toBe(true);
      expect(
        await db.select().from(schema.probeVersions).where(eq(schema.probeVersions.userId, userId)),
      ).toHaveLength(1);
    } finally {
      client.release();
    }
  });

  test("independent selectors in one batch cannot mix snapshots or challenge identities", async () => {
    const base = await proposal();
    const hidden = await proposal("fr");
    await expect(propose([base, { ...hidden, snapshot: base.snapshot }])).rejects.toThrow(
      "snapshot",
    );
    const [a, b] = await propose([base, hidden]);
    const [first, second] = await check([challenge(a!), challenge(b!)]);
    expect(await validity(b!)).toMatchObject({ partial: true, issues: ["language_unavailable"] });
    expect(await packet({ ...first!, challengeId: second!.challengeId })).toBeUndefined();
    for (let i = 0; i < 5; i++) await check([challenge(a!)]);
    const page = (await validity(a!))!;
    expect(page.nextAfter).toBe(5);
    expect(
      (
        await author.getProbeValidity({ trackId, versionId: a!.versionId, after: page.nextAfter })
      )?.challenges.map((c) => c.ordinal),
    ).toEqual([6]);
    await author.updateLesson(lessonId, { blocks: [] });
    expect((await validity(a!))!.stale).toBe("source_unavailable");
    await expect(packet(first!)).rejects.toThrow("unavailable");
  });

  test("five cases share dependencies and one prefix on each write, then dispatch separately", async () => {
    const entry = await proposal();
    queries.length = 0;
    const receipts = await propose(
      Array.from({ length: 5 }, (_, i) => ({
        ...entry,
        parts: [{ ...part, stem: part.stem + " Case " + i }],
      })),
    );
    expect(queries.filter((q) => q.includes("jsonb_object_agg"))).toHaveLength(1);
    expect(queries.length).toBeLessThanOrEqual(20);
    queries.length = 0;
    const checked = await check(receipts.map((r) => challenge(r)));
    expect(queries.filter((q) => q.includes("jsonb_object_agg"))).toHaveLength(1);
    expect(queries.length).toBeLessThanOrEqual(23);
    queries.length = 0;
    const packets = await Promise.all(checked.map(packet));
    expect(queries.length).toBeLessThanOrEqual(75);
    expect(queries.join(" ")).not.toMatch(
      /\b(insert|update|delete|audit_runs|runner_verifications)\b/i,
    );
    expect(new Set(packets.map((p) => p!.caseId)).size).toBe(5);
    expect(Buffer.byteLength(JSON.stringify(packets))).toBeLessThan(6000);
  });
});
