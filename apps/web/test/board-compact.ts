import { randomUUID } from "node:crypto";
import type { Page } from "playwright";
import { expect } from "vite-plus/test";
import { roadmap, shortChain } from "../../../packages/core/test/board-roadmap";
import en from "../i18n/locales/en.json";

const camera = (tab: Page) =>
  tab.locator(".vue-flow__transformationpane").evaluate((el) => el.style.transform);

async function fit(tab: Page) {
  await tab.evaluate(async () => {
    await document.fonts.ready;
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
  });
  await tab.getByRole("button", { name: en.board.fit, exact: true }).click();
  await tab.mouse.move(4, 4);
  return tab.locator(".s-board-scene").evaluate((scene) => {
    const room = scene.getBoundingClientRect();
    const nodes = Array.from(scene.querySelectorAll<HTMLElement>(".s-board-node"));
    const boxes = nodes.map((n) => n.getBoundingClientRect());
    const scale = boxes[0]!.width / nodes[0]!.offsetWidth;
    const minTitle = Math.min(
      ...nodes.map(
        (n) => parseFloat(getComputedStyle(n.querySelector("strong")!).fontSize) * scale,
      ),
    );
    const padding = {
      x: Math.min(...boxes.map((b) => Math.min(b.left - room.left, room.right - b.right))),
      y: Math.min(...boxes.map((b) => Math.min(b.top - room.top, room.bottom - b.bottom))),
    };
    const overlap = boxes.some((b, i) =>
      boxes
        .slice(i + 1)
        .some((a) => a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom),
    );
    const legend = document.querySelector(".s-work__routes")?.getBoundingClientRect();
    const legendOverlap =
      !!legend &&
      boxes.some(
        (b) =>
          b.right > legend.left &&
          b.left < legend.right &&
          b.top < legend.bottom &&
          b.bottom > legend.top,
      );
    const clipped = nodes.some((n) => {
      const title = n.querySelector("strong")!.getBoundingClientRect();
      const face = n.getBoundingClientRect();
      return (
        title.top < face.top ||
        title.bottom > face.bottom ||
        title.left < face.left ||
        title.right > face.right
      );
    });
    const lines = Array.from(scene.querySelectorAll<SVGPathElement>(".s-board-edge__line"));
    // Check the routed paths in the same coordinate system as the painted
    // cards. Allow subpixel rounding at each port.
    const crossings = lines.flatMap((line, i) => {
      const matrix = line.getScreenCTM()!;
      for (let d = 0; d < line.getTotalLength(); d += 4) {
        const { x, y } = line.getPointAtLength(d).matrixTransform(matrix);
        const j = boxes.findIndex((b, index) => {
          if (x <= b.left + 1 || x >= b.right - 1 || y <= b.top + 1 || y >= b.bottom - 1)
            return false;
          // A port on a sloping or rounded face passes through a transparent
          // corner of the bounding box. Check the painted interior and require
          // the endpoint itself to land on the outline in those cases.
          const node = nodes[index]!;
          const ports = [0, line.getTotalLength()].map((distance) =>
            line.getPointAtLength(distance).matrixTransform(matrix),
          );
          if (node.matches(".as-outcome, .as-goal, .as-parallel, .as-repair")) {
            const radius = Math.min(b.width, b.height) / 2;
            const distance = ({ x, y }: DOMPoint) =>
              Math.hypot(
                Math.max(0, b.left + radius - x, x - b.right + radius),
                Math.max(0, b.top + radius - y, y - b.bottom + radius),
              ) - radius;
            return (
              distance(new DOMPoint(x, y)) < -1 || !ports.some((p) => Math.abs(distance(p)) < 1)
            );
          }
          const face = node.querySelector<SVGPathElement>(".as-decision .s-board-node__face path");
          if (!face) return true;
          const local = face.getScreenCTM()!.inverse();
          const point = new DOMPoint(x, y).matrixTransform(local);
          return (
            (face.isPointInFill(point) && !face.isPointInStroke(point)) ||
            !ports.some((p) => face.isPointInStroke(p.matrixTransform(local)))
          );
        });
        if (j >= 0) return [[i, j]];
      }
      return [];
    });
    // Count distinct pairs whose straight path segments cross internally.
    const runs = lines.flatMap((line, i) => {
      const run: { i: number; x: number; y: number; right: number; bottom: number }[] = [];
      const points = (line.getAttribute("d") ?? "")
        .split(/ [LQ]/)
        .map((piece) => piece.replace(/^M/, "").split(" ").map(Number));
      let [x, y] = points[0]!;
      for (const point of points.slice(1)) {
        const right = point.at(-2)!,
          bottom = point.at(-1)!;
        if (point.length === 2)
          run.push({
            i,
            x: Math.min(x!, right),
            y: Math.min(y!, bottom),
            right: Math.max(x!, right),
            bottom: Math.max(y!, bottom),
          });
        x = right;
        y = bottom;
      }
      return run;
    });
    const pairs = new Set<string>();
    for (const a of runs)
      for (const b of runs) {
        if (a.i !== b.i && a.x < b.x && a.right > b.x && b.y < a.y && b.bottom > a.y)
          pairs.add([a.i, b.i].sort((a, b) => a - b).join("/"));
      }
    const length = lines.reduce((sum, line) => sum + line.getTotalLength(), 0);
    return {
      scale,
      minTitle,
      padding,
      overlap,
      legendOverlap,
      clipped,
      bounds: {
        width:
          (Math.max(...boxes.map((b) => b.right)) - Math.min(...boxes.map((b) => b.left))) / scale,
        height:
          (Math.max(...boxes.map((b) => b.bottom)) - Math.min(...boxes.map((b) => b.top))) / scale,
      },
      crossings,
      routePairs: pairs.size,
      length,
      cards: nodes.length,
      links: lines.length,
      tallest: Math.max(...nodes.map((n) => n.offsetHeight)),
    };
  });
}

