import { randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { createDatabase, forUser } from "@startodel/db";
import type {
  EvidenceEntry,
  EvidenceWrite,
  ProbeChallenge,
  ProbeProposal,
  ProbeReceipts,
  RetractProbeIsolation,
} from "@startodel/core";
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

  test("the private index pages through every challenge and rejects a mixed scan", async () => {
    const [version] = await propose([await proposal()]);
    for (let i = 0; i < 6; i++) await check([challenge(version!)]);
    queries.length = 0;
    const first = (await author.listTrackProbes({ trackId }))!;
    expect(first.rows.map((r) => r.ordinal)).toEqual([1, 2, 3, 4, 5]);
    expect(first.rows.every((r) => r.step === "unfrozen")).toBe(true);
    expect(queries.filter((q) => q.includes("jsonb_object_agg"))).toHaveLength(1);
    expect(queries.length).toBeLessThanOrEqual(18);
    expect(queries.join(" ")).not.toMatch(
      /\b(insert|update|delete|audit_runs|runner_verifications)\b/i,
    );
    expect(Buffer.byteLength(JSON.stringify(first))).toBeLessThan(4000);
    const cursor = first.nextCursor!;
    const resume = () => author.listTrackProbes({ trackId, cursor });
    expect((await resume())!.rows.map((r) => r.ordinal)).toEqual([6]);
    await expect(
      author.listTrackProbes({ trackId, cursor: { ...cursor, ordinal: 2 } }),
    ).rejects.toThrow("Restart");
    const another = await author.createTrack({ title: "Another Track", language: "en" });
    await author.attachTopics(another.id, ["pool"]);
    expect((await author.listTrackProbes({ trackId: another.id }))!.rows).toEqual([]);
    await expect(author.listTrackProbes({ trackId: another.id, cursor })).rejects.toThrow(
      "Restart",
    );
    expect(await forUser(db, otherId).listTrackProbes({ trackId, cursor })).toBeUndefined();
    await check([challenge(version!, "uncertain")]);
    await expect(resume()).rejects.toThrow("Restart");
    expect(
      (await author.listTrackProbes({ trackId }))!.rows.every(
        (r) => r.disputed && r.step === "history",
      ),
    ).toBe(true);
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

  type Freeze = Extract<EvidenceEntry, { operation: "freeze" }>;
  type Assessment = Extract<EvidenceEntry, { operation: "adjudicate" }>;
  const response = "  I can bound the delay only if this file uses that pool.\r\n\n";
  const variant = {
    stem: "All three slots are busy until 55, 85 and 120. A file arrives at 15, with callback at 79. What wait is forced?",
    problemFacts: "The clock is shared. The file is ordinary.",
    acceptance: "If shared, wait at least 40. An exact dispatch does not follow.",
  };
  async function answer(receipt: Receipt, supported = false) {
    const blind = (await packet(receipt))!;
    const { snapshot } = (await validity(receipt))!.proposal;
    const lesson = blind.learner.lessons.at(-1)!;
    const block = lesson.blocks[0]!;
    const span = {
      lessonRef: lesson.ref,
      ref: block.ref,
      field: "markdown",
      start: 0,
      text: block.fields.markdown!,
    };
    const entry: Freeze = {
      operation: "freeze",
      versionId: receipt.versionId,
      challengeId: receipt.challengeId!,
      snapshot,
      isolation: "reported_fresh",
      response: supported
        ? "Sharing forces a wait until the first release. No exact start follows."
        : response,
      parts: [
        {
          number: 1,
          finding: supported ? "supported" : "unsupported",
          citations: [span],
          missingLink: supported ? undefined : "Does the file consume one of those slots?",
        },
      ],
    };
    return { entry, caseId: blind.caseId, span };
  }
  function assess(first: number, judgment: Assessment["judgment"]): Assessment {
    return {
      operation: "adjudicate",
      first,
      partId: part.partId,
      judgment,
      reasoning: "Test the capacity argument conditional on membership.",
      counterargument: "A free independent facility would change the lower bound.",
    };
  }
  const gap = (): Assessment["judgment"] => ({
    kind: "teaching_gap",
    target: { lessonId, blockId: "first", at: "block" },
    failedCondition: "Derive the lower bound for an ordinary file.",
  });
  const save = (caseId: string, entry: EvidenceEntry, retryKey: string = randomUUID()) =>
    author.recordProbeEvidence({ trackId, caseId, entry, retryKey });
  const register = async (caseId?: string, issuesOnly = false) =>
    (await author.getProbeEvidence({ trackId, caseId, issuesOnly }))!.events;
  const status = async (caseId: string) => (await register(caseId, true))[0]!.issue!;
  async function openGap(language?: string) {
    const receipt = await eligible(language);
    const { entry, caseId } = await answer(receipt);
    const first = (await save(caseId, entry))!.ordinal;
    const issue = (await save(caseId, assess(first, gap())))!.ordinal;
    const repair = async (): Promise<Extract<EvidenceEntry, { operation: "repair" }>> => ({
      operation: "repair",
      issue,
      snapshot: (await proposal(language)).snapshot,
      change: "Identify the shared facility for ordinary files.",
      variant,
    });
    return { caseId, first, issue, repair, receipt };
  }
  async function support(probe: Receipt) {
    const checked = (await check([challenge(probe)]))[0]!;
    const { caseId, entry } = await answer(checked, true);
    const first = (await save(caseId, entry))!.ordinal;
    const supported = assess(first, { kind: "supported" });
    const assessment = (await save(caseId, supported))!.ordinal;
    return { caseId, first, assessment, supported, checked };
  }

  async function retraction(receipt: Receipt, caseId?: string): Promise<RetractProbeIsolation> {
    const { versionId, challengeId } = receipt;
    const first = caseId ? (await register(caseId))[0] : undefined;
    return {
      trackId,
      versionId,
      challengeId: challengeId!,
      retryKey: randomUUID(),
      commitment:
        first?.commitment ??
        (await validity(receipt))!.challenges.find((c) => c.challengeId === challengeId)!
          .commitment,
      target: first
        ? { kind: "freeze", caseId: first.caseId, first: first.ordinal }
        : { kind: "challenge" },
      isolation: "contaminated",
      reason: "Task hints reached this invocation.",
      evidence: "The recorded input contained a private instruction absent from the packet.",
    };
  }

  test("a later contamination report cannot leave either linked retest supplying support", async () => {
    const { caseId, repair, receipt } = await openGap();
    await propose([{ ...(await proposal()), predecessorId: receipt.versionId }]);
    await author.updateLesson(lessonId, {
      blocks: blocks("Ordinary files wait for a free slot in that same pool."),
    });
    const [again, held] = (await save(caseId, await repair()))!.probes!;
    const left = await support(again!);
    const right = await support(held!);
    const score = async () => (await author.getTrackScorecard(trackId))!.teaching;
    expect(await score()).toMatchObject({ core: { rechecked: 1, currentSupport: 2 } });
    await check([{ ...challenge(again!), isolation: "contaminated" }]);
    // A later challenge is about a different invocation.
    expect(await score()).toMatchObject({ core: { rechecked: 1, currentSupport: 2 } });
    const first = await author.retractProbeIsolation(await retraction(left.checked, left.caseId));
    expect(await score()).toMatchObject({
      flagshipHeld: true,
      core: { rechecked: 0, currentSupport: 1, retractedSupport: 1, recheckRequired: 1 },
    });
    expect(await status(caseId)).toMatchObject({
      status: "open",
      checks: [{ status: "invalid", retractions: [first!.ordinal] }, { status: "supported" }],
    });
    const second = await author.retractProbeIsolation(await retraction(right.checked));
    expect(await status(caseId)).toMatchObject({
      status: "open",
      checks: [{ status: "invalid" }, { status: "invalid", retractions: [second!.ordinal] }],
    });
    expect(await score()).toMatchObject({
      flagshipHeld: true,
      retractions: 2,
      core: { currentSupport: 0, retractedSupport: 2, recheckRequired: 1 },
    });
    await expect(save(left.caseId, left.supported)).rejects.toThrow("isolation");
    await expect(packet(left.checked)).rejects.toThrow("unavailable");
    expect((await validity(right.checked))!.challenges[0]).toMatchObject({
      eligible: false,
      challenge: { isolation: "reported_fresh" },
      isolation: { assurance: "diagnostic", challenge: "contaminated", response: "reported_fresh" },
    });
    expect((await register(left.caseId))[0]).toMatchObject({
      eligible: false,
      entry: { isolation: "reported_fresh" },
      isolation: { challenge: "reported_fresh", response: "contaminated" },
    });
    const plan = await repair();
    const fresh = {
      ...plan,
      variant: {
        ...variant,
        stem: "All three slots occupied to 7, 9 and 11. What follows for a file submitted at 4?",
      },
    };
    const replacement = (await save(caseId, fresh))!;
    await support(replacement.probes![0]!);
    expect((await score()).flagshipHeld).toBe(true);
    await support(replacement.probes![1]!);
    expect(await score()).toMatchObject({
      flagshipHeld: false,
      core: { retractedSupport: 2, rechecked: 1, currentSupport: 2 },
    });
    await expect(save(caseId, fresh)).rejects.toThrow("already registered");
  });

  test("a withdrawn historical gap is unknown unless separately grounded in the original text", async () => {
    const { caseId, receipt, issue, repair } = await openGap();
    const [freeze, judgment] = await register(caseId);
    await propose([{ ...(await proposal()), predecessorId: receipt.versionId }]);
    await author.updateLesson(lessonId, { blocks: blocks("Ordinary files use the same slots.") });
    const tests = (await save(caseId, await repair()))!.probes!;
    await support(tests[0]!);
    const held = await support(tests[1]!);
    const score = async () => (await author.getTrackScorecard(trackId))!.teaching;
    expect((await score()).core.rechecked).toBe(1);
    const request = await retraction(receipt, caseId);
    const [a, b] = await Promise.all([
      author.retractProbeIsolation(request),
      author.retractProbeIsolation(request),
    ]);
    expect(a).toEqual(b);
    expect(a).toMatchObject({ ordinal: 1, afterEvidence: held.assessment });
    expect(await score()).toMatchObject({
      flagshipHeld: false,
      coreEvidence: "unknown",
      core: { unknown: 1, rechecked: 0, recheckRequired: 0, openGaps: 0, currentSupport: 2 },
    });
    expect(await status(caseId)).toMatchObject({
      status: "unknown",
      checks: [{ status: "supported" }, { status: "supported" }],
    });
    const first = (await register(caseId))[0]!;
    expect(first).toMatchObject({
      superseded: true,
      stale: "snapshot_changed",
      eligible: false,
      commitment: freeze!.commitment,
      entry: freeze!.entry,
    });
    expect(
      (await author.listTrackProbes({ trackId }))!.rows.find((r) => r.caseId === caseId),
    ).toMatchObject({
      step: "history",
      isolation: { assurance: "diagnostic", retractions: [1] },
    });
    await expect(save(caseId, await repair())).rejects.toThrow("independent editorial");
    const confirmation: EvidenceEntry = {
      operation: "confirm_gap",
      issue,
      commitment: judgment!.commitment,
      source: {
        block: { type: "theory", fields: { markdown: "File work shares the pool." } },
        neighbor: null,
      },
      evidence:
        "The original paragraph names a pool but leaves its service discipline unspecified.",
      counterargument: "A shared facility could allow preemption.",
    };
    await expect(save(caseId, { ...confirmation, commitment: freeze!.commitment })).rejects.toThrow(
      "commitment",
    );
    await expect(
      save(caseId, {
        ...confirmation,
        source: {
          block: { type: "theory", fields: { markdown: "Ordinary files use the same slots." } },
          neighbor: null,
        },
      }),
    ).rejects.toThrow("original visible");
    const confirmed = await save(caseId, confirmation, "confirm");
    expect(await save(caseId, confirmation, "confirm")).toEqual(confirmed);
    await expect(save(caseId, confirmation)).rejects.toThrow("already");
    expect(await status(caseId)).toMatchObject({
      status: "rechecked",
      editorialConfirmation: confirmed!.ordinal,
    });
    // The old writer looks only at the last child of the issue. A later
    // confirmation must not let it replace a passing pair on the same text.
    const events = schema.probeEvidence;
    const [prior] = await db
      .select()
      .from(events)
      .where(and(eq(events.userId, userId), eq(events.trackId, trackId), eq(events.parent, issue)))
      .orderBy(events.ordinal)
      .limit(1);
    expect(prior!.entry.operation).toBe("repair");
    await expect(
      db
        .insert(events)
        .values({ ...prior!, retryKey: "duplicate", ordinal: confirmed!.ordinal + 1 }),
    ).rejects.toMatchObject({ cause: { code: "23514" } });
    expect((await status(caseId)).status).toBe("rechecked");
    await author.retractProbeIsolation(await retraction(held.checked));
    expect(await score()).toMatchObject({
      flagshipHeld: true,
      core: {
        unknown: 0,
        rechecked: 0,
        recheckRequired: 1,
        preview: [{ editorialConfirmation: confirmed!.ordinal }],
      },
    });
    expect(await author.retractProbeIsolation(request)).toEqual(a);
    const replacement = await save(caseId, {
      ...(await repair()),
      variant: {
        ...variant,
        stem: "All three slots occupied until 7, 9 and 11. Can work start at 4?",
      },
    });
    expect(replacement!.probes).toHaveLength(2);
  });

  test("only the exact Owner and attestation can append a one-way correction", async () => {
    const [version] = await propose([await proposal()]);
    const a = await support(version!);
    const b = await support(version!);
    const request = await retraction(a.checked, a.caseId);
    const other = forUser(db, otherId);
    const foreign = await other.createTrack({ title: "Another" });
    const shared = await author.createTrack({ title: "Same Lessons" });
    await author.attachTopics(shared.id, ["pool"]);
    for (const [data, id] of [
      [author, shared.id],
      [other, foreign.id],
      [other, trackId],
    ] as const)
      expect(await data.retractProbeIsolation({ ...request, trackId: id })).toBeUndefined();
    expect(
      await author.retractProbeIsolation({ ...request, challengeId: b.checked.challengeId! }),
    ).toBeUndefined();
    await expect(
      author.retractProbeIsolation({ ...request, commitment: version!.commitment }),
    ).rejects.toThrow("commitment");
    await expect(
      author.retractProbeIsolation({
        ...request,
        target: { kind: "freeze", caseId: a.caseId, first: a.assessment },
      }),
    ).rejects.toThrow("first response");
    const race = await Promise.allSettled([
      author.retractProbeIsolation(request),
      author.retractProbeIsolation({ ...request, retryKey: "racing" }),
    ]);
    expect(race.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const [saved] = await db
      .select()
      .from(schema.probeRetractions)
      .where(eq(schema.probeRetractions.userId, userId));
    await expect(
      author.retractProbeIsolation({
        ...request,
        retryKey: saved!.retryKey,
        evidence: "Different",
      }),
    ).rejects.toThrow("Retry");
    for (const [owner, id] of [
      [otherId, foreign.id],
      [userId, shared.id],
    ] as const)
      await expect(
        db.insert(schema.probeRetractions).values({ ...saved!, userId: owner, trackId: id }),
      ).rejects.toMatchObject({ cause: { code: "23503" } });
    const second = await author.retractProbeIsolation(await retraction(a.checked));
    expect(second!.ordinal).toBe(2);
    expect(await author.getProbeEvidence({ trackId, after: b.assessment })).toEqual({
      retractions: 2,
      events: [],
    });
    expect(
      await author.getProbeValidity({ trackId, versionId: version!.versionId, after: 2 }),
    ).toMatchObject({ retractions: 2, challenges: [] });
    expect((await register(a.caseId))[0]!.isolation.retractions.map((r) => r.ordinal)).toEqual([
      1, 2,
    ]);
    expect((await register(b.caseId))[0]).toMatchObject({
      eligible: true,
      isolation: { assurance: "self_reported", retractions: [] },
    });
    expect((await author.getTrackScorecard(trackId))!.teaching).toMatchObject({
      flagshipHeld: false,
      core: { currentSupport: 1, retractedSupport: 1 },
    });
    await author.updateLesson(lessonId, { blocks: [] });
    expect((await author.getTrackScorecard(trackId))!.teaching.core).toMatchObject({
      currentSupport: 0,
      staleSupport: 1,
      retractedSupport: 1,
    });
    await author.retractProbeIsolation(await retraction(b.checked, b.caseId));
    expect((await author.getTrackScorecard(trackId))!.teaching.core).toMatchObject({
      staleSupport: 0,
      retractedSupport: 2,
    });
    await db
      .update(schema.probeRetractions)
      .set({ commitment: "0".repeat(64) })
      .where(eq(schema.probeRetractions.userId, userId));
    await expect(register(a.caseId)).rejects.toThrow("Retraction commitment");
    await expect(author.getTrackScorecard(trackId)).rejects.toThrow("Retraction commitment");
  });

  // Capture the exact insert a writer without retraction checks would make.
  // Roll back the preparation so the correction can precede that insert.
  async function legacyInsert(input: EvidenceWrite) {
    const events = schema.probeEvidence;
    let row: typeof events.$inferSelect;
    const prepared = new Error("Prepared legacy event");
    await expect(
      db.transaction(async (tx) => {
        const result = await forUser(tx, userId).recordProbeEvidence(input);
        const [event] = await tx
          .select()
          .from(events)
          .where(
            and(
              eq(events.userId, userId),
              eq(events.trackId, trackId),
              eq(events.ordinal, result!.ordinal),
            ),
          );
        row = event!;
        throw prepared;
      }),
    ).rejects.toBe(prepared);
    return () => db.insert(events).values(row);
  }

  test("a rolled-back writer cannot freeze a withdrawn extra case on a passing retest", async () => {
    const { caseId, repair } = await openGap();
    await author.updateLesson(lessonId, { blocks: blocks("Files wait for the same slots.") });
    const [original, variant] = (await save(caseId, await repair()))!.probes!;
    await support(original!);
    await support(variant!);
    const [extra] = await check([challenge(variant!)]);
    const pending = await answer(extra!, true);
    const stale = await legacyInsert({
      trackId,
      retryKey: "late",
      caseId: pending.caseId,
      entry: pending.entry,
    });
    const withdrawn = await author.retractProbeIsolation(await retraction(extra!));
    expect(withdrawn!.afterEvidence).toBe(7);
    await expect(stale()).rejects.toMatchObject({ cause: { code: "23514" } });
    expect((await status(caseId)).status).toBe("rechecked");
    expect((await author.getTrackScorecard(trackId))!.teaching.flagshipHeld).toBe(false);

    // A different challenge on the same version can still supply the next event.
    const [independent] = await check([challenge(variant!)]);
    const { entry, caseId: other } = await answer(independent!, true);
    const request = { trackId, caseId: other, entry, retryKey: "late" };
    const valid = await legacyInsert(request);
    await valid();
    const first = await author.recordProbeEvidence(request);
    expect(first!.ordinal).toBe(8);
    const judgment = assess(first!.ordinal, { kind: "supported" });
    const receipt = await save(other, judgment, "supported");
    const late = await legacyInsert({ trackId, caseId: other, entry: judgment, retryKey: "more" });
    await author.retractProbeIsolation(await retraction(independent!, other));
    await expect(late()).rejects.toMatchObject({ cause: { code: "23514" } });
    expect(await author.recordProbeEvidence(request)).toEqual(first);
    expect(await save(other, judgment, "supported")).toEqual(receipt);
    expect((await register(other)).map((event) => event.ordinal)).toEqual([8, 9]);
    expect(await status(caseId)).toMatchObject({
      status: "open",
      checks: [{ status: "supported" }, { status: "invalid" }],
    });
    expect((await author.getTrackScorecard(trackId))!.teaching.flagshipHeld).toBe(true);
  });

  test("a withdrawn case permits diagnostics and a repair only for a confirmed original transition", async () => {
    const before = "File work shares the pool.";
    const after = "Measure the interval until the callback.";
    const pair = (text: string) => [
      ...blocks(text),
      { type: "theory" as const, id: "next", markdown: after },
    ];
    await author.updateLesson(lessonId, { blocks: pair(before) });
    const selector = { trackId, lessonId, blockId: "next", side: "after" as const };
    const original = await author.getLessonReviewView(selector);
    const p = { ...(await proposal()), blockId: "next", snapshot: original!.admin.snapshot };
    const [version] = await propose([p]);
    const [checked] = await check([challenge(version!)]);
    const { caseId, entry } = await answer(checked!);
    const first = (await save(caseId, entry))!.ordinal;
    const judgment = assess(first, {
      kind: "teaching_gap",
      target: { lessonId, blockId: "first", at: "after" },
      failedCondition: "The callback interval need not be the queue delay.",
    });
    const issue = (await save(caseId, judgment))!;
    const late = await legacyInsert({ trackId, caseId, entry: judgment, retryKey: "late" });
    const request = await retraction(checked!, caseId);
    await author.updateLesson(lessonId, {
      blocks: pair("The callback interval includes both queuing and work."),
    });
    const view = await author.getLessonReviewView(selector);
    const repair: EvidenceEntry = {
      operation: "repair",
      issue: issue.ordinal,
      snapshot: view!.admin.snapshot,
      change: "Distinguish queuing and execution.",
      variant,
    };
    const unconfirmed = await legacyInsert({ trackId, caseId, entry: repair, retryKey: "repair" });
    await author.retractProbeIsolation(request);
    for (const append of [late, unconfirmed])
      await expect(append()).rejects.toMatchObject({ cause: { code: "23514" } });
    await save(caseId, assess(first, { kind: "insufficient" }));
    const block = { type: "theory", fields: { markdown: before } };
    const confirmation: EvidenceEntry = {
      operation: "confirm_gap",
      issue: issue.ordinal,
      commitment: issue.commitment,
      source: { block, neighbor: null },
      evidence: "These lines move from the pool to the callback, skipping execution time.",
      counterargument: "A zero-duration job could make the two intervals coincide.",
    };
    await expect(save(caseId, confirmation)).rejects.toThrow("original visible");
    const neighbor = { type: "theory", fields: { markdown: after } };
    await save(caseId, { ...confirmation, source: { block, neighbor } });
    const planned = await save(caseId, repair, "repair");
    expect(planned!.probes).toHaveLength(2);
    expect(await status(caseId)).toMatchObject({ status: "open", latestRepair: planned!.ordinal });
  });

  test("withdrawal before freeze blocks dispatch, racing adjudication cannot restore support", async () => {
    const receipt = await eligible();
    const answerBefore = await answer(receipt, true);
    await author.retractProbeIsolation(await retraction(receipt));
    await expect(packet(receipt)).rejects.toThrow("unavailable");
    await expect(save(answerBefore.caseId, answerBefore.entry)).rejects.toThrow("eligible");
    const next = await eligible();
    const { entry, caseId } = await answer(next, true);
    const first = (await save(caseId, entry))!.ordinal;
    const correction = await retraction(next, caseId);
    const [withdrawn] = await Promise.allSettled([
      author.retractProbeIsolation(correction),
      save(caseId, assess(first, { kind: "supported" })),
    ]);
    expect(withdrawn.status).toBe("fulfilled");
    expect((await author.getTrackScorecard(trackId))!.teaching).toMatchObject({
      flagshipHeld: false,
      core: { currentSupport: 0 },
    });
    expect(
      (await author.listTrackProbes({ trackId }))!.rows.every((r) => r.step === "limited"),
    ).toBe(true);
    const diagnostic = await answer(await eligible(), true);
    await save(diagnostic.caseId, { ...diagnostic.entry, isolation: "contaminated" });
    const report = (await register(diagnostic.caseId))[0]!;
    await expect(
      author.retractProbeIsolation({
        ...correction,
        versionId: report.versionId,
        challengeId: report.challengeId,
        retryKey: "already",
        commitment: report.commitment,
        target: { kind: "freeze", caseId: diagnostic.caseId, first: report.ordinal },
      }),
    ).rejects.toThrow("reported_fresh");
  });

  test("scorecard batches the entire history without a query per case or a preview cutoff", async () => {
    const read = async () => {
      queries.length = 0;
      const card = (await author.getTrackScorecard(trackId))!;
      expect(queries.join(" ")).not.toMatch(/\b(insert|update|delete)\b/i);
      expect(
        queries.filter((q) => q.includes('from "lesson_translations"') && q.includes('"blocks"')),
      ).toHaveLength(1);
      expect(queries.filter((q) => q.includes("with recursive members"))).toHaveLength(1);
      return card.teaching;
    };
    const [version] = await propose([await proposal()]);
    const { caseId, supported } = await support(version!);
    expect((await read()).core.currentSupport).toBe(1);
    const one = queries.length;
    for (let i = 0; i < 10; i++) await support(version!);
    expect((await read()).core.currentSupport).toBe(11);
    expect(queries).toHaveLength(one);
    for (let i = 0; i < 24; i++) await save(caseId, supported);
    const issue = await openGap();
    for (let i = 0; i < 5; i++) await openGap();
    const card = await read();
    expect(card.core).toMatchObject({ currentSupport: 35, openGaps: 6 });
    expect(card.flagshipHeld).toBe(true);
    expect(card.core.preview).toHaveLength(5);
    expect(card.core.preview[0]).toMatchObject({ ordinal: issue.issue, caseId: issue.caseId });
    expect(queries.length).toBeLessThanOrEqual(one + 8);
  });

  test("a stale positive without a verified gap stays historical, separate from a defect", async () => {
    const [version] = await propose([await proposal()]);
    await support(version!);
    expect((await author.getTrackScorecard(trackId))!.teaching.coreEvidence).toBe("sampled");
    await author.updateLesson(lessonId, { title: "A new title" });
    expect((await author.getTrackScorecard(trackId))!.teaching).toMatchObject({
      coreEvidence: "stale_only",
      flagshipHeld: false,
      core: { currentSupport: 0, staleSupport: 1, openGaps: 0 },
    });
  });

  test("first means first across races, retries, foreign references and exact UTF-16 spans", async () => {
    await author.updateLesson(lessonId, { blocks: blocks("📎 File work") });
    const receipt = await eligible();
    const { caseId, entry, span } = await answer(receipt);
    const record: EvidenceWrite = { trackId, caseId, entry, retryKey: "first" };
    expect(await save(caseId, assess(1, gap()))).toBeUndefined();
    expect(await save(randomUUID(), entry)).toBeUndefined();
    expect(await save(caseId, { ...entry, challengeId: randomUUID() })).toBeUndefined();
    await expect(save(caseId, { ...entry, snapshot: "a".repeat(64) })).rejects.toThrow("snapshot");
    const citation = { ...span, start: 3, text: "File" };
    for (const bad of [
      { start: 2 },
      { field: "__proto__" },
      { lessonRef: span.ref },
      { ref: span.lessonRef },
      { text: "file" },
    ]) {
      await expect(
        save(caseId, {
          ...entry,
          parts: [{ ...entry.parts[0]!, citations: [{ ...citation, ...bad }] }],
        }),
      ).rejects.toThrow("visible span");
    }
    entry.parts[0]!.citations = [citation];
    const [a, b] = await Promise.all([
      author.recordProbeEvidence(record),
      author.recordProbeEvidence(record),
    ]);
    expect(a).toEqual(b);
    expect(a!.ordinal).toBe(1);
    await expect(save(caseId, { ...entry, response: response.trim() }, "first")).rejects.toThrow(
      "Retry",
    );
    await expect(save(caseId, entry)).rejects.toThrow("frozen");
    expect(await register(caseId)).toMatchObject([
      { entry: { response }, binding: { sources: [{ lessonId, blockId: "first" }] } },
    ]);
    const other = forUser(db, otherId);
    const foreign = await other.createTrack({ title: "Another" });
    const shared = await author.createTrack({ title: "Same Lessons" });
    await author.attachTopics(shared.id, ["pool"]);
    const [stored] = await db
      .select()
      .from(schema.probeEvidence)
      .where(eq(schema.probeEvidence.userId, userId));
    for (const [owner, id] of [
      [otherId, trackId],
      [otherId, foreign.id],
      [userId, shared.id],
    ] as const) {
      const wrong = forUser(db, owner);
      expect(await wrong.recordProbeEvidence({ ...record, trackId: id })).toBeUndefined();
      expect(await wrong.getProbeEvidence({ trackId: id, caseId })).toBeUndefined();
      await expect(
        db.insert(schema.probeEvidence).values({ ...stored!, userId: owner, trackId: id }),
      ).rejects.toMatchObject({ cause: { code: "23503" } });
    }
    const second = await answer(await eligible());
    const race = await Promise.allSettled([
      save(second.caseId, second.entry),
      save(second.caseId, { ...second.entry, response: "Another answer" }),
    ]);
    expect(race.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await register(second.caseId)).toHaveLength(1);
  });

  test("a gap survives new versions, hidden or unrelated edits and regrading, and reopens on contrary evidence", async () => {
    await author.updateLesson(lessonId, {
      blocks: blocks("Jobs in this pool wait for a free slot."),
    });
    const { caseId, first, issue, receipt, repair } = await openGap();
    await expect(save(caseId, await repair())).rejects.toThrow("changed");
    await save(caseId, assess(first, { kind: "reviewer_error" }));
    await propose([{ ...(await proposal()), predecessorId: receipt.versionId }]);
    expect((await register(caseId))[0]).toMatchObject({
      superseded: true,
      eligible: false,
      entry: { response },
    });
    await author.updateLesson(lessonId, { title: "New title" });
    await expect(save(caseId, await repair())).rejects.toThrow("visibly");
    expect((await status(caseId)).status).toBe("open");
    await author.updateLesson(lessonId, {
      blocks: blocks("Ordinary file jobs share the same pool and wait for a free slot."),
    });
    const plan = await repair();
    await expect(
      save(caseId, { ...plan, variant: { ...variant, stem: " " + part.stem.toUpperCase() } }),
    ).rejects.toThrow("distinct");
    const [one, two] = await Promise.all([save(caseId, plan, "fix"), save(caseId, plan, "fix")]);
    expect(one).toEqual(two);
    const [again, held] = one!.probes!;
    expect((await validity(again!))!.proposal.parts).toEqual([part]);
    expect((await validity(held!))!.proposal.parts).toEqual([{ ...part, ...variant }]);
    expect((await status(caseId)).checks.map((c) => c.status)).toEqual(["pending", "pending"]);
    await support(again!);
    expect(await status(caseId)).toMatchObject({
      status: "open",
      checks: [{ status: "supported" }, { status: "pending" }],
    });
    const success = await support(held!);
    expect(await status(caseId)).toMatchObject({ status: "rechecked", latestRepair: one!.ordinal });
    const page = (await author.getProbeEvidence({ trackId }))!;
    expect(page.nextAfter).toBe(5);
    expect(
      (await author.getProbeEvidence({ trackId, after: page.nextAfter }))!.events.map(
        (e) => e.ordinal,
      ),
    ).toEqual([6, 7, 8]);
    expect((await register(caseId, true))[0]).toMatchObject({
      ordinal: issue,
      entry: { judgment: gap() },
      stale: "snapshot_changed",
    });
    await save(success.caseId, assess(success.first, { kind: "reviewer_error" }));
    await save(success.caseId, success.supported);
    expect(await status(caseId)).toMatchObject({
      status: "open",
      checks: [{ status: "supported" }, { status: "contrary" }],
    });
    await check([challenge(again!, "uncertain")]);
    expect((await status(caseId)).checks[0]!.status).toBe("invalid");
    expect((await author.getTrackScorecard(trackId))!.teaching.core.preview[0]).toMatchObject(
      await status(caseId),
    );
    expect(await save(caseId, plan, "fix")).toEqual(one);
    expect((await register(caseId))[0]!.entry).toMatchObject({ response });
  });

  test("defects retire a version, preserve objections and require an unchanged passage for the revised case", async () => {
    const base = await proposal();
    const stem = "İpek sees three busy workers. When is a slot first available?";
    const [invalid] = await propose([
      { ...base, parts: [{ ...part, stem }] },
      // A revision can reuse a question from a different proposal.
      { ...base, parts: [{ ...part, ...variant }] },
    ]);
    const [checked] = await check([challenge(invalid!)]);
    const { caseId, entry } = await answer(checked!);
    entry.parts[0]!.objection = "Three busy workers permit total capacities three or four.";
    const first = (await save(caseId, entry))!.ordinal;
    const issue = (await save(
      caseId,
      assess(first, {
        kind: "probe_defect",
        failedCondition: "Occupancy does not imply capacity.",
      }),
    ))!.ordinal;
    await expect(packet(checked!)).rejects.toThrow("unavailable");
    expect((await validity(checked!))!.disputed).toBe(true);
    expect((await check([challenge(invalid!)]))[0]!.eligible).toBe(false);
    const revision: EvidenceEntry = {
      operation: "revise",
      issue,
      change: "Specify total capacity.",
      revision: variant,
    };
    await expect(
      save(caseId, { ...revision, revision: { ...variant, stem: stem.toLowerCase() } }),
    ).rejects.toThrow("distinct question");
    const [newProbe] = (await save(caseId, revision))!.probes!;
    expect((await validity(newProbe!))!.proposal.predecessorId).toBe(invalid!.versionId);
    const result = await support(newProbe!);
    expect((await status(caseId)).status).toBe("rechecked");
    await save(result.caseId, assess(result.first, { kind: "disagreement" }));
    expect((await status(caseId)).status).toBe("open");
    expect((await status(result.caseId)).status).toBe("suspended");
    await author.updateLesson(lessonId, { title: "Changed" });
    await expect(save(caseId, revision)).rejects.toThrow("unchanged");
  });

  test("partial and exposed responses preserve observations but cannot establish absence", async () => {
    for (const isolation of ["unknown", "self_review", "contaminated", "reported_fresh"] as const) {
      const { caseId, entry } = await answer(
        await eligible(isolation === "reported_fresh" ? "fr" : undefined),
      );
      const first = (await save(caseId, { ...entry, isolation }))!.ordinal;
      expect(
        (await author.listTrackProbes({ trackId }))!.rows.find((r) => r.caseId === caseId),
      ).toMatchObject({
        first,
        step: "limited",
        partial: isolation === "reported_fresh",
      });
      await expect(save(caseId, assess(first, gap()))).rejects.toThrow(/complete|isolation/);
      await save(caseId, assess(first, { kind: "insufficient" }));
      expect((await register(caseId))[0]!.eligible).toBe(false);
      expect((await status(caseId)).status).toBe("open");
    }
  });

  test("Translation-only repairs require the right language and go stale on edit and restoration", async () => {
    await author.updateTrack(trackId, {
      availableLanguages: ["en", "ru"],
      translation: { language: "ru", title: "Трек", description: "Текст", audience: "Начинающие" },
    });
    await author.updateTopic(topicId, { language: "ru", title: "Пул" });
    const translate = (s: string) =>
      author.updateLesson(lessonId, { title: "Шаг", blocks: blocks(s) }, "ru");
    await translate("Пул");
    const original = await eligible();
    const { caseId, repair } = await openGap("ru");
    const revised = "Файлы используют тот же пул.";
    await translate(revised);
    const plan = await repair();
    await expect(save(caseId, { ...plan, snapshot: (await proposal()).snapshot })).rejects.toThrow(
      "language",
    );
    const tests = (await save(caseId, plan))!.probes!;
    for (const test of tests) await support(test);
    expect((await status(caseId)).status).toBe("rechecked");
    expect((await author.getTrackScorecard(trackId))!.teaching.core.rechecked).toBe(1);
    const scan = (await author.listTrackProbes({ trackId }))!.scan;
    await translate("Правка");
    await translate(revised);
    const restored = (await author.listTrackProbes({ trackId }))!;
    expect(restored.scan).not.toBe(scan);
    expect(restored.rows.find((row) => row.versionId === tests[0]!.versionId)).toMatchObject({
      step: "history",
      stale: "translation_changed",
    });
    expect((await status(caseId)).checks.map((c) => c.status)).toEqual(["invalid", "invalid"]);
    expect((await author.getTrackScorecard(trackId))!.teaching.core).toMatchObject({
      openGaps: 0,
      recheckRequired: 1,
      staleSupport: 2,
      preview: [await status(caseId)],
    });
    expect(await packet(original)).toBeDefined();
    expect((await status(caseId)).status).toBe("open");
  });

  test("an unsupported CPU extension leaves a cited metrics decision intact", async () => {
    await author.updateLesson(lessonId, {
      blocks: blocks("Loop p99 samples timer delay. ELU is active time divided by total time."),
    });
    const metric = {
      ...part,
      partId: "delay",
      aim: "Distinguish two metrics",
      stem: "Can export time triple while p99 falls?",
      problemFacts: "Equal windows. Export from 180 to 540 ms, p99 from 20 to 10.",
      principle: "Timer delay is not request latency.",
      acceptance: "Yes. These are different measurements.",
    };
    const cpu = {
      ...metric,
      partId: "cpu",
      scope: "extension" as const,
      stem: "Can ELU of .92 coexist with 35 ms CPU in 2.5 seconds?",
      principle: "Waiting outside the event provider counts as active time.",
      acceptance: "Yes, synchronous waiting suffices.",
    };
    const [version] = await propose([{ ...(await proposal()), parts: [metric, cpu] }]);
    const validation = challenge(version!);
    validation.parts = [metric, cpu].map((p) => ({
      ...validation.parts[0]!,
      partId: p.partId,
      principle: p.principle,
    }));
    const [reviewed] = await check([validation]);
    const { caseId, entry } = await answer(reviewed!, true);
    entry.response =
      "Yes, the timer is a different observation. The passage gives no relation between ELU and CPU.";
    await expect(save(caseId, entry)).rejects.toThrow("every numbered");
    entry.parts.push({
      number: 2,
      finding: "unsupported",
      citations: [],
      missingLink: "What counts as active?",
    });
    const first = (await save(caseId, entry))!.ordinal;
    await expect(save(caseId, assess(first, gap()))).rejects.toThrow("part");
    await expect(save(caseId, { ...assess(first, gap()), partId: "delay" })).rejects.toThrow(
      "unsupported",
    );
    await save(caseId, {
      ...assess(first, { kind: "supported" }),
      partId: "delay",
      reasoning: "A task duration need not match timer p99.",
      counterargument: "A single slow export need not delay the loop.",
    });
    await save(caseId, {
      ...assess(first, gap()),
      partId: "cpu",
      judgment: {
        kind: "teaching_gap",
        target: { lessonId, blockId: "first", at: "block" },
        failedCondition: cpu.stem,
      },
      reasoning: "The numerator is undefined.",
      counterargument: "The arithmetic alone gives 2300 ms active.",
    });
    expect(await register(caseId)).toMatchObject([
      { ordinal: first },
      { eligible: true, entry: { partId: "delay", judgment: { kind: "supported" } } },
      { entry: { partId: "cpu", judgment: { kind: "teaching_gap" } }, issue: { status: "open" } },
    ]);
  });

  test("concurrent edit before freeze, obsolete proposals and a later dispute cannot be laundered", async () => {
    const old = await answer(await eligible());
    const client = await db.$client.connect();
    let changed = false;
    try {
      const connection = new Proxy(client, {
        get(target, key) {
          if (key !== "query") return Reflect.get(target, key);
          return async (query: { text: string }, params: unknown[]) => {
            if (
              !changed &&
              query.text.includes('from "tracks"') &&
              query.text.includes("for update")
            ) {
              changed = true;
              await author.updateLesson(lessonId, { blocks: blocks("Only pool jobs must wait.") });
            }
            return target.query(query, params);
          };
        },
      });
      const concurrent = forUser(drizzle({ client: connection, schema }), userId);
      await expect(
        concurrent.recordProbeEvidence({
          trackId,
          caseId: old.caseId,
          entry: old.entry,
          retryKey: "stale",
        }),
      ).rejects.toThrow("current");
      expect(changed).toBe(true);
    } finally {
      client.release();
    }
    expect(await register()).toEqual([]);
    const newer = await answer(await eligible());
    await propose([{ ...(await proposal()), predecessorId: newer.entry.versionId }]);
    await expect(save(newer.caseId, newer.entry)).rejects.toThrow("current");
    const { caseId, receipt, first } = await openGap();
    await check([challenge(receipt, "defect")]);
    await save(caseId, assess(first, { kind: "disagreement" }));
    expect((await status(caseId)).status).toBe("suspended");
    expect((await author.getTrackScorecard(trackId))!.teaching).toMatchObject({
      flagshipHeld: false,
      coreEvidence: "suspended",
      core: { openGaps: 0, suspended: 1, disagreements: 1 },
    });
    expect((await register(caseId))[0]).toMatchObject({
      eligible: false,
      disputed: true,
      entry: { response },
    });
  });

  test("held-out stems exclude answered questions across Unicode case and spacing", async () => {
    // Run this same state machine under both C and C.utf8. The old mixed
    // comparison missed Cyrillic under C and dotted I under both locales.
    const prior = [
      "Сколько минимум времени займёт ожидание?",
      "İpek submits a local read. How long must it wait?",
      "After submission, can the step start at 18?",
    ];
    const base = await proposal();
    const versions = await propose(prior.map((stem) => ({ ...base, parts: [{ ...part, stem }] })));
    for (const version of versions) await support(version);

    await author.updateLesson(lessonId, { blocks: blocks("Jobs wait for a free slot.") });
    const { caseId, repair, issue } = await openGap();
    await author.updateLesson(lessonId, {
      blocks: blocks("Ordinary file jobs share the same pool."),
    });
    const plan = await repair();
    for (const stem of [
      ...prior,
      "  СКОЛЬКО\tМИНИМУМ  времени займёт ожидание? ",
      "i\u0307pek submits a local read. How long must it wait?",
      "\uFEFFＡfter\u00a0submission, can the step start at 18?",
    ]) {
      queries.length = 0;
      await expect(
        save(caseId, { ...plan, variant: { ...variant, stem } }, "repair"),
      ).rejects.toThrow("held out");
      expect(
        queries.filter((q) => q.includes("jsonb_array_elements") && q.includes("probe_versions")),
      ).toHaveLength(1);
      expect(queries.join(" ")).not.toMatch(/\binsert\b/i);
    }
    expect(await status(caseId)).toEqual({ status: "open", checks: [] });
    const saved = (await save(caseId, plan, "repair"))!;
    expect(saved.ordinal).toBe(issue + 1);
    const [again, held] = saved.probes!;
    await support(again!);
    expect((await status(caseId)).status).toBe("open");
    await support(held!);
    expect((await status(caseId)).status).toBe("rechecked");
  });

  test("a failed translated diagram invalidates support and cannot supply a fresh citation", async () => {
    const content = (label: string) => ({
      title: "Знак",
      blocks: [
        {
          id: "first",
          type: "diagram",
          title: "Знак",
          caption: "Проследите за значением.",
          source: "flowchart LR\nA[Input] --> B(" + label + ")",
        },
      ],
    });
    await author.updateLesson(lessonId, content('"-2"'));
    await author.updateTrack(trackId, {
      availableLanguages: ["en", "ru"],
      translation: { language: "ru", title: "Трек", description: "Текст", audience: "Начинающие" },
    });
    await author.updateTopic(topicId, { language: "ru", title: "Пул" });
    const translate = (label: string) => author.updateLesson(lessonId, content(label), "ru");
    const cite = async () => {
      const { caseId, entry, span } = await answer(await eligible("ru"), true);
      entry.parts[0]!.citations = [{ ...span, field: "source", start: 9, text: "-2" }];
      const first = (await save(caseId, entry))!.ordinal;
      await save(caseId, assess(first, { kind: "supported" }));
      return caseId;
    };
    await translate('"-2"');
    const caseId = await cite();
    const core = async () => (await author.getTrackScorecard(trackId))!.teaching.core;
    expect((await core()).currentSupport).toBe(1);
    await translate("-2");
    expect((await register(caseId))[1]).toMatchObject({
      eligible: false,
      stale: "snapshot_changed",
    });
    await expect(cite()).rejects.toThrow(/visible span/);
    expect(await core()).toMatchObject({ currentSupport: 0, staleSupport: 1 });
  });

  test("a selected prerequisite and secondary tab bind the exact packet and citation", async () => {
    const prior = await author.upsertTopic({ slug: "prior", title: "Earlier", language: "en" });
    await author.attachTopics(trackId, [prior.slug]);
    await author.addEdge(prior.id, topicId);
    const example = {
      type: "code",
      id: "group",
      language: "js",
      entry: "main.js",
      runnable: true,
      runtime: "node-26",
      mode: "edit-code",
      files: [
        { path: "main.js", code: "require('./worker.js')" },
        { path: "worker.js", code: "start(job)" },
      ],
    };
    const first = (await author.createLesson({
      topicId: prior.id,
      title: "Example",
      blocks: [example],
    }))!;
    for (let i = 0; i < 7; i++)
      await author.createLesson({
        topicId: prior.id,
        title: "Step " + i,
        blocks: blocks("Step " + i),
      });
    const base = await proposal();
    const earlierLessonIds = [first.id];
    const args = { trackId, lessonId, blockId: base.blockId, side: base.side };
    const view = (await author.getLessonReviewView({ ...args, earlierLessonIds }))!;
    const history = (await author.getLessonReviewView({
      ...args,
      cursor: (await author.getLessonReviewView(args))!.admin.nextCursor!,
    }))!;
    const selected = { ...base, earlierLessonIds, snapshot: view.admin.snapshot };
    for (const snapshot of [base.snapshot, history.admin.snapshot])
      await expect(propose([{ ...selected, snapshot }])).rejects.toThrow("snapshot");
    const [normal, focused] = await propose([base, selected]);
    const [a, b] = await check([challenge(normal!), challenge(focused!)]);
    expect((await packet(a!))!.learner).not.toEqual(view.learner);
    const { entry, caseId } = await answer(b!);
    expect((await packet(b!))!.learner).toEqual(view.learner);
    expect((await validity(b!))!).toMatchObject({ partial: true, proposal: { earlierLessonIds } });
    expect(
      (await author.listTrackProbes({ trackId }))!.rows.find((r) => r.versionId === b!.versionId)
        ?.earlierLessonIds,
    ).toEqual(earlierLessonIds);
    const group = history.learner.lessons[0]!;
    const citation = {
      lessonRef: group.ref,
      ref: group.blocks[0]!.ref,
      field: "files[1].code",
      start: 6,
      text: "job",
    };
    entry.parts[0]!.citations = [{ ...citation, field: "files[0].code" }];
    await expect(save(caseId, entry)).rejects.toThrow("visible span");
    entry.parts[0]!.citations = [citation];
    const frozen = (await save(caseId, entry))!;
    await expect(save(caseId, assess(frozen.ordinal, gap()))).rejects.toThrow("complete reading");
    await author.updateLesson(first.id, {
      blocks: [{ ...example, files: [example.files[0], { path: "worker.js", code: "stop(job)" }] }],
    });
    expect((await validity(b!))!.stale).toBe("snapshot_changed");
    await expect(packet(b!)).rejects.toThrow("unavailable");
  });

  test("rechecks cannot use an old stem, skip challenge or keep support after a prerequisite changes", async () => {
    const topic = await author.upsertTopic({ slug: "prior", title: "Earlier", language: "en" });
    await author.attachTopics(trackId, [topic.slug]);
    await author.addEdge(topic.id, topicId);
    const prior = (await author.createLesson({
      topicId: topic.id,
      title: "First",
      blocks: blocks("Jobs need slots."),
    }))!;
    await author.updateLesson(lessonId, { blocks: blocks("Jobs wait for slots.") });
    const { caseId, repair } = await openGap();
    const reused = { ...variant, stem: "What if another facility has free slots?" };
    await propose([{ ...(await proposal()), parts: [{ ...part, ...reused }] }]);
    await author.updateLesson(lessonId, {
      blocks: blocks("Files and all other jobs share the same slots."),
    });
    const plan = await repair();
    await expect(save(caseId, { ...plan, variant: reused })).rejects.toThrow("held out");
    const { probes } = (await save(caseId, plan))!;
    await expect(save(caseId, plan)).rejects.toThrow("already registered");
    expect(await packet({ ...probes![0]!, challengeId: randomUUID() })).toBeUndefined();
    for (const test of probes!) await support(test);
    queries.length = 0;
    expect((await status(caseId)).status).toBe("rechecked");
    expect(queries.filter((q) => q.includes("jsonb_object_agg"))).toHaveLength(1);
    expect(queries.length).toBeLessThan(25);
    await author.updateLesson(prior.id, { blocks: blocks("Other rules apply.") });
    expect((await status(caseId)).status).toBe("open");
    expect((await status(caseId)).checks.map((c) => c.status)).toEqual(["invalid", "invalid"]);
  });

  test("a frozen event with a broken commitment cannot authorize a later judgment", async () => {
    const { caseId, entry } = await answer(await eligible(), true);
    const first = (await save(caseId, entry))!.ordinal;
    await db
      .update(schema.probeEvidence)
      .set({ entry: { ...entry, response: "Rewritten" } })
      .where(eq(schema.probeEvidence.userId, userId));
    await expect(save(caseId, assess(first, { kind: "supported" }))).rejects.toThrow("commitment");
    await expect(register(caseId)).rejects.toThrow("commitment");
  });
});
