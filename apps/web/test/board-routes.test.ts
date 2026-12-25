import { expect, test } from "vite-plus/test";
import {
  attach,
  boardMark,
  boardMarkSize,
  markHalfGap,
  pageOverhang,
} from "../app/ui-types/board-ports";
import {
  boardBounds,
  boardRoute,
  boardRoutes,
  parallelArrow,
  type BoardRoute,
} from "../app/ui-types/board-scene";

const box = (x: number, y: number, role?: string) => ({ x, y, width: 214, height: 116, role });
const five = new Map([
  ["a", box(0, 0)],
  ["b", box(0, 180)],
  ["c", box(560, 0)],
  ["d", box(560, 180)],
  ["e", box(0, 360)],
]);
const links = ["ac", "bc", "ec", "ed", "bd"].map((id) => ({ id, from: id[0]!, to: id[1]! }));

// Compare overlapping intervals only on parallel runs. Crossing at a point is fine.
function runs({ points }: BoardRoute) {
  return points.slice(1).map((q, i) => {
    const p = points[i]!;
    const row = p.y === q.y;
    expect(row).not.toBe(p.x === q.x);
    const u = row ? p.x : p.y,
      v = row ? q.x : q.y;
    return { row, axis: row ? p.y : p.x, lo: Math.min(u, v), hi: Math.max(u, v) };
  });
}

test("connections from three rows keep the two straight routes and leave each arrow its own approach", () => {
  for (const positions of [
    five,
    new Map(five).set("c", box(560, 0, "outcome")).set("d", box(560, 180, "decision")),
  ]) {
    const paths = boardRoutes(links, positions);
    expect(paths.size).toBe(5);
    if (positions === five) {
      for (const { id, from, to } of [links[0]!, links[4]!])
        expect(paths.get(id)).toEqual(
          boardRoute(five.get(from)!, five.get(to)!, [...five.values()]),
        );
    }
    for (const route of paths.values()) {
      expect(Object.isFrozen(route.points) && route.points.every(Object.isFrozen)).toBe(true);
      expect(route.start).toBe(route.points[0]);
      expect(route.end).toBe(route.points.at(-1));
      expect(route.angle).toBe(0);
      const segments = runs(route);
      for (const other of paths.values()) {
        if (route === other) continue;
        expect(
          Math.hypot(route.end.x - other.end.x, route.end.y - other.end.y),
        ).toBeGreaterThanOrEqual(16);
        for (const a of segments)
          for (const b of runs(other)) {
            if (a.row === b.row && a.lo < b.hi && b.lo < a.hi)
              expect(Math.abs(a.axis - b.axis)).toBeGreaterThanOrEqual(16);
          }
      }
    }
  }
});

test("routing priorities are independent of delivery order, including reverse lanes", () => {
  let seed = 61;
  function shuffle<T>(values: T[]) {
    const out = values.slice();
    for (let i = out.length - 1; i > 0; i--) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const j = seed % (i + 1);
      [out[i], out[j]] = [out[j]!, out[i]!];
    }
    return out;
  }
  for (const edges of [
    links,
    [...links, { id: "ca", from: "c", to: "a", kind: "repair" as const }],
  ]) {
    const expected = [...boardRoutes(edges, five)];
    for (let i = 0; i < 100; i++)
      expect([...boardRoutes(shuffle(edges), new Map(shuffle([...five])))]).toEqual(expected);
  }
});

test("perpendicular crossings do not move either path", () => {
  const positions = new Map([
    ["a", box(-300, 0)],
    ["b", box(300, 0)],
    ["c", box(0, -240)],
    ["d", box(0, 240)],
  ]);
  const edges = [
    { id: "horizontal", from: "a", to: "b" },
    { id: "vertical", from: "c", to: "d" },
  ];
  const both = boardRoutes(edges, positions);
  for (const edge of edges)
    expect(both.get(edge.id)).toEqual(boardRoutes([edge], positions).get(edge.id));
});

