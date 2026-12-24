import { randomUUID } from "node:crypto";
import { expect, test } from "vite-plus/test";
import {
  BoardAgentBatch,
  BoardCompact,
  BoardDocument,
  boardCoordinateLimit,
  boardReviewIdentity,
  boardReviewSubjects,
  boardShapes,
  compactBoard,
  undoBoardChange,
} from "@startodel/core";
import { roadmap, shortChain } from "./board-roadmap.ts";

const request: BoardCompact = { requestId: randomUUID(), baseRevision: 3, targetAspect: "16:9" };
const identities = (doc: BoardDocument) =>
  boardReviewSubjects(doc).map((s) => boardReviewIdentity(s));
function check(document: BoardDocument) {
  const boxes = document.nodes.map(({ id, kind, position, size }) => ({
    ...position,
    ...(size ?? {
      width:
        kind === "question" && !document.edges.some((e) => e.from === id || e.to === id)
          ? 815
          : 264,
      height: 256,
    }),
    fixed: position.manual || !!size,
  }));
  for (const [i, a] of boxes.entries()) {
    expect(Math.max(Math.abs(a.x), Math.abs(a.y))).toBeLessThanOrEqual(boardCoordinateLimit);
    expect(
      boxes
        .slice(i + 1)
        .find(
          (b) =>
            !(a.fixed && b.fixed) &&
            a.x < b.x + b.width &&
            b.x < a.x + a.width &&
            a.y < b.y + b.height &&
            b.y < a.y + a.height,
        ),
    ).toBeUndefined();
  }
}
function length(document: BoardDocument) {
  const positions = new Map(document.nodes.map((n) => [n.id, n.position]));
  return document.edges.reduce((sum, { from, to }) => {
    const a = positions.get(from)!,
      b = positions.get(to)!;
    return sum + Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
  }, 0);
}

test("a compact roadmap improves nominal fit and connection length without changing any claim", () => {
  const before = structuredClone(roadmap);
  const layout = compactBoard(roadmap, 3, request);
  expect(roadmap).toEqual(before);
  expect(layout).toEqual(compactBoard(roadmap, 3, request));
  const { result, document, inverse } = layout;
  expect(result).toMatchObject({ status: "compacted", moved: 20, pinned: 0 });
  expect(result.estimatedBounds.before).toEqual({ width: 3216, height: 1136 });
  const { width, height } = result.estimatedBounds.after;
  expect(Math.min(1280 / width, 720 / height)).toBeGreaterThanOrEqual(720 / 1216);
  expect(length(document)).toBeLessThan(length(roadmap) / 2);
  expect(Math.min(...document.nodes.map((n) => n.position.x)) + width / 2).toBe(-360);
  expect(Math.min(...document.nodes.map((n) => n.position.y)) + height / 2).toBe(568);
  check(document);
  expect(identities(document)).toEqual(identities(roadmap));
  expect(document.focusSteps).toEqual(roadmap.focusSteps);
  expect(document.edges).toEqual(roadmap.edges);
  expect(document.nodes.every((n) => n.position.changed === 4 && !n.position.manual)).toBe(true);
  expect(undoBoardChange(document, 4, 4, inverse)).toEqual({
    ...roadmap,
    nodes: roadmap.nodes.map((n) => ({ ...n, position: { ...n.position, changed: 5 } })),
  });
  const repeat = compactBoard(document, 4, { ...request, baseRevision: 4 });
  expect(repeat.result).toMatchObject({ status: "unchanged", moved: 0 });
  expect(repeat.document).toBe(document);
  const portrait = compactBoard(roadmap, 3, { ...request, targetAspect: "9:16" });
  expect(portrait.result.estimatedBounds.after.width).toBeLessThan(width);
  check(portrait.document);
});

test("details change claims without changing native shapes or compact Fit", () => {
  for (const plain of [roadmap, shortChain]) {
    const rich = structuredClone(plain);
    for (const item of [...rich.nodes, ...rich.edges]) {
      item.content.details = [{ type: "code", text: "x".repeat(900) }];
    }
    expect(boardShapes(rich.nodes, rich.edges)).toEqual(boardShapes(plain.nodes, plain.edges));
    const expected = compactBoard(plain, 3, request);
    const { document, result, inverse } = compactBoard(rich, 3, request);
    expect(result).toEqual(expected.result);
    expect(inverse).toEqual(expected.inverse);
    expect(identities(rich)).not.toEqual(identities(plain));
    expect(identities(document)).toEqual(identities(rich));
    if (result.status === "compacted") {
      expect(identities(undoBoardChange(document, 4, 4, inverse))).toEqual(identities(rich));
    }
  }
});

