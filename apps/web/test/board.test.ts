import { studyOrder } from "@startodel/core";
import { expect, test } from "vite-plus/test";
import {
  BOARD_SIZES,
  type BoardEdge,
  type BoardTopic,
  boardModel,
  layoutBoard,
  topicStates,
  traceHop,
} from "../app/ui-types/board";

const topic = (id: string, level: number, readCount = 0): BoardTopic => ({
  id,
  tag: id.toUpperCase(),
  title: id,
  level,
  lessonCount: 2,
  readCount,
});

// a → b → d, a → c → d, d → e. a is complete, b is complete, c is not.
const topics = [topic("a", 1, 2), topic("b", 2, 2), topic("c", 1), topic("d", 0), topic("e", 0)];
const edges: BoardEdge[] = [
  { from: "a", to: "b" },
  { from: "a", to: "c" },
  { from: "b", to: "d" },
  { from: "c", to: "d" },
  { from: "d", to: "e" },
];

test("all Lessons read completes a Topic and unlocks dependents at any Mastery", () => {
  expect(Object.fromEntries(topicStates(topics, edges))).toEqual({
    a: "complete",
    b: "complete",
    c: "ready",
    d: "blocked",
    e: "blocked",
  });
});

test("a complete Topic stays complete when a prerequisite falls behind", () => {
  const states = topicStates([topic("a", 0), topic("b", 4, 2)], [{ from: "a", to: "b" }]);
  expect(states.get("b")).toBe("complete");
});

test("an unread Lesson reopens a mastered Topic while its dependents stay unlocked", () => {
  const states = topicStates([topic("a", 3, 1), topic("b", 0)], [{ from: "a", to: "b" }]);
  expect(Object.fromEntries(states)).toEqual({ a: "ready", b: "ready" });
});

test("study order puts every prerequisite first and keeps the given order on ties", () => {
  const shuffled = ["e", "d", "c", "b", "a"].map((id) => topics.find((t) => t.id === id)!);
  const order = studyOrder(shuffled, edges).map((t) => t.id);
  expect(order).toEqual(["a", "c", "b", "d", "e"]);
  for (const e of edges) expect(order.indexOf(e.from)).toBeLessThan(order.indexOf(e.to));
});

test("study order ignores edges to Topics outside the list and ends on a cycle", () => {
  const pair = [topic("a", 0), topic("b", 0)];
  expect(studyOrder(pair, [{ from: "zz", to: "a" }]).map((t) => t.id)).toEqual(["a", "b"]);
  const cycle = [
    { from: "a", to: "b" },
    { from: "b", to: "a" },
  ];
  expect(studyOrder(pair, cycle)).toHaveLength(2);
});

test("a trace hop meets both ports horizontally for either direction of travel", () => {
  expect(traceHop({ x: 0, y: 10 }, { x: 100, y: 10 }, 50)).toBe("H100");
  expect(traceHop({ x: 0, y: 0 }, { x: 100, y: 40 }, 50)).toBe("C50 0 50 40 100 40");
  expect(traceHop({ x: 0, y: 40 }, { x: 100, y: 0 }, 50)).toBe("C50 40 50 0 100 0");
});

test("a short rise keeps both control points within the port heights", () => {
  expect(traceHop({ x: 0, y: 0 }, { x: 100, y: 6 }, 50)).toBe("C50 0 50 6 100 6");
});

test("the layout ranks Topics left to right and keeps every part inside the board", () => {
  const size = BOARD_SIZES.regular;
  const board = layoutBoard(topics, edges, size);
  const at = new Map(board.nodes.map((n) => [n.id, n]));
  for (const e of edges) expect(at.get(e.from)!.x).toBeLessThan(at.get(e.to)!.x);
  expect(at.get("b")!.x).toBe(at.get("c")!.x);
  for (const n of board.nodes) {
    expect(n.x).toBeGreaterThanOrEqual(0);
    expect(n.y).toBeGreaterThanOrEqual(0);
    expect(n.x + size.nodeWidth).toBeLessThanOrEqual(board.width);
    expect(n.y + size.nodeHeight).toBeLessThanOrEqual(board.height);
  }
  for (let i = 0; i < board.nodes.length; i++) {
    for (const other of board.nodes.slice(i + 1)) {
      const n = board.nodes[i]!;
      const apart =
        Math.abs(n.x - other.x) >= size.nodeWidth || Math.abs(n.y - other.y) >= size.nodeHeight;
      expect(apart).toBe(true);
    }
  }
});

test("every trace leaves the right edge of its source and enters the left edge of its target", () => {
  const size = BOARD_SIZES.regular;
  const board = layoutBoard(topics, edges, size);
  const at = new Map(board.nodes.map((n) => [n.id, n]));
  expect(board.traces.map((t) => t.id)).toEqual(edges.map((e) => `${e.from}:${e.to}`));
  for (const t of board.traces) {
    const [from, to] = [at.get(t.from)!, at.get(t.to)!];
    expect(t.start.x).toBeCloseTo(from.x + size.nodeWidth, 0);
    expect(t.end.x).toBeCloseTo(to.x, 0);
    for (const [port, node] of [
      [t.start, from],
      [t.end, to],
    ] as const) {
      expect(port.y).toBeGreaterThan(node.y);
      expect(port.y).toBeLessThan(node.y + size.nodeHeight);
    }
    expect(t.d).toMatch(/^M[\d.]+ [\d.]+(?:[HC][\d. ]+)+$/);
    expect(t.d.endsWith("H" + t.end.x) || t.d.endsWith(" " + t.end.x + " " + t.end.y)).toBe(true);
  }
});