test("dragging an obstacle or resizing a destination reroutes against live boxes and restores the overview", () => {
  const saved = boardRoutes(links, five);
  const obstacle = { ...box(310, 110), width: 140, height: 60 };
  const moved = new Map(five).set("obstacle", obstacle).set("d", { ...box(560, 180), height: 152 });
  const paths = boardRoutes(links, moved);
  expect(paths.get("bc")!.path).not.toBe(saved.get("bc")!.path);
  for (const path of paths.values())
    for (const { row, axis, lo, hi } of runs(path)) {
      if (row && axis > 110 && axis < 170) expect(hi <= 310 || lo >= 450).toBe(true);
      if (!row && axis > 310 && axis < 450) expect(hi <= 110 || lo >= 170).toBe(true);
    }
  expect(boardRoutes(links, five)).toEqual(saved);
});

test("off-centre ports follow the stretched card outline on both ends", () => {
  const bundle = Array.from({ length: 3 }, (_, i) => ({ id: String(i), from: "a", to: "b" }));
  const a = { ...box(0, 0, "goal"), height: 96 },
    b = { ...box(560, 0, "decision"), width: 412, height: 96 };
  const positions = new Map([
    ["a", a],
    ["b", b],
  ]);
  for (const { start, end } of boardRoutes(bundle, positions).values()) {
    expect(Math.hypot(start.x - (214 - 48), start.y - 48)).toBeCloseTo(48);
    const d = (Math.abs(end.y - 48) * 132) / 96;
    expect(end.x).toBeCloseTo(560 + 2 * (d === 0 ? 0.5 : 2 + (19 * (d - 7)) / 50));
  }
  positions.set("b", { ...b, role: "example" });
  expect(boardRoutes(bundle, positions).get("0")!.end.x).toBeCloseTo(560 + 412 / 264);
  const papers = new Map([
    ["a", { ...box(0, 0, "list"), width: 192, height: 132 }],
    ["b", { ...box(0, 300, "folder"), width: 192, height: 126 }],
  ]);
  const paths = boardRoutes([...bundle, { id: "3", from: "a", to: "b" }], papers);
  const ys = [...paths.values()].map((p) => p.end.y);
  expect(Math.min(...ys)).toBe(294);
  expect(Math.max(...ys)).toBe(312);
  for (const { start } of paths.values()) {
    // The list SVG ends on a cubic, not at the bottom of the viewBox.
    expect(start.y).toBeGreaterThan(108);
    expect(start.y).toBeLessThan(132);
  }
});

test("projected ports and lower detours preserve the original aligned outcome spans", () => {
  const positions = new Map([
    ["a", box(0, 0, "decision")],
    ["b", box(280, 0)],
    ["c", box(560, 0, "outcome")],
    ["d", box(840, 0, "outcome")],
  ]);
  const paths = boardRoutes(
    ["c", "d"].map((to) => ({ from: "a", to, id: to, kind: "conditional" })),
    positions,
  );
  expect(paths.get("c")!.levelSpan).toBe(560);
  expect(paths.get("d")!.levelSpan).toBe(840);
  expect(paths.get("c")!.start.y).not.toBe(paths.get("c")!.end.y);
  expect(paths.get("d")!.points[1]!.y).toBeGreaterThan(116);
});

test("Fit and the Lesson preview include outside turns", () => {
  const positions = new Map([
    ["a", box(0, 0)],
    ["b", box(280, 0)],
    ["c", box(560, 0)],
  ]);
  const paths = boardRoutes([links[0]!], positions);
  const bounds = boardBounds([...positions.values()], paths.values());
  expect(bounds.y).toBeLessThan(0);
  expect(bounds.height + bounds.y).toBe(116);
  expect(bounds.width).toBe(774);
});

test("even a fully obstructed 80-card drag keeps all 160 links finite", () => {
  const positions = new Map(
    Array.from({ length: 80 }, (_, i) => [
      String(i),
      Object.freeze({ ...box(0, 0, i % 2 ? "outcome" : "decision"), width: 32, height: 24 }),
    ]),
  );
  const edges = Array.from({ length: 160 }, (_, i) => ({
    id: String(i),
    from: String(i % 80),
    to: String((i + (i < 80 ? 1 : 10)) % 80),
  }));
  const routes = boardRoutes(edges, positions);
  expect(routes.size).toBe(160);
  for (const route of routes.values()) {
    expect(route.path).not.toMatch(/NaN|Infinity/);
    expect(Number.isFinite(route.angle)).toBe(true);
    expect(route.hitWidth).toBeGreaterThan(0);
    expect(runs(route).length).toBeGreaterThan(0);
  }
});

