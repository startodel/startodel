import { expect, test } from "vite-plus/test";
import { boardCaptions, captionMetrics } from "../app/ui-types/board-captions";
import { boardRoute, boardRoutes, type BoardLink } from "../app/ui-types/board-scene";

function link(
  from: string,
  to: string,
  label: string,
  kind: BoardLink["kind"] = "conditional",
): BoardLink {
  return {
    id: from + to,
    from,
    to,
    kind,
    content: { label, explanation: "Reason", evidence: { kind: "editorial" } },
  };
}
const box = (x: number, y: number, role = "outcome") => ({ x, y, role, width: 214, height: 116 });
const cards = new Map([
  ["a", box(0, 0, "decision")],
  ["b", box(280, 0, "plan")],
  ["c", box(560, 0)],
  ["d", box(840, 0)],
]);
const links = [
  link("a", "c", "Хочешь ближе к железу?"),
  link("a", "d", "Хочешь делать инструменты?"),
];
const measure = captionMetrics((s) => s.length * 9.1);

test("two outcome captions follow the actual outside turns, independent of arrival order", () => {
  const routes = boardRoutes(links, cards);
  const labels = boardCaptions(links, cards, routes, measure);
  expect(labels.size).toBe(2);
  for (const { id, content } of links) {
    const label = labels.get(id)!;
    expect(label.lines).toEqual([content.label]);
    const [, p, q] = routes.get(id)!.points;
    expect(label.x).toBeGreaterThan(p!.x);
    expect(label.x + label.width).toBeLessThan(q!.x);
    if (p!.y < 0) expect(label.y + label.height).toBeLessThan(p!.y - 12);
    else expect(label.y).toBeGreaterThan(p!.y + 12);
  }
  const reversed = boardCaptions(
    links.slice().reverse(),
    new Map([...cards].reverse()),
    new Map([...routes].reverse()),
    measure,
    labels,
  );
  expect([...reversed]).toEqual([...labels]);
  expect(reversed.get("ac")).toBe(labels.get("ac"));
});

test("a crossing and a nearby card push text along the run without changing any waypoints", () => {
  const boxes = new Map(cards)
    .set("p", box(418, -360))
    .set("q", box(418, 240))
    .set("obstacle", box(299, -154));
  const edges = [...links, link("p", "q", "Crossing", "sequence")];
  const routes = boardRoutes(edges, boxes);
  const before = structuredClone(routes);
  const labels = boardCaptions(edges, boxes, routes, measure);
  expect(labels.size).toBe(2);
  const top = labels.get("ac")!;
  expect(top.x + top.width).toBeLessThan(299);
  const lower = labels.get("ad")!;
  expect(lower.x > 525 || lower.x + lower.width < 525).toBe(true);
  expect(routes).toEqual(before);
});

test("neighbouring branches reserve caption space even when their normal offsets coincide", () => {
  const boxes = new Map([
    ["a", box(0, 0)],
    ["b", box(600, 0)],
    ["c", box(0, 54)],
    ["d", box(600, 54)],
  ]);
  const edges = [link("a", "b", "First"), link("c", "d", "Second")];
  // Three parallel runs isolate the label pass. The top one has no caption.
  const routes = new Map([
    ["above", boardRoute(box(0, -20), box(600, -20), [])],
    ["ab", boardRoute(box(0, 0), box(600, 0), [])],
    ["cd", boardRoute(box(0, 54), box(600, 54), [])],
  ]);
  const labels = boardCaptions(edges, boxes, routes, measure);
  expect(labels.size).toBe(2);
  const a = labels.get("ab")!,
    b = labels.get("cd")!;
  expect(a.y).toBe(b.y);
  expect(a.x + a.width < b.x || b.x + b.width < a.x).toBe(true);
});

test("the fallback omits only obstructed text and preserves its selectable route", () => {
  const boxes = new Map(cards).set("p", box(-300, -90)).set("q", box(1120, -90, "plan"));
  const edges = [...links, link("p", "q", "Crossing", "sequence")];
  const routes = boardRoutes(edges, boxes);
  expect([...boardCaptions(edges, boxes, routes, measure).keys()]).toEqual(["ad"]);
  expect(routes.get("ac")!.hitWidth).toBe(24);
  expect(edges[0]!.content.label).toBe("Хочешь ближе к железу?");
});

test("a vertical repair from a decision can use either side without promoting ordinary links", () => {
  const boxes = new Map([
    ["a", box(0, 0, "decision")],
    ["b", box(0, 400, "review")],
    ["block", { ...box(155, 136), height: 244 }],
  ]);
  const edge = link("a", "b", "Try again", "repair");
  const routes = boardRoutes([edge], boxes);
  const caption = boardCaptions([edge], boxes, routes, measure).get("ab")!;
  expect(caption.x + caption.width).toBeLessThan(107);
  expect(caption.y).toBeGreaterThan(116);
  expect(boardCaptions([{ ...edge, kind: "sequence" }], boxes, routes, measure).size).toBe(0);
});

test("font metrics choose one or two intact lines, without splitting joined emoji", () => {
  const boxes = new Map([
    ["a", box(0, 0)],
    ["b", box(416, 0)],
  ]);
  const edge = link("a", "b", "Как выбрать направление?");
  const routes = boardRoutes([edge], boxes);
  const layout = (width: number) =>
    boardCaptions(
      [edge],
      boxes,
      routes,
      captionMetrics((text) => text.length * width),
    ).get("ab")!;
  expect(layout(5).lines).toEqual([edge.content.label]);
  expect(layout(10).lines).toEqual(["Как выбрать ", "направление?"]);
  expect(measure("👩🏽‍💻".repeat(4))[1]!.lines).toEqual(["👩🏽‍💻".repeat(2), "👩🏽‍💻".repeat(2)]);
});

test.each([40, 80])("dragging on a %i-card label-heavy Board reuses font metrics", (count) => {
  let reads = 0;
  const metrics = captionMetrics((s) => {
    reads++;
    return s.length * 9;
  });
  const boxes = new Map(
    Array.from({ length: count }, (_, i) => [
      "n" + i,
      box((i % 2) * 560, Math.floor(i / 2) * 180, i % 2 ? "outcome" : "decision"),
    ]),
  );
  const n = count / 2;
  const edges = Array.from({ length: count * 2 }, (_, i) =>
    link(
      "n" + 2 * (i % n),
      "n" + (2 * (((i % n) + Math.floor(i / n)) % n) + 1),
      "Choice " + i,
      i < n ? "conditional" : "repair",
    ),
  );
  const before = boardCaptions(edges, boxes, boardRoutes(edges, boxes), metrics);
  expect(before.size).toBeGreaterThan(count);
  reads = 0;
  boxes.set("n4", box(20, 360, "decision"));
  const after = boardCaptions(edges, boxes, boardRoutes(edges, boxes), metrics, before);
  expect(reads).toBe(0);
  expect(after).toEqual(boardCaptions(edges, boxes, boardRoutes(edges, boxes), metrics));
  for (const [id, a] of after)
    for (const [other, b] of after) {
      if (
        id !== other &&
        a.x < b.x + b.width &&
        b.x < a.x + a.width &&
        a.y < b.y + b.height &&
        b.y < a.y + a.height
      )
        throw new Error("Caption collision " + id + " " + other);
    }
});