test("short captions keep a better or effectively equal Fit despite smaller collision reserves", () => {
  const plan = (pitch: number) => {
    const doc = structuredClone(shortChain);
    doc.nodes.forEach((n, i) => {
      n.position.x = (i % 5) * pitch;
    });
    return compactBoard(doc, 1, { ...request, baseRevision: 1 });
  };
  // At 720p the same candidate would change Fit from 75.3%, 69.9%
  // or 68.0% to 70.2%. At 1080p all four layouts already fit at 100%.
  for (const pitch of [328, 358]) {
    const { result, inverse } = plan(pitch);
    expect(result).toMatchObject({ status: "unchanged", moved: 0, pinned: 0 });
    expect(result.estimatedBounds.after).toEqual(result.estimatedBounds.before);
    expect(inverse.moves).toEqual([]);
  }
  expect(plan(370).result.status).toBe("compacted");
});

test("explicit sizes and manual cards remain obstacles, including overlapping pins", () => {
  const doc = structuredClone(roadmap);
  const [manual, sized] = doc.nodes;
  Object.assign(manual!.position, { manual: true, x: -660, y: 300 });
  Object.assign(sized!, { size: { width: 720, height: 500 }, sizeChanged: 2 });
  Object.assign(sized!.position, { x: -650, y: 300 });
  doc.nodes[2]!.position.x = 50000;
  doc.nodes[3]!.position.x = -50000;
  doc.nodes[17]!.kind = "question";
  const { result, document } = compactBoard(doc, 3, request);
  expect(result).toMatchObject({ status: "compacted", pinned: 2 });
  expect(document.nodes.slice(0, 2)).toEqual(doc.nodes.slice(0, 2));
  check(document);
  for (const n of doc.nodes) n.position.manual = true;
  const limited = compactBoard(doc, 3, request);
  expect(limited.result).toMatchObject({ status: "obstacle_limited", pinned: 20, moved: 0 });
  expect(limited.document).toBe(doc);
});

test("focus on a link orders a cycle, a repair link survives and a world boundary clamps origins", () => {
  const doc = structuredClone(roadmap);
  doc.nodes = doc.nodes.slice(0, 4).reverse();
  doc.edges = doc.edges.slice(0, 3);
  doc.edges.push(
    { ...doc.edges[1]!, id: "cycle", from: "setup", to: "what" },
    { ...doc.edges[1]!, id: "repair", kind: "repair", from: "basics", to: "goal" },
  );
  doc.focusSteps = [{ ...doc.focusSteps[0]!, targetId: "link1" }];
  doc.nodes.forEach((n) => {
    n.position.y = 50000;
  });
  const { document } = compactBoard(doc, 3, request);
  check(document);
  expect(document.edges).toEqual(doc.edges);
  const [first, second] = document.nodes.toSorted(
    (a, b) => a.position.y - b.position.y || a.position.x - b.position.x,
  );
  expect([first!.id, second!.id]).toEqual(["goal", "what"]);
});

test("strict reflow stays outside graph changes and requires the exact head", () => {
  expect(() => compactBoard(roadmap, 4, request)).toThrow("STALE");
  expect(() => compactBoard(roadmap, 2, request)).toThrow("FUTURE_BASE");
  for (const extra of [{ targetAspect: "auto" }, { ops: [] }, { x: 0 }, { ownerId: randomUUID() }])
    expect(BoardCompact.safeParse({ ...request, ...extra }).success).toBe(false);
  expect(
    BoardAgentBatch.safeParse({
      requestId: request.requestId,
      baseRevision: 3,
      ops: [{ op: "compactBoard", targetAspect: "16:9" }],
    }).success,
  ).toBe(false);
});

test("unchanged automatic slots keep their position clocks and never enter the inverse", () => {
  const doc: BoardDocument = {
    v: 1,
    edges: [],
    focusSteps: [],
    nodes: roadmap.nodes
      .slice(1, 4)
      .map((n, i) => ({ ...n, position: { ...n.position, x: (i - 1) * 5000 } })),
  };
  const { document, inverse } = compactBoard(doc, 3, request);
  expect(document.nodes[1]).toEqual(doc.nodes[1]);
  expect(inverse.moves.map((m) => m.id)).toEqual([doc.nodes[0]!.id, doc.nodes[2]!.id]);
  doc.nodes.pop();
  for (const n of doc.nodes) n.kind = "question";
  const headings = compactBoard(doc, 3, request);
  expect(headings.result.status).toBe("compacted");
  check(headings.document);
});