// Four connections from every left-hand card. Unlike a piled drag, this leaves
// many unobstructed alternatives. Count coordinate reads instead of timing CI.
test.each([20, 40, 60, 80])(
  "a drag across a two-column board with %i cards only redraws changed routes",
  (n) => {
    let reads = 0;
    const rows = n / 2;
    const positions = new Map(
      Array.from(
        { length: n },
        (_, i) =>
          [
            "n" + i,
            {
              ...box(0, 0),
              get x() {
                reads++;
                return (i % 2) * 560;
              },
              get y() {
                reads++;
                return Math.floor(i / 2) * 180;
              },
            },
          ] as const,
      ),
    );
    const edges = Array.from({ length: 2 * n }, (_, i) => ({
      id: "e" + i,
      kind: "sequence" as const,
      from: "n" + 2 * (i % rows),
      to: "n" + (2 * (((i % rows) + Math.floor(i / rows)) % rows) + 1),
    }));
    const original = boardRoutes(edges, positions);
    expect(original.size).toBe(2 * n);
    expect(
      new Set([...original.values()].map((r) => r.end.x + "," + r.end.y)).size,
    ).toBeGreaterThanOrEqual(2 * n - 1);
    const moved = new Map(positions);
    moved.set("n4", box(24, 366));
    reads = 0;
    const live = boardRoutes(edges, moved, original);
    // Allow the existing pair planner to scan all cards. Repeating those
    // scans for every candidate lane would exceed 100 reads per card/link.
    expect(reads).toBeLessThan(64 * n * edges.length);
    expect(live.get("e2")).not.toBe(original.get("e2"));
    expect(live.get("e0")).toBe(original.get("e0"));
    expect(live).toEqual(boardRoutes(edges, moved));
    expect(boardRoutes(edges, positions, live)).toEqual(original);
  },
);

test("parallel rails finish at the head base on all four sides of a stack without moving the route", () => {
  const pages = box(0, 0, "pages");
  for (const [source, tip, paint] of [
    [box(468, 0), { x: 226, y: 58 }, "M468 58 L238 58"],
    [box(0, -275), { x: 107, y: -12 }, "M107 -159 L107 -24"],
    [box(-468, 0), { x: 0, y: 58 }, "M-254 58 L-12 58"],
    [box(0, 275), { x: 107, y: 116 }, "M107 275 L107 128"],
  ] as const) {
    const positions = new Map([
      ["a", source],
      ["b", pages],
    ]);
    const edges = [{ id: "ab", from: "a", to: "b", kind: "parallel" as const }];
    const routes = boardRoutes(edges, positions);
    const route = routes.get("ab")!;
    const before = structuredClone(route);
    const bounds = boardBounds([...positions.values()], routes.values());
    expect(parallelArrow(route, pages)).toEqual({ tip, depth: 12, path: paint });
    expect(parallelArrow(route, box(0, 0, "plan")).tip).toEqual(route.end);
    expect(route).toEqual(before);
    expect(boardRoutes(edges, positions, routes).get("ab")).toBe(route);
    expect(boardBounds([...positions.values()], routes.values())).toEqual(bounds);
  }
});

test("a resized stack exposes a different paper near each rounded corner", () => {
  const target = { ...box(30, -20, "pages"), width: 350, height: 170 };
  // At 11px from the bottom the last paper has ended. At 6px the front is outermost.
  for (const [distance, offset] of [
    [11, 6],
    [6, 0],
    [36, 12],
  ] as const) {
    const y = target.y + target.height - distance;
    const x = target.x + distance;
    const right = target.x + target.width;
    const inset = 16 - Math.sqrt(16 ** 2 - Math.max(0, 16 - distance + offset) ** 2);
    const east = attach(
      [
        { x: 600, y },
        { x: right, y },
      ],
      box(600, y - 58),
      target,
    )[1]!;
    const north = attach(
      [
        { x, y: -200 },
        { x, y: target.y },
      ],
      box(x - 107, -316),
      target,
    )[1]!;
    expect(east.x + pageOverhang(target, east, { x: 1, y: 0 })).toBeCloseTo(right + offset - inset);
    expect(north.y - pageOverhang(target, north, { x: 0, y: -1 })).toBeCloseTo(
      target.y - offset + inset,
    );
  }
});

