import { randomUUID } from "node:crypto";
import type { Page } from "playwright";
import { expect } from "vite-plus/test";
import en from "../i18n/locales/en.json";

// Use the same signed-in Owner, two real Chromium processes, two Nitro replicas and the
// existing learner credential. No tab shares memory with the writer on the other replica.
export async function checkBoardResize(
  page: Page,
  peer: Page,
  rpc: (origin: string, args: object, name?: string) => Promise<Response>,
) {
  const a = new URL(page.url()).origin;
  const b = new URL(peer.url()).origin;
  const post = async (path: string, data: object) => {
    const response = await page.request.post(a + path, { data, headers: { origin: a } });
    expect(response.status()).toBe(200);
    return response.json();
  };
  const { id: boardId } = await post("/api/boards", {
    name: "Работа с карточкой",
    requestId: randomUUID(),
  });
  const path = "/api/boards/" + boardId;
  const batch = (baseRevision: number, ...ops: object[]) => ({
    requestId: randomUUID(),
    baseRevision,
    ops,
  });
  const read = async () => (await page.request.get(a + path)).json();
  const content = {
    label: "Как проверить, что ученик достиг цели занятия?",
    explanation: "Предложите новый пример и попросите объяснить ход решения.",
    evidence: { kind: "editorial" },
  };
  const node = { op: "addNode", id: "plan", kind: "step", content, x: 0, y: 0 };
  await post(
    path + "/changes",
    batch(
      0,
      node,
      {
        ...node,
        id: "other",
        x: 620,
        kind: "outcome",
        content: { ...content, label: "Результат", explanation: "Новый пример" },
      },
      { op: "addEdge", id: "link", kind: "sequence", from: "plan", to: "other", content },
    ),
  );
  const card = (tab: Page) => tab.locator(".s-board-node.is-step");
  const handle = (side: string) => page.locator('[data-handle="' + side + '"]');
  const box = async (tab: Page) => (await card(tab).boundingBox())!;
  const camera = (tab: Page) =>
    tab.locator(".vue-flow__transformationpane").evaluate((el) => el.style.transform);
  const changes = () =>
    page.waitForResponse(
      (response) =>
        response.url() === a + path + "/changes" && response.request().method() === "POST",
    );
  const saved = () => page.getByText(en.boards.saved, { exact: true }).waitFor();
  const begin = async (side: string, dx: number, dy: number) => {
    const grip = (await handle(side).boundingBox())!;
    const x = grip.x + grip.width / 2,
      y = grip.y + grip.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 6 });
  };
  for (const [tab, origin] of [
    [page, a],
    [peer, b],
  ] as const) {
    await tab.goto(origin + "/boards/" + boardId);
    await card(tab).waitFor();
    await tab.evaluate(() => document.fonts.ready);
    expect(await tab.locator(".s-board-resize").count()).toBe(0);
  }
  await card(page).click();
  await handle("se").waitFor();
  expect(await page.locator(".s-board-resize").count()).toBe(1);
  const start = await box(page);
  const view = await camera(page);
  const otherView = await camera(peer);
  const line = page.locator(".s-board-edge__line");
  const before = await line.getAttribute("d");
  await begin("se", 140, 112);
  await expect.poll(async () => (await box(page)).width).toBe(start.width + 140);
  expect(await line.getAttribute("d")).not.toBe(before);
  expect((await read()).revision).toBe(1);
  await page.keyboard.press("Escape");
  await page.mouse.up();
  expect(await box(page)).toEqual(start);
  expect((await read()).revision).toBe(1);

  // The pending resize must retain its base while a drag and an Agent edit commit.
  await begin("se", 140, 112);
  const other = await box(peer);
  await peer.mouse.move(other.x + 30, other.y + 35);
  await peer.mouse.down();
  await peer.mouse.move(other.x + 56, other.y + 63, { steps: 6 });
  const edited = { ...content, explanation: content.explanation + "\nСравните ответ с целью." };
  const result = await rpc(b, {
    boardId,
    ...batch(1, { op: "editNode", id: "plan", content: { explanation: edited.explanation } }),
  });
  expect((await result.json()).result.structuredContent.revision).toBe(2);
  const move = peer.waitForResponse(b + path + "/changes");
  await peer.mouse.up();
  expect((await move).request().postDataJSON().baseRevision).toBe(1);
  const resize = changes();
  await page.mouse.up();
  const response = await resize;
  expect(await response.json()).toEqual({ revision: 4 });
  const size = { width: start.width + 140, height: start.height + 112 };
  const intent = response.request().postDataJSON();
  expect(intent).toMatchObject({
    baseRevision: 1,
    ops: [{ op: "resizeNode", id: "plan", ...size }],
  });
  await saved();
  await expect.poll(async () => (await box(peer)).width).toBe(size.width);
  expect(await camera(page)).toBe(view);
  expect(await camera(peer)).toBe(otherView);
  const resized = (await read()).document.nodes[0];
  expect(resized).toMatchObject({ size, content: edited, position: { manual: true, changed: 3 } });
  const visible = await rpc(a, { boardId }, "get_board");
  expect((await visible.json()).result.structuredContent.document.nodes[0]).toMatchObject({
    size,
    content: edited,
  });
  expect((await (await rpc(b, { boardId, ...intent })).json()).result.isError).toBe(true);
  await page.reload();
  await card(page).waitFor();
  await expect.poll(async () => (await box(page)).width).toBe(size.width);
  expect(await camera(page)).toBe(view);
  const copy = card(page).locator("strong, .s-board-node__sub");
  expect(await copy.allTextContents()).toEqual([edited.label, edited.explanation]);
  // Chromium includes glyph overhang in scrollHeight. Compare with the
  // same text wrapped at the same width, with no clamp or flex shrink.
  await page.evaluate(() => document.fonts.ready);
  const clipped = await copy.evaluateAll((lines) =>
    lines.flatMap((el) => {
      const natural = el.cloneNode(true) as HTMLElement;
      natural.style.cssText =
        "position:absolute;visibility:hidden;display:block;width:" + el.clientWidth + "px";
      el.after(natural);
      const height = natural.clientHeight;
      natural.remove();
      return el.clientHeight > 0 &&
        height === el.clientHeight &&
        el.scrollWidth <= el.clientWidth + 1
        ? []
        : [{ text: el.textContent, height, rendered: el.clientHeight }];
    }),
  );
  expect(clipped).toEqual([]);
  await card(page).click();
  await begin("e", 30, 0);
  await post(
    path + "/changes",
    batch(4, { op: "resizeNode", id: "plan", ...size, width: size.width + 8 }),
  );
  const conflict = changes();
  await page.mouse.up();
  expect((await conflict).status()).toBe(409);
  await page.getByText(en.boards.resizeConflict).waitFor();
  expect((await box(page)).width).toBe(size.width + 8);
  await page.getByRole("button", { name: en.boards.dismiss }).click();

  const prior = await box(page);
  await begin("nw", -25, -18);
  const corner = changes();
  await page.mouse.up();
  expect(
    (await corner)
      .request()
      .postDataJSON()
      .ops.map((op: { op: string }) => op.op),
  ).toEqual(["resizeNode", "moveNode"]);
  await saved();
  const grown = await box(page);
  expect(grown.x + grown.width).toBe(prior.x + prior.width);
  expect(grown.y + grown.height).toBe(prior.y + prior.height);
  await post(path + "/changes", batch(6, { op: "undo", targetRevision: 6 }));
  await expect.poll(() => box(page)).toEqual(prior);
  expect((await read()).document.nodes[0].content).toEqual(edited);
  const key = changes();
  await page.locator(".s-work__detail").press("Alt+Shift+ArrowLeft");
  expect(await (await key).json()).toEqual({ revision: 8 });
  await saved();
  expect((await read()).document.nodes[0].size).toEqual(size);
  const { preview } = await (await page.request.get(a + path + "/publications")).json();
  const { versionId } = await post(path + "/publish", {
    confirm: true,
    acceptTerms: true,
    review: preview.review,
  });
  await post(path + "/changes", batch(8, { op: "undo", targetRevision: 8 }));
  await peer.goto(b + "/b/" + versionId);
  await card(peer).click();
  expect(await peer.locator(".s-board-resize").count()).toBe(0);
  expect((await box(peer)).width).toBe(size.width);

  // The fourth automatic card is taller than the old row pitch. Place a
  // linked card beneath it, then grab the lower edge at the measured height.
  const tallLabel = "Ж".repeat(26);
  const { id: tallBoard } = await post("/api/boards", {
    name: "Tall cards",
    requestId: randomUUID(),
  });
  const tallPath = "/api/boards/" + tallBoard + "/changes";
  await post(
    tallPath,
    batch(
      0,
      ...[0, 1, 2, 3].map((i) => ({
        ...node,
        id: "n" + i,
        x: 328 * i,
        kind: i === 3 ? "outcome" : "step",
        content: { ...content, label: i === 3 ? tallLabel : "Step " + i },
      })),
    ),
  );
  const added = await rpc(b, {
    boardId: tallBoard,
    ...batch(
      1,
      { op: "addNode", id: "next", kind: "decision", near: "n3", content },
      { op: "addEdge", id: "down", from: "n3", to: "next", kind: "sequence", content },
    ),
  });
  expect((await added.json()).result.structuredContent.revision).toBe(2);
  await page.goto(a + "/boards/" + tallBoard);
  const tall = page.locator(".s-board-node.is-outcome");
  const next = page.locator(".s-board-node.is-decision");
  await next.waitFor();
  await page.evaluate(() => document.fonts.ready);
  const height = await tall.evaluate((el) => (el as HTMLElement).offsetHeight);
  expect(height).toBeGreaterThan(156);
  const checkPorts = async () => {
    const first = (await tall.boundingBox())!;
    const last = (await next.boundingBox())!;
    expect(last.y - first.y - first.height).toBeGreaterThan(16);
    const ports = await line.evaluate((el) => {
      const path = el as SVGPathElement;
      const transform = path.getScreenCTM()!;
      return [0, path.getTotalLength()].map(
        (distance) => path.getPointAtLength(distance).matrixTransform(transform).y,
      );
    });
    expect(ports[0]).toBeCloseTo(first.y + first.height, 0);
    // The decision outline starts at y=1 in its stretched 206×132 viewBox.
    expect(ports[1]).toBeCloseTo(last.y + last.height / 132, 0);
  };
  await checkPorts();
  await tall.click();
  await handle("s").waitFor();
  await begin("s", 0, 24);
  const stretched = page.waitForResponse(a + tallPath);
  await page.mouse.up();
  expect((await stretched).request().postDataJSON().ops).toEqual([
    { op: "resizeNode", id: "n3", width: 264, height: height + 24 },
  ]);
  await saved();
  await checkPorts();
  expect(await tall.locator("strong").textContent()).toBe(tallLabel);
}
