import { randomUUID } from "node:crypto";
import { applyBoardBatch, type BoardDocument, BoardGraphBatch } from "@startodel/core";
import { createDatabase, forUser, publicReader } from "@startodel/db";
import { users } from "@startodel/db/schema";
import { sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";

const url = process.env.DATABASE_URL_TEST;
const content = { label: "Plan", explanation: "Identify a goal", evidence: { kind: "editorial" } };
const add = (id: string) => ({ op: "addNode", kind: "step", id, content, x: 10, y: 20 });
const batch = (baseRevision: number, ...ops: unknown[]) => ({
  baseRevision,
  requestId: randomUUID(),
  ops,
});
const insert =
  "insert into board_changes(user_id,board_id,revision,base_revision,request_id,ops) values ($1,$2,1,0,$3,$4)";

describe.skipIf(!url)("private Board storage", () => {
  let db: ReturnType<typeof createDatabase>;
  let owner: string, visitor: string;
  let boards: ReturnType<typeof forUser>["boards"];
  beforeEach(async () => {
    db = createDatabase(url!);
    const rows = await db
      .insert(users)
      .values(["owner", "visitor"].map((login) => ({ login, handle: randomUUID() })))
      .returning();
    owner = rows[0]!.id;
    visitor = rows[1]!.id;
    boards = forUser(db, owner).boards;
  });
  afterEach(async () => {
    try {
      await db.$client.query("delete from users where id=any($1)", [[owner, visitor]]);
    } finally {
      await db.$client.end();
    }
  });

  test("a layout requires the exact locked head and a live credential even for no-op retries", async () => {
    const { id } = await boards.create({ name: "Layout", requestId: randomUUID() });
    const tokens = forUser(db, owner).mcpTokens;
    const token = await tokens.create("Desktop");
    const agent = boards.forCredential({ kind: "token", id: token.id });
    const sibling = boards.forCredential({ kind: "token", id: (await tokens.create("Other")).id });
    const wrong = boards.forCredential({
      kind: "token",
      id: (await forUser(db, visitor).mcpTokens.create("Foreign")).id,
    });
    const input = (baseRevision: number) => ({
      requestId: randomUUID(),
      baseRevision,
      targetAspect: "16:9",
    });
    const write = (request: unknown) => boards.apply(id, request, "session");
    const empty = input(0);
    expect(await wrong.compact(id, empty)).toBeUndefined();
    const noop = await agent.compact(id, empty);
    expect(noop).toMatchObject({ revision: 0, status: "unchanged", moved: 0, replayed: false });
    expect(await boards.history(id)).toEqual({ revision: 0, items: [] });
    // The trigger also catches a previous writer that cannot see no-op receipts.
    await expect(
      db.$client.query(insert, [owner, id, empty.requestId, "[]"]),
    ).rejects.toMatchObject({ code: "23505" });
    await expect(
      agent.rename(id, { requestId: empty.requestId, baseRevision: 0, title: "Taken" }),
    ).rejects.toThrow("REQUEST_REUSED");
    const seed = batch(0, add("start"), { ...add("end"), x: 8000 }, { ...add("side"), x: 17000 });
    await expect(write({ ...seed, requestId: empty.requestId })).rejects.toThrow("REQUEST_REUSED");
    await write(seed);
    await expect(agent.compact(id, { ...empty, requestId: seed.requestId })).rejects.toThrow(
      "REQUEST_REUSED",
    );
    let revision = 1;
    for (const op of [
      { op: "moveNode", id: "start", x: 50, y: 50 },
      { op: "resizeNode", id: "end", width: 340, height: 201 },
      { op: "editNode", id: "side", content: { label: "Now" } },
      { op: "addEdge", id: "link", kind: "sequence", from: "start", to: "side", content },
    ]) {
      const stale = input(revision);
      await write(batch(revision++, op));
      await expect(agent.compact(id, stale)).rejects.toMatchObject({
        code: "STALE",
        currentRevision: revision,
      });
    }
    const before = (await boards.read(id))!;
    const clocks = async () =>
      (
        await db.$client.query(
          "select name_revision,focus_revision,edit_revisions from boards where user_id=$1 and id=$2",
          [owner, id],
        )
      ).rows[0];
    const stamps = await clocks();
    const layout = input(revision);
    const both = await Promise.all([agent.compact(id, layout), agent.compact(id, layout)]);
    expect(both.filter((r) => r!.replayed)).toHaveLength(1);
    const receipt = both.find((r) => !r!.replayed)!;
    expect(await clocks()).toEqual(stamps);
    expect(receipt).toMatchObject({ revision: 6, status: "compacted", pinned: 2, moved: 1 });
    expect((await boards.read(id))!.document.nodes.slice(0, 2)).toEqual(
      before.document.nodes.slice(0, 2),
    );
    const drag = batch(6, { op: "moveNode", id: "side", x: 210, y: -260 });
    await expect(write({ ...drag, requestId: layout.requestId })).rejects.toThrow("REQUEST_REUSED");
    await write(drag);
    await expect(write(batch(7, { op: "undo", targetRevision: 6 }))).rejects.toThrow("STALE");
    const blocked = input(7);
    expect(await agent.compact(id, blocked)).toMatchObject({
      revision: 7,
      status: "obstacle_limited",
      pinned: 3,
      moved: 0,
    });
    expect((await boards.history(id))!.items).toHaveLength(7);
    for (const [request, original] of [
      [layout, receipt],
      [empty, noop],
    ] as const) {
      expect(await agent.compact(id, request)).toEqual({ ...original, replayed: true });
      await expect(sibling.compact(id, request)).rejects.toThrow("REQUEST_REUSED");
      for (const extra of [{ targetAspect: "9:16" }, { baseRevision: 7 }])
        await expect(agent.compact(id, { ...request, ...extra })).rejects.toThrow("REQUEST_REUSED");
      await expect(
        agent.apply(id, {
          ...batch(7, { op: "removeEdge", id: "link" }),
          requestId: request.requestId,
        }),
      ).rejects.toThrow("REQUEST_REUSED");
    }
    await tokens.revoke(token.id);
    for (const request of [layout, empty, blocked, input(7)])
      expect(await agent.compact(id, request)).toBeUndefined();
    expect((await boards.read(id))!.revision).toBe(7);
  });

  test("all 80 automatic positions use one complete extended inverse and undo keeps later edits", async () => {
    const { id } = await boards.create({ name: "Many", requestId: randomUUID() });
    const token = await forUser(db, owner).mcpTokens.create("Desktop");
    const agent = boards.forCredential({ kind: "token", id: token.id });
    const cards = Array.from({ length: 80 }, (_, i) => ({
      ...add(("n" + i).padEnd(40, "x")),
      x: -47000 + i * 1100,
      y: i % 2 ? 10000 : -10000,
    }));
    const write = (revision: number, ...ops: unknown[]) =>
      boards.apply(id, batch(revision, ...ops), "session");
    for (let i = 0; i < 80; i += 32) await write(i / 32, ...cards.slice(i, i + 32));
    const before = (await boards.read(id))!.document;
    const request = { requestId: randomUUID(), baseRevision: 3, targetAspect: "16:9" };
    const changed = await agent.compact(id, request);
    expect(changed).toMatchObject({ revision: 4, moved: 80, pinned: 0 });
    expect((await boards.history(id))!.items[0]).toMatchObject({
      actor: "mcp",
      moves: 80,
      status: "available",
    });
    const { rows } = await db.$client.query(
      "select inverse,edit_inverse,octet_length(edit_inverse::text) as bytes,agent from board_changes where user_id=$1 and board_id=$2 and revision=4",
      [owner, id],
    );
    expect(rows[0].inverse).toBeNull();
    expect(rows[0].bytes).toBeGreaterThan(4096);
    expect(rows[0].edit_inverse.moves).toHaveLength(80);
    expect(rows[0].agent.positions).toHaveLength(80);
    const first = cards[0]!.id;
    const size = { width: 414, height: 240 };
    await write(
      4,
      { op: "resizeNode", id: first, ...size },
      { op: "editNode", id: first, content: { label: "Keep this" } },
    );
    await write(5, { op: "undo", targetRevision: 4 });
    const after = (await boards.read(id))!.document;
    expect(after.nodes[0]).toMatchObject({ size, sizeChanged: 5, content: { label: "Keep this" } });
    expect(after.nodes.map((n) => n.position)).toEqual(
      before.nodes.map((n) => ({ ...n.position, changed: 6 })),
    );
    expect(await agent.compact(id, request)).toEqual({ ...changed, replayed: true });
    expect((await boards.read(id))!.revision).toBe(6);
  });

  test("size, movement and Agent content have separate clocks, receipts and inverses", async () => {
    const { id } = await boards.create({ requestId: randomUUID(), name: "Dimensions" });
    const token = await forUser(db, owner).mcpTokens.create("Editor");
    const agent = boards.forCredential({ kind: "token", id: token.id });
    const write = (request: unknown) => boards.apply(id, request, "session");
    const undo = (base: number, targetRevision: number) =>
      write(batch(base, { op: "undo", targetRevision }));
    const current = async () => (await boards.read(id))!.document.nodes[0]!;
    const size = { width: 422, height: 242 };
    const resize = { op: "resizeNode", id: "plan", ...size };
    const move = { op: "moveNode", id: "plan", x: 80, y: 50 };
    const edit = { op: "editNode", id: "plan", kind: "source", content: { label: "Revised" } };
    const remove = { op: "removeNode", id: "plan" };
    await write(batch(0, add("plan")));
    const original = await current();
    const proposal = (await boards.publications(id))!.preview!;
    const publish = (review: string) =>
      boards.publish(id, { review, confirm: true, acceptTerms: true });
    const first = await publish(proposal.review);
    const intent = batch(1, resize);
    expect(await forUser(db, visitor).boards.apply(id, intent, "session")).toBeUndefined();
    await expect(agent.apply(id, intent)).rejects.toThrow();
    expect(await write(intent)).toEqual({ revision: 2 });
    await expect(undo(2, 1)).rejects.toMatchObject({ code: "STALE", field: "plan.size" });
    await expect(agent.apply(id, { ...intent, ops: [edit] })).rejects.toThrow("REQUEST_REUSED");
    await expect(agent.apply(id, batch(1, remove))).rejects.toMatchObject({
      code: "STALE",
      field: "plan.size",
    });
    await Promise.all([agent.apply(id, batch(1, edit)), write(batch(1, move))]);
    expect(await write(intent)).toEqual({ revision: 2 });
    await expect(write({ ...intent, ops: [{ ...resize, height: 250 }] })).rejects.toThrow(
      "REQUEST_REUSED",
    );
    const resized = await current();
    expect(resized).toMatchObject({
      size,
      sizeChanged: 2,
      position: { x: 80, y: 50 },
      kind: "source",
      content: { label: "Revised" },
    });
    const visible = (await agent.read(id))!.document.nodes[0]!;
    expect(visible.size).toEqual(size);
    expect(visible).not.toHaveProperty("sizeChanged");
    const history = (await boards.history(id))!.items;
    expect(history[2]).toMatchObject({
      revision: 2,
      actor: "session",
      status: "available",
      resizes: 1,
      edits: 0,
      moves: 0,
      firstId: "plan",
    });
    const second = await publish((await boards.publications(id))!.preview!.review);
    await undo(4, 2);
    expect(await current()).toEqual({ ...resized, size: undefined, sizeChanged: 5 });
    await expect(write(batch(4, resize))).rejects.toMatchObject({
      code: "STALE",
      field: "plan.size",
    });
    await expect(undo(5, 2)).rejects.toThrow("ALREADY_UNDONE");
    expect(await publicReader(db).boardVersion(first!.versionId)).toEqual(proposal.snapshot);
    const frozen = (await publicReader(db).boardVersion(second!.versionId))!.nodes[0]!;
    expect(frozen.size).toEqual(size);
    expect(frozen).not.toHaveProperty("sizeChanged");
    await write(batch(5, resize));
    await undo(6, history.find((r) => r.actor === "mcp")!.revision);
    expect(await current()).toMatchObject({
      size,
      sizeChanged: 6,
      content: original.content,
      kind: original.kind,
    });
    await write(batch(7, remove));
    await undo(8, 8);
    expect(await current()).toMatchObject({ size, sizeChanged: 9, created: 9 });
    await expect(undo(9, 6)).rejects.toThrow("STALE");
    await write(batch(9, { ...resize, height: 300 }, move, edit));
    await undo(10, 10);
    expect(await current()).toMatchObject({
      size,
      sizeChanged: 11,
      content: original.content,
      position: { changed: 11 },
    });
    const race = await Promise.allSettled([
      write(batch(11, resize)),
      write(batch(11, { ...resize, width: 275 })),
    ]);
    expect(race.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(race.find((r) => r.status === "rejected")!.reason).toMatchObject({
      code: "STALE",
      field: "plan.size",
    });
  });

  test("automatic placement requires the measured revision but still replays a lost receipt", async () => {
    const { id } = await boards.create({ requestId: randomUUID(), name: "Placement" });
    const auto = { requireCurrentRevision: true };
    const first = batch(0, add("first"));
    const next = batch(0, { ...add("next"), x: 400 });
    await expect(boards.apply(id, first, "session", auto)).resolves.toEqual({ revision: 1 });
    await expect(boards.apply(id, next, "session", auto)).rejects.toMatchObject({
      code: "STALE",
      currentRevision: 1,
      field: "placement",
    });
    await expect(boards.apply(id, next, "session")).resolves.toEqual({ revision: 2 });
    await expect(boards.apply(id, first, "session", auto)).resolves.toEqual({ revision: 1 });
  });

  test("a reviewed version survives draft changes but never revocation or Owner deletion", async () => {
    const { id } = await boards.create({ requestId: randomUUID(), name: "My graph" });
    const read = (version: string) => publicReader(db).boardVersion(version);
    const review = async () => (await boards.publications(id))!.preview!;
    expect(await review()).toBeNull();
    await boards.apply(id, batch(0, add("first")), "session");
    const proposal = await review();
    const publish = { confirm: true, review: proposal.review };
    await expect(boards.publish(id, publish)).rejects.toThrow("TERMS_REQUIRED");
    expect((await boards.publications(id))!.items).toEqual([]);
    const issue = () => boards.publish(id, { ...publish, acceptTerms: true });
    const [a, b] = await Promise.all([issue(), issue()]);
    expect(a).toEqual(b);
    const { versionId } = a!;
    expect(await read(versionId)).toEqual(proposal.snapshot);
    expect(await read(id)).toBeUndefined();
    expect((await boards.publications(id))!.accepted).toBe(true);
    expect(await review()).toBeNull();
    const query = db.$client.query.bind(db.$client);
    const terms = await query("select version, source from terms_acceptances where user_id=$1", [
      owner,
    ]);
    expect(terms.rows).toEqual([{ version: expect.any(String), source: "publish" }]);
    await expect(
      query(
        "insert into board_publications(user_id,board_id,revision,review,snapshot,published_terms_version) select $1,board_id,revision,review,snapshot,published_terms_version from board_publications where version_id=$2",
        [visitor, versionId],
      ),
    ).rejects.toMatchObject({ code: "23503" });
    await expect(
      query(
        `update board_publications set snapshot=jsonb_set(snapshot,'{name}','"Replaced"'),revoked_at=now() where version_id=$1`,
        [versionId],
      ),
    ).rejects.toMatchObject({ code: "23514" });
    await Promise.all([boards.revoke(id, { versionId }), boards.revoke(id, { versionId })]);
    await expect(
      query("update board_publications set revoked_at=null where version_id=$1", [versionId]),
    ).rejects.toMatchObject({ code: "23514" });
    expect(await issue()).toEqual({ ...a, revoked: true });
    expect(await read(versionId)).toBeUndefined();
    const second = await review();
    expect(second.review).not.toEqual(proposal.review);
    const next = await boards.publish(id, { confirm: true, review: second.review });
    expect(next!.versionId).not.toEqual(versionId);
    await boards.apply(id, batch(1, { op: "undo", targetRevision: 1 }), "session");
    expect(await read(next!.versionId)).toEqual(proposal.snapshot);
    expect(await review()).toBeNull();
    expect((await boards.publications(id))!.items).toEqual([
      { revision: 1, versionId: next!.versionId },
    ]);
    await query("delete from users where id=$1", [owner]);
    expect(await read(next!.versionId)).toBeUndefined();
  });

  test("a concurrent edit either wins before review confirmation or leaves a precise snapshot", async () => {
    const { id } = await boards.create({ requestId: randomUUID(), name: "My graph" });
    await boards.apply(id, batch(0, add("first")), "session");
    const preview = (await boards.publications(id))!.preview!;
    const publish = () =>
      boards.publish(id, { confirm: true, review: preview.review, acceptTerms: true });
    const [issued, changed] = await Promise.allSettled([
      publish(),
      boards.apply(id, batch(1, add("second")), "session"),
    ]);
    expect(changed).toMatchObject({ status: "fulfilled", value: { revision: 2 } });
    if (issued.status === "fulfilled") {
      expect(await publicReader(db).boardVersion(issued.value!.versionId)).toEqual(
        preview.snapshot,
      );
      expect(await publish()).toEqual(issued.value);
    } else {
      expect(issued.reason).toMatchObject({ code: "STALE" });
      expect((await boards.publications(id))!.items).toEqual([]);
    }
  });

  test("Board Tools recheck the Owner and active credential on every read, creation and replay", async () => {
    const { id } = await boards.create({ name: "Access", requestId: randomUUID() });
    const tokens = forUser(db, owner).mcpTokens;
    const token = await tokens.create("Desktop");
    const sibling = await tokens.create("Desktop");
    const foreign = await forUser(db, visitor).mcpTokens.create("Desktop");
    const credential = { kind: "token" as const, id: token.id };
    const agent = boards.forCredential(credential);
    const second = boards.forCredential({ ...credential, id: sibling.id });
    const wrong = boards.forCredential({ ...credential, id: foreign.id });
    const creation = { name: "First", requestId: randomUUID() };
    expect(await wrong.create(creation)).toBeUndefined();
    expect(await wrong.read(id)).toBeUndefined();
    const [created, replay] = await Promise.all([agent.create(creation), agent.create(creation)]);
    expect(created).toMatchObject({ name: "First", revision: 0 });
    expect(replay).toEqual(created);
    await boards.apply(created!.id, batch(0, { op: "renameBoard", name: "Later" }), "session");
    expect(await agent.create(creation)).toEqual(created);
    await expect(boards.create(creation)).rejects.toThrow("REQUEST_REUSED");
    await expect(second.create(creation)).rejects.toThrow("REQUEST_REUSED");
    const input = batch(
      0,
      { op: "addNode", id: "plan", kind: "step", content },
      { op: "addNode", id: "check", kind: "step", content, near: "plan" },
    );
    expect(await wrong.apply(id, input)).toBeUndefined();
    expect(await Promise.all([agent.apply(id, input), agent.apply(id, input)])).toEqual(
      expect.arrayContaining([
        { revision: 1, replayed: false },
        { revision: 1, replayed: true },
      ]),
    );
    const { rows } = await db.$client.query(
      "select ops,agent,actor from board_changes where user_id=$1 and board_id=$2",
      [owner, id],
    );
    expect(rows).toMatchObject([
      {
        actor: "mcp",
        ops: input.ops,
        agent: {
          positions: [
            { id: "plan", x: 0, y: 0 },
            { id: "check", x: 328, y: 0 },
          ],
        },
      },
    ]);
    expect(JSON.stringify(rows)).not.toContain(token.id);
    await expect(second.apply(id, input)).rejects.toThrow("REQUEST_REUSED");
    await boards.apply(id, batch(1, { op: "undo", targetRevision: 1 }), "session");
    expect(await agent.apply(id, input)).toEqual({ revision: 1, replayed: true });
    await tokens.revoke(token.id);
    expect(await agent.create(creation)).toBeUndefined();
    expect(await agent.read(id)).toBeUndefined();
    expect(await agent.apply(id, input)).toBeUndefined();
    expect((await second.read(id))?.document.nodes).toEqual([]);
  });

  test("Agent rename keeps the graph, manual placement, original creation and published version", async () => {
    const tokens = forUser(db, owner).mcpTokens;
    const token = await tokens.create("Desktop");
    const agent = boards.forCredential({ kind: "token", id: token.id });
    const foreign = await forUser(db, visitor).mcpTokens.create("Other");
    const wrong = boards.forCredential({ kind: "token", id: foreign.id });
    const create = { name: "C++", requestId: randomUUID() };
    const created = (await agent.create(create))!;
    const { id } = created;
    await boards.apply(id, batch(0, add("pin")), "session");
    const preview = (await boards.publications(id))!.preview!;
    const { versionId } = (await boards.publish(id, {
      confirm: true,
      review: preview.review,
      acceptTerms: true,
    }))!;
    const rename = { title: "C++ and Rust", baseRevision: 1, requestId: randomUUID() };
    await boards.apply(
      id,
      batch(
        1,
        { op: "moveNode", id: "pin", x: -90, y: 130 },
        { op: "resizeNode", id: "pin", width: 422, height: 242 },
      ),
      "session",
    );
    const before = await boards.read(id);
    expect(await wrong.list({})).toBeUndefined();
    expect(await wrong.rename(id, rename)).toBeUndefined();
    expect(await agent.rename(versionId, rename)).toBeUndefined();
    expect(await Promise.all([agent.rename(id, rename), agent.rename(id, rename)])).toEqual(
      expect.arrayContaining([
        { revision: 3, replayed: false },
        { revision: 3, replayed: true },
      ]),
    );
    expect(await boards.read(id)).toEqual({ ...before, name: rename.title, revision: 3 });
    expect(await publicReader(db).boardVersion(versionId)).toEqual(preview.snapshot);
    expect(await agent.create(create)).toEqual(created);
    const session = batch(3, { op: "renameBoard", name: "Owner choice" });
    await boards.apply(id, session, "session");
    await expect(
      agent.rename(id, {
        ...rename,
        title: "Owner choice",
        baseRevision: 3,
        requestId: session.requestId,
      }),
    ).rejects.toThrow("REQUEST_REUSED");
    await expect(
      agent.rename(id, { ...rename, baseRevision: 3, requestId: randomUUID() }),
    ).rejects.toMatchObject({ code: "STALE", field: "name", currentRevision: 4 });
    expect(await agent.rename(id, rename)).toEqual({ revision: 3, replayed: true });
    expect((await boards.read(id))!.name).toBe("Owner choice");
    await tokens.revoke(token.id);
    expect(await agent.rename(id, rename)).toBeUndefined();
    expect(await agent.list({ query: "Owner" })).toBeUndefined();
  });

  test("the Agent receipt check permits only a lone rename without a graph inverse", async () => {
    const token = await forUser(db, owner).mcpTokens.create("Editor");
    const agent = boards.forCredential({ kind: "token", id: token.id });
    const { id } = await boards.create({ name: "C++", requestId: randomUUID() });
    await agent.apply(id, batch(0, { op: "addNode", id: "step", kind: "step", content }));
    await agent.rename(id, { title: "Updated", baseRevision: 1, requestId: randomUUID() });
    const { rows } = await db.$client.query(
      "select actor,ops,agent,inverse,edit_inverse,undo_of from board_changes where user_id=$1 and board_id=$2 order by revision",
      [owner, id],
    );
    expect(rows[1]).toEqual({
      actor: "mcp",
      ops: [{ op: "renameBoard", name: "Updated" }],
      agent: { binding: rows[0].agent.binding, positions: [] },
      inverse: null,
      edit_inverse: null,
      undo_of: null,
    });
    const reject = (patch: object, revision = 2) => {
      const row = { ...rows[revision - 1], ...patch };
      return expect(
        db.$client.query(
          `update board_changes set actor=$4, agent=$5, ops=$6, inverse=$7, edit_inverse=$8, undo_of=$9
           where user_id=$1 and board_id=$2 and revision=$3`,
          [
            owner,
            id,
            revision,
            row.actor,
            row.agent,
            JSON.stringify(row.ops),
            row.inverse,
            row.edit_inverse,
            row.undo_of,
          ],
        ),
      ).rejects.toMatchObject({ code: "23514", constraint: "board_changes_agent" });
    };
    await reject({ inverse: null }, 1);
    for (const patch of [
      { actor: "session" },
      { actor: null },
      { agent: null },
      { agent: {} },
      { undo_of: 1 },
      { inverse: {} },
      { edit_inverse: {} },
      { ops: [...rows[1].ops, ...rows[1].ops] },
      { ops: [...rows[1].ops, ...rows[0].ops] },
      { ops: [{ op: "renameBoard" }] },
      { ops: [{ op: "renameBoard", name: null }] },
      { ops: [{}] },
    ])
      await reject(patch);
  });

  test("creation and change receipts are scoped to the Owner and Board", async () => {
    const input = { requestId: randomUUID(), name: "Plan" };
    const [first, retry] = await Promise.all([boards.create(input), boards.create(input)]);
    expect(retry).toEqual(first);
    await expect(boards.create({ ...input, name: "Other" })).rejects.toThrow("REQUEST_REUSED");
    const other = forUser(db, visitor).boards;
    expect((await other.create(input)).id).not.toBe(first.id);
    const second = await boards.create({ ...input, requestId: randomUUID() });
    const change = batch(0, add("a"));
    expect(await other.read(first.id)).toBeUndefined();
    expect(await other.apply(first.id, change, "session")).toBeUndefined();
    await expect(
      db.$client.query(insert, [visitor, first.id, randomUUID(), JSON.stringify(change.ops)]),
    ).rejects.toMatchObject({ code: "23503" });
    for (const board of [first, second]) {
      const apply = () => boards.apply(board.id, change, "session");
      expect(await Promise.all([apply(), apply()])).toEqual([{ revision: 1 }, { revision: 1 }]);
      await expect(
        boards.apply(board.id, { ...change, ops: [add("b")] }, "session"),
      ).rejects.toThrow("REQUEST_REUSED");
    }
    const fresh = createDatabase(url!);
    try {
      expect(await forUser(fresh, owner).boards.apply(first.id, change, "session")).toEqual({
        revision: 1,
      });
    } finally {
      await fresh.$client.end();
    }
    await db.$client.query("delete from users where id=$1", [owner]);
    expect(
      (await db.$client.query("select * from board_changes where user_id=$1", [owner])).rowCount,
    ).toBe(0);
    expect(await boards.read(first.id)).toBeUndefined();
  });

  test("a conflicting position loses the race while independent edits survive", async () => {
    const { id } = await boards.create({ requestId: randomUUID(), name: "Plan" });
    await boards.apply(id, batch(0, add("a"), add("b")), "session");
    const move = (target: string, x: number) =>
      boards.apply(id, batch(1, { op: "moveNode", id: target, x, y: 0 }), "session");
    const results = await Promise.allSettled([move("a", 100), move("a", 200), move("b", 300)]);
    expect(
      results
        .slice(0, 2)
        .map((r) => r.status)
        .sort(),
    ).toEqual(["fulfilled", "rejected"]);
    expect(results.find((r) => r.status === "rejected")).toMatchObject({
      reason: { code: "STALE", field: "a.position" },
    });
    expect(results[2].status).toBe("fulfilled");
    const head = await boards.read(id);
    expect(head?.revision).toBe(3);
    expect(head?.document.nodes.map((n) => n.position.x)).toEqual([
      results[0].status === "fulfilled" ? 100 : 200,
      300,
    ]);
    const log = await db.$client.query(
      "select revision from board_changes where user_id=$1 and board_id=$2 order by revision",
      [owner, id],
    );
    expect(log.rows).toEqual([{ revision: 1 }, { revision: 2 }, { revision: 3 }]);
  });

  test("a pre-rename row keeps the original create receipt, even across a new connection", async () => {
    const input = { name: "Original", requestId: randomUUID() };
    // Same columns as an insert before the migration: both new fields take their defaults.
    const empty = { v: 1, nodes: [], edges: [], focusSteps: [] };
    const legacy = await db.$client.query(
      "insert into boards(user_id,request_id,name,document) values($1,$2,$3,$4) returning id",
      [owner, input.requestId, input.name, empty],
    );
    const id = legacy.rows[0].id;
    const original = { id, name: input.name, revision: 0 };
    const rename = batch(0, { op: "renameBoard", name: "  Current  " });
    expect(await boards.apply(id, rename, "session")).toEqual({ revision: 1 });
    const fresh = createDatabase(url!);
    try {
      const reopened = forUser(fresh, owner).boards;
      expect(await reopened.create(input)).toEqual(original);
      await expect(reopened.create({ ...input, name: "Current" })).rejects.toMatchObject({
        code: "REQUEST_REUSED",
        currentRevision: 1,
      });
      expect(
        await reopened.apply(
          id,
          { ...rename, ops: [{ op: "renameBoard", name: "Current" }] },
          "session",
        ),
      ).toEqual({ revision: 1 });
      expect(await reopened.read(id)).toEqual({
        id,
        name: "Current",
        revision: 1,
        document: empty,
      });
      expect((await reopened.list()).items).toEqual([
        { id, name: "Current", revision: 1, updatedAt: expect.any(Date) },
      ]);
      expect(
        (
          await fresh.$client.query(
            "select creation_name, name_revision from boards where user_id=$1 and id=$2",
            [owner, id],
          )
        ).rows,
      ).toEqual([{ creation_name: input.name, name_revision: 1 }]);
    } finally {
      await fresh.$client.end();
    }
  });

  test("same-base competing renames commit once; a concurrent drag is independent", async () => {
    const input = { requestId: randomUUID(), name: "A" };
    const { id } = await boards.create(input);
    await boards.apply(id, batch(0, add("pin")), "session");
    const rename = (name: string) =>
      boards.apply(id, batch(1, { op: "renameBoard", name }), "session");
    const drag = batch(1, { op: "moveNode", id: "pin", x: 70, y: 80 });
    const results = await Promise.allSettled([
      rename("B"),
      rename("C"),
      boards.apply(id, drag, "session"),
    ]);
    expect(
      results
        .slice(0, 2)
        .map((r) => r.status)
        .sort(),
    ).toEqual(["fulfilled", "rejected"]);
    expect(results.slice(0, 2).find((r) => r.status === "rejected")).toMatchObject({
      reason: { code: "STALE", field: "name" },
    });
    expect(results[2].status).toBe("fulfilled");
    expect(await boards.read(id)).toMatchObject({
      name: results[0].status === "fulfilled" ? "B" : "C",
      revision: 3,
      document: { nodes: [{ position: { x: 70, y: 80, manual: true } }] },
    });
  });

  test("a failed rename receipt rolls back the title, title stamp and original-name capture", async () => {
    const { id } = await boards.create({ requestId: randomUUID(), name: "Plan" });
    const before = await boards.read(id);
    const change = batch(0, { op: "renameBoard", name: "New" });
    await db.$client.query(insert, [owner, id, randomUUID(), JSON.stringify(change.ops)]);
    await expect(boards.apply(id, change, "session")).rejects.toMatchObject({
      cause: { code: "23505" },
    });
    expect(await boards.read(id)).toEqual(before);
    expect(
      (
        await db.$client.query(
          "select creation_name, name_revision from boards where user_id=$1 and id=$2",
          [owner, id],
        )
      ).rows,
    ).toEqual([{ creation_name: null, name_revision: 0 }]);
  });

  test("a failed history insert rolls back the document and revision", async () => {
    const { id } = await boards.create({ requestId: randomUUID(), name: "Plan" });
    const before = await boards.read(id);
    const change = batch(0, add("a"));
    await db.$client.query(insert, [owner, id, randomUUID(), JSON.stringify(change.ops)]);
    await expect(boards.apply(id, change, "session")).rejects.toMatchObject({
      cause: { code: "23505" },
    });
    expect(await boards.read(id)).toEqual(before);
  });

  const undo = (targetRevision: number) => ({ op: "undo", targetRevision });
  const drag = (id: string, x: number) => ({ op: "moveNode", id, x, y: 70 });
  const edge = { op: "addEdge", kind: "parallel", id: "link", from: "a", to: "b", content };
  const step = (id: string, targetId: string) => ({
    op: "addFocusStep",
    id,
    targetId,
    label: "Plan",
  });
  const create = () => boards.create({ name: "Plan", requestId: randomUUID() });
  const apply = (id: string, base: number, ...ops: unknown[]) =>
    boards.apply(id, batch(base, ...ops), "session");

  test("MCP edits share the Session clocks and keep private cues through mixed undo", async () => {
    const { id } = await create();
    const token = await forUser(db, owner).mcpTokens.create("Editor");
    const credential = { kind: "token" as const, id: token.id };
    const agent = boards.forCredential(credential);
    const hidden = {
      ...content,
      presenterNote: "private speaker cue",
      evidence: {
        kind: "observation",
        source: { kind: "web", url: "https://example.org/secret-reference", date: "2026-07-14" },
      },
    };
    await apply(
      id,
      0,
      { ...add("a"), content: hidden },
      { ...add("b"), content: hidden },
      { ...edge, content: hidden },
      step("show", "link"),
    );
    await apply(id, 1, drag("a", 600));
    const patch = { op: "editNode", id: "a", content: { label: "Check prerequisites" } };
    const remove = { op: "removeNode", id: "b" };
    await expect(agent.apply(id, batch(1, { ...remove, id: "a" }))).rejects.toMatchObject({
      code: "STALE",
      field: "a.position",
    });
    await expect(agent.apply(id, batch(1, patch, remove))).rejects.toMatchObject({
      code: "DEPENDENT",
      field: "link",
    });
    const before = await boards.read(id);
    expect(before?.revision).toBe(2);
    expect(before?.document.nodes[0]?.content).toEqual(hidden);
    const request = batch(
      1,
      patch,
      { op: "addNode", id: "c", kind: "step", content },
      {
        op: "editEdge",
        id: "link",
        to: "c",
        kind: "repair",
        content: { explanation: "Recheck prerequisites" },
      },
      remove,
    );
    expect(await agent.apply(id, request)).toEqual({ revision: 3, replayed: false });
    const draft = (await boards.read(id))!;
    expect(draft.document.nodes[0]).toMatchObject({
      content: { ...hidden, ...patch.content },
      position: { x: 600, manual: true },
    });
    expect(draft.document.nodes[1]).toMatchObject({ id: "c", position: { x: 928, y: 70 } });
    expect(draft.document.edges[0]).toMatchObject({
      id: "link",
      to: "c",
      kind: "repair",
      content: { ...hidden, explanation: "Recheck prerequisites" },
    });
    expect(draft.document.focusSteps).toEqual(before!.document.focusSteps);
    const history = await boards.history(id);
    expect(history?.items[0]).toMatchObject({
      actor: "mcp",
      kind: "graph",
      nodes: 1,
      edits: 2,
      removals: 1,
      status: "available",
    });
    expect(JSON.stringify([history, await agent.read(id)])).not.toMatch(
      /speaker cue|secret-reference|presenterNote|editInverse/,
    );
    await expect(apply(id, 2, patch)).rejects.toMatchObject({ code: "STALE", field: "a.content" });
    await expect(agent.apply(id, batch(2, patch))).rejects.toThrow("STALE");
    await expect(
      agent.apply(id, batch(3, { op: "addNode", id: "b", kind: "step", content })),
    ).rejects.toThrow("DUPLICATE_ID");
    await apply(id, 2, drag("a", 720));
    expect(await agent.apply(id, request)).toEqual({ revision: 3, replayed: true });
    await forUser(db, owner).mcpTokens.revoke(token.id);
    expect(await agent.apply(id, request)).toBeUndefined();
    await apply(id, 4, undo(3));
    const restored = (await boards.read(id))!;
    expect(restored.document.nodes).toMatchObject([
      { id: "a", content: hidden, position: { x: 720, manual: true } },
      { id: "b", content: hidden, created: 5 },
    ]);
    expect(restored.document.edges).toEqual(before!.document.edges);
    await expect(apply(id, 4, drag("b", 9))).rejects.toThrow("STALE");
    await expect(apply(id, 5, add("c"))).rejects.toThrow("DUPLICATE_ID");
  });

  test("selective undo preserves unrelated work and permanently reserves all removed IDs on this Board", async () => {
    const { id } = await create();
    await apply(id, 0, add("a"), add("pin"));
    const branch = batch(1, add("b"), edge, step("show", "link"));
    await boards.apply(id, branch, "session");
    const revert = batch(2, undo(2));
    await apply(id, 2, drag("pin", 48), step("keep", "a"));
    await apply(id, 3, { op: "renameBoard", name: "Draft" });
    const before = (await boards.read(id))!;
    const retry = () => boards.apply(id, revert, "session");
    expect(await Promise.all([retry(), retry()])).toEqual([{ revision: 5 }, { revision: 5 }]);
    expect(await boards.read(id)).toEqual({
      ...before,
      revision: 5,
      document: {
        v: 1,
        nodes: before.document.nodes.slice(0, 2),
        edges: [],
        focusSteps: before.document.focusSteps.slice(1),
      },
    });
    const history = await boards.history(id);
    expect(history?.items.slice(0, 2)).toEqual([
      { kind: "undo", revision: 5, actor: "session", targetRevision: 2 },
      { kind: "rename", revision: 4, actor: "session" },
    ]);
    expect(history?.items[3]).toMatchObject({ status: "undone" });
    expect(await boards.apply(id, branch, "session")).toEqual({ revision: 2 });
    await expect(apply(id, 5, undo(2))).rejects.toThrow("ALREADY_UNDONE");
    for (const target of [4, 5])
      await expect(apply(id, 5, undo(target))).rejects.toThrow("UNDO_UNAVAILABLE");
    await expect(boards.apply(id, { ...revert, ops: [undo(1)] }, "session")).rejects.toThrow(
      "REQUEST_REUSED",
    );
    await expect(apply(id, 4, step("later", "a"))).rejects.toThrow("STALE");
    for (const key of ["b", "link", "show"])
      await expect(apply(id, 5, add(key))).rejects.toThrow("DUPLICATE_ID");
    expect(await boards.history(id)).toEqual(history);
    const second = await create();
    expect(await apply(second.id, 0, add("b"), add("link"), add("show"))).toEqual({ revision: 1 });
  });

  test("a previous writer cannot append stale steps or reuse retired IDs after undo", async () => {
    // Reproduce the previous writer's transaction with its original column lists.
    // It sees the current document but knows nothing about removals.
    const legacyWrite = (id: string, input: ReturnType<typeof batch>) =>
      db.transaction(async (tx) => {
        const change = BoardGraphBatch.parse(input);
        const head = await tx.execute<{ revision: number; document: BoardDocument }>(sql`
          select revision, document from boards where user_id=${owner} and id=${id} for update`);
        const { revision, document } = head.rows[0]!;
        const next = applyBoardBatch(document, revision, change);
        await tx.execute(sql`
          update boards set revision=${revision + 1}, document=${JSON.stringify(next.document)}
          where user_id=${owner} and id=${id}`);
        await tx.execute(sql`
          insert into board_changes(user_id,board_id,revision,base_revision,request_id,ops)
          values (${owner},${id},${revision + 1},${change.baseRevision},${change.requestId},${JSON.stringify(change.ops)})`);
      });

    const { id } = await create();
    await apply(id, 0, add("a"));
    const branch = batch(1, add("b"), edge, step("show", "link"));
    await boards.apply(id, branch, "session");
    await apply(id, 2, undo(2));
    const head = await boards.read(id);
    const history = await boards.history(id);
    const stale = batch(2, drag("a", 42), step("later", "a"));
    await expect(legacyWrite(id, stale)).rejects.toMatchObject({ cause: { code: "23514" } });
    expect(await boards.read(id)).toEqual(head);
    expect(await boards.history(id)).toEqual(history);

    const fresh = batch(3, step("fresh", "a"));
    await legacyWrite(id, fresh);
    const after = await boards.read(id);
    const log = await boards.history(id);
    expect(log?.items[0]).toEqual({ kind: "legacy", actor: null, revision: 4 });
    for (const key of ["b", "link", "show"]) {
      const reuse = batch(4, add("safe"), add(key));
      await expect(legacyWrite(id, reuse)).rejects.toMatchObject({ cause: { code: "23514" } });
      await expect(boards.apply(id, reuse, "session")).rejects.toThrow("DUPLICATE_ID");
    }
    expect(await boards.read(id)).toEqual(after);
    expect(await boards.history(id)).toEqual(log);
    expect(await boards.apply(id, fresh, "session")).toEqual({ revision: 4 });
    expect(await boards.apply(id, branch, "session")).toEqual({ revision: 2 });
    expect(await apply(id, 4, add("safe"))).toEqual({ revision: 5 });

    const other = await create();
    await legacyWrite(other.id, batch(0, add("b"), step("show", "b")));
    expect((await boards.read(other.id))?.revision).toBe(1);
  });

  test("a mixed inverse keeps only IDs and prior coordinates, restores a manual move and fences stale writers", async () => {
    const { id } = await create();
    await apply(id, 0, add("a"), add("pin"));
    await apply(id, 1, drag("pin", 25));
    await apply(id, 2, add("b"), edge, step("show", "link"), drag("pin", 45));
    await apply(id, 3, add("extra"));
    const { rows } = await db.$client.query(
      "select actor, inverse from board_changes where user_id=$1 and board_id=$2 and revision=3",
      [owner, id],
    );
    expect(rows).toEqual([
      {
        actor: "session",
        inverse: {
          nodes: ["b"],
          edges: ["link"],
          steps: ["show"],
          moves: [{ id: "pin", x: 25, y: 70, manual: true }],
        },
      },
    ]);
    await expect(apply(id, 2, undo(3))).rejects.toThrow("STALE");
    await expect(apply(id, 5, undo(3))).rejects.toThrow("FUTURE_BASE");
    await apply(id, 4, undo(3));
    expect((await boards.read(id))?.document).toMatchObject({
      nodes: [
        { id: "a" },
        { id: "pin", position: { x: 25, y: 70, manual: true, changed: 5 } },
        { id: "extra" },
      ],
      edges: [],
      focusSteps: [],
    });
    await expect(apply(id, 4, drag("pin", 10))).rejects.toThrow("STALE");
    await expect(apply(id, 5, undo(2))).rejects.toThrow("STALE");
    expect((await boards.history(id))?.items[3]).toMatchObject({ status: "changed" });
  });

  test("later edges, steps on nodes or edges and moves block the entire inverse", async () => {
    for (const dependent of [
      edge,
      step("later", "b"),
      step("later", "link"),
      drag("b", 60),
      drag("pin", 40),
    ]) {
      const { id } = await create();
      await apply(id, 0, add("a"), add("pin"));
      await apply(id, 1, add("b"), drag("pin", 40), ...(dependent === edge ? [] : [edge]));
      await apply(id, 2, dependent);
      const before = await boards.read(id);
      const history = await boards.history(id);
      const moved = dependent.op === "moveNode";
      expect(history?.items[1]).toMatchObject({ status: moved ? "changed" : "dependent" });
      await expect(apply(id, 3, undo(2))).rejects.toThrow(moved ? "STALE" : "DEPENDENT");
      expect(await boards.read(id)).toEqual(before);
      expect(await boards.history(id)).toEqual(history);
    }
  });

  test("undo and a later dependent edge serialize to one successful revision", async () => {
    const { id } = await create();
    await apply(id, 0, add("a"));
    await apply(id, 1, add("b"));
    const results = await Promise.allSettled([apply(id, 2, undo(2)), apply(id, 2, edge)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const removed = results[0]!.status === "fulfilled";
    expect(results[removed ? 1 : 0]).toMatchObject({
      reason: { code: removed ? "MISSING_TARGET" : "DEPENDENT" },
    });
    const board = await boards.read(id);
    expect(board?.revision).toBe(3);
    expect(board?.document.nodes.length).toBe(removed ? 1 : 2);
    expect(board?.document.edges.length).toBe(removed ? 0 : 1);
  });

  test("a failed undo receipt rolls back removal, the step stamp and retired IDs", async () => {
    const { id } = await create();
    await apply(id, 0, add("pin"), step("show", "pin"));
    const before = await boards.read(id);
    await db.$client.query(
      "insert into board_changes(user_id,board_id,revision,base_revision,request_id,ops) values ($1,$2,2,1,$3,$4)",
      [owner, id, randomUUID(), JSON.stringify([add("b")])],
    );
    await expect(apply(id, 1, undo(1))).rejects.toMatchObject({ cause: { code: "23505" } });
    expect(await boards.read(id)).toEqual(before);
    const result = await db.$client.query(
      "select focus_revision from boards where user_id=$1 and id=$2",
      [owner, id],
    );
    expect(result.rows).toEqual([{ focus_revision: 1 }]);
    expect(
      (
        await db.$client.query(
          "select item_id from board_retired_ids where user_id=$1 and board_id=$2",
          [owner, id],
        )
      ).rowCount,
    ).toBe(0);
  });

  test("a maximum batch of moves fits the inverse bound and restores automatic positions", async () => {
    const { id } = await create();
    const keys = Array.from({ length: 32 }, (_, i) => ("n" + i).padEnd(40, "x"));
    await apply(id, 0, ...keys.map((key) => ({ ...add(key), x: -50000, y: -50000 })));
    await apply(id, 1, ...keys.map((key) => drag(key, 50000)));
    await apply(id, 2, undo(2));
    expect((await boards.read(id))?.document.nodes.map((n) => n.position)).toEqual(
      keys.map(() => ({ x: -50000, y: -50000, manual: false, changed: 3 })),
    );
  });

  test("old receipts remain replayable without guessing their actor or reconstructing inverses", async () => {
    const { id } = await create();
    const old = batch(0, add("a"));
    await db.$client.query(insert, [owner, id, old.requestId, JSON.stringify(old.ops)]);
    await db.$client.query("update boards set revision=1 where user_id=$1 and id=$2", [owner, id]);
    expect(await boards.apply(id, old, "session")).toEqual({ revision: 1 });
    await expect(apply(id, 1, undo(1))).rejects.toThrow("UNDO_UNAVAILABLE");
    expect(await boards.history(id)).toEqual({
      revision: 1,
      items: [{ kind: "legacy", actor: null, revision: 1 }],
    });
    for (let i = 1; i <= 21; i++) await apply(id, i, add("n" + i));
    const history = await boards.history(id);
    expect(history?.items.map((r) => r.revision)).toEqual(
      Array.from({ length: 20 }, (_, i) => 22 - i),
    );
    expect(await apply(id, 22, undo(2))).toEqual({ revision: 23 });
    await expect(apply(id, 23, undo(2))).rejects.toThrow("ALREADY_UNDONE");
  });
  test("two connections merge edits with moves and reject stale edits, removals and undo", async () => {
    const { id } = await create();
    const card = { ...add("a"), content: { ...content, presenterNote: "private" } };
    await apply(id, 0, card, add("pin"));
    const fresh = createDatabase(url!);
    try {
      const peer = forUser(fresh, owner).boards;
      const edit = (label: string) => ({ op: "editNode", id: "a", content: { label } });
      const first = batch(1, edit("Revised"));
      const [receipt] = await Promise.all([
        peer.apply(id, first, "session"),
        apply(id, 1, drag("a", 68), drag("pin", 12)),
      ]);
      expect(await boards.apply(id, first, "session")).toEqual(receipt);
      expect(await boards.read(id)).toMatchObject({
        revision: 3,
        document: {
          nodes: [
            { content: { label: "Revised", presenterNote: "private" }, position: { x: 68 } },
            { position: { x: 12 } },
          ],
        },
      });
      await expect(apply(id, 1, edit("Stale"))).rejects.toMatchObject({
        code: "STALE",
        field: "a.content",
      });
      await expect(apply(id, 1, { op: "removeNode", id: "a" })).rejects.toThrow("STALE");
      await expect(apply(id, 3, undo(1))).rejects.toThrow("STALE");
      await apply(id, 3, undo(receipt!.revision));
      expect((await peer.read(id))!.document.nodes[0]).toMatchObject({
        content: card.content,
        position: { x: 68 },
      });
      await expect(apply(id, 3, edit("ABA"))).rejects.toThrow("STALE");
      const race = await Promise.allSettled([
        apply(id, 4, edit("Left")),
        peer.apply(id, batch(4, edit("Right")), "session"),
      ]);
      expect(race.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      expect(race.find((r) => r.status === "rejected")).toMatchObject({
        reason: { code: "STALE" },
      });
      expect((await boards.read(id))?.revision).toBe(5);
    } finally {
      await fresh.$client.end();
    }
  });

  test("explicit dependencies, atomic reconnection, deletion undo and retired identities", async () => {
    const { id } = await create();
    await apply(id, 0, add("a"), add("b"), add("c"), edge, step("show", "link"), step("next", "b"));
    await expect(apply(id, 1, { op: "removeNode", id: "b" })).rejects.toThrow("DEPENDENT");
    await expect(apply(id, 1, { op: "removeEdge", id: "link" })).rejects.toThrow("DEPENDENT");
    const revision = batch(
      1,
      { op: "editEdge", id: "link", to: "c", kind: "repair", content: { label: "Again" } },
      { op: "editFocusStep", id: "next", index: 0, label: "Check", targetId: "c" },
      { op: "removeNode", id: "b" },
    );
    await boards.apply(id, revision, "session");
    expect((await boards.read(id))?.document).toMatchObject({
      edges: [{ id: "link", to: "c", kind: "repair", content: { label: "Again" } }],
      focusSteps: [{ id: "next", label: "Check", targetId: "c" }, { id: "show" }],
    });
    await expect(apply(id, 1, step("stale", "a"))).rejects.toThrow("STALE");
    await expect(apply(id, 2, add("b"))).rejects.toThrow("DUPLICATE_ID");
    await apply(id, 2, drag("a", 45));
    await apply(id, 3, undo(2));
    expect((await boards.read(id))?.document).toMatchObject({
      nodes: [{ id: "a", position: { x: 45 } }, { id: "b", created: 4 }, { id: "c" }],
      edges: [{ id: "link", to: "b", kind: "parallel" }],
      focusSteps: [{ id: "show" }, { id: "next", targetId: "b" }],
    });
    await expect(apply(id, 3, drag("b", 78))).rejects.toThrow("STALE");
    await expect(apply(id, 3, { ...edge, id: "second" })).rejects.toThrow("STALE");
    expect(await boards.apply(id, revision, "session")).toEqual({ revision: 2 });
    const remove = [
      { op: "removeFocusStep", id: "show" },
      { op: "removeFocusStep", id: "next" },
      { op: "removeEdge", id: "link" },
      { op: "removeNode", id: "b" },
    ];
    await apply(id, 4, ...remove);
    await apply(id, 5, undo(5));
    await apply(id, 6, ...remove);
    for (const key of ["show", "next", "link", "b"])
      await expect(apply(id, 7, add(key))).rejects.toThrow("DUPLICATE_ID");
    await expect(apply(id, 7, undo(5))).rejects.toThrow("ALREADY_UNDONE");
    expect((await boards.read(id))?.revision).toEqual(7);
  });
  test("the previous undo writer cannot erase edited items or execute half of a mixed inverse", async () => {
    const { id } = await create();
    await apply(id, 0, add("a"));
    await apply(id, 1, { op: "editNode", id: "a", content: { label: "Revised" } }, add("b"));
    const before = (await boards.read(id))!;
    const old = await db.$client.query(
      "select inverse from board_changes where user_id=$1 and board_id=$2 and revision=2",
      [owner, id],
    );
    expect(old.rows).toEqual([{ inverse: null }]);
    // The previous image sees only created and position.changed. It removes a,
    // reserves the ID and then tries to record the reversal in this transaction.
    await expect(
      db.transaction(async (tx) => {
        await tx.execute(sql`select id from boards where user_id=${owner} and id=${id} for update`);
        await tx.execute(
          sql`insert into board_retired_ids(user_id,board_id,item_id) values(${owner},${id},'a')`,
        );
        const document = { ...before.document, nodes: before.document.nodes.slice(1) };
        await tx.execute(
          sql`update boards set document=${JSON.stringify(document)},revision=3 where user_id=${owner} and id=${id}`,
        );
        await tx.execute(sql`insert into board_changes(user_id,board_id,revision,base_revision,request_id,ops,actor,undo_of)
        values(${owner},${id},3,2,${randomUUID()},${JSON.stringify([undo(1)])},'session',1)`);
      }),
    ).rejects.toMatchObject({ cause: { code: "23514" } });
    expect(await boards.read(id)).toEqual(before);
    await expect(apply(id, 2, undo(1))).rejects.toThrow("STALE");
    await apply(id, 2, undo(2));
    expect((await boards.read(id))?.document.nodes).toMatchObject([{ id: "a", content }]);
    await expect(apply(id, 3, add("b"))).rejects.toThrow("DUPLICATE_ID");
    await apply(id, 3, { op: "removeNode", id: "a" });
  });

  test("undo rollback retains reservations and stamps, and later edits block the whole batch", async () => {
    const { id } = await create();
    await apply(id, 0, add("a"), add("b"), add("c"), edge, step("one", "link"));
    await apply(
      id,
      1,
      { op: "editEdge", id: "link", to: "c" },
      { op: "removeNode", id: "b" },
      { op: "editFocusStep", id: "one", label: "Changed" },
    );
    const before = await boards.read(id);
    const query = async () =>
      (
        await db.$client.query(
          "select edit_revisions,focus_revision from boards where user_id=$1 and id=$2",
          [owner, id],
        )
      ).rows;
    const stamps = await query();
    expect(stamps).toEqual([{ edit_revisions: { link: 2, one: 2 }, focus_revision: 2 }]);
    await db.$client.query(
      "insert into board_changes(user_id,board_id,revision,base_revision,request_id,ops) values ($1,$2,3,2,$3,$4)",
      [owner, id, randomUUID(), JSON.stringify([add("x")])],
    );
    await expect(apply(id, 2, undo(2))).rejects.toMatchObject({ cause: { code: "23505" } });
    expect(await query()).toEqual(stamps);
    expect(await boards.read(id)).toEqual(before);
    await expect(apply(id, 2, add("b"))).rejects.toThrow("DUPLICATE_ID");
    await db.$client.query(
      "delete from board_changes where user_id=$1 and board_id=$2 and revision=3",
      [owner, id],
    );
    await expect(apply(id, 1, { op: "removeEdge", id: "link" })).rejects.toThrow("STALE");
    await apply(id, 2, { op: "editEdge", id: "link", kind: "repair" });
    await expect(apply(id, 3, undo(2))).rejects.toThrow("STALE");
    await expect(apply(id, 3, add("b"))).rejects.toThrow("DUPLICATE_ID");
    expect((await boards.history(id))?.items[1]).toMatchObject({ status: "changed" });
  });

  test("deletion undo refuses a missing or recreated endpoint and a changed step order", async () => {
    const { id } = await create();
    await apply(id, 0, add("a"), add("b"), edge, step("show", "a"));
    await apply(id, 1, { op: "removeEdge", id: "link" });
    await apply(id, 2, { op: "removeNode", id: "b" });
    await expect(apply(id, 3, undo(2))).rejects.toThrow("DEPENDENT");
    await apply(id, 3, undo(3));
    await expect(apply(id, 4, undo(2))).rejects.toThrow("DEPENDENT");
    await apply(id, 4, { op: "removeFocusStep", id: "show" });
    await apply(id, 5, step("another", "b"));
    await expect(apply(id, 6, undo(5))).rejects.toThrow("STALE");
    await apply(id, 6, drag("a", 52));
    await expect(apply(id, 6, { op: "removeNode", id: "a" })).rejects.toMatchObject({
      code: "STALE",
      field: "a.position",
    });
  });
  test("a full deletion batch restores all 32 cards with private cues and fresh positions", async () => {
    const { id } = await create();
    const cards = Array.from({ length: 32 }, (_, i) => ({
      ...add("item" + i),
      content: { ...content, explanation: "文".repeat(400), presenterNote: "Ж".repeat(400) },
    }));
    await apply(id, 0, ...cards.slice(0, 16));
    await apply(id, 1, ...cards.slice(16));
    await apply(id, 2, ...cards.toReversed().map(({ id }) => ({ op: "removeNode", id })));
    expect((await boards.read(id))?.document.nodes).toEqual([]);
    expect(JSON.stringify(await boards.history(id))).not.toMatch(/[文Ж]/);
    await apply(id, 3, undo(3));
    expect((await boards.read(id))?.document.nodes).toEqual(
      cards.map(({ id, content }) => ({
        id,
        content,
        kind: "step",
        created: 4,
        position: { x: 10, y: 20, manual: false, changed: 4 },
      })),
    );
  });
});