export async function checkBoardCompact(
  page: Page,
  peer: Page,
  a: string,
  b: string,
  rpc: (origin: string, args: object, name?: string) => Promise<Response>,
) {
  const post = async (path: string, data: object) => {
    const res = await page.request.post(a + path, { data, headers: { origin: a } });
    expect(res.status()).toBe(200);
    return res.json();
  };
  const create = async (ops: object[]) => {
    const { id } = await post("/api/boards", { name: "Compact", requestId: randomUUID() });
    let revision = 0;
    for (let i = 0; i < ops.length; i += 32) {
      const response = await post("/api/boards/" + id + "/changes", {
        requestId: randomUUID(),
        baseRevision: revision,
        ops: ops.slice(i, i + 32),
      });
      revision = response.revision;
    }
    return { boardId: id, baseRevision: revision, requestId: randomUUID(), targetAspect: "16:9" };
  };
  const compact = async (input: object) =>
    (await (await rpc(b, input, "compact_board")).json()).result.structuredContent;
  const seed = (graph: typeof roadmap) =>
    create([
      ...graph.nodes.map(({ id, kind, position: { x, y }, content }) => ({
        op: "addNode",
        id,
        kind,
        x,
        y,
        content,
      })),
      ...graph.edges.map(({ id, kind, from, to, content }) => ({
        op: "addEdge",
        id,
        kind,
        from,
        to,
        content,
      })),
      ...graph.focusSteps.map(({ id, targetId, label }) => ({
        op: "addFocusStep",
        id,
        targetId,
        label,
      })),
    ]);
  // A 256px collision reserve is not the height of a short card. Compare
  // the actual workspace Fit action on both sides of the MCP request.
  const short = await seed(shortChain);
  const measureShort = async () =>
    Promise.all(
      [page, peer].map(async (tab, i) => {
        const width = i ? 1920 : 1280;
        await tab.setViewportSize({ width, height: (width * 9) / 16 });
        await tab.goto((i ? b : a) + "/boards/" + short.boardId);
        await tab.locator(".s-board-edge__line").nth(11).waitFor();
        return fit(tab);
      }),
    );
  const starting = await measureShort();
  expect(starting[0]!.scale).toBeCloseTo(0.753, 2);
  expect(starting[1]!.scale).toBeCloseTo(1, 2);
  const result = await compact(short);
  const settled = await measureShort();
  for (const [i, actual] of settled.entries()) {
    expect(actual.scale).toBeGreaterThanOrEqual(starting[i]!.scale - 0.001);
  }
  expect(result).toMatchObject({ status: "unchanged", moved: 0, revision: 1 });
  const input = await seed(roadmap);
  const route = "/boards/" + input.boardId;
  const views = await Promise.all(
    [page, peer].map(async (tab, i) => {
      const width = i ? 1920 : 1280;
      await tab.setViewportSize({ width, height: (width * 9) / 16 });
      const events = tab.waitForResponse((r) => r.url().endsWith(route + "/events"));
      await tab.goto((i ? b : a) + route);
      expect((await events).status()).toBe(200);
      const first = tab.locator(".s-board-node").first();
      await tab.locator(".s-board-edge__line").nth(20).waitFor();
      const before = await fit(tab);
      return { tab, first, before, view: await camera(tab), box: await first.boundingBox(), width };
    }),
  );
  await views[0]!.first.click();
  const selected = page.locator(".s-board-node.is-selected");
  await selected.waitFor();
  expect(await camera(page)).toBe(views[0]!.view);
  const updates = views.map(({ tab }) =>
    tab.waitForResponse((r) => r.url().endsWith(route + "/scene")),
  );
  const receipt = await compact(input);
  expect(receipt).toMatchObject({ status: "compacted", moved: 20, revision: 3, replayed: false });
  expect(await compact(input)).toEqual({ ...receipt, replayed: true });
  for (const response of await Promise.all(updates)) {
    const scene = await response.json();
    expect(scene.revision).toBe(3);
    expect(JSON.stringify({ scene, receipt })).not.toMatch(
      /private cue|presenterNote|example\.invalid/,
    );
  }
  for (const { tab, first, before, view, box, width } of views) {
    await expect.poll(() => first.boundingBox(), { timeout: 7500 }).not.toEqual(box);
    expect(await camera(tab)).toBe(view);
    if (tab === page) {
      expect(await selected.getAttribute("title")).toBe(roadmap.nodes[0]!.content.label);
      await page.keyboard.press("Escape");
    }
    const after = await fit(tab);
    expect(after).toMatchObject({
      cards: 20,
      links: 21,
      crossings: [],
      overlap: false,
      legendOverlap: false,
      clipped: false,
    });
    expect(after.minTitle).toBeGreaterThan(width === 1280 ? 12 : 19);
    expect(after.padding.x).toBeGreaterThan(36);
    expect(after.padding.y).toBeGreaterThan(76);
    expect(after.scale).toBeGreaterThan(before.scale * 1.45);
    expect(after.minTitle).toBeGreaterThan(before.minTitle * 1.25);
    expect(after.length).toBeLessThan(before.length);
    expect(after.routePairs).toBeLessThan(before.routePairs);
    expect(after.bounds.width).toBeLessThan(before.bounds.width);
    expect(after.bounds.height).toBeLessThan(before.bounds.height);
    expect(after.tallest).toBeGreaterThan(156);
  }

  // A text draft can save over an independent layout change. A late drag
  // on the same position must instead get a conflict, as must stale reflow.
  await views[0]!.first.press("F2");
  const title = page.getByRole("textbox", { name: en.boards.label, exact: true });
  await title.fill("Working title");
  const refresh = page.waitForResponse((r) => r.url().endsWith(route + "/scene"));
  const portrait = { ...input, targetAspect: "9:16", requestId: randomUUID(), baseRevision: 3 };
  expect(await compact(portrait)).toMatchObject({ status: "compacted", revision: 4 });
  expect((await (await refresh).json()).revision).toBe(4);
  expect(await title.inputValue()).toBe("Working title");
  const stale = await page.request.post(a + "/api" + route + "/changes", {
    headers: { origin: a },
    data: {
      baseRevision: 3,
      requestId: randomUUID(),
      ops: [{ op: "moveNode", id: roadmap.nodes[0]!.id, x: 70, y: 80 }],
    },
  });
  expect(stale.status()).toBe(409);
  expect(await stale.json()).toMatchObject({ code: "STALE", currentRevision: 4 });
  await title.press("Control+Enter");
  await peer.locator('.s-board-node[title="Working title"]').waitFor();
  const saved = await (await page.request.get(a + "/api" + route)).json();
  expect(saved.revision).toBe(5);
  expect(saved.document.nodes[0]).toMatchObject({
    position: { manual: false, changed: 4 },
    content: { label: "Working title" },
  });
  expect(await compact({ ...input, requestId: randomUUID(), baseRevision: 4 })).toMatchObject({
    error: "STALE",
    currentRevision: 5,
  });

  const cards = Array.from({ length: 80 }, (_, i) => ({
    op: "addNode",
    id: "n" + i,
    x: i * 610 - 24000,
    y: 0,
    kind: i === 45 ? "outcome" : "step",
    content: {
      label: i === 45 ? "Ж".repeat(26) : "Step " + i,
      explanation: "Follow the path",
      evidence: { kind: "editorial" },
    },
  }));
  const large = await create([
    ...cards,
    ...cards.map(({ id, content }, i) => ({
      op: "addEdge",
      id: "e" + i,
      kind: "sequence",
      from: id,
      to: "n" + ((i + 1) % 80),
      content,
    })),
    { op: "moveNode", id: "n1", x: 0, y: 0 },
    { op: "resizeNode", id: "n40", width: 380, height: 280 },
  ]);
  expect(await compact(large)).toMatchObject({ status: "compacted", pinned: 2 });
  await page.goto(a + "/boards/" + large.boardId);
  await page.locator(".s-board-edge__line").nth(79).waitFor();
  const actual = await fit(page);
  expect(actual).toMatchObject({
    cards: 80,
    links: 80,
    overlap: false,
    crossings: [],
    clipped: false,
  });
  expect(actual.padding.y).toBeGreaterThan(76);
  expect(actual.padding.x).toBeGreaterThan(36);
  expect(
    await page.locator(".s-board-node.is-outcome").evaluate((n) => (n as HTMLElement).offsetHeight),
  ).toBeGreaterThan(156);
}