test("branching and converging traces use distinct ports in teaching order", () => {
  const board = layoutBoard(topics, edges, BOARD_SIZES.regular);
  const trace = (id: string) => board.traces.find((t) => t.id === id)!;
  expect(trace("a:b").start.y).toBeLessThan(trace("a:c").start.y);
  expect(trace("b:d").end.y).toBeLessThan(trace("c:d").end.y);
});

test("the layout drops self-edges and edges to Topics that are not on the board", () => {
  const board = layoutBoard(
    [topic("a", 0), topic("b", 0)],
    [
      { from: "a", to: "a" },
      { from: "a", to: "gone" },
      { from: "a", to: "b" },
    ],
  );
  expect(board.traces.map((t) => t.id)).toEqual(["a:b"]);
});

test("the model marks a trace live when its prerequisite is complete", () => {
  const board = boardModel(topics, edges);
  const live = Object.fromEntries(board.traces.map((t) => [t.id, t.live]));
  expect(live).toEqual({ "a:b": true, "a:c": true, "b:d": true, "c:d": false, "d:e": false });
  expect(board.parts.some((p) => p.selected)).toBe(false);
});

test.each([false, true])(
  "selection only marks the Topic and lights its incident traces (outline: %s)",
  (outline) => {
    // Both the completed a and the ready f are outside d's neighbourhood.
    const members = [...topics, topic("f", 0)];
    const before = boardModel(members, edges, { outline });
    const after = boardModel(members, edges, { outline, selected: "d" });
    expect(after.parts).toEqual(before.parts.map((p) => ({ ...p, selected: p.id === "d" })));
    expect(after.traces).toEqual(
      before.traces.map((t) => ({ ...t, lit: ["b:d", "c:d", "d:e"].includes(t.id) })),
    );
  },
);

test("an outline board carries no Mastery state: a Public Track has none", () => {
  const board = boardModel(topics, edges, { outline: true });
  expect(new Set(board.parts.map((p) => p.state))).toEqual(new Set(["outline"]));
  expect(board.traces.some((t) => t.live)).toBe(false);
});

test("the compact board uses the smaller part size", () => {
  expect(boardModel(topics, edges, { compact: true }).size).toBe(BOARD_SIZES.compact);
  expect(boardModel(topics, edges, { compact: true }).width).toBeLessThan(
    boardModel(topics, edges).width,
  );
});

test("siblings stack in teaching order regardless of TopicEdge insertion order", () => {
  for (const links of [edges, [...edges].reverse()]) {
    const { nodes } = layoutBoard(topics, links);
    const b = nodes.find((node) => node.id === "b")!;
    const c = nodes.find((node) => node.id === "c")!;
    expect(b.x).toBe(c.x);
    expect(b.y).toBeLessThan(c.y);
  }
});

test.each(Object.values(BOARD_SIZES))(
  "parallel paths stay level across a branch ($nodeWidth)",
  (size) => {
    const board = layoutBoard(
      topics.slice(0, 4),
      [
        { from: "a", to: "c" },
        { from: "a", to: "d" },
        { from: "b", to: "d" },
      ],
      size,
    );
    const [upper, diagonal, lower] = board.traces;
    for (const trace of [upper!, lower!]) {
      expect(trace.start.y).toBe(trace.end.y);
      expect(trace.d).not.toContain("C");
    }
    expect(diagonal!.start.y).toBeGreaterThan(upper!.start.y);
    expect(diagonal!.end.y).toBeLessThan(lower!.end.y);
  },
);

test.each(Object.values(BOARD_SIZES))(
  "curves have straight port clearances even across skipped ranks ($nodeWidth)",
  (size) => {
    const board = layoutBoard(topics, [...edges, { from: "a", to: "e" }], size);
    for (const trace of board.traces) {
      const { start, end, d } = trace;
      expect(d).not.toContain("-");
      for (const [, value] of d.matchAll(/C[\d.]+ [\d.]+ [\d.]+ ([\d.]+)/g)) {
        expect(Number(value)).toBeGreaterThanOrEqual(size.padding);
        expect(Number(value)).toBeLessThanOrEqual(board.height - size.padding);
      }
      const source = board.nodes.find((n) => n.id === trace.from)!;
      const target = board.nodes.find((n) => n.id === trace.to)!;
      expect(start.x).toBe(source.x + size.nodeWidth);
      expect(end.x).toBe(target.x);
      expect(d.startsWith(`M${start.x} ${start.y}H${start.x + 8}`)).toBe(true);
      expect(
        d.endsWith(` ${end.x - 10} ${end.y}H${end.x}`) || d.endsWith(`H${end.x - 10}H${end.x}`),
      ).toBe(true);
      let x = start.x,
        y = start.y;
      for (const [, command, coords] of d.matchAll(/([HC])([\d. ]+)/g)) {
        const values = coords!.split(" ").map(Number);
        if (command === "C") {
          const [cx, cy, dx, dy, tx, ty] = values;
          expect(cy).toBe(y);
          expect(dy).toBe(ty);
          expect(cx).toBeGreaterThan(x);
          expect(dx).toBeLessThan(tx!);
          y = ty!;
        }
        const next = values.at(-2) ?? values[0]!;
        expect(next).toBeGreaterThan(x);
        x = next;
      }
      expect({ x, y }).toEqual(end);
    }
  },
);
