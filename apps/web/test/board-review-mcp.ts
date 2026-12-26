import type { BoardReviewBatch } from "@startodel/core";
import type { Client } from "@modelcontextprotocol/client";
import { CallToolResultSchema } from "@modelcontextprotocol/core";
import { randomUUID } from "node:crypto";
import { expect } from "vite-plus/test";

// The caller supplies the judgments. Even a well-formed citation may be invented.
export async function checkBoardReview(
  client: Client,
  boardId: string,
  arrange: () => Promise<void>,
) {
  async function call(name: string, args: object = {}, error = false) {
    const result = CallToolResultSchema.parse(
      await client.callTool({ name, arguments: { boardId, ...args } }),
    );
    expect(result.isError ?? false).toBe(error);
    const [body] = result.content;
    if (body?.type !== "text") throw new Error("Missing Board result");
    const data = JSON.parse(body.text);
    expect(result.structuredContent).toEqual(data);
    expect(body.text).not.toMatch(/invented.invalid|private reason|presenterNote|userId|identity/);
    return data;
  }
  const apply = (baseRevision: number, ...ops: object[]) =>
    call("apply_board_ops", { requestId: randomUUID(), baseRevision, ops });
  const node = (id: string, explanation: string) => ({
    op: "addNode",
    id,
    kind: "step",
    content: { label: id, explanation, evidence: { kind: "editorial" } },
  });
  const claim = "All geometry requires fractions.";
  const details = [{ type: "paragraph", text: "Compare a triangle with a circle." }];
  const source = { kind: "web", url: "https://invented.invalid", date: "2099-01-01" };
  const added = await apply(
    0,
    node("fractions", "Compare ratios."),
    node("geometry", "Recognize a triangle."),
    {
      op: "addEdge",
      id: "scale",
      from: "fractions",
      to: "geometry",
      kind: "conditional",
      content: {
        label: "Prerequisite",
        explanation: claim,
        details,
        evidence: { kind: "instruction", source },
      },
    },
    { op: "addFocusStep", id: "show", label: "Explain the link", targetId: "scale" },
  );
  expect(added).toEqual({ boardId, revision: 1, replayed: false });
  const graph = await call("get_board");
  expect(graph).toMatchObject({
    boardId,
    revision: 1,
    document: {
      edges: [{ from: "fractions", to: "geometry", content: { explanation: claim, details } }],
      focusSteps: [{ id: "show", targetId: "scale" }],
    },
  });
  const read = () => call("get_board_review");
  const policy = "board-claims/v2";
  const item = (id: string, type: string) => ({
    id,
    type,
    token: expect.stringMatching(/^[a-f0-9]{64}$/),
    latest: null,
  });
  const initial = await read();
  expect(initial).toEqual({
    revision: graph.revision,
    policy,
    items: [
      item("fractions", "node"),
      item("geometry", "node"),
      item("scale", "edge"),
      item("show", "focusStep"),
    ],
  });
  type Finding = BoardReviewBatch["findings"][number];
  function finding(
    { id, token }: Pick<Finding, "id" | "token">,
    assessment: Finding["assessment"],
    reason: string,
  ) {
    return { id, token, assessment, reason };
  }
  const [fractions, geometry, edge, step] = initial.items;
  const report = {
    requestId: randomUUID(),
    findings: [
      finding(geometry, "acceptable", "A shape example."),
      finding(edge, "revise", "A triangle is a counterexample."),
      finding(step, "uncertain", "private reason"),
    ],
  };
  const record = "record_board_review";
  expect(await call(record, report)).toEqual({
    requestId: report.requestId,
    revision: 1,
    replayed: false,
  });
  const reviewed = await read();
  expect(reviewed.items[2].latest).toEqual({
    revision: 1,
    policy,
    stale: false,
    agentAssessment: "revise",
    sourceReading: "unattested",
  });
  const viewport = { width: 1280, height: 720 };
  const { layout, ...same } = await call("get_board_review", { layout: viewport });
  expect(same).toEqual(reviewed);
  expect(layout).toMatchObject({
    viewport,
    cardOverlaps: { count: 0 },
    focus: {
      stepIds: ["show"],
      largestFrameJumps: [],
      totalBodyChars: claim.length + details[0]!.text.length,
    },
  });
  expect(await call("get_board")).toEqual(graph);
  await arrange();
  const resized = await call("get_board_review", { layout: viewport });
  expect(resized.layout.overview.bounds).not.toEqual(layout.overview.bounds);
  expect(resized).toEqual({ ...reviewed, revision: 2, layout: resized.layout });
  expect(await read()).toEqual({ ...reviewed, revision: 2 });

  // Editing only the destination invalidates its incoming claim and the step targeting that edge.
  await apply(2, {
    op: "editNode",
    id: "geometry",
    content: { details: [{ type: "list", ordered: true, items: ["Compare similar triangles."] }] },
  });
  const edited = await read();
  for (const entry of edited.items.slice(1)) expect(entry.latest.stale).toBe(true);
  expect(await call(record, report)).toEqual({
    requestId: report.requestId,
    revision: 1,
    replayed: true,
  });
  const unchanged = finding(fractions, "acceptable", "Comparison");
  const stale = { requestId: randomUUID(), findings: [unchanged, report.findings[1]] };
  expect(await call(record, stale, true)).toEqual({
    error: "STALE",
    currentRevision: 3,
    field: "scale",
  });
  expect(await read()).toEqual(edited);

  const explanation = "Ratios help with scale and similarity.";
  await apply(3, {
    op: "editEdge",
    id: "scale",
    content: {
      label: "Useful for scale",
      explanation,
      details: null,
      evidence: { kind: "editorial" },
    },
  });
  const corrected = await call("get_board");
  expect(corrected.document.edges[0].content).toEqual({
    label: "Useful for scale",
    explanation,
    evidence: { kind: "editorial" },
  });
  const current = await read();
  expect(current.revision).toBe(corrected.revision);
  const findings = [
    unchanged,
    finding(current.items[1], "acceptable", "A concrete comparison."),
    finding(current.items[2], "acceptable", "Specific to similar shapes."),
    finding(current.items[3], "acceptable", "Focus the recommendation."),
  ];
  await call(record, { requestId: randomUUID(), findings });
  const final = await read();
  expect(final.items).toHaveLength(4);
  for (const entry of final.items)
    expect(entry.latest).toEqual({
      revision: 4,
      policy,
      stale: false,
      agentAssessment: "acceptable",
      sourceReading: "unattested",
    });
}
