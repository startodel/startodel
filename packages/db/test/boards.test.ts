import { randomUUID } from "node:crypto";
import { createDatabase, forUser } from "@startodel/db";
import { users } from "@startodel/db/schema";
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
    expect(await other.apply(first.id, change)).toBeUndefined();
    await expect(
      db.$client.query(insert, [visitor, first.id, randomUUID(), JSON.stringify(change.ops)]),
    ).rejects.toMatchObject({ code: "23503" });
    for (const board of [first, second]) {
      const apply = () => boards.apply(board.id, change);
      expect(await Promise.all([apply(), apply()])).toEqual([{ revision: 1 }, { revision: 1 }]);
      await expect(boards.apply(board.id, { ...change, ops: [add("b")] })).rejects.toThrow(
        "REQUEST_REUSED",
      );
    }
    const fresh = createDatabase(url!);
    try {
      expect(await forUser(fresh, owner).boards.apply(first.id, change)).toEqual({ revision: 1 });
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
    await boards.apply(id, batch(0, add("a"), add("b")));
    const move = (target: string, x: number) =>
      boards.apply(id, batch(1, { op: "moveNode", id: target, x, y: 0 }));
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
    expect(await boards.apply(id, rename)).toEqual({ revision: 1 });
    const fresh = createDatabase(url!);
    try {
      const reopened = forUser(fresh, owner).boards;
      expect(await reopened.create(input)).toEqual(original);
      await expect(reopened.create({ ...input, name: "Current" })).rejects.toMatchObject({
        code: "REQUEST_REUSED",
        currentRevision: 1,
      });
      expect(
        await reopened.apply(id, { ...rename, ops: [{ op: "renameBoard", name: "Current" }] }),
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
    await boards.apply(id, batch(0, add("pin")));
    const rename = (name: string) => boards.apply(id, batch(1, { op: "renameBoard", name }));
    const drag = batch(1, { op: "moveNode", id: "pin", x: 70, y: 80 });
    const results = await Promise.allSettled([rename("B"), rename("C"), boards.apply(id, drag)]);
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
    await expect(boards.apply(id, change)).rejects.toMatchObject({ cause: { code: "23505" } });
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
    await expect(boards.apply(id, change)).rejects.toMatchObject({ cause: { code: "23505" } });
    expect(await boards.read(id)).toEqual(before);
  });
});
