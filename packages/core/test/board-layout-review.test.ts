import { BoardDocument, boardLayoutReview } from "@startodel/core";
import { expect, test } from "vite-plus/test";
import { shortChain } from "./board-roadmap.ts";

const desktop = { width: 1280, height: 720 };
const step = (targetId: string, i: number) => ({
  id: "show" + i,
  label: "Explain",
  targetId,
  created: 1,
});
function pair() {
  return BoardDocument.parse({
    v: 1,
    nodes: shortChain.nodes.slice(0, 2),
    edges: shortChain.edges.slice(0, 1),
    focusSteps: ["n0", "n1"].map(step),
  });
}

test("Fit uses native minima and saved sizes, including a heading, with no synthetic empty bounds", () => {
  const doc = pair();
  const first = doc.nodes[0]!;
  first.kind = "question";
  first.position.x = -100;
  expect(boardLayoutReview(doc, desktop)).toMatchObject({
    overview: { bounds: { x: -100, y: 0, width: 634, height: 132 }, fitZoom: 1 },
    cardOverlaps: { count: 0, largest: [] },
  });
  doc.edges = [];
  doc.nodes.pop();
  doc.focusSteps = [];
  expect(boardLayoutReview(doc, desktop).overview?.bounds.width).toBe(815);
  first.size = { width: 192, height: 768 };
  first.sizeChanged = 2;
  expect(boardLayoutReview(doc, desktop).overview?.fitZoom).toBe(0.6979);
  expect(boardLayoutReview(doc, { width: 390, height: 844 }).overview?.fitZoom).toBe(0.8125);
  first.position.y = -50000;
  doc.nodes.push({ ...first, id: "far", position: { ...first.position, y: 50000 } });
  expect(boardLayoutReview(doc, desktop).overview).toMatchObject({
    fitZoom: 0.15,
    exceedsPaddedHeight: true,
    exceedsPaddedWidth: false,
  });
  doc.nodes = [];
  expect(boardLayoutReview(doc, desktop)).toMatchObject({
    overview: null,
    focus: { stepCount: 0, totalBodyChars: 0, largestFrameJumps: [] },
  });
});

test("rank consecutive frame centres, including repeated targets and shared edge frames", () => {
  const doc = pair();
  const edge = doc.edges[0]!;
  edge.content.details = [
    { type: "paragraph", text: "🌱" },
    { type: "list", ordered: true, items: ["a", "bc"] },
    { type: "code", text: "x\ny" },
  ];
  doc.focusSteps = ["n0", "n0", "e0", "n1", "n0"].map(step);
  const before = structuredClone(doc);
  const { focus } = boardLayoutReview(doc, desktop);
  // n0, n0, e0, n1 share [0,534]. The last frame centres the 210-wide assessment card.
  expect(focus.largestFrameJumps).toEqual([{ fromStep: 4, toStep: 5, distance: 162 }]);
  expect(focus.stepIds).toEqual(["show0", "show1", "show2", "show3", "show4"]);
  expect(focus.longestBodies[0]).toEqual({
    step: 3,
    targetId: "e0",
    titleChars: 4,
    bodyChars: 13,
    detailBlocks: 3,
  });
  expect(focus.totalBodyChars).toBe(37);
  expect(doc).toEqual(before);
});

test("touching rectangles are clear and the report stays bounded even at 3160 intersections", () => {
  const doc = pair();
  doc.nodes[1]!.position.x = 256;
  expect(boardLayoutReview(doc, desktop).cardOverlaps.count).toBe(0);
  const all = BoardDocument.parse({
    v: 1,
    nodes: Array.from({ length: 80 }, (_, i) => ({
      ...doc.nodes[0],
      id: ("node" + i).padEnd(40, "z"),
    })),
    edges: [],
    focusSteps: Array.from({ length: 32 }, (_, i) => ({
      ...step(("node" + i).padEnd(40, "z"), i),
      id: ("step" + i).padEnd(40, "z"),
    })),
  });
  const layout = boardLayoutReview(all, desktop);
  expect(layout.cardOverlaps.count).toBe(3160);
  expect(layout.cardOverlaps.largest).toHaveLength(3);
  expect(layout.focus.largestFrameJumps).toEqual([]);
  expect(JSON.stringify(layout).length).toBeLessThan(4096);
});
