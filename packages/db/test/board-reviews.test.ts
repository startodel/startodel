import { randomUUID } from "node:crypto";
import { BOARD_REVIEW_POLICY, boardReviewIdentity, type BoardReviewBatch } from "@startodel/core";
import { createDatabase, forUser, publicReader, type McpCredential } from "@startodel/db";
import { oauthClients, oauthConnections, users } from "@startodel/db/schema";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";

const url = process.env.DATABASE_URL_TEST;
const secret = randomUUID();
const web = { kind: "web", url: "https://future.invalid/private", date: "2099-12-01" };
const git = {
  kind: "git",
  repository: "made/up",
  path: "hidden.md",
  commit: "a".repeat(40),
  line: 42,
};

// Disposable reconstruction of the math route. Even a structurally valid citation can be invented.
const nodes = [
  ["counting", "Count objects"],
  ["arithmetic", "Add and multiply"],
  ["fractions", "Compare fractions and ratios"],
  ["algebra", "Solve an equation"],
  ["functions", "Relate an input to an output"],
  ["geometry", "Describe shapes and compare lengths"],
  ["data", "Summarize data and probability"],
  ["proof", "Justify a claim"],
  ["discrete", "Study graphs and counting"],
  ["calculus", "Analyze change"],
  ["linear", "Solve linear systems"],
  ["model", "Build a mathematical model"],
  ["check", "Check the model against observations"],
] as const;
const edges = [
  ["operations", "counting", "arithmetic", "Combine counted groups."],
  ["parts", "arithmetic", "fractions", "Divide a whole into equal parts."],
  ["unknown", "arithmetic", "algebra", "Represent an unknown."],
  ["depends", "algebra", "functions", "Express a dependence."],
  ["scale", "fractions", "geometry", "Ratios help with scale and similarity."],
  ["frequency", "fractions", "data", "Express relative frequency."],
  ["reason", "geometry", "proof", "Justify a construction."],
  ["count", "proof", "discrete", "Use a proof to justify a counting rule."],
  ["rate", "functions", "calculus", "Compare rates of change."],
  ["system", "algebra", "linear", "Solve simultaneous linear equations."],
  ["fee", "functions", "model", "A fixed fee plus unit cost times quantity already models cost."],
  ["variables", "linear", "model", "Use linear algebra whenever there are multiple variables."],
  ["continuous", "calculus", "model", "Model a changing rate."],
  ["estimate", "data", "model", "Estimate a parameter."],
  ["network", "discrete", "model", "Represent a network."],
  ["validate", "model", "check", "Check predictions."],
] as const;
const batch = (baseRevision: number, ...ops: unknown[]) => ({
  requestId: randomUUID(),
  baseRevision,
  ops,
});

type Boards = ReturnType<typeof forUser>["boards"];
async function mathBoard(boards: Boards) {
  const { id } = await boards.create({ requestId: randomUUID(), name: "Math" });
  await boards.apply(
    id,
    batch(
      0,
      ...nodes.map(([id, label], i) => ({
        op: "addNode",
        id,
        kind: "step",
        x: i * 320,
        y: 0,
        content: {
          label,
          explanation: label,
          presenterNote: "secret cue",
          evidence:
            id === "geometry" ? { kind: "observation", source: git } : { kind: "editorial" },
        },
      })),
    ),
    "session",
  );
  await boards.apply(
    id,
    batch(
      1,
      ...edges.map(([id, from, to, explanation]) => ({
        op: "addEdge",
        id,
        kind: "conditional",
        from,
        to,
        content: {
          label: id,
          explanation,
          evidence: id === "scale" ? { kind: "instruction", source: web } : { kind: "editorial" },
        },
      })),
    ),
    "session",
  );
  await boards.apply(
    id,
    batch(
      2,
      ...nodes.map(([target, label]) => ({
        op: "addFocusStep",
        id: "show-" + target,
        label,
        targetId: target === "geometry" ? "scale" : target,
      })),
    ),
    "session",
  );
  return id;
}

