import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { randomUUID } from "node:crypto";
import en from "../i18n/locales/en.json";
import { expect, onTestFinished, test } from "vite-plus/test";
import { chromePath, chromium } from "./browser";
import { checkBoardPath, walkBoardPath } from "./board-focus-mcp";
import { checkBoardReview } from "./board-review-mcp";

export function boardHttpTests(
  environment: () => { origin: string; publicOrigin: string },
  signIn: (login: string) => Promise<string>,
  rpc: (method: string, params: unknown, headers: Record<string, string>) => Promise<Response>,
  restart: (phase?: "readers" | "visual-readers") => Promise<void>,
) {
  const root = "/api/boards";
  async function session(login = "board-owner") {
    const { origin, publicOrigin } = environment();
    const cookie = await signIn(login);
    const headers = { cookie, origin: publicOrigin, "content-type": "application/json" };
    const post = (path: string, body: unknown, override = {}) =>
      fetch(environment().origin + path, {
        method: "POST",
        headers: { ...headers, ...override },
        body: JSON.stringify(body),
      });

    const input = { name: "Build a Track", requestId: randomUUID() };
    return { cookie, input, origin, post };
  }
  async function mcp(viewer: Awaited<ReturnType<typeof session>>) {
    const { token } = await (await viewer.post("/api/mcp-tokens", { name: "Board Agent" })).json();
    const headers = { authorization: "Bearer " + token };
    return async (name: string, args: object, failure = false) => {
      const { result } = await (await rpc("tools/call", { name, arguments: args }, headers)).json();
      expect(result.isError ?? false, name + " " + result.content[0].text).toBe(failure);
      return result.structuredContent ?? { error: result.content[0].text };
    };
  }

  const batch = (baseRevision: number, ops: unknown[]) => ({
    requestId: randomUUID(),
    baseRevision,
    ops,
  });
  const content = (label: string) => ({
    label,
    explanation: "Explain " + label,
    presenterNote: "Private note for " + label,
    evidence: { kind: "editorial" },
  });
  const node = (id: string, x: number) => ({
    op: "addNode",
    kind: "step",
    id,
    content: content(id),
    x,
    y: 20,
  });
  const edge = (from: string, to: string, kind = "sequence") => ({
    op: "addEdge",
    id: from + "-" + to,
    from,
    to,
    kind,
    content: content("Continue to " + to),
  });
  test("private Board Session endpoints require the Owner's Session and same origin", async () => {
    const { input, origin, post, cookie } = await session();
    const other = await signIn("board-visitor");
    expect((await post(root, input, { cookie: "" })).status).toBe(401);
    expect((await post(root, input, { origin: "https://other.example" })).status).toBe(403);
    expect((await post(root, input, { "content-type": "text/plain" })).status).toBe(415);
    expect((await post(root, { ...input, name: "a".repeat(65536) })).status).toBe(413);
    expect((await post(root, { ...input, userId: randomUUID() })).status).toBe(400);
    expect((await post(root, { ...input, visibility: "public" })).status).toBe(400);
    const created = await (await post(root, input)).json();
    expect(created).toEqual({ id: expect.any(String), name: input.name, revision: 0 });

    const path = root + "/" + created.id;
    const changes = path + "/changes";
    const first = batch(0, [node("goal", 0)]);
    for (const id of [created.id, randomUUID()]) {
      const url = root + "/" + id;
      expect((await fetch(origin + url, { headers: { cookie: other } })).status).toBe(404);
      expect((await post(url + "/changes", first, { cookie: other })).status).toBe(404);
    }
    const { token } = await (
      await post("/api/mcp-tokens", { name: "Existing account access" })
    ).json();
    const authorization = "Bearer " + token;
    const { result } = await (await rpc("tools/list", {}, { authorization })).json();
    const names = result.tools.map((tool: { name: string }) => tool.name);
    expect(names).toContain("get_guide");
    expect(names).toEqual(
      expect.arrayContaining([
        "create_board",
        "get_board",
        "apply_board_ops",
        "list_boards",
        "rename_board",
        "get_board_review",
        "record_board_review",
        "compact_board",
      ]),
    );
    expect((await fetch(origin + root, { headers: { authorization } })).status).toBe(401);
    expect((await fetch(origin + path, { headers: { authorization } })).status).toBe(401);
    expect((await post(changes, first, { cookie: "", authorization })).status).toBe(401);

    for (const suffix of ["/revision", "/events", "/changes", "/scene", "/notes/goal"]) {
      for (const headers of [undefined, { authorization }])
        expect((await fetch(origin + path + suffix, { headers })).status).toBe(401);
      for (const url of [path, root + "/" + randomUUID()])
        expect((await fetch(origin + url + suffix, { headers: { cookie: other } })).status).toBe(
          404,
        );
      expect(
        (await fetch(origin + path + suffix + "?owner=1", { headers: { cookie } })).status,
      ).toBe(400);
    }
    expect((await post(changes, { ...first, camera: {} })).status).toBe(400);
  });

  test("a visual reader rollback blocks visual changes and allows ordinary blocks", async () => {
    await restart("visual-readers");
    onTestFinished(() => restart());
    const viewer = await session();
    const { id: boardId } = await (await viewer.post(root, viewer.input)).json();
    const agent = await mcp(viewer);
    const detail = { type: "measure", variant: "fact", label: "Latency", value: 25, unit: "ms" };
    const add = {
      op: "addNode",
      kind: "step",
      id: "example",
      content: {
        label: "Example",
        explanation: "Lead",
        details: [detail],
        evidence: { kind: "editorial" },
      },
    };
    const input = { boardId, ...batch(0, [add]) };
    const before = await agent("get_board", { boardId });
    expect(await agent("apply_board_ops", { ...input, dryRun: true })).toEqual({
      boardId,
      dryRun: true,
      revision: 0,
      writeBlocked: "VISUALS_DISABLED",
      pagination: "notMeasured",
      items: [{ id: "example", titleChars: 7, bodyChars: 19, detailBlocks: 1 }],
    });
    const trade = {
      type: "compare",
      variant: "tradeoff",
      benefit: "Fewer requests",
      limitation: "Stale data",
    };
    const grid = {
      type: "tabular",
      variant: "table",
      heading: "Stage",
      columns: [{ label: "Time", unit: "ms" }],
      rows: [{ label: "Load", values: [25] }],
    };
    const compound = {
      ...input,
      ops: [{ ...add, content: { ...add.content, details: [grid, trade] } }],
    };
    expect(await agent("apply_board_ops", { ...compound, dryRun: true })).toMatchObject({
      revision: 0,
      writeBlocked: "VISUALS_DISABLED",
      items: [{ id: "example", detailBlocks: 2 }],
    });
    expect(await agent("apply_board_ops", compound, true)).toMatchObject({
      error: "VISUALS_DISABLED",
    });
    const events = [
      { at: "10:00", label: "Start" },
      { at: "11:00", label: "Finish" },
    ];
    const timeline = { type: "sequence", variant: "timeline", spacing: "ordinal", events };
    const fork = {
      type: "relation",
      variant: "decision",
      question: "Is it ready?",
      branches: [
        { label: "Yes", text: "Serve" },
        { label: "No", text: "Wait" },
      ],
    };
    const parts = {
      type: "measure",
      variant: "share",
      total: 3,
      unit: "s",
      items: [
        { label: "A", value: 1 },
        { label: "B", value: 2 },
      ],
    };
    const range = { type: "measure", variant: "range", min: -1, max: 1, unit: "°C", marker: 0 };
    const callout = { type: "accent", variant: "callout", text: "One trial." };
    const checklist = {
      type: "accent",
      variant: "checklist",
      items: [{ label: "Ready", status: "unknown" }],
    };
    const mixed = {
      boardId,
      ...batch(0, [
        { ...add, content: { ...add.content, details: [{ type: "paragraph", text: "Ordinary" }] } },
        { ...add, id: "diagram", content: { ...add.content, details: [timeline, fork] } },
        { ...add, id: "shares", content: { ...add.content, details: [parts, callout] } },
        { ...add, id: "interval", content: { ...add.content, details: [range, checklist] } },
      ]),
    };
    expect(await agent("apply_board_ops", { ...mixed, dryRun: true })).toMatchObject({
      revision: 0,
      writeBlocked: "VISUALS_DISABLED",
      items: [
        { id: "example", detailBlocks: 1 },
        { id: "diagram", detailBlocks: 2 },
        { id: "shares", detailBlocks: 2 },
        { id: "interval", detailBlocks: 2 },
      ],
    });
    expect(await agent("apply_board_ops", mixed, true)).toMatchObject({
      error: "VISUALS_DISABLED",
    });
    expect(await agent("get_board", { boardId })).toEqual(before);
    for (const invalid of [
      { ...parts, total: 4 },
      { ...range, marker: 2 },
      { ...callout, html: "<img>" },
      { ...checklist, items: [{ label: "First", status: "action" }] },
      { ...timeline, events: [...events].reverse() },
      { ...fork, branches: [{ ...fork.branches[0], action: "skip" }, fork.branches[1]] },
      { ...grid, rows: [{ label: "Load", values: ["25 ms"] }] },
      { ...trade, action: "run" },
      { ...detail, style: "bad" },
      { ...detail, variant: "iframe" },
    ]) {
      await agent(
        "apply_board_ops",
        {
          ...input,
          dryRun: true,
          ops: [{ ...add, content: { ...add.content, details: [invalid] } }],
        },
        true,
      );
    }
    expect(await agent("apply_board_ops", input, true)).toMatchObject({
      error: "VISUALS_DISABLED",
    });
    expect(await agent("get_board", { boardId })).toEqual(before);
    const plain = {
      ...input,
      ops: [
        {
          ...add,
          content: { ...add.content, details: [{ type: "paragraph", text: "Latency — 25 ms" }] },
        },
      ],
    };
    expect(await agent("apply_board_ops", { ...plain, dryRun: true })).toMatchObject({
      writeBlocked: null,
      revision: 0,
    });
    expect(await agent("apply_board_ops", plain)).toMatchObject({ replayed: false, revision: 1 });
    expect(await agent("apply_board_ops", plain)).toMatchObject({ replayed: true, revision: 1 });
  }, 30000);

  test("Board readers advertise disabled writes and reject rich batches from both transports", async () => {
    const viewer = await session();
    const { id: boardId } = await (await viewer.post(root, viewer.input)).json();
    const { token } = await (await viewer.post("/api/mcp-tokens", { name: "Rollout" })).json();
    const agent = await mcp(viewer);
    const description = async () => {
      const { result } = await (
        await rpc("tools/list", {}, { authorization: "Bearer " + token })
      ).json();
      return result.tools.find((tool: { name: string }) => tool.name === "apply_board_ops")
        .description;
    };
    const contract = async () => (await agent("get_guide", {})).contractVersion;
    const version = await contract();
    expect(await description()).toContain("content.details writes enabled");
    await restart("readers");
    onTestFinished(() => restart());
    expect(await description()).toContain("content.details writes disabled");
    expect(await contract()).not.toBe(version);
    for (const name of ["boards", "board-operations"])
      expect((await agent("read_guide", { name })).body).toContain("DETAILS_DISABLED");

    const changes = root + "/" + boardId + "/changes";
    const plain = batch(0, [node("a", 0), node("b", 300), edge("a", "b")]);
    expect(await (await viewer.post(changes, plain)).json()).toEqual({ revision: 1 });
    const details = [{ type: "paragraph", text: "Hidden until enabled" }];
    const content = { label: "New", explanation: "Lead", evidence: { kind: "editorial" }, details };
    const first = { op: "editNode", id: "a", content: { label: "Must roll back" } };
    const initial = await agent("get_board", { boardId });
    const disabled = { currentRevision: 1, field: "content.details" };
    for (const op of [
      { op: "addNode", id: "c", kind: "step", content },
      { op: "addEdge", id: "link", kind: "sequence", from: "b", to: "a", content },
      { op: "editNode", id: "b", content: { details } },
      { op: "editEdge", id: "a-b", content: { details: null } },
    ]) {
      const request = batch(1, [first, op]);
      expect(await agent("apply_board_ops", { boardId, ...request }, true)).toEqual({
        error: "DETAILS_DISABLED",
        ...disabled,
      });
      const response = await viewer.post(changes, {
        ...request,
        ops: [first, op.op === "addNode" ? { ...op, x: 0, y: 0 } : op],
      });
      expect(response.status).toBe(409);
      expect(await response.json()).toEqual({ code: "DETAILS_DISABLED", ...disabled });
    }
    expect(await agent("get_board", { boardId })).toEqual(initial);
    const accepted = { boardId, ...batch(1, [first]) };
    expect(await agent("apply_board_ops", accepted)).toMatchObject({
      revision: 2,
      replayed: false,
    });
    expect(await agent("apply_board_ops", accepted)).toMatchObject({ revision: 2, replayed: true });
    expect(
      await (await viewer.post(changes, batch(2, [{ op: "undo", targetRevision: 2 }]))).json(),
    ).toEqual({ revision: 3 });
  }, 30000);

  const boardProtocolVersions = ["2025-11-25", "2026-07-28"] as const;
  async function withBoardClient(
    revision: (typeof boardProtocolVersions)[number],
    origin: string,
    post: Awaited<ReturnType<typeof session>>["post"],
    run: (client: Client) => Promise<void>,
  ) {
    const { token } = await (await post("/api/mcp-tokens", { name: "Board protocol" })).json();
    const client = new Client(
      { name: "Board protocol", version: revision },
      {
        supportedProtocolVersions: [revision],
        versionNegotiation: { mode: revision === "2025-11-25" ? "legacy" : { pin: revision } },
      },
    );

    try {
      await client.connect(
        new StreamableHTTPClientTransport(new URL("/mcp", origin), {
          requestInit: { headers: { authorization: "Bearer " + token } },
        }),
      );
      expect(client.getNegotiatedProtocolVersion()).toBe(revision);
      await run(client);
    } finally {
      await client.close();
    }
  }

  test.each(boardProtocolVersions)(
    "existing learner Board tools on MCP %s preserve review tokens across layout reads",
    async (revision) => {
      const { post, input, origin, cookie } = await session("board-sdk-" + revision);
      const title = "Learning C++";
      const { id: boardId } = await (await post(root, { ...input, name: title })).json();
      await withBoardClient(revision, origin, post, async (client) => {
        const tools = (await client.listTools()).tools.map((tool) => tool.name);
        expect(tools).toEqual(
          expect.arrayContaining([
            "create_board",
            "get_board",
            "apply_board_ops",
            "list_boards",
            "rename_board",
            "get_board_review",
            "record_board_review",
            "compact_board",
          ]),
        );
        const guide = await client.callTool({ name: "get_guide", arguments: {} });
        expect(guide.structuredContent).toMatchObject({
          contractVersion: client.getServerVersion()?.version.slice("1.0.0+".length),
        });
        const found = await client.callTool({ name: "list_boards", arguments: { query: "c++" } });
        expect(found.structuredContent).toEqual({
          items: [{ boardId, title, revision: 0 }],
          nextCursor: null,
        });
        const details = [
          { type: "measure", variant: "range", min: 0, max: 5, unit: "ms", marker: 0 },
          { type: "accent", variant: "callout", text: "One timing sample." },
        ];
        const added = await client.callTool({
          name: "apply_board_ops",
          arguments: {
            boardId,
            ...batch(0, [
              {
                op: "addNode",
                id: "entry",
                kind: "step",
                content: {
                  label: "Entry",
                  explanation: "Open the guide",
                  details,
                  evidence: { kind: "editorial" },
                },
              },
            ]),
          },
        });
        expect(added.structuredContent).toEqual({ boardId, revision: 1, replayed: false });
        const preview = await client.callTool({
          name: "apply_board_ops",
          arguments: {
            boardId,
            dryRun: true,
            ...batch(1, [
              {
                op: "editNode",
                id: "entry",
                content: {
                  details: [
                    { type: "measure", variant: "fact", label: "Latency", value: 2.5, unit: "ms" },
                  ],
                },
              },
            ]),
          },
        });
        expect(preview.structuredContent).toMatchObject({
          boardId,
          revision: 1,
          dryRun: true,
          writeBlocked: null,
        });
        const result = await client.callTool({ name: "get_board", arguments: { boardId } });
        if (!result.structuredContent || typeof result.structuredContent !== "object")
          throw new Error("Expected a Board document");
        expect(result.structuredContent).toMatchObject({
          boardId,
          revision: 1,
          document: { nodes: [{ id: "entry", content: { details } }] },
        });
        const rename = { boardId, baseRevision: 1, title: "Why C++?", requestId: randomUUID() };
        const renamed = await client.callTool({ name: "rename_board", arguments: rename });
        expect(renamed.structuredContent).toEqual({
          boardId,
          title: rename.title,
          revision: 2,
          replayed: false,
        });
        const read = await client.callTool({ name: "get_board", arguments: { boardId } });
        expect(read.structuredContent).toEqual({
          ...result.structuredContent,
          name: rename.title,
          revision: 2,
        });
        const changes = root + "/" + boardId + "/changes";
        const history = await (await fetch(origin + changes, { headers: { cookie } })).json();
        expect(history.items).toEqual([
          { actor: "mcp", kind: "rename", revision: 2 },
          expect.objectContaining({
            actor: "mcp",
            kind: "graph",
            revision: 1,
            status: "available",
          }),
        ]);
        const undo = async (targetRevision: number) =>
          (await post(changes, batch(2, [{ op: "undo", targetRevision }]))).json();
        expect(await undo(2)).toEqual({ code: "UNDO_UNAVAILABLE", currentRevision: 2 });
        expect(await undo(1)).toEqual({ revision: 3 });
        expect(
          (await client.callTool({ name: "get_board", arguments: { boardId } })).structuredContent,
        ).toMatchObject({
          boardId,
          revision: 3,
          name: rename.title,
          document: { nodes: [] },
        });

        const math = await (await post(root, { name: "Math", requestId: randomUUID() })).json();
        await checkBoardReview(client, math.id, async () => {
          const response = await post(
            root + "/" + math.id + "/changes",
            batch(1, [
              { op: "moveNode", id: "geometry", x: 550, y: 20 },
              { op: "resizeNode", id: "geometry", width: 410, height: 232 },
            ]),
          );
          expect(await response.json()).toEqual({ revision: 2 });
        });
      });
    },
  );

  test.each(boardProtocolVersions)(
    "rehearse a wide Board without changing the graph or claim review on MCP %s",
    async (revision) => {
      const { post, origin } = await session("board-sdk-" + revision);
      await withBoardClient(revision, origin, post, async (client) => {
        // A wide year in review, with a deliberate overlap and an opening jump.
        const year = await (await post(root, { name: "Year", requestId: randomUUID() })).json();
        const ops = [
          ...Array.from({ length: 36 }, (_, i) => ({
            ...node("n" + i, i === 1 ? -2380 : -2624 + Math.round(((i % 12) * 3936) / 11)),
            y: -440 + Math.floor(i / 12) * 440,
            ...(i === 35 && {
              content: { ...content("Я".repeat(64)), explanation: "Э".repeat(400) },
            }),
          })),
          ...Array.from({ length: 35 }, (_, i) => edge("n" + i, "n" + (i + 1))),
          ...Array.from({ length: 32 }, (_, i) => ({
            op: "addFocusStep",
            id: "s" + i,
            label: "Chapter " + i,
            targetId: "n" + (i === 1 ? 35 : i),
          })),
        ];
        for (let i = 0; i < ops.length; i += 32) {
          const saved = await post(
            root + "/" + year.id + "/changes",
            batch(i / 32, ops.slice(i, i + 32)),
          );
          expect(await saved.json()).toEqual({ revision: i / 32 + 1 });
        }
        const readYear = async (name: string, extra = {}) => {
          const result = await client.callTool({ name, arguments: { boardId: year.id, ...extra } });
          expect(result.isError).toBeFalsy();
          return result.structuredContent as Record<string, unknown>;
        };
        const before = await readYear("get_board");
        const claims = await readYear("get_board_review");
        const wide = await readYear("get_board_review", { layout: { width: 1280, height: 720 } });
        expect(wide).toEqual({ ...claims, layout: expect.any(Object) });
        expect(wide).toMatchObject({
          revision: 4,
          layout: {
            cardCount: 36,
            overview: {
              bounds: { x: -2624, y: -440, width: 4200, height: 1036 },
              fitZoom: 0.279,
              reference16pxAtFit: 4.46,
              exceedsPaddedWidth: false,
            },
            cardOverlaps: { count: 1, largest: [{ a: "n0", b: "n1", width: 12, height: 130 }] },
            longestCardTitles: expect.arrayContaining([{ id: "n35", chars: 64 }]),
            focus: {
              stepCount: 32,
              largestFrameJumps: expect.arrayContaining([
                { fromStep: 1, toStep: 2, distance: 4039.9 },
              ]),
              longestBodies: expect.arrayContaining([
                { step: 2, targetId: "n35", titleChars: 64, bodyChars: 400, detailBlocks: 0 },
              ]),
            },
          },
        });
        expect(JSON.stringify(wide)).not.toMatch(/Private note|ЯЯ|ЭЭ|presenterNote/);
        expect(
          await readYear("get_board_review", { layout: { width: 1920, height: 1080 } }),
        ).toMatchObject({
          layout: { overview: { fitZoom: 0.4314, reference16pxAtFit: 6.9 } },
        });
        const phone = await readYear("get_board_review", { layout: { width: 390, height: 844 } });
        expect(phone).toMatchObject({
          layout: { overview: { fitZoom: 0.15, exceedsPaddedWidth: true } },
        });
        expect(await readYear("get_board")).toEqual(before);
        expect(await readYear("get_board_review")).toEqual(claims);
      });
    },
  );

  test.each(boardProtocolVersions)(
    "restore all five chapter entrances and rehearse the published path on MCP %s",
    async (revision) => {
      const { post, origin, cookie } = await session("board-sdk-" + revision);
      await withBoardClient(revision, origin, post, async (client) => {
        const result = await checkBoardPath(client, async (id) => {
          const path = root + "/" + id;
          const { preview } = await (
            await fetch(origin + path + "/publications", { headers: { cookie } })
          ).json();
          const published = await post(path + "/publish", {
            review: preview.review,
            confirm: true,
            acceptTerms: true,
          });
          expect(published.status).toBe(200);
          return (await published.json()).versionId;
        });
        await walkBoardPath(origin, cookie, result, revision === "2026-07-28");
      });
    },
    60000,
  );

  test("private Board discovery is literal, paginated and scoped to the active credential", async () => {
    const owner = await session("board-finder");
    const visitor = await session("board-finder-other");
    const create = async (send: typeof owner.post, title: string) => {
      const { id } = await (await send(root, { name: title, requestId: randomUUID() })).json();
      expect(id).toEqual(expect.any(String));
      return { boardId: id as string, title, revision: 0 };
    };
    const issue = async () => (await owner.post("/api/mcp-tokens", { name: "Search" })).json();
    const first = await issue();
    const sibling = await issue();
    const request = (name: string, args: object, token = first.token) =>
      rpc(
        "tools/call",
        { name, arguments: args },
        { authorization: "Bearer " + token, cookie: visitor.cookie },
      );
    const call = async (name: string, args: object, token = first.token) =>
      (await (await request(name, args, token)).json()).result;
    const list = async (args: object) => (await call("list_boards", args)).structuredContent;
    const foreign = await create(visitor.post, "C++ 100%_foreign");
    expect(await list({ query: "C++" })).toEqual({ items: [], nextCursor: null });
    const chosen = await create(owner.post, "C++ 100%_Доска");
    const other = await create(owner.post, "C++ 100ab");
    const descending = (a: typeof chosen, b: typeof chosen) => b.boardId.localeCompare(a.boardId);
    expect(await list({ query: "c++" })).toEqual({
      items: [chosen, other].sort(descending),
      nextCursor: null,
    });
    for (const query of ["%", "_", "доска"])
      expect(await list({ query })).toEqual({ items: [chosen], nextCursor: null });
    const pages = [];
    for (let i = 0; i < 21; i++) pages.push(await create(owner.post, "Page " + i));
    pages.sort(descending);
    const page = await list({ query: "page" });
    expect(page).toEqual({ items: pages.slice(0, 20), nextCursor: pages[19]!.boardId });
    expect(await list({ query: "page", before: page.nextCursor })).toEqual({
      items: pages.slice(20),
      nextCursor: null,
    });
    expect((await list({})).items).toHaveLength(20);
    for (const args of [
      { query: " " },
      { query: "x".repeat(101) },
      { before: "invalid" },
      { ownerId: randomUUID() },
      { limit: 200 },
    ])
      expect((await call("list_boards", args)).isError).toBe(true);
    const { boardId } = chosen;
    const rename = { boardId, baseRevision: 0, title: "New", requestId: randomUUID() };
    for (const args of [
      { title: " " },
      { title: "x".repeat(101) },
      { title: "bad\0title" },
      { baseRevision: -1 },
      { baseRevision: 1.5 },
      { requestId: "invalid" },
      { boardId: "bad" },
      { userId: randomUUID() },
      { ops: [] },
    ])
      expect((await call("rename_board", { ...rename, ...args })).isError).toBe(true);
    for (const denied of [foreign.boardId, randomUUID()])
      expect(
        (await call("rename_board", { ...rename, boardId: denied })).structuredContent,
      ).toEqual({ error: "Not found" });
    const lost = await request("rename_board", rename);
    await lost.body!.cancel();
    await restart();
    expect((await call("rename_board", rename)).structuredContent).toEqual({
      boardId,
      title: "New",
      revision: 1,
      replayed: true,
    });
    expect((await call("rename_board", rename, sibling.token)).structuredContent.error).toBe(
      "REQUEST_REUSED",
    );
    for (const args of [{ title: "Other" }, { baseRevision: 1 }])
      expect((await call("rename_board", { ...rename, ...args })).structuredContent.error).toBe(
        "REQUEST_REUSED",
      );
    const changes = root + "/" + boardId + "/changes";
    const replay = {
      requestId: rename.requestId,
      baseRevision: 0,
      ops: [{ op: "renameBoard", name: "New" }],
    };
    expect(await (await owner.post(changes, replay)).json()).toEqual({
      code: "REQUEST_REUSED",
      currentRevision: 1,
    });
    expect(
      (await call("rename_board", { ...rename, requestId: randomUUID() })).structuredContent,
    ).toEqual({ error: "STALE", field: "name", currentRevision: 1 });
    expect(await list({ query: "C++" })).toEqual({ items: [other], nextCursor: null });
    expect(
      (
        await fetch(environment().origin + "/api/mcp-tokens/" + first.id, {
          method: "DELETE",
          headers: { cookie: owner.cookie },
        })
      ).status,
    ).toBe(204);
    expect((await request("list_boards", {})).status).toBe(401);
    expect((await request("rename_board", rename)).status).toBe(401);
  }, 30000);

  test("a new learner creates, fills and opens one private Board after losing the creation reply", async () => {
    const { cookie, post } = await session("board-new-viewer");
    const other = await session("board-mcp-peer");
    const issue = async () => (await post("/api/mcp-tokens", { name: "Study" })).json();
    const first = await issue();
    const request = (name: string, args: object, token = first.token) =>
      rpc(
        "tools/call",
        { name, arguments: args },
        { authorization: "Bearer " + token, cookie: other.cookie },
      );
    const call = async (name: string, args: object, token = first.token) =>
      (await (await request(name, args, token)).json()).result;
    const list = async () =>
      (await (await fetch(environment().origin + root, { headers: { cookie } })).json()).items;
    const input = { title: "Learning plan", requestId: randomUUID() };
    for (const args of [
      { ...input, title: " " },
      { ...input, title: "x".repeat(101) },
      { title: input.title },
      { ...input, ownerId: randomUUID() },
      { ...input, visibility: "public" },
    ])
      expect((await call("create_board", args)).isError).toBe(true);
    expect(await list()).toHaveLength(0);
    const lost = await request("create_board", input);
    await lost.body!.cancel();
    await restart();
    const created = (await call("create_board", input)).structuredContent;
    const { boardId } = created;
    expect(created).toEqual({
      boardId: expect.any(String),
      title: input.title,
      revision: 0,
      url: environment().publicOrigin + "/boards/" + boardId,
    });
    expect(await list()).toMatchObject([{ id: boardId, name: input.title, revision: 0 }]);
    expect(
      (await fetch(environment().origin + new URL(created.url).pathname, { headers: { cookie } }))
        .status,
    ).toBe(200);
    expect(
      (
        await fetch(environment().origin + root + "/" + boardId, {
          headers: { cookie: other.cookie },
        })
      ).status,
    ).toBe(404);
    const change = {
      boardId,
      ...batch(created.revision, [
        {
          op: "addNode",
          id: "start",
          kind: "step",
          content: { label: "Start", explanation: "First step", evidence: { kind: "editorial" } },
        },
      ]),
    };
    expect((await call("apply_board_ops", change)).structuredContent).toEqual({
      boardId,
      revision: 1,
      replayed: false,
    });
    expect((await call("get_board", { boardId })).structuredContent).toMatchObject({
      boardId,
      revision: 1,
      document: { nodes: [{ id: "start" }] },
    });
    expect((await call("create_board", input)).structuredContent).toEqual(created);
    expect(
      (await call("create_board", { ...input, title: "Different" })).structuredContent.error,
    ).toBe("REQUEST_REUSED");
    const sibling = await issue();
    expect((await call("create_board", input, sibling.token)).structuredContent.error).toBe(
      "REQUEST_REUSED",
    );
    const manual = { name: input.title, requestId: input.requestId };
    expect((await post(root, manual)).status).toBe(409);
    const sessionId = randomUUID();
    expect((await post(root, { ...manual, requestId: sessionId })).status).toBe(200);
    expect(
      (await call("create_board", { ...input, requestId: sessionId })).structuredContent.error,
    ).toBe("REQUEST_REUSED");
    const visitor = await (await other.post("/api/mcp-tokens", { name: "Peer" })).json();
    const peer = (await call("create_board", input, visitor.token)).structuredContent;
    expect(peer.boardId).toEqual(expect.any(String));
    expect(peer.boardId).not.toBe(boardId);
    expect((await call("get_board", { boardId: peer.boardId })).structuredContent).toEqual({
      error: "Not found",
    });
    expect((await call("apply_board_ops", change, visitor.token)).structuredContent).toEqual({
      error: "Not found",
    });
    expect(
      (
        await fetch(environment().origin + "/api/mcp-tokens/" + first.id, {
          method: "DELETE",
          headers: { cookie },
        })
      ).status,
    ).toBe(204);
    expect((await request("create_board", input)).status).toBe(401);
    expect(await list()).toHaveLength(2);
  }, 30000);

  test("Board focus receipts cannot cross between a Session and an MCP credential", async () => {
    const { input, post, origin, cookie } = await session();
    const { id: boardId } = await (await post(root, input)).json();
    const path = root + "/" + boardId;
    const changes = path + "/changes";
    const { token } = await (await post("/api/mcp-tokens", { name: "Focus" })).json();
    await post(changes, batch(0, [node("goal", 0)]));
    const apply = async (request: ReturnType<typeof batch>) => {
      const response = await rpc(
        "tools/call",
        { name: "apply_board_ops", arguments: { boardId, ...request } },
        { authorization: "Bearer " + token },
      );
      return (await response.json()).result;
    };

    // Both writers accept exactly the same focus step, including its normalized payload.
    const step = { op: "addFocusStep", id: "intro", label: "Start", targetId: "goal" };
    const agent = batch(1, [step]);
    expect((await apply(agent)).structuredContent).toEqual({
      boardId,
      revision: 2,
      replayed: false,
    });
    const conflict = await post(changes, agent);
    expect(conflict.status).toBe(409);
    expect(await conflict.json()).toEqual({ code: "REQUEST_REUSED", currentRevision: 2 });
    expect((await apply(agent)).structuredContent).toEqual({
      boardId,
      revision: 2,
      replayed: true,
    });

    const human = batch(2, [{ ...step, id: "recap", label: "Recap" }]);
    expect(await (await post(changes, human)).json()).toEqual({ revision: 3 });
    expect(await apply(human)).toMatchObject({
      isError: true,
      structuredContent: { error: "REQUEST_REUSED", currentRevision: 3 },
    });
    expect(await (await post(changes, human)).json()).toEqual({ revision: 3 });
    const head = await (await fetch(origin + path, { headers: { cookie } })).json();
    expect(head.revision).toBe(3);
    expect(head.document.focusSteps.map((item: { id: string }) => item.id)).toEqual([
      "intro",
      "recap",
    ]);
  });

  test("Board Tools scope data to the Owner and replay to the credential across restart", async () => {
    const { cookie, post, input } = await session();
    const other = await session("board-mcp-peer");
    const create = async (send: typeof post) =>
      (await (await send(root, { ...input, requestId: randomUUID() })).json()).id as string;
    const boardId = await create(post);
    const second = await create(post);
    const foreign = await create(other.post);
    const issue = async (send: typeof post) =>
      (await send("/api/mcp-tokens", { name: "Desktop" })).json() as Promise<{
        id: string;
        token: string;
      }>;
    const first = await issue(post);
    const sibling = await issue(post);
    const visitor = await issue(other.post);
    const bearer = (token: string) => ({ authorization: "Bearer " + token });
    const call = async (token: string, name: string, args: object = {}) =>
      (await (await rpc("tools/call", { name, arguments: args }, bearer(token))).json()).result;
    const version = async () =>
      (await call(first.token, "get_guide")).structuredContent.contractVersion;
    const tools = async (token: string) =>
      (await (await rpc("tools/list", {}, bearer(token))).json()).result.tools
        .map((tool: { name: string }) => tool.name)
        .filter((name: string) => name.includes("board"));
    const initial = await version();
    for (const token of [first.token, sibling.token, visitor.token])
      expect(await tools(token)).toEqual([
        "create_board",
        "get_board",
        "apply_board_ops",
        "list_boards",
        "rename_board",
        "get_board_review",
        "record_board_review",
        "compact_board",
      ]);
    expect(
      (await call(first.token, "get_board", { boardId: second })).structuredContent.boardId,
    ).toBe(second);
    for (const args of [
      {},
      { boardId: "missing" },
      { boardId: "/boards/" + boardId },
      { boardId, userId: randomUUID() },
    ])
      expect((await call(first.token, "get_board", args)).isError).toBe(true);
    const action = {
      op: "addNode",
      id: "branch",
      kind: "finding",
      content: {
        label: "A result",
        explanation: "Follow the path",
        evidence: { kind: "editorial" },
      },
    };
    const change = { ...batch(1, [action]), boardId };
    const layout = { boardId, requestId: randomUUID(), baseRevision: 0, targetAspect: "16:9" };
    for (const extra of [
      { userId: randomUUID() },
      { ownerId: randomUUID() },
      { ops: [] },
      { x: 0 },
      { targetAspect: "21:9" },
      { camera: {} },
      { force: true },
      { baseRevision: -1 },
    ])
      expect((await call(first.token, "compact_board", { ...layout, ...extra })).isError).toBe(
        true,
      );
    const empty = (await call(first.token, "compact_board", layout)).structuredContent;
    expect(empty).toMatchObject({
      boardId,
      revision: 0,
      status: "unchanged",
      moved: 0,
      replayed: false,
    });
    expect((await call(sibling.token, "compact_board", layout)).structuredContent.error).toBe(
      "REQUEST_REUSED",
    );
    const source = {
      kind: "web",
      url: "https://example.org/private-canary",
      date: "2026-01-02",
      locator: "secret locator",
    };
    const saved = { ...content("Start"), evidence: { kind: "observation", source } };
    expect(
      (
        await post(
          root + "/" + boardId + "/changes",
          batch(0, [
            { ...node("start", 0), content: saved },
            node("end", 340),
            { ...edge("start", "end"), content: saved },
          ]),
        )
      ).status,
    ).toBe(200);
    const read = await call(first.token, "get_board", { boardId });
    expect(read.structuredContent.document.edges[0].content).toEqual({
      label: "Start",
      explanation: "Explain Start",
      evidence: { kind: "observation" },
    });
    expect(JSON.stringify(read)).not.toMatch(
      /private-canary|secret locator|Private note|presenterNote|userId/,
    );
    const viewport = { width: 1920, height: 1080 };
    const review = await call(first.token, "get_board_review", { boardId, layout: viewport });
    expect(JSON.stringify(review)).not.toMatch(
      /private-canary|secret locator|Private note|presenterNote|userId|identity|credential/,
    );
    const finding = {
      id: "start",
      token: review.structuredContent.items[0].token,
      assessment: "uncertain",
      reason: "Source not available",
    };
    const report = { boardId, requestId: randomUUID(), findings: [finding] };
    for (const [token, denied] of [
      [visitor.token, boardId],
      [first.token, foreign],
      [first.token, randomUUID()],
    ] as const) {
      for (const [name, args] of [
        ["get_board", { boardId: denied }],
        ["apply_board_ops", { ...change, boardId: denied }],
        ["get_board_review", { boardId: denied }],
        ["get_board_review", { boardId: denied, layout: viewport }],
        ["record_board_review", { ...report, boardId: denied }],
        ["compact_board", { ...layout, boardId: denied }],
      ] as const)
        expect(await call(token, name, args)).toMatchObject({
          isError: true,
          structuredContent: { error: "Not found" },
        });
    }
    expect((await call(first.token, "record_board_review", report)).structuredContent).toEqual({
      requestId: report.requestId,
      revision: 1,
      replayed: false,
    });
    expect((await call(sibling.token, "record_board_review", report)).structuredContent.error).toBe(
      "REQUEST_REUSED",
    );
    expect(
      (await call(sibling.token, "record_board_review", { ...report, requestId: randomUUID() }))
        .structuredContent.error,
    ).toBe("STALE");
    expect(
      (
        await call(first.token, "record_board_review", {
          ...report,
          findings: [{ ...finding, reason: "Changed" }],
        })
      ).structuredContent.error,
    ).toBe("REQUEST_REUSED");
    expect((await call(first.token, "get_board", { boardId, ownerId: randomUUID() })).isError).toBe(
      true,
    );
    for (const ops of [
      [node("a", 0)],
      [{ ...action, content: content("unsafe") }],
      [{ op: "undo", targetRevision: 1 }],
      [{ op: "renameBoard", name: "Hidden rename" }],
      Array(33).fill(action),
    ])
      expect((await call(first.token, "apply_board_ops", { ...change, ops })).isError).toBe(true);
    expect((await call(first.token, "apply_board_ops", change)).structuredContent).toEqual({
      boardId,
      revision: 2,
      replayed: false,
    });
    await restart();
    expect(await version()).toBe(initial);
    expect((await call(first.token, "record_board_review", report)).structuredContent).toEqual({
      requestId: report.requestId,
      revision: 1,
      replayed: true,
    });
    expect((await call(first.token, "compact_board", layout)).structuredContent).toEqual({
      ...empty,
      replayed: true,
    });
    expect((await call(first.token, "apply_board_ops", change)).structuredContent).toEqual({
      boardId,
      revision: 2,
      replayed: true,
    });
    expect(
      (
        await call(first.token, "apply_board_ops", {
          ...change,
          ops: [{ ...action, near: "start" }],
        })
      ).structuredContent.error,
    ).toBe("REQUEST_REUSED");
    expect((await call(sibling.token, "apply_board_ops", change)).structuredContent.error).toBe(
      "REQUEST_REUSED",
    );
    const edit = { op: "editNode", id: "branch", content: { label: "Checked" } };
    expect(
      (await call(sibling.token, "apply_board_ops", { boardId, ...batch(2, [edit]) }))
        .structuredContent.revision,
    ).toBe(3);
    expect(
      (
        await call(first.token, "apply_board_ops", {
          boardId,
          ...batch(2, [{ ...edit, content: { label: "Stale" } }]),
        })
      ).structuredContent,
    ).toMatchObject({ error: "STALE", currentRevision: 3, field: "branch.content" });
    expect(
      (await call(first.token, "get_board", { boardId })).structuredContent.document.nodes[2]
        .content.label,
    ).toBe("Checked");
    expect(
      (
        await fetch(environment().origin + "/api/mcp-tokens/" + first.id, {
          method: "DELETE",
          headers: { cookie },
        })
      ).status,
    ).toBe(204);
    for (const [name, args] of [
      ["apply_board_ops", change],
      ["get_board", { boardId }],
      ["get_board_review", { boardId }],
      ["get_board_review", { boardId, layout: viewport }],
      ["record_board_review", report],
      ["compact_board", layout],
    ] as const)
      expect((await rpc("tools/call", { name, arguments: args }, bearer(first.token))).status).toBe(
        401,
      );
    const graph = async () =>
      (await call(sibling.token, "get_board", { boardId })).structuredContent;
    const current = async () =>
      (await call(sibling.token, "get_board_review", { boardId })).structuredContent.items[0];
    const prior = await graph();
    expect(prior.revision).toBe(3);
    expect((await current()).latest).toMatchObject({ agentAssessment: "uncertain", stale: false });
    // Replacing a private locator with the same evidence kind changes only the review token and revision.
    const evidence = { kind: "observation", source: { ...source, locator: "different locator" } };
    const replace = { op: "editNode", id: "start", content: { evidence } };
    expect((await post(root + "/" + boardId + "/changes", batch(3, [replace]))).status).toBe(200);
    expect(await graph()).toEqual({ ...prior, revision: 4 });
    expect((await current()).latest).toMatchObject({ agentAssessment: "uncertain", stale: true });
  }, 30000);

  test("Board history is private and reports exact counts and availability without content", async () => {
    const { cookie, origin, post, input } = await session();
    const visitor = await signIn("board-visitor");
    const { id } = await (await post(root, input)).json();
    const path = root + "/" + id;
    const changes = path + "/changes";
    const history = async () => {
      const result = await fetch(origin + changes, { headers: { cookie } });
      expect(result.headers.get("cache-control")).toContain("private, no-store");
      return result.json();
    };
    const undo = batch(2, [{ op: "undo", targetRevision: 2 }]);
    expect(await history()).toEqual({ revision: 0, items: [] });
    for (const url of [changes, root + "/" + randomUUID() + "/changes"]) {
      expect((await fetch(origin + url, { headers: { cookie: visitor } })).status).toBe(404);
      expect((await post(url, undo, { cookie: visitor })).status).toBe(404);
    }
    expect((await post(changes, { ...undo, actor: "session" })).status).toBe(400);
    expect((await post(changes, batch(0, [node("goal", 0)]))).status).toBe(200);
    const branch = batch(1, [
      node("part", 200),
      edge("goal", "part"),
      { op: "addFocusStep", id: "step", targetId: "goal-part", label: "Part" },
    ]);
    expect((await post(changes, branch)).status).toBe(200);
    const base = { kind: "graph", actor: "session", status: "available", moves: 0, nodes: 1 };
    const first = { ...base, revision: 1, firstId: "goal", edges: 0, steps: 0 };
    const second = { ...base, revision: 2, firstId: "part", edges: 1, steps: 1 };
    expect(await history()).toEqual({
      revision: 2,
      items: [second, { ...first, status: "dependent" }],
    });
    const blocked = await post(changes, batch(2, [{ op: "undo", targetRevision: 1 }]));
    expect(blocked.status).toBe(409);
    expect(await blocked.json()).toEqual({
      code: "DEPENDENT",
      field: "goal-part",
      currentRevision: 2,
    });
    for (let i = 0; i < 2; i++)
      expect(await (await post(changes, undo)).json()).toEqual({ revision: 3 });
    expect(await history()).toEqual({
      revision: 3,
      items: [
        { revision: 3, actor: "session", kind: "undo", targetRevision: 2 },
        { ...second, status: "undone" },
        first,
      ],
    });
    expect(await (await post(changes, { ...undo, requestId: randomUUID() })).json()).toEqual({
      code: "ALREADY_UNDONE",
      currentRevision: 3,
    });
    expect((await post(changes, batch(3, [node("part", 200)]))).status).toBe(409);
  });

  test("Board Session edits reconnect atomically, retry across clients and undo without disclosing notes", async () => {
    const { cookie, post, input, origin } = await session();
    const peer = await session();
    const visitor = await signIn("board-visitor");
    const { id } = await (await post(root, input)).json();
    const path = root + "/" + id;
    const changes = path + "/changes";
    const get = async (suffix = "") =>
      (await fetch(origin + path + suffix, { headers: { cookie } })).json();
    const initial = batch(0, [
      node("a", 0),
      node("b", 250),
      node("c", 500),
      edge("a", "b"),
      { op: "addFocusStep", id: "first", label: "One", targetId: "a-b" },
    ]);
    expect(await (await post(changes, initial)).json()).toEqual({ revision: 1 });
    const edit = { op: "editNode", id: "a", content: { label: " Revised " } };
    const patch = batch(1, [
      edit,
      {
        op: "editEdge",
        id: "a-b",
        kind: "repair",
        to: "c",
        content: { explanation: "Follow the repair" },
      },
      { op: "editFocusStep", id: "first", targetId: "c", label: "Three" },
      { op: "removeNode", id: "b" },
    ]);
    for (const target of [changes, root + "/" + randomUUID() + "/changes"])
      expect((await post(target, patch, { cookie: visitor })).status).toBe(404);
    for (const op of [
      { ...edit, content: { presenterNote: "erase" } },
      { ...edit, position: { x: 1, y: 2 } },
      { ...edit, content: {} },
      { ...edit, userId: randomUUID() },
    ])
      expect((await post(changes, batch(1, [op]))).status).toBe(400);
    expect((await post(changes, batch(1, [edit, { op: "removeEdge", id: "a-b" }]))).status).toBe(
      409,
    );
    expect((await get()).revision).toBe(1);
    expect(
      await (
        await peer.post(changes, batch(1, [{ op: "moveNode", id: "a", x: 42, y: 16 }]))
      ).json(),
    ).toEqual({ revision: 2 });
    const preview = async () => (await get("/publications")).preview;
    const beforeEdit = await preview();
    // Lose the first response. The other Session retries normalized intent.
    expect((await post(changes, patch)).status).toBe(200);
    expect(
      await (
        await peer.post(changes, {
          ...patch,
          ops: [{ ...edit, content: { label: "Revised" } }, ...patch.ops.slice(1)],
        })
      ).json(),
    ).toEqual({ revision: 3 });
    expect(await get()).toMatchObject({
      revision: 3,
      document: {
        nodes: [
          { content: { ...content("a"), label: "Revised" }, position: { x: 42, y: 16 } },
          { id: "c" },
        ],
        edges: [
          {
            id: "a-b",
            to: "c",
            kind: "repair",
            content: { ...content("Continue to b"), explanation: "Follow the repair" },
          },
        ],
        focusSteps: [{ id: "first", label: "Three", targetId: "c" }],
      },
    });
    const history = await get("/changes");
    expect(history.items[0]).toMatchObject({
      revision: 3,
      status: "available",
      edits: 3,
      removals: 1,
    });
    expect(JSON.stringify(history)).not.toMatch(
      /Private note|Revised|repair|inverse|explanation|evidence/,
    );
    expect(await (await post(changes, { ...patch, ops: [edit] })).json()).toMatchObject({
      code: "REQUEST_REUSED",
    });
    expect(await (await post(changes, batch(2, [edit]))).json()).toMatchObject({
      code: "STALE",
      field: "a.content",
    });
    const publish = (review: string) =>
      post(path + "/publish", { review, confirm: true, acceptTerms: true });
    expect((await publish(beforeEdit.review)).status).toBe(409);
    const edited = await preview();
    const version = await (await publish(edited.review)).json();
    expect(version.revision).toBe(3);
    expect(JSON.stringify(edited.snapshot)).not.toMatch(/Private note|evidence|inverse|a-b/);
    const undo = batch(3, [{ op: "undo", targetRevision: 3 }]);
    expect(await (await peer.post(changes, undo)).json()).toEqual({ revision: 4 });
    expect(await (await post(changes, patch)).json()).toEqual({ revision: 3 });
    // Undo restores the private graph only. A reviewed version keeps its own topology.
    expect((await preview()).snapshot).toEqual(beforeEdit.snapshot);
    const pinned = await fetch(origin + "/api/public/boards/" + version.versionId);
    expect(await pinned.json()).toEqual(edited.snapshot);
    expect(edited.snapshot.edges).toMatchObject([{ kind: "repair", from: "n0", to: "n1" }]);
    expect(edited.snapshot.steps).toMatchObject([{ label: "Three", targetId: "n1" }]);
    expect(await get()).toMatchObject({
      revision: 4,
      document: {
        nodes: [
          { content: content("a"), position: { x: 42, y: 16 } },
          { content: content("b"), created: 4 },
          { id: "c" },
        ],
        edges: [{ to: "b", kind: "sequence", content: content("Continue to b") }],
        focusSteps: [{ id: "first", label: "One", targetId: "a-b" }],
      },
    });
  });

  test("Board streams resume at the committed head with revision numbers only", async () => {
    const { post, cookie, input } = await session();
    const { id } = await (await post(root, input)).json();
    const path = root + "/" + id;
    const headers = { cookie };
    async function head(revision: number) {
      const probe = await fetch(environment().origin + path + "/revision", { headers });
      expect(probe.headers.get("cache-control")).toContain("private, no-store");
      expect(await probe.json()).toEqual({ revision });
      const response = await fetch(environment().origin + path + "/events", {
        headers: { ...headers, "Last-Event-ID": "0" },
        signal: AbortSignal.timeout(5000),
      });
      expect(response.headers.get("content-type")).toContain("text/event-stream");
      expect(response.headers.get("cache-control")).toContain("private, no-store");
      const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
      try {
        let first = "";
        while (!first.includes("\n\n")) {
          const { value, done } = await reader.read();
          if (done) throw new Error("Missing Board head");
          first += value;
        }
        expect(first).toBe(`id: ${revision}\ndata: ${revision}\n\n`);
      } finally {
        await reader.cancel();
      }
    }
    await head(0);
    const update = batch(0, [node("private", 0)]);
    for (let i = 0; i < 2; i++)
      expect(await (await post(path + "/changes", update)).json()).toEqual({ revision: 1 });
    await restart();
    await head(1);
  });

  for (const suffix of ["/revision", ""]) {
    test.runIf(!!chromePath())(
      `live Board recovers from a stalled ${suffix ? "revision probe" : "document read"}`,
      async () => {
        const { origin, post, cookie, input } = await session();
        const { id } = await (await post(root, input)).json();
        const path = root + "/" + id;
        const endpoint = origin + path + (suffix || "/scene");
        const browser = await chromium.launch({ executablePath: chromePath() });
        let release!: () => void;
        const hold = new Promise<void>((resolve) => (release = resolve));
        try {
          const page = await browser.newPage();
          const [name, value] = cookie.split("=");
          await page.context().addCookies([{ name: name!, value: value!, url: origin }]);
          const events = origin + path + "/events";
          if (suffix) await page.route(events, (r) => r.abort(), { times: 1 });
          const requests: string[] = [];
          page.on("request", (r) => {
            if (r.url().startsWith(origin + path)) requests.push(r.url());
          });
          let capture!: (revision: number) => void;
          const captured = new Promise<number>((resolve) => (capture = resolve));
          await page.route(
            endpoint,
            async (route) => {
              const response = await route.fetch();
              capture((await response.json()).revision);
              await hold;
              await route.fulfill({ response });
            },
            { times: 1 },
          );
          const add = async (base: number, label: string) => {
            const response = await post(path + "/changes", batch(base, [node(label, base * 350)]));
            expect(await response.json()).toEqual({ revision: base + 1 });
          };
          await page.goto(origin + "/boards/" + id);
          await page.locator(".s-board-scene").waitFor();
          if (!suffix) await add(0, "first");
          const revision = suffix ? 0 : 1;
          expect(await captured).toBe(revision);
          // Keep the response pending. A rejected fetch would exercise a different path.
          await Promise.all([
            page.waitForEvent("requestfailed", {
              predicate: (request) => request.url() === endpoint,
              timeout: suffix ? 9000 : 19000,
            }),
            add(revision, "latest"),
          ]);
          expect(requests).toEqual([events, endpoint]);
          const latest = page.locator(".s-board-node").filter({ hasText: "latest" });
          await latest.waitFor({ timeout: 7000 });
          expect(requests).toEqual([
            events,
            endpoint,
            ...(suffix ? [events] : []),
            origin + path + "/scene",
          ]);
          release();
          await page.evaluate(() => new Promise(requestAnimationFrame));
          expect(await latest.isVisible()).toBe(true);
        } finally {
          release();
          await browser.close();
        }
      },
      40000,
    );
  }

  test("private Board pages keep Owner-only details out of HTML in both locales", async () => {
    const { cookie, origin, post, input } = await session();
    const visitor = await signIn("board-visitor");
    const { id } = await (await post(root, input)).json();
    const card = {
      ...node("question", 0),
      content: {
        ...content("A private question"),
        evidence: {
          kind: "instruction",
          source: { kind: "web", url: "https://example.org/source-canary", date: "2026-01-10" },
        },
      },
    };
    expect((await post(root + "/" + id + "/changes", batch(0, [card]))).status).toBe(200);
    const page = (path: string, session = cookie) =>
      fetch(origin + path, { headers: { cookie: session }, redirect: "manual" });
    for (const prefix of ["", "/ru"]) {
      const list = prefix + "/boards";
      const editor = list + "/" + id;
      for (const path of [list, editor]) {
        const response = await page(path);
        expect(response.status, path).toBe(200);
        expect(response.headers.get("cache-control")).toBe("private, no-store");
        const html = await response.text();
        expect(html).not.toContain("source-canary");
        expect(html).not.toContain("Private note for");
        const brand = [...html.matchAll(/<a\b[^>]*>/g)].filter(([tag]) =>
          tag.includes("s-brand-link"),
        );
        expect(brand).toHaveLength(1);
        expect(brand[0]?.[0]).toContain(`href="${path === editor ? list : prefix + "/app"}"`);
        expect(html).not.toContain("s-work__links");
        if (path === editor) {
          expect(html).toContain("A private question");
          expect(html).not.toContain('class="s-shell"');
        }
      }
      for (const path of [editor, list + "/" + randomUUID(), list + "/bad-id"]) {
        const result = await page(path, visitor);
        expect(result.status, path).toBe(404);
        expect(result.headers.get("cache-control")).toBe("private, no-store");
        expect(await result.text()).not.toContain("A private question");
      }
      expect(await (await page(list, visitor)).text()).not.toContain(input.name);
    }
    const robots = await (await page("/robots.txt")).text();
    expect(robots).toContain("Disallow: /boards");
    expect(robots).toContain("Disallow: /ru/boards");
  });

  test.runIf(!!chromePath())(
    "Board inspections use display data and read one private note only on request",
    async () => {
      const owner = await session();
      const { origin, post, cookie, input } = owner;
      const { id } = await (await post(root, input)).json();
      const path = root + "/" + id;
      const url = origin + path;
      const source = {
        kind: "git",
        repository: "private-canary/reference",
        commit: "d".repeat(40),
        path: "internal/detail.md",
        line: 92,
      };
      const a = {
        ...node("start", 0),
        content: { ...content("Start"), evidence: { kind: "instruction", source } },
      };
      const link = {
        ...edge("start", "end"),
        content: {
          ...content("Suggested next step"),
          explanation: "Another order may also work.",
          evidence: {
            kind: "observation",
            source: { kind: "web", url: "https://source.invalid/hidden", date: "2026-01-10" },
          },
        },
      };
      const ops = [
        a,
        node("end", 340),
        link,
        { op: "addFocusStep", id: "show", label: "Why here?", targetId: link.id },
      ];
      expect((await post(path + "/changes", batch(0, ops))).status).toBe(200);
      const get = (suffix: string) => fetch(url + suffix, { headers: { cookie } });
      const before = await (await get("/scene")).json();
      const agent = await mcp(owner);
      const { items } = await agent("get_board_review", { boardId: id });
      expect(
        await agent("record_board_review", {
          boardId: id,
          requestId: randomUUID(),
          findings: items.map(({ id, token }: { id: string; token: string }) => ({
            id,
            token,
            assessment: "uncertain",
            reason: "Private critique",
          })),
        }),
      ).toMatchObject({ revision: 1, replayed: false });
      const privateData =
        /detail\.md|private-canary|ddddddd|source\.invalid|2026-01-10|Private note for|Private critique|board-claims|sourceReading|agentAssessment|[a-f0-9]{64}/;
      const scene = await get("/scene");
      expect(scene.headers.get("cache-control")).toBe("private, no-store");
      const display = await scene.json();
      expect(display).toEqual(before);
      expect(JSON.stringify(display)).not.toMatch(privateData);
      const { preview } = await (await get("/publications")).json();
      expect(JSON.stringify(preview.snapshot)).not.toMatch(privateData);
      expect(display.edges[0]).toMatchObject({
        hasNote: true,
        content: { explanation: link.content.explanation },
      });
      expect((await get("/notes/show")).status).toBe(404);
      const note = await get("/notes/" + link.id);
      expect(note.headers.get("cache-control")).toBe("private, no-store");
      expect(await note.json()).toEqual({ revision: 1, presenterNote: link.content.presenterNote });
      expect((await (await get("")).json()).document.nodes[0].content).toEqual(a.content);

      const browser = await chromium.launch({ executablePath: chromePath() });
      onTestFinished(async () => {
        await browser.close();
      });
      const page = await browser.newPage({ reducedMotion: "reduce" });
      page.setDefaultTimeout(7000);
      const [name, value] = cookie.split("=");
      await page.context().addCookies([{ name: name!, value: value!, url: origin }]);
      const reads: string[] = [];
      page.on("request", (request) => {
        if (request.url() === url || request.url().startsWith(url + "/notes/"))
          reads.push(request.url());
      });
      await page.goto(origin + "/boards/" + id);
      await page.waitForFunction("window.useNuxtApp?.().isHydrating === false");
      const start = page.locator('.s-board-node[title="Start"]');
      const panel = page.locator(".s-work__detail");
      const toggle = panel.getByRole("button", { name: en.boards.privateNote });
      const camera = () =>
        page.locator(".vue-flow__transformationpane").evaluate((el) => el.style.transform);
      await start.waitFor();
      const overview = await camera();
      await page.getByRole("button", { name: en.boards.startExplanation, exact: true }).click();
      await panel.getByText(link.content.explanation).waitFor();
      expect(await panel.locator(".s-inspector__subtitle").innerText()).toBe("Start → end");
      expect(await panel.innerHTML()).not.toMatch(privateData);
      // Change only visible details through MCP while the step is open. The
      // revision stream refreshes the selected edge without changing focus.
      const literal = '<img src="https://literal.invalid" onerror="alert(1)">';
      const code = "  </code></pre><script>alert(1)</script>\n" + "x".repeat(900);
      const details = [
        { type: "paragraph", text: literal },
        { type: "paragraph", text: "Compare https://example.org with **this**." },
        { type: "list", ordered: true, items: ["One", "Two"] },
        { type: "list", ordered: false, items: ["Another"] },
        { type: "code", language: "html", text: code },
      ];
      const edit = { op: "editEdge", id: link.id, content: { details } };
      const revise = (blocks: unknown[]) => ({
        boardId: id,
        ...batch(1, [edit, { op: "editNode", id: "start", content: { details: blocks } }]),
      });
      for (const invalid of [
        [],
        [{ ...details[0], presenterNote: "private" }],
        Array(9).fill(details[0]),
      ]) {
        await agent("apply_board_ops", revise(invalid), true);
        expect(await (await get("/scene")).json()).toEqual(before);
      }
      const update = revise(details);
      expect(await agent("apply_board_ops", update)).toMatchObject({ revision: 2 });
      expect(await agent("apply_board_ops", update)).toMatchObject({ revision: 2, replayed: true });
      const checkDetails = async (tab: typeof page, mode: "step" | "manual") => {
        const target = tab.locator(".s-work__detail.is-" + mode);
        const body = target.locator(".s-board-details");
        const steps = tab.locator(".s-work__steps");
        let parts = 1;
        if (mode === "step") {
          // The live revision adds a 900-character token that needs continuation.
          const first = await steps.filter({ hasText: /part 1\/\d+/ }).innerText();
          parts = Number(first.match(/part 1\/(\d+)/)?.[1]);
          expect(parts).toBeGreaterThan(1);
        }
        const blocks: { kind: string; text: string }[] = [];
        for (let part = 1; part <= parts; part++) {
          if (part > 1) {
            await tab.getByRole("button", { name: en.boards.nextStep, exact: true }).click();
            await steps.getByText("part " + part + "/" + parts).waitFor();
          }
          // Check the actual highlighted HTML sample after the lazy grammar loads.
          if (await body.locator("pre code").count())
            await body.locator("pre code span").first().waitFor({ state: "attached" });
          const size = await target.evaluate((el) => ({
            width: el.scrollWidth - el.clientWidth,
            height: el.scrollHeight - el.clientHeight,
          }));
          expect(size.width).toBeLessThanOrEqual(0);
          if (mode === "step") expect(size.height).toBeLessThanOrEqual(1);
          else expect(size.height).toBeGreaterThan(0);
          expect(await body.locator("a,img,script,strong").count()).toBe(0);
          expect(await target.innerHTML()).not.toMatch(privateData);
          const fragments = await body
            .locator("p:visible, li:visible, pre code:visible")
            .evaluateAll((nodes) =>
              nodes.map((node) => ({
                kind: node.localName === "li" ? node.parentElement!.localName : node.localName,
                text: node.textContent ?? "",
              })),
            );
          for (const fragment of fragments) {
            const last = blocks.at(-1);
            if (last?.kind === "code" && fragment.kind === "code") last.text += fragment.text;
            else blocks.push(fragment);
          }
        }
        expect(blocks).toEqual([
          { kind: "p", text: literal },
          { kind: "p", text: details[1]!.text },
          { kind: "ol", text: "One" },
          { kind: "ol", text: "Two" },
          { kind: "ul", text: "Another" },
          { kind: "code", text: code },
        ]);
      };
      await checkDetails(page, "step");
      expect(await page.locator(".s-board-scene .s-board-details").count()).toBe(0);
      const current = (await (await get("/publications")).json()).preview;
      const { versionId } = await (
        await post(path + "/publish", { review: current.review, confirm: true, acceptTerms: true })
      ).json();
      const snapshot = await (await fetch(origin + "/api/public/boards/" + versionId)).json();
      expect(snapshot).toEqual(current.snapshot);
      expect(JSON.stringify(snapshot)).not.toMatch(privateData);
      expect(JSON.stringify(await agent("get_board", { boardId: id }))).not.toMatch(privateData);
      expect(JSON.stringify(await (await get("/scene")).json())).not.toMatch(privateData);
      expect(snapshot.nodes[0].content.details).toEqual(details);
      expect(snapshot.edges[0].content.details).toEqual(details);

      // A later edit to this edge alone updates the open step, never the
      // endpoint cards or the version already issued to readers.
      const cardsBefore = (await (await get("")).json()).document.nodes;
      const replacement = { type: "paragraph", text: "Try reversing the two steps." };
      const change = { ...edit, content: { details: [replacement] } };
      expect(await agent("apply_board_ops", { boardId: id, ...batch(2, [change]) })).toMatchObject({
        revision: 3,
      });
      await page.locator(".s-work__detail.is-step").getByText(replacement.text).waitFor();
      expect(await panel.locator(".s-inspector__lead").innerText()).toBe(link.content.explanation);
      expect(await panel.locator(".s-inspector__subtitle").innerText()).toBe("Start → end");
      expect((await (await get("")).json()).document.nodes).toEqual(cardsBefore);
      expect(await (await fetch(origin + "/api/public/boards/" + versionId)).json()).toEqual(
        snapshot,
      );
      expect(await camera()).not.toBe(overview);
      await page.locator(".vue-flow__pane").click({ position: { x: 30, y: 160 } });
      await panel.waitFor({ state: "hidden" });
      await expect.poll(camera).toBe(overview);
      await page.getByRole("button", { name: en.boards.startExplanation, exact: true }).click();
      await panel.getByText(replacement.text).waitFor();
      const reader = await browser.newPage({
        reducedMotion: "reduce",
        viewport: { width: 390, height: 844 },
      });
      await reader.goto(origin + "/b/" + versionId);
      await reader.locator(".s-board-scene").waitFor();
      await reader.getByRole("button", { name: en.boards.startExplanation, exact: true }).click();
      await checkDetails(reader, "step");
      await reader.close();
      await start.press("Enter");
      await panel.getByRole("heading", { name: "Start" }).waitFor();
      await checkDetails(page, "manual");
      expect(await page.locator(".s-work__steps").innerText()).toMatch(/1 \/ 1/);
      expect(await toggle.count()).toBe(0);
      expect(await panel.innerHTML()).not.toMatch(privateData);
      await page.keyboard.press("Escape");
      await panel.waitFor({ state: "hidden" });
      await start.press("Enter");
      await toggle.waitFor();
      expect(await panel.innerHTML()).not.toMatch(privateData);
      expect(reads).toEqual([]);
      const endpoint = url + "/notes/start";
      await page.route(endpoint, (route) => route.abort(), { times: 1 });
      await toggle.click();
      await panel.getByRole("button", { name: en.common.retry }).click();
      await panel.getByText(a.content.presenterNote).waitFor();
      expect(reads).toEqual([endpoint, endpoint]);
      await toggle.click();
      expect(await panel.innerHTML()).not.toMatch(privateData);
      await panel.locator("summary").click();
      await panel.getByRole("button", { name: /Suggested next step/ }).click();
      await panel.getByText(link.content.explanation).waitFor();
      expect(await panel.innerHTML()).not.toMatch(privateData);
      expect(reads).toEqual([endpoint, endpoint]);
    },
    30000,
  );

  test("renames preserve original receipts and detect title changes even after reversal", async () => {
    const { cookie, input, post } = await session();
    const created = await (await post(root, input)).json();
    const path = root + "/" + created.id;
    const changes = path + "/changes";
    const rename = (name: string, base: number) => batch(base, [{ op: "renameBoard", name }]);
    const read = async () =>
      (await fetch(environment().origin + path, { headers: { cookie } })).json();
    const change = rename("Draft", 0);
    const visitor = await signIn("board-visitor");
    expect((await post(changes, change, { cookie: visitor })).status).toBe(404);
    expect((await post(changes, change, { cookie: "" })).status).toBe(401);
    expect((await post(changes, change, { origin: "https://other.example" })).status).toBe(403);
    expect((await post(changes, { ...change, ops: [...change.ops, node("x", 0)] })).status).toBe(
      400,
    );
    const future = await post(changes, rename("Draft", 5));
    expect(future.status).toBe(409);
    expect(await future.json()).toEqual({ code: "FUTURE_BASE", currentRevision: 0 });
    const graph = batch(0, [node("goal", 0)]);
    expect(await (await post(changes, graph)).json()).toEqual({ revision: 1 });
    const initialDocument = (await read()).document;
    expect(await (await post(changes, change)).json()).toEqual({ revision: 2 });
    expect((await read()).document).toEqual(initialDocument);
    expect(await (await post(root, input)).json()).toEqual(created);
    const wrongCreate = await post(root, { ...input, name: "Draft" });
    expect(wrongCreate.status).toBe(409);
    expect(await wrongCreate.json()).toEqual({ code: "REQUEST_REUSED", currentRevision: 2 });
    const drag = batch(1, [{ op: "moveNode", id: "goal", x: 30, y: 40 }]);
    expect(await (await post(changes, drag)).json()).toEqual({ revision: 3 });
    const moved = (await read()).document;
    expect(await (await post(changes, rename(input.name, 2))).json()).toEqual({ revision: 4 });
    const outdated = await post(changes, rename("Replacement", 0));
    expect(outdated.status).toBe(409);
    expect(await outdated.json()).toEqual({ code: "STALE", field: "name", currentRevision: 4 });
    // Replay the lost response after a reversal and a process restart, using the same Session.
    await restart();
    expect(await (await post(root, input)).json()).toEqual(created);
    expect(await (await post(changes, change)).json()).toEqual({ revision: 2 });
    for (const altered of [
      { ...change, baseRevision: 4 },
      { ...change, ops: rename("Other", 0).ops },
    ]) {
      const reused = await post(changes, altered);
      expect(reused.status).toBe(409);
      expect(await reused.json()).toEqual({ code: "REQUEST_REUSED", currentRevision: 4 });
    }
    expect(await read()).toEqual({
      id: created.id,
      name: input.name,
      revision: 4,
      document: moved,
    });
  });

  test("private Board pages omit content and open same-name research Boards by ID", async () => {
    const { cookie, origin, post } = await session("board-research");
    const list = (path = root, sessionCookie = cookie) =>
      fetch(origin + path, { headers: { cookie: sessionCookie } });
    expect((await list(root, "")).status).toBe(401);
    expect((await list(root + "?userId=" + randomUUID())).status).toBe(400);
    const ids: string[] = [];
    for (let i = 0; i < 21; i++) {
      const created = await (
        await post(root, { name: "Hiring trends", requestId: randomUUID() })
      ).json();
      ids.unshift(created.id);
    }
    const first = await list();
    expect(first.headers.get("cache-control")).toBe("private, no-store");
    const { items, nextCursor } = await first.json();
    expect(items.map((b: { id: string }) => b.id)).toEqual(ids.slice(0, 20));
    expect(nextCursor).toBe(ids[19]);
    const last = root + "/" + ids[20];
    const source = { kind: "web", url: "https://example.invalid/survey", date: "2026-03-12" };
    const claim = {
      ...node("survey", 40),
      kind: "finding",
      content: { ...content("Reported vacancies"), evidence: { kind: "observation", source } },
    };
    expect((await post(last + "/changes", batch(0, [claim]))).status).toBe(200);
    const next = root + "/before/" + nextCursor;
    expect(await (await list(next)).json()).toEqual({
      items: [{ id: ids[20], name: "Hiring trends", revision: 1, updatedAt: expect.any(String) }],
      nextCursor: null,
    });
    expect((await (await list(last)).json()).document.nodes[0]).toMatchObject({
      kind: "finding",
      content: claim.content,
    });
    const visitor = await signIn("board-visitor");
    for (const path of [root, next])
      expect(await (await list(path, visitor)).json()).toEqual({ items: [], nextCursor: null });
    expect((await list(root + "/before/bad")).status).toBe(404);
  });

  test("a private Board keeps a drag across a stale branch insertion and rejects a competing move", async () => {
    const { cookie, input, origin, post } = await session();
    const created = await (await post(root, input)).json();
    const path = root + "/" + created.id;
    const read = () => fetch(origin + path, { headers: { cookie } });
    const changes = path + "/changes";
    const ids = [
      "goal",
      "repo",
      "sources",
      "audience",
      "plan",
      "topics",
      "edges",
      "lessons",
      "practice",
      "audit",
      "review",
      "publish",
    ];
    for (let base = 0; base < 3; base++) {
      const ops: unknown[] = [];
      for (let i = base * 4; i < (base + 1) * 4; i++) {
        ops.push(node(ids[i]!, i * 260));
        if (i) ops.push(edge(ids[i - 1]!, ids[i]!));
      }
      expect(await (await post(changes, batch(base, ops))).json()).toEqual({ revision: base + 1 });
      expect((await (await read()).json()).document.nodes).toHaveLength((base + 1) * 4);
    }
    const move = { op: "moveNode", id: "audit", x: 400, y: 180 };
    const drag = batch(3, [move]);
    expect(await (await post(changes, drag)).json()).toEqual({ revision: 4 });
    const branch = batch(3, [
      node("fix", 720),
      edge("audit", "fix", "conditional"),
      edge("fix", "review", "repair"),
      { op: "addFocusStep", id: "step", label: "Resolve findings", targetId: "fix-review" },
    ]);
    expect(await (await post(changes, branch)).json()).toEqual({ revision: 5 });
    const conflict = await post(changes, batch(3, [node("discard", 0), { ...move, x: 50 }]));
    expect(conflict.status).toBe(409);
    expect(await conflict.json()).toEqual({
      code: "STALE",
      currentRevision: 5,
      field: "audit.position",
    });
    expect(await (await post(changes, drag)).json()).toEqual({ revision: 4 });
    expect(await (await post(root, input)).json()).toEqual(created);
    expect((await post(changes, { ...drag, baseRevision: 5 })).status).toBe(409);
    const response = await read();
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    const saved = await response.json();
    expect(saved.revision).toBe(5);
    expect(saved.document.nodes).toHaveLength(13);
    expect(saved.document.nodes[9].position).toEqual({ x: 400, y: 180, manual: true, changed: 4 });
    expect(saved.document.edges).toHaveLength(13);
    expect(saved.document.focusSteps[0].targetId).toBe("fix-review");
  });

  test("Board versions require review, are unlisted and stay pinned across restart and revocation", async () => {
    const { cookie, post, input } = await session();
    const visitor = await signIn("board-visitor");
    const { id } = await (await post(root, input)).json();
    const get = (path: string, cookie = "") =>
      fetch(environment().origin + path, { headers: { cookie }, redirect: "manual" });
    const path = root + "/" + id;
    const review = async () => (await get(path + "/publications", cookie)).json();
    const issue = (data: unknown, override = {}) => post(path + "/publish", data, override);
    const revoke = (versionId: string, override = {}) =>
      post(path + "/revoke", { versionId }, override);
    const publicApi = "/api/public/boards/";
    const hidden = "privatesentinel";
    const source = {
      kind: "git",
      repository: "team/" + hidden,
      path: hidden + ".ts",
      line: 42,
      commit: "1".repeat(40),
    };
    const secret = {
      ...content("Start"),
      presenterNote: hidden,
      evidence: { kind: "observation", source },
    };
    expect((await review()).preview).toBeNull();
    await post(
      path + "/changes",
      batch(0, [
        { ...node(hidden, 0), content: secret },
        node("finish", 325),
        { ...edge(hidden, "finish"), content: secret },
        {
          op: "addFocusStep",
          id: "s" + hidden,
          targetId: hidden + "-finish",
          label: "Follow the path",
        },
      ]),
    );
    const { preview } = await review();
    const intent = { review: preview.review, confirm: true, acceptTerms: true };
    const unavailable = async (version: string) => {
      for (const prefix of [publicApi, "/b/", "/ru/b/"]) {
        for (const session of ["", cookie, visitor]) {
          const response = await get(prefix + version, session);
          expect(response.status, prefix).toBe(404);
          expect(response.headers.get("cache-control")).toBe("private, no-store");
          expect(response.headers.get("location")).toBeNull();
          expect(await response.text()).not.toContain(input.name);
        }
      }
    };
    await unavailable(id);
    expect((await get(publicApi)).status).toBe(404);
    for (const [user, status] of [
      ["", 401],
      [visitor, 404],
    ] as const) {
      expect((await get(path + "/publications", user)).status).toBe(status);
      expect((await issue(intent, { cookie: user })).status).toBe(status);
      expect((await revoke(randomUUID(), { cookie: user })).status).toBe(status);
    }
    expect((await issue(intent, { origin: "https://other.example" })).status).toBe(403);
    expect((await issue({ ...intent, snapshot: preview.snapshot })).status).toBe(400);
    expect((await issue({ ...intent, confirm: false })).status).toBe(400);
    await post(path + "/changes", batch(1, [{ op: "moveNode", id: hidden, x: 18, y: 40 }]));
    expect((await issue(intent)).status).toBe(409);
    const refreshed = (await review()).preview;
    const confirmed = { ...intent, review: refreshed.review };
    const [first, retry] = await Promise.all([issue(confirmed), issue(confirmed)]);
    const receipt = await first.json();
    expect(receipt).toEqual({ versionId: expect.any(String), revision: 2, revoked: false });
    expect(await retry.json()).toEqual(receipt);
    const v1 = receipt.versionId;
    expect((await revoke(v1, { cookie: visitor })).status).toBe(404);
    expect((await revoke(v1, { origin: "https://other.example" })).status).toBe(403);
    expect((await get(path, visitor)).status).toBe(404);
    expect((await get(publicApi + v1 + "/events")).status).toBe(404);
    expect(await (await get("/sitemap.xml")).text()).not.toContain(v1);
    const draft = "secret-edited-draft";
    await post(path + "/changes", batch(2, [{ op: "renameBoard", name: draft }]));
    await restart();
    for (const session of ["", cookie, visitor]) {
      for (const prefix of ["/b/", "/ru/b/", publicApi]) {
        const response = await get(prefix + v1, session);
        expect(response.status).toBe(200);
        expect(response.headers.get("cache-control")).toBe("private, no-store");
        expect(response.headers.get("x-robots-tag")).toContain("noindex");
        expect(response.headers.get("referrer-policy")).toBe("no-referrer");
        const body = await response.text();
        if (prefix === publicApi) expect(JSON.parse(body)).toEqual(refreshed.snapshot);
        expect(body).toContain(input.name);
        for (const forbidden of [
          hidden,
          id,
          draft,
          "presenterNote",
          "repository",
          source.commit,
          "board-owner",
          "board-visitor",
        ])
          expect(body.includes(forbidden), forbidden).toBe(false);
      }
    }
    const redirect = await get("/en/b/" + v1);
    expect(redirect.headers.get("location")).toBe("/b/" + v1);
    expect(redirect.headers.get("cache-control")).toBe("private, no-store");
    const { versionId: v2 } = await (
      await issue({ ...intent, review: (await review()).preview.review })
    ).json();
    expect(v2).not.toBe(v1);
    expect((await review()).items).toHaveLength(2);
    expect((await revoke(v1)).status).toBe(200);
    await restart();
    await unavailable(v1);
    expect(await (await issue(confirmed)).json()).toEqual({ ...receipt, revoked: true });
    expect((await get(publicApi + v1)).status).toBe(404);
    expect((await (await get(publicApi + v2)).json()).name).toBe(draft);
    expect((await (await get(path, cookie)).json()).revision).toBe(3);
  }, 30000);

  test("an Event Loop Lesson keeps the runtime check when its optional Board is revoked", async () => {
    const owner = await session("board-owner");
    const { cookie, origin, post } = owner;
    const author = await session("lesson-board-author");
    const learner = await session("lesson-board-reader");
    const get = (path: string, session = "") =>
      fetch(origin + path, { headers: { cookie: session } });
    const call = await mcp(author);
    const read = await mcp(learner);
    expect((await call("read_guide", { name: "lessons-and-blocks" })).body).toContain(
      "board_version_unavailable",
    );
    const { id: draft } = await (
      await post(root, { name: "Node setup v1", requestId: randomUUID() })
    ).json();
    const path = root + "/" + draft;
    const publish = async () => {
      const { preview } = await (await get(path + "/publications", cookie)).json();
      const result = await post(path + "/publish", {
        review: preview.review,
        confirm: true,
        acceptTerms: true,
      });
      expect(result.status).toBe(200);
      return (await result.json()).versionId as string;
    };
    const originalInstaller = node("installer", 0);
    const installer = {
      ...originalInstaller,
      content: {
        ...originalInstaller.content,
        evidence: {
          kind: "instruction",
          source: { kind: "web", url: "https://lesson-source.invalid/private", date: "2026-01-10" },
        },
      },
    };
    await post(
      path + "/changes",
      batch(0, [installer, node("terminal", 1800), edge("installer", "terminal")]),
    );
    const v1 = await publish();
    const { id: trackId, slug } = await call("create_track", {
      title: "Runtime",
      slug: "runtime-" + randomUUID(),
      language: "en",
      audience: "New to Node.js",
    });
    await call("upsert_topics", { topics: [{ slug: "timers", title: "Timers", language: "en" }] });
    await call("attach_topics_to_track", { trackId, slugs: ["timers"] });
    const action = {
      type: "theory",
      id: "runtime",
      markdown:
        "Use the provided sandbox, or run `node --version` in the same terminal as the example and check that it reports the Node.js version you chose.",
    };
    const board = {
      type: "board",
      id: "install",
      versionId: v1,
      title: "Installing Node.js",
      caption:
        "Follow the installer for your system. Reopen the terminal so it picks up the new path.",
    };
    const lesson = { topic: "timers", title: "Event Loop", blocks: [action] };
    expect(
      (await call("create_lesson", { ...lesson, blocks: [{ ...board, versionId: draft }] }, true))
        .error,
    ).toMatch(/versionId/);
    const { id } = await call("create_lesson", lesson);
    const insert = { id, afterBlockId: action.id, block: board };
    await call(
      "insert_lesson_block",
      { ...insert, dryRun: true, block: { ...board, versionId: randomUUID() } },
      true,
    );
    expect((await call("get_lesson", { id })).blocks).toEqual([action]);
    expect((await call("insert_lesson_block", insert)).blocks).toEqual([action, board]);
    const api = "/api/public/catalog/tracks/" + slug + "/lessons/" + id;
    expect((await get(api)).status).toBe(404);
    expect((await get("/api/lessons/" + id, learner.cookie)).status).toBe(404);
    expect((await get(path + "/publications", author.cookie)).status).toBe(404);
    expect((await author.post(path + "/revoke", { versionId: v1 })).status).toBe(404);
    const translated = {
      ...board,
      title: "Установка Node.js",
      caption: "После установки откройте терминал заново, чтобы обновить путь.",
    };
    await call("update_lesson", {
      id,
      language: "ru",
      title: "Цикл событий",
      blocks: [
        {
          ...action,
          markdown:
            "Используйте песочницу или проверьте версию Node.js командой `node --version` в том же терминале.",
        },
        translated,
      ],
    });
    const content = async (options = {}) =>
      (await call("get_track_content", { trackId, blockTypes: ["board"], ...options })).topics[0]
        .lessons[0];
    const original = await content();
    expect(original.blocks).toMatchObject([
      { ...board, hash: expect.any(String), audit: "unchecked" },
    ]);
    expect((await content({ format: "markdown" })).markdown).toContain("/b/" + v1);
    for (const format of ["json", "markdown"])
      expect(JSON.stringify(await content({ format, exclude: ["links"] }))).not.toContain(v1);
    const selector = { lessonId: id, blockId: board.id, side: "after" };
    const review = () => call("get_lesson_review_view", { trackId, ...selector });
    const { learner: inline, admin } = await review();
    expect(inline.lessons[0].blocks[1].fields).toEqual({
      title: board.title,
      caption: board.caption,
    });
    expect(JSON.stringify(inline)).not.toContain(v1);
    expect(JSON.stringify(inline)).not.toContain("Node setup");
    const citeBoard = (snapshot: string) => {
      const cite = (key: string, field: string, text: string) => ({
        key,
        needs: [],
        at: { ref: inline.lessons[0].blocks[1].ref, field, start: 0, text },
      });
      return call("check_teaching_plan", {
        trackId,
        priors: [],
        reading: { ...selector, snapshot },
        steps: [
          cite("name", "title", board.title),
          cite("instruction", "caption", board.caption),
          cite("pin", "versionId", v1),
          cite("link", "href", "/b/" + v1),
          cite("drawing", "caption", "Explain installer"),
        ],
      });
    };
    const checked = await citeBoard(admin.snapshot);
    expect(checked.findings).toEqual([
      { code: "unlocated", key: "pin" },
      { code: "unlocated", key: "link" },
      { code: "unlocated", key: "drawing" },
    ]);
    expect(JSON.stringify(checked)).not.toContain(v1);
    const shared = await fetch(origin + "/api/tracks/" + trackId + "/visibility", {
      method: "PATCH",
      headers: { cookie: author.cookie, "content-type": "application/json" },
      body: JSON.stringify({ visibility: "public", acceptTerms: true }),
    });
    expect(shared.status).toBe(200);
    const { handle } = await (await get("/api/me", author.cookie)).json();
    expect((await learner.post("/api/tracks/enroll", { login: handle, slug })).status).toBe(201);
    await read("mark_lesson_read", { id });
    const sessionLesson = async () => (await get("/api/lessons/" + id, learner.cookie)).json();
    const { readAt } = await sessionLesson();
    expect(readAt).toBeTruthy();
    const change = async (base: number, ...ops: object[]) =>
      (await post(path + "/changes", batch(base, ops))).json();
    expect(await change(1, { op: "renameBoard", name: "Node setup v2" })).toEqual({ revision: 2 });
    const edit = { op: "editNode", id: "installer", content: { label: "New installer" } };
    const resize = { op: "resizeNode", id: "installer", width: 310, height: 224 };
    expect(await change(2, edit, resize)).toEqual({ revision: 3 });
    const v2 = await publish();
    expect(v2).not.toBe(v1);
    // Undo changes the private draft. Each published version and the Lesson pin stay independent.
    expect(await change(3, { op: "undo", targetRevision: 3 })).toEqual({ revision: 4 });
    const restored = await (await get(path, cookie)).json();
    expect(restored.document.nodes[0].content).toEqual(installer.content);
    expect(restored.document.nodes[0]).not.toHaveProperty("size");
    const boardAgent = await mcp(owner);
    const correction = batch(4, [{ ...edit, content: { label: "Private installer correction" } }]);
    const { items } = await boardAgent("get_board_review", { boardId: draft });
    const boardReport = {
      requestId: randomUUID(),
      findings: [
        {
          id: "installer",
          token: items[0].token,
          assessment: "revise",
          reason: "Private critique",
        },
      ],
    };
    expect(await boardAgent("record_board_review", { boardId: draft, ...boardReport })).toEqual({
      requestId: boardReport.requestId,
      revision: 4,
      replayed: false,
    });
    for (const boardId of [v1, v2])
      for (const [name, args] of [
        ["apply_board_ops", { boardId, ...correction }],
        ["get_board_review", { boardId }],
        ["record_board_review", { boardId, ...boardReport }],
      ] as const)
        expect(await boardAgent(name, args, true)).toEqual({ error: "Not found" });
    expect(await boardAgent("apply_board_ops", { boardId: draft, ...correction })).toEqual({
      boardId: draft,
      revision: 5,
      replayed: false,
    });
    expect((await (await get(path, cookie)).json()).document.nodes[0].content).toEqual({
      ...installer.content,
      label: "Private installer correction",
    });
    const layout = { baseRevision: 5, requestId: randomUUID(), targetAspect: "16:9" };
    for (const boardId of [v1, v2])
      expect(await boardAgent("compact_board", { boardId, ...layout }, true)).toEqual({
        error: "Not found",
      });
    const snapshot = async (version: string) => (await get("/api/public/boards/" + version)).json();
    const before = await Promise.all([snapshot(v1), snapshot(v2)]);
    expect(await boardAgent("compact_board", { boardId: draft, ...layout })).toMatchObject({
      boardId: draft,
      revision: 6,
      status: "compacted",
      moved: 2,
    });
    expect(await Promise.all([snapshot(v1), snapshot(v2)])).toEqual(before);
    const published = async (version: string) =>
      (await (await get("/api/public/boards/" + version)).json()).nodes[0].content;
    expect(await published(v1)).toEqual({ label: "installer", explanation: "Explain installer" });
    expect(await published(v2)).toEqual({
      label: "New installer",
      explanation: "Explain installer",
    });
    expect((await (await get(api)).json()).blocks).toEqual([action, board]);
    expect((await sessionLesson()).lesson.blocks).toEqual([action, board]);
    expect((await (await get("/api/public/boards/" + v1)).json()).name).toBe("Node setup v1");
    const browser = chromePath()
      ? await chromium.launch({ executablePath: chromePath() })
      : undefined;
    onTestFinished(async () => {
      await browser?.close();
    });
    const page = await browser?.newPage({ viewport: { width: 390, height: 844 } });
    const privateReads: string[] = [];
    async function checkFeed(versionId?: string) {
      if (!page) return;
      page.setDefaultTimeout(10000);
      const response = await page.goto(origin + "/t/" + slug + "/lessons/" + id);
      expect(response?.headers()["cache-control"]).toBe("private, no-store");
      const block = page.locator("#lesson-block-install");
      await block.scrollIntoViewIfNeeded();
      const link = block.getByRole("link");
      if (versionId) {
        expect(await link.getAttribute("href")).toBe("/b/" + versionId);
        expect(await block.locator(".s-board-resize").count()).toBe(0);
        if (versionId === v2) {
          const first = link.locator("svg rect").first();
          expect(await first.getAttribute("width")).toBe(String(resize.width));
          expect(await first.getAttribute("height")).toBe(String(resize.height));
        }
      } else {
        await block.getByText(en.lessonBoard.unavailable).waitFor();
        expect(await link.count()).toBe(0);
      }
      expect(await block.innerText()).toContain(board.caption);
      expect(await page.locator("#lesson-block-runtime").innerText()).toContain("node --version");
      expect(await page.content()).not.toMatch(
        /Private note for|Node setup v|lesson-source\.invalid/,
      );
      expect(privateReads).toEqual([]);
    }
    page?.on("request", (request) => {
      if (
        request.resourceType() === "eventsource" ||
        request.url().startsWith(origin + "/api/boards")
      )
        privateReads.push(request.url());
    });
    if (page) {
      await page.goto(origin + "/b/" + v1);
      await page.locator('.s-board-node[title="installer"]').press("Enter");
      await page
        .locator(".s-work__detail")
        .getByText("Explain installer", { exact: true })
        .waitFor();
      expect(await page.content()).not.toMatch(/lesson-source\.invalid|Private note for/);
      expect(await page.locator(".s-inspector__note").count()).toBe(0);
      expect(privateReads).toEqual([]);
    }
    await checkFeed(v1);
    const replace = { id, ops: [{ op: "patch", blockId: board.id, set: { versionId: v2 } }] };
    await read("edit_lesson_blocks", replace, true);
    await call("edit_lesson_blocks", { ...replace, language: "ru" }, true);
    expect((await call("get_lesson", { id, language: "ru" })).blocks[1]).toEqual(translated);
    await post(path + "/revoke", { versionId: v1 });
    expect((await get("/api/public/boards/" + v1)).status).toBe(404);
    expect((await sessionLesson()).lesson.blocks).toEqual([action, board]);
    await checkFeed();
    const revoked = await review();
    expect(revoked.learner).toEqual(inline);
    expect(await citeBoard(revoked.admin.snapshot)).toEqual(checked);
    const unavailable = expect.objectContaining({
      code: "board_version_unavailable",
      severity: "warning",
      blockId: board.id,
      lessonId: id,
      patchPath: "versionId",
    });
    const report = await call("check_track", { trackId });
    expect(report.ok).toBe(true);
    expect(report.issues).toContainEqual(unavailable);
    expect(report.lessonStructure.blockCounts.board).toBe(1);
    expect((await call("get_track_scorecard", { trackId })).nextActions).toContainEqual(
      expect.objectContaining({ code: "board_version_unavailable" }),
    );
    await call("update_lesson", { id, summary: "Check the runtime first." });
    await call("insert_lesson_block", { ...insert, block: { ...board, id: "copy" } }, true);
    await call("edit_lesson_blocks", replace);
    expect((await call("check_track", { trackId })).issues).not.toContainEqual(unavailable);
    expect((await content()).blocks[0].hash).not.toBe(original.blocks[0].hash);
    const updated = { ...board, versionId: v2 };
    expect(await sessionLesson()).toMatchObject({ readAt, lesson: { blocks: [action, updated] } });
    expect((await (await get(api)).json()).blocks).toEqual([action, updated]);
    const stale = await call("get_lesson", { id, language: "ru" });
    expect(stale.translation).toBe("stale");
    expect(stale.blocks[1]).toEqual({ ...translated, versionId: v2 });
    await checkFeed(v2);
  }, 30000);
}