test("short drag gaps never reverse the rails or pull the final curve out of shape", () => {
  const target = box(0, 0, "pages");
  const route = (x: number, y: number) => boardRoute(box(x, y), target, []);
  expect(parallelArrow(route(216, 0), target)).toMatchObject({ depth: 0, path: "M216 58 L216 58" });
  expect(parallelArrow(route(237, 0), target)).toMatchObject({
    depth: 6.5,
    path: "M237 58 L232.5 58",
  });
  for (const [x, y] of [
    [260, 110],
    [280, 110],
    [290, 110],
    [400, 280],
  ] as const) {
    const hit = route(x, y);
    const { path, depth } = parallelArrow(hit, target);
    const prefix = hit.path.slice(0, hit.path.lastIndexOf(" L"));
    expect(path.startsWith(prefix + " L")).toBe(true);
    const bendEnd = Number(prefix.split(" ").at(-2));
    const railEnd = Number(path.split(" L").at(-1)!.split(" ")[0]);
    expect(railEnd).toBeLessThanOrEqual(bendEnd);
    expect(railEnd).toBeCloseTo(Math.min(bendEnd, 226 + depth));
    expect(depth).toBeLessThanOrEqual(Math.max(0, bendEnd - 226) + 1e-8);
  }
});

test("the top mark yields to the measured routes without changing any port", () => {
  const target = { ...box(30, 290, "plan"), width: 264 };
  expect(boardMarkSize).toBe(26);
  expect(markHalfGap).toBe(15);
  const clear = new Map<string, BoardRoute>();
  const right = boardMark(target, clear)!;
  expect(right.x).toBeCloseTo(0.84 * target.width);
  expect(right.y).toBe(0);
  const wire = (x: number) => boardRoute(box(x - 107, 0), box(x - 107, 290), []);
  // A caption may sit just 8px above the card. Leave its text in place.
  const caption = { x: target.x + right.x - 30, y: target.y - 34, width: 60, height: 26 };
  expect(boardMark(target, clear, new Map([["label", caption]]))!.x).toBeCloseTo(
    0.16 * target.width,
  );
  // Even the outer 3px of the enlarged envelope must yield.
  clear.set("outer", wire(target.x + right.x + 24));
  expect(boardMark(target, clear)!.x).toBeCloseTo(0.16 * target.width);
  clear.delete("outer");
  clear.set("right", wire(target.x + right.x + 21));
  const left = boardMark(target, clear)!;
  expect(left.x).toBeCloseTo(0.16 * target.width);
  expect(clear.get("right")!.end.x).toBeCloseTo(target.x + right.x + 21);
  for (let x = 10; x < target.width; x += 20) clear.set(String(x), wire(target.x + x));
  expect(boardMark(target, clear)).toBeNull();
});

test("the mark gap stops before a decision corner and the curve of a compact result", () => {
  for (const width of [192, 214, 264, 1024]) {
    const card = { x: 0, y: 0, width, height: 96 };
    const straight = boardMark({ ...card, role: "plan" })!;
    expect(straight.x).toBeCloseTo(Math.min(width * 0.84, width - 16 - markHalfGap - 6));
    const hex = boardMark({ ...card, role: "decision" }, new Map())!;
    const pill = boardMark({ ...card, role: "outcome" }, new Map())!;
    expect(hex.x + markHalfGap).toBeLessThan((width * 175) / 206);
    expect(pill.x + markHalfGap).toBeLessThan(width - 48);
    expect(pill.y).toBe(0);
    expect(Math.min(hex.x, pill.x)).toBeGreaterThan(width * 0.65);
  }
});