describe.skipIf(!url)("private Board review receipts", () => {
  let db: ReturnType<typeof createDatabase>;
  let owner: string, visitor: string, id: string;
  let boards: Boards, credential: McpCredential;
  let reviews: ReturnType<Boards["reviewsForCredential"]>;
  const account = (user: string, key = secret) => forUser(db, user, undefined, undefined, key);
  beforeEach(async () => {
    db = createDatabase(url!);
    const rows = await db
      .insert(users)
      .values(["owner", "visitor"].map((login) => ({ login, handle: randomUUID() })))
      .returning();
    owner = rows[0]!.id;
    visitor = rows[1]!.id;
    boards = account(owner).boards;
    credential = { kind: "token", id: (await account(owner).mcpTokens.create("Reviewer")).id };
    reviews = boards.reviewsForCredential(credential);
    id = await mathBoard(boards);
  });
  afterEach(async () => {
    vi.unstubAllEnvs();
    try {
      await db.$client.query("delete from users where id=any($1)", [[owner, visitor]]);
    } finally {
      await db.$client.end();
    }
  });

  async function state() {
    const { items } = (await reviews.read(id))!;
    return Object.fromEntries(items.map((item) => [item.id, item]));
  }
  type Finding = BoardReviewBatch["findings"][number];
  async function request(...entries: [string, Finding["assessment"], string][]) {
    const items = await state();
    return {
      requestId: randomUUID(),
      findings: entries.map(([id, assessment, reason]) => ({
        id,
        token: items[id]!.token,
        assessment,
        reason,
      })),
    };
  }
  const scale = () => request(["scale", "acceptable", "A recommendation for similarity only."]);
  const apply = (revision: number, ...ops: unknown[]) =>
    boards.apply(id, batch(revision, ...ops), "session");
  const receipts = async () =>
    (
      await db.$client.query(
        "select * from board_reviews where user_id=$1 and board_id=$2 order by ordinal",
        [owner, id],
      )
    ).rows;

  test("readers protect details across ordinary edits, removal, undo and publication between releases", async () => {
    const agent = boards.forCredential(credential);
    const details = [{ type: "code", text: "  literal" }];
    const add = batch(3, {
      op: "addNode",
      id: "example",
      kind: "step",
      content: {
        label: "Example",
        explanation: "Try it",
        details,
        evidence: { kind: "editorial" },
      },
    });
    const disabled = { code: "DETAILS_DISABLED", field: "content.details" };
    const undo = (targetRevision: number) => ({ op: "undo", targetRevision });
    const remove = { op: "removeNode", id: "example" };
    const last = async () => (await agent.read(id))!.document.nodes.at(-1)!.content;
    vi.stubEnv("TEST_BOARD_DETAILS_WRITES", "1");
    expect(await agent.apply(id, add)).toMatchObject({ revision: 4 });
    const review = (await boards.publications(id))!.preview!.review;
    const publish = () => boards.publish(id, { review, confirm: true, acceptTerms: true });
    vi.stubEnv("TEST_BOARD_DETAILS_WRITES", "0");
    expect(await agent.apply(id, add)).toMatchObject({ replayed: true, revision: 4 });
    await expect(agent.apply(id, { ...add, ops: [remove] })).rejects.toThrow("REQUEST_REUSED");
    await expect(apply(4, undo(4))).rejects.toMatchObject(disabled);
    await expect(apply(4, remove)).rejects.toMatchObject(disabled);
    await expect(publish()).rejects.toMatchObject(disabled);
    expect(await boards.publications(id)).toMatchObject({ items: [], accepted: false });
    expect((await last()).details).toEqual(details);
    vi.stubEnv("TEST_BOARD_DETAILS_WRITES", "1");
    const issued = (await publish())!;
    vi.stubEnv("TEST_BOARD_DETAILS_WRITES", "0");
    expect(await publish()).toEqual(issued);
    expect(await apply(4, { op: "editNode", id: "example", content: { label: "Edited" } })).toEqual(
      { revision: 5 },
    );
    expect(await last()).toMatchObject({ label: "Edited", details });
    expect(await apply(5, undo(5))).toEqual({ revision: 6 });
    expect(await last()).toMatchObject({ label: "Example", details });
    vi.stubEnv("TEST_BOARD_DETAILS_WRITES", "1");
    await apply(6, remove);
    vi.stubEnv("TEST_BOARD_DETAILS_WRITES", "0");
    await expect(apply(7, undo(7))).rejects.toMatchObject(disabled);
    expect((await boards.read(id))!.revision).toBe(7);
    expect(
      (await publicReader(db).boardVersion(issued.versionId))!.nodes.at(-1)!.content.details,
    ).toEqual(details);
    vi.stubEnv("TEST_BOARD_DETAILS_WRITES", "1");
    expect(await apply(7, undo(7))).toEqual({ revision: 8 });
    expect((await last()).details).toEqual(details);
  });

  test("visual previews validate without receipts and readers protect new data only", async () => {
    const agent = boards.forCredential(credential);
    const details = [{ type: "measure", variant: "fact", label: "Scale", value: 2, unit: "×" }];
    const edit = { op: "editEdge", id: "scale", content: { details } };
    const write = batch(3, edit);
    const preview = { ...write, dryRun: true };
    const initial = await agent.read(id);
    const history = await boards.history(id);
    const other = account(visitor);
    const token = await other.mcpTokens.create("Visitor");
    expect(
      await other.boards.forCredential({ kind: "token", id: token.id }).apply(id, preview),
    ).toBeUndefined();
    vi.stubEnv("TEST_BOARD_VISUAL_WRITES", "0");
    const disabled = { code: "VISUALS_DISABLED", field: "content.details" };
    expect(await agent.apply(id, preview)).toMatchObject({
      dryRun: true,
      revision: 3,
      writeBlocked: disabled.code,
      items: [{ id: "scale", detailBlocks: 1 }],
    });
    await expect(agent.apply(id, write)).rejects.toMatchObject(disabled);
    await expect(apply(3, edit)).rejects.toMatchObject(disabled);
    expect(await agent.read(id)).toEqual(initial);
    expect(await boards.history(id)).toEqual(history);
    const before = await state();
    vi.stubEnv("TEST_BOARD_VISUAL_WRITES", "1");
    expect(await agent.apply(id, preview)).toMatchObject({
      dryRun: true,
      revision: 3,
      writeBlocked: null,
    });
    expect(await agent.apply(id, write)).toEqual({ revision: 4, replayed: false });
    await expect(agent.apply(id, preview)).rejects.toThrow("REQUEST_REUSED");
    const after = await state();
    expect(after.scale!.token).not.toBe(before.scale!.token);
    expect(after["show-geometry"]!.token).not.toBe(before["show-geometry"]!.token);
    expect(after.geometry!.token).toBe(before.geometry!.token);
    const publish = {
      review: (await boards.publications(id))!.preview!.review,
      confirm: true,
      acceptTerms: true,
    };
    vi.stubEnv("TEST_BOARD_VISUAL_WRITES", "0");
    expect(await agent.apply(id, write)).toEqual({ revision: 4, replayed: true });
    await expect(boards.publish(id, publish)).rejects.toMatchObject(disabled);
    await expect(apply(4, { op: "undo", targetRevision: 4 })).rejects.toMatchObject(disabled);
    await expect(apply(4, { ...edit, content: { details: null } })).rejects.toMatchObject(disabled);
    const remove = batch(
      4,
      { op: "removeFocusStep", id: "show-geometry" },
      { op: "removeEdge", id: "scale" },
    );
    await expect(agent.apply(id, remove)).rejects.toMatchObject(disabled);
    expect(await agent.apply(id, { ...remove, dryRun: true })).toMatchObject({
      writeBlocked: disabled.code,
    });
    expect(await apply(4, { ...edit, content: { label: "Compare" } })).toEqual({ revision: 5 });
    vi.stubEnv("TEST_BOARD_VISUAL_WRITES", "1");
    const proposal = (await boards.publications(id))!.preview!;
    const issue = { ...publish, review: proposal.review };
    const version = (await boards.publish(id, issue))!;
    await apply(5, { ...edit, content: { details: null } });
    vi.stubEnv("TEST_BOARD_VISUAL_WRITES", "0");
    await expect(apply(6, { op: "undo", targetRevision: 6 })).rejects.toMatchObject(disabled);
    expect(await boards.publish(id, issue)).toEqual(version);
    expect(
      (await publicReader(db).boardVersion(version.versionId))!.edges[4]!.content.details,
    ).toEqual(details);
  });

  test("a change to a table cell or a comparison invalidates its claim and focus review", async () => {
    vi.stubEnv("TEST_BOARD_VISUAL_WRITES", "1");
    const change = (after: string, length: number) => ({
      op: "editEdge",
      id: "scale",
      content: {
        details: [
          { type: "compare", variant: "before-after", before: "Original", after },
          {
            type: "tabular",
            variant: "table",
            heading: "Side",
            columns: [{ label: "Length", unit: "cm" }],
            rows: [{ label: "AB", values: [length] }],
          },
        ],
      },
    });
    await apply(3, change("Scaled", 6));
    const initial = await state();
    await apply(4, change("Scaled", 7));
    const cell = await state();
    await apply(5, change("Enlarged", 7));
    const description = await state();
    for (const key of ["scale", "show-geometry"]) {
      expect(initial[key]!.token).not.toBe(cell[key]!.token);
      expect(cell[key]!.token).not.toBe(description[key]!.token);
    }
    expect(initial.geometry!.token).toBe(description.geometry!.token);
  });

  test("new event times and branch outcomes invalidate the edge and its focus review", async () => {
    vi.stubEnv("TEST_BOARD_VISUAL_WRITES", "1");
    const change = (at: string, text: string) => ({
      op: "editEdge",
      id: "scale",
      content: {
        details: [
          {
            type: "sequence",
            variant: "timeline",
            spacing: "ordinal",
            events: [
              { at: "10:00", label: "Measure" },
              { at, label: "Compare" },
            ],
          },
          {
            type: "relation",
            variant: "decision",
            question: "Same lengths?",
            branches: [
              { label: "Yes", text },
              { label: "No", text: "Find the ratio" },
            ],
          },
        ],
      },
    });
    await apply(3, change("10:30", "Same size"));
    const old = await scale();
    const before = await state();
    await apply(4, change("11:00", "Same size"));
    const time = await state();
    await expect(reviews.record(id, old)).rejects.toMatchObject({ code: "STALE", field: "scale" });
    await apply(5, change("11:00", "No rescaling"));
    const result = await state();
    for (const key of ["scale", "show-geometry"]) {
      expect(before[key]!.token).not.toBe(time[key]!.token);
      expect(time[key]!.token).not.toBe(result[key]!.token);
    }
    expect(before.geometry!.token).toBe(result.geometry!.token);
  });

  test("marker, intent, share and status changes independently obsolete a review", async () => {
    vi.stubEnv("TEST_BOARD_VISUAL_WRITES", "1");
    const range = { type: "measure", variant: "range", min: -1, max: 1, unit: "m", marker: 0 };
    const note = { type: "accent", variant: "callout", intent: "takeaway", text: "One sample." };
    const share = (part: number) => ({
      type: "measure",
      variant: "share",
      total: 3,
      unit: "cm",
      items: [
        { label: "A", value: part },
        { label: "B", value: 3 - part },
      ],
    });
    const status = (value: string) => ({
      type: "accent",
      variant: "checklist",
      items: [{ label: "Measured", status: value }],
    });
    let rev = 3;
    for (const details of [
      [range, note],
      [{ ...range, marker: 1 }, note],
      [
        { ...range, marker: 1 },
        { ...note, intent: "caution" },
      ],
      [share(1), status("met")],
      [share(2), status("met")],
      [share(2), status("unknown")],
    ]) {
      const before = await state();
      const old = await scale();
      await apply(rev++, { op: "editEdge", id: "scale", content: { details } });
      const after = await state();
      for (const key of ["scale", "show-geometry"])
        expect(after[key]!.token).not.toBe(before[key]!.token);
      expect(after.geometry!.token).toBe(before.geometry!.token);
      await expect(reviews.record(id, old)).rejects.toMatchObject({
        code: "STALE",
        field: "scale",
      });
    }
  });

  test("rich edits preserve exact legacy and rich Lesson pins across replay, human edits, clear and undo", async () => {
    vi.stubEnv("TEST_BOARD_DETAILS_WRITES", "1");
    vi.stubEnv("TEST_BOARD_VISUAL_WRITES", "1");
    const details = [
      { type: "list", ordered: false, items: ["Draw two similar triangles."] },
      { type: "measure", variant: "fact", label: "Scale", value: 2, unit: "×" },
      {
        type: "tabular",
        variant: "key-value",
        items: [{ label: "Side AB", text: "3 cm to 6 cm" }],
      },
    ];
    const beforeDetails = (await boards.publications(id))!.preview!;
    const legacy = (await boards.publish(id, {
      review: beforeDetails.review,
      confirm: true,
      acceptTerms: true,
    }))!;
    const edit = { op: "editEdge", id: "scale", content: { details } };
    const diagram = [
      { type: "sequence", variant: "steps", items: [{ label: "Measure" }, { label: "Compare" }] },
      {
        type: "relation",
        variant: "hierarchy",
        parent: "Shapes",
        children: ["Triangles", "Circles"],
      },
    ];
    const readings = [
      {
        type: "measure",
        variant: "range",
        min: 0,
        max: 10,
        unit: "cm",
        marker: 0,
        band: { min: 3, max: 6 },
      },
      { type: "accent", variant: "callout", text: "Lengths are in centimetres." },
    ];
    const parts = [
      {
        type: "measure",
        variant: "share",
        total: 3,
        unit: "cm",
        items: [
          { label: "AB", value: 2 },
          { label: "BC", value: 1 },
        ],
      },
      { type: "accent", variant: "checklist", items: [{ label: "Length checked", status: "met" }] },
    ];
    const rich = batch(
      3,
      edit,
      { op: "editNode", id: "geometry", content: { details: diagram } },
      { op: "editNode", id: "fractions", content: { details: parts } },
      { op: "editNode", id: "data", content: { details: readings } },
    );
    const agent = boards.forCredential(credential);
    await agent.apply(id, rich);
    expect(await agent.apply(id, rich)).toMatchObject({ replayed: true, revision: 4 });
    await expect(
      agent.apply(id, { ...rich, ops: [{ ...edit, content: { details: null } }] }),
    ).rejects.toThrow("REQUEST_REUSED");
    const snapshot = (await boards.publications(id))!.preview!;
    expect(snapshot.snapshot.edges[4]!.content.details).toEqual(details);
    expect(snapshot.snapshot.nodes[5]!).toMatchObject({ id: "n5", content: { details: diagram } });
    expect(snapshot.snapshot.nodes[2]!.content.details).toEqual(parts);
    expect(snapshot.snapshot.nodes[6]!.content.details).toEqual(readings);
    expect(snapshot.review).not.toEqual(beforeDetails.review);
    expect(await publicReader(db).boardVersion(legacy.versionId)).toEqual(beforeDetails.snapshot);
    expect(beforeDetails.snapshot.edges[4]!.content).not.toHaveProperty("details");
    await reviews.record(id, await scale());
    const { versionId } = (await boards.publish(id, { review: snapshot.review, confirm: true }))!;
    const author = account(visitor);
    const topic = await author.upsertTopic({ slug: "similarity", title: "Similarity" });
    const blocks = [legacy.versionId, versionId].map((versionId, i) => ({
      type: "board" as const,
      id: "example" + i,
      title: "Scale",
      caption: "Compare",
      versionId,
    }));
    const lesson = (await author.createLesson({ topicId: topic.id, title: "Compare", blocks }))!;
    await apply(4, { ...edit, content: { label: "Scale" } });
    const read = async () => (await agent.read(id))!.document.edges[4]!.content;
    expect(await read()).toEqual({
      label: "Scale",
      explanation: edges[4][3],
      details,
      evidence: { kind: "instruction" },
    });
    await agent.apply(id, batch(5, { ...edit, content: { details: null } }));
    expect(await read()).not.toHaveProperty("details");
    expect((await state()).scale!.latest?.stale).toBe(true);
    expect(await publicReader(db).boardVersion(versionId)).toEqual(snapshot.snapshot);
    expect(await publicReader(db).boardVersion(legacy.versionId)).toEqual(beforeDetails.snapshot);
    expect((await author.getLesson(lesson.id))!.blocks).toEqual(blocks);
    await apply(6, { op: "undo", targetRevision: 6 });
    expect((await read()).details).toEqual(details);
    vi.stubEnv("TEST_BOARD_VISUAL_WRITES", "0");
    await boards.revoke(id, { versionId });
    expect(await publicReader(db).boardVersion(versionId)).toBeUndefined();
    expect(await publicReader(db).boardVersion(legacy.versionId)).toEqual(beforeDetails.snapshot);
    expect((await author.getLesson(lesson.id))!.blocks).toEqual(blocks);
  });

  test("reflow keeps review identities current through selective undo", async () => {
    await reviews.record(id, await scale());
    const before = await state();
    const receipt = await boards.forCredential(credential).compact(id, {
      baseRevision: 3,
      requestId: randomUUID(),
      targetAspect: "16:9",
    });
    expect(receipt).toMatchObject({ status: "compacted", revision: 4 });
    expect(await state()).toEqual(before);
    expect((await state()).scale!.latest).toMatchObject({ revision: 3, stale: false });
    await apply(4, { op: "undo", targetRevision: 4 });
    expect(await state()).toEqual(before);
  });

  test("the reviewer supplies the judgments, including uncertainty, without any source attestation", async () => {
    const before = await boards.read(id);
    const history = await boards.history(id);
    const preview = (await boards.publications(id))!.preview!;
    expect((await reviews.read(id))?.items).toHaveLength(42);
    expect((await state()).geometry!.latest).toBeNull();
    const report = await request(
      ["scale", "acceptable", "This is a recommendation for scale and similarity."],
      ["geometry", "uncertain", "Cannot establish the claimed citation."],
      ["fee", "acceptable", "Fixed fee + unit cost × quantity is already a model."],
      ["variables", "revise", "Multiple variables alone do not imply a linear system."],
      ["show-geometry", "acceptable", "Visit the example after ratios."],
    );
    await reviews.record(id, report);
    const items = await state();
    for (const { id, assessment } of report.findings)
      expect(items[id]!.latest).toEqual({
        policy: BOARD_REVIEW_POLICY,
        revision: 3,
        stale: false,
        agentAssessment: assessment,
        sourceReading: "unattested",
      });
    expect(await boards.read(id)).toEqual(before);
    expect(await boards.history(id)).toEqual(history);
    expect((await boards.publications(id))!.preview).toEqual(preview);
    const stored = await receipts();
    expect(stored[0].subject).toMatchObject({
      evidence: { source: web },
      to: { evidence: { source: git } },
    });
    expect(JSON.stringify(stored)).not.toContain("secret cue");
    expect(JSON.stringify(stored)).not.toContain(credential.id);
    expect(
      JSON.stringify([items, history, await boards.forCredential(credential).read(id), preview]),
    ).not.toMatch(/secret cue|hidden.md|future.invalid|Cannot establish|presenterNote/);

    const { versionId } = (await boards.publish(id, {
      review: preview.review,
      confirm: true,
      acceptTerms: true,
    }))!;
    const author = account(visitor);
    const topic = await author.upsertTopic({ slug: "math", title: "Math" });
    const lesson = (await author.createLesson({
      topicId: topic.id,
      title: "Route",
      blocks: [{ type: "board", id: "route", title: "Math", caption: "Explore", versionId }],
    }))!;
    expect(await reviews.read(versionId)).toBeUndefined();
    await apply(
      3,
      { op: "editEdge", id: "scale", content: { explanation: "All geometry requires fractions." } },
      {
        op: "editEdge",
        id: "variables",
        content: { explanation: "Use linear algebra for a linear system." },
      },
    );
    expect((await state()).scale!.latest?.stale).toBe(true);
    await reviews.record(
      id,
      await request(
        ["scale", "revise", "Recognizing a triangle does not require fractions."],
        ["variables", "acceptable", "The recommendation now specifies a linear system."],
      ),
    );
    const changed = await state();
    expect(changed.scale!.latest).toMatchObject({ agentAssessment: "revise", stale: false });
    expect(changed.variables!.latest).toMatchObject({
      agentAssessment: "acceptable",
      stale: false,
    });
    expect(changed["show-geometry"]!.latest?.stale).toBe(true);
    expect(changed.fee!.latest?.stale).toBe(false);
    expect(await publicReader(db).boardVersion(versionId)).toEqual(preview.snapshot);
    expect(await author.getLesson(lesson.id)).toMatchObject({ revision: 1, blocks: lesson.blocks });
    expect(JSON.stringify([preview.snapshot, lesson.blocks])).not.toMatch(
      /agentAssessment|board-claims|secret cue|future.invalid|hidden.md|Cannot establish/,
    );
    await apply(4, { op: "undo", targetRevision: 4 });
    // The latest critique is now stale. Do not silently resurrect the earlier endorsement.
    expect((await state()).scale!.latest).toMatchObject({ agentAssessment: "revise", stale: true });
  });

  test("a drag keeps reviews valid while a destination edit, reconnect, source or order change stales them", async () => {
    const report = await request(
      ["scale", "acceptable", "Only for scale."],
      ["show-geometry", "acceptable", "Focus the example."],
      ["geometry", "uncertain", "Citation not read."],
      ["show-model", "acceptable", "Introduce a model."],
    );
    await reviews.record(id, report);
    const initial = await state();
    await apply(3, { op: "moveNode", id: "geometry", x: 42, y: 17 });
    expect(await state()).toEqual(initial);
    const again = { ...report, requestId: randomUUID() };
    expect(await reviews.record(id, again)).toMatchObject({ revision: 4, replayed: false });
    const old = await request(
      ["fee", "acceptable", "A simple model."],
      ["scale", "acceptable", "Only for scale."],
    );
    await apply(4, { op: "editNode", id: "geometry", content: { label: "Construct a triangle" } });
    for (const item of ["scale", "geometry", "show-geometry"])
      expect((await state())[item]!.latest?.stale).toBe(true);
    await expect(reviews.record(id, old)).rejects.toMatchObject({ code: "STALE", field: "scale" });
    expect((await state()).fee!.latest).toBeNull();
    expect(await reviews.record(id, report)).toMatchObject({ revision: 3, replayed: true });
    const updated = await scale();
    await reviews.record(id, updated);
    // An ordinary edge edit can commit from a base predating the destination edit.
    await boards
      .forCredential(credential)
      .apply(id, batch(4, { op: "editEdge", id: "scale", to: "proof" }));
    expect((await state()).scale!.latest?.stale).toBe(true);
    await expect(reviews.record(id, { ...updated, requestId: randomUUID() })).rejects.toThrow(
      "STALE",
    );
    const fresh = await request(
      ["scale", "revise", "Now targets proof."],
      ["show-geometry", "revise", "Wrong target."],
    );
    await reviews.record(id, fresh);
    await apply(6, { op: "editFocusStep", id: "show-geometry", index: 0 });
    const reordered = await state();
    expect(reordered["show-geometry"]!.latest?.stale).toBe(true);
    expect(reordered["show-model"]!.latest?.stale).toBe(true);
    expect(reordered.scale!.latest?.stale).toBe(false);
    await apply(7, {
      op: "editEdge",
      id: "scale",
      content: { evidence: { kind: "instruction", source: { ...web, locator: "p.4" } } },
    });
    expect((await state()).scale!.latest?.stale).toBe(true);
    expect(
      (await receipts()).find(
        (row) => row.request_id === fresh.requestId && row.item_id === "scale",
      ).subject.evidence.source,
    ).toEqual(web);
    await apply(
      8,
      { op: "removeFocusStep", id: "show-geometry" },
      { op: "removeEdge", id: "scale" },
    );
    expect((await state()).scale).toBeUndefined();
    await expect(reviews.record(id, { ...fresh, requestId: randomUUID() })).rejects.toThrow(
      "STALE",
    );
  });

  test("an assessment racing a destination edit can only be rejected or become stale", async () => {
    const input = await scale();
    const [review, edit] = await Promise.allSettled([
      reviews.record(id, input),
      apply(3, {
        op: "editNode",
        id: "geometry",
        content: { evidence: { kind: "observation", source: { ...git, line: 43 } } },
      }),
    ]);
    expect(edit).toMatchObject({ status: "fulfilled", value: { revision: 4 } });
    if (review.status === "fulfilled") {
      expect(review.value).toMatchObject({ revision: 3 });
      expect((await state()).scale!.latest?.stale).toBe(true);
      expect((await receipts())[0].subject.to.evidence.source).toEqual(git);
    } else {
      expect(review.reason).toMatchObject({ code: "STALE", field: "scale" });
      expect(await receipts()).toEqual([]);
    }
  });

  test("concurrent retries, foreign access, actor binding, rotation and Token revocation", async () => {
    const input = await scale();
    const results = await Promise.all([reviews.record(id, input), reviews.record(id, input)]);
    expect(results.map((r) => r?.replayed)).toEqual(expect.arrayContaining([false, true]));
    expect(await receipts()).toHaveLength(1);
    const sibling = boards.reviewsForCredential({
      kind: "token",
      id: (await account(owner).mcpTokens.create("Other")).id,
    });
    await expect(sibling.record(id, input)).rejects.toThrow("REQUEST_REUSED");
    await expect(sibling.record(id, { ...input, requestId: randomUUID() })).rejects.toThrow(
      "STALE",
    );
    await expect(
      reviews.record(id, { ...input, findings: [{ ...input.findings[0], reason: "Different" }] }),
    ).rejects.toThrow("REQUEST_REUSED");
    const other = await mathBoard(boards);
    await expect(reviews.record(other, input)).rejects.toThrow("STALE");
    const foreign = {
      kind: "token" as const,
      id: (await account(visitor).mcpTokens.create("Visitor")).id,
    };
    for (const wrong of [
      boards.reviewsForCredential(foreign),
      account(visitor).boards.reviewsForCredential(foreign),
    ]) {
      expect(await wrong.read(id)).toBeUndefined();
      expect(await wrong.record(id, input)).toBeUndefined();
    }
    const rotated = account(owner, randomUUID()).boards.reviewsForCredential(credential);
    expect((await rotated.read(id))!.items.find((x) => x.id === "scale")!.latest?.stale).toBe(
      false,
    );
    await expect(rotated.record(id, { ...input, requestId: randomUUID() })).rejects.toThrow(
      "STALE",
    );
    await account(owner).mcpTokens.revoke(credential.id);
    expect(await reviews.read(id)).toBeUndefined();
    expect(await reviews.record(id, input)).toBeUndefined();
    expect(await reviews.record(id, { ...input, requestId: randomUUID() })).toBeUndefined();
    expect(await receipts()).toHaveLength(1);
  });

  test("the existing Connection must be exchanged, active and still owned on read and retry", async () => {
    const redirectUri = "https://example.test/return";
    const [client] = await db
      .insert(oauthClients)
      .values({ redirectUris: [redirectUri], authMethod: "none" })
      .returning();
    const [grant] = await db
      .insert(oauthConnections)
      .values({
        userId: owner,
        clientId: client!.id,
        redirectUri,
        resource: "https://example.test/mcp",
        challenge: randomUUID(),
        codeHash: randomUUID(),
      })
      .returning();
    reviews = boards.reviewsForCredential({ kind: "oauth", id: grant!.id });
    try {
      expect(await reviews.read(id)).toBeUndefined();
      await db.$client.query(
        "update oauth_connections set exchanged_at=now() where user_id=$1 and id=$2",
        [owner, grant!.id],
      );
      const input = await scale();
      expect(await reviews.record(id, input)).toMatchObject({ revision: 3, replayed: false });
      await account(owner).connections.revoke(grant!.id);
      expect(await reviews.read(id)).toBeUndefined();
      expect(await reviews.record(id, input)).toBeUndefined();
    } finally {
      await db.$client.query("delete from oauth_connections where user_id=$1 and id=$2", [
        owner,
        grant!.id,
      ]);
      await db.$client.query("delete from oauth_clients where id=$1", [client!.id]);
    }
  });

  test("a focus step on a full edge still fits the 64 KiB PostgreSQL review subject", async () => {
    vi.stubEnv("TEST_BOARD_DETAILS_WRITES", "1");
    // All three claims carry 6 KiB of details. Maximize JSON escaping,
    // multibyte citation text and the spaces PostgreSQL adds between items.
    const key = (n: number) => ("item" + n).padEnd(40, "x");
    const details = Array.from({ length: 8 }, () => ({
      type: "list",
      ordered: false,
      items: Array(8).fill("a".repeat(87)),
    }));
    details[0]!.items[0] += "x".repeat(6144 - Buffer.byteLength(JSON.stringify(details)));
    const label = "\u0001".repeat(64);
    const content = {
      label,
      explanation: "\u0001".repeat(400),
      details,
      evidence: {
        kind: "observation",
        source: { ...web, url: "http://a/" + "字".repeat(2039), locator: "\u0001".repeat(160) },
      },
    };
    const board = await boards.create({ name: "Full Board", requestId: randomUUID() });
    const agent = boards.forCredential(credential);
    await agent.apply(
      board.id,
      batch(
        0,
        { op: "addNode", id: key(0), kind: "question", content },
        { op: "addNode", id: key(1), kind: "question", content },
        { op: "addEdge", id: key(2), kind: "conditional", from: key(0), to: key(1), content },
      ),
    );
    const steps = Array.from({ length: 32 }, (_, i) => ({
      op: "addFocusStep",
      id: key(i + 3),
      targetId: key(2),
      label,
    }));
    await agent.apply(board.id, batch(1, ...steps));
    const step = (await reviews.read(board.id))!.items.at(-1)!;
    expect(step.type).toBe("focusStep");
    expect(
      await reviews.record(board.id, {
        requestId: randomUUID(),
        findings: [
          { id: step.id, token: step.token, assessment: "uncertain", reason: "Synthetic" },
        ],
      }),
    ).toMatchObject({ revision: 2 });

    // A full ordered list per step would now exceed the PostgreSQL check.
    // Fill the remaining document with the same worst-case escaped labels.
    const before = (await boards.read(board.id))!.document;
    const bytes = (value: unknown) => Buffer.byteLength(JSON.stringify(value));
    const left = 128 * 1024 - bytes(before);
    const extra = Math.floor(left / (bytes(before.focusSteps[0]) + 1));
    const more = Array.from({ length: extra }, (_, i) => ({ ...steps[0]!, id: key(35 + i) }));
    for (let i = 0; i < extra; i += 32)
      await agent.apply(board.id, batch(2 + i / 32, ...more.slice(i, i + 32)));
    const full = (await boards.read(board.id))!;
    expect(full.document.focusSteps.length).toBeGreaterThan(150);
    expect(bytes(full.document)).toBeGreaterThan(127 * 1024);
    await expect(
      agent.apply(
        board.id,
        batch(
          full.revision,
          { op: "editFocusStep", id: step.id, index: 0 },
          { ...steps[0], id: key(35 + extra) },
        ),
      ),
    ).rejects.toThrow("INVALID_GRAPH_OR_LIMIT");
    expect(await boards.read(board.id)).toEqual(full);

    const { items } = (await reviews.read(board.id))!;
    expect(items.find((item) => item.id === step.id)?.latest?.stale).toBe(true);
    const findings = items
      .slice(-32)
      .map(({ id, token }) => ({ id, token, assessment: "uncertain", reason: "Synthetic" }));
    await reviews.record(board.id, { requestId: randomUUID(), findings });
    expect(
      (await reviews.read(board.id))!.items
        .slice(-32)
        .every((item) => item.latest?.stale === false),
    ).toBe(true);
    const { preview } = (await boards.publications(board.id))!;
    const { versionId } = (await boards.publish(board.id, {
      review: preview!.review,
      confirm: true,
      acceptTerms: true,
    }))!;
    const author = account(visitor);
    const topic = await author.upsertTopic({ slug: "routes", title: "Routes" });
    const blocks = [
      {
        type: "board" as const,
        id: "path",
        title: "Route",
        caption: "Follow the steps",
        versionId,
      },
    ];
    const lesson = (await author.createLesson({ topicId: topic.id, title: "Read", blocks }))!;
    await boards.apply(
      board.id,
      batch(full.revision, { op: "undo", targetRevision: full.revision }),
      "session",
    );
    expect((await boards.read(board.id))!.document.focusSteps.length).toBeLessThan(
      full.document.focusSteps.length,
    );
    expect((await publicReader(db).boardVersion(versionId))!.steps).toHaveLength(
      full.document.focusSteps.length,
    );
    expect((await author.getLesson(lesson.id))!.blocks).toEqual(blocks);
  });

  test("PostgreSQL enforces composite ownership, limits and append-only receipts until cascade", async () => {
    await reviews.record(id, await scale());
    const [row] = await receipts();
    const copy = (user: string, subject: unknown, policy = BOARD_REVIEW_POLICY) =>
      db.$client.query(
        `insert into board_reviews(user_id,board_id,request_id,item_id,revision,agent,request_hash,policy,identity,subject,assessment,reason)
       select $1,board_id,gen_random_uuid(),item_id,revision,agent,request_hash,$2,$6,$3,assessment,reason
       from board_reviews where user_id=$4 and board_id=$5`,
        [user, policy, subject, owner, id, boardReviewIdentity(row.subject, policy)],
      );
    await expect(copy(visitor, row.subject)).rejects.toMatchObject({ code: "23503" });
    await expect(copy(owner, { ...row.subject, label: "x".repeat(65536) })).rejects.toMatchObject({
      code: "23514",
    });
    await expect(copy(owner, {})).rejects.toMatchObject({ code: "23514" });
    await copy(owner, row.subject, "board-claims/v1");
    expect((await state()).scale!.latest).toMatchObject({
      policy: "board-claims/v1",
      stale: true,
      sourceReading: "unattested",
    });
    for (const statement of [
      "update board_reviews set assessment='revise'",
      "delete from board_reviews",
    ])
      await expect(
        db.$client.query(statement + " where user_id=$1 and board_id=$2", [owner, id]),
      ).rejects.toMatchObject({ code: "23514" });
    expect(await receipts()).toHaveLength(2);
    await db.$client.query("delete from users where id=$1", [owner]);
    expect(await receipts()).toEqual([]);
  });
});
