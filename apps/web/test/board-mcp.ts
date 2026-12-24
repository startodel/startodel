import { checkBoardCompact } from "./board-compact";
import { checkBoardResize } from "./board-resize";
import { randomUUID } from "node:crypto";
import type { Page } from "playwright";
import type { BoardDocument } from "@startodel/core";
import { expect } from "vite-plus/test";
import { chromePath, chromium } from "./browser";
import { startBuiltServer } from "./built-server";
import en from "../i18n/locales/en.json";

const content = (label: string, explanation: string) => ({
  label,
  explanation,
  evidence: { kind: "editorial" },
});
const node = (id: string, kind: string, label: string, explanation: string, near?: string) => ({
  op: "addNode",
  id,
  kind,
  content: content(label, explanation),
  near,
});
const edge = (from: string, to: string, label: string, kind = "sequence") => ({
  op: "addEdge",
  id: from + "-" + to,
  from,
  to,
  kind,
  content: content(label, label),
});
const steps = (...targets: string[]) =>
  targets.map((targetId) => ({
    op: "addFocusStep",
    id: "show-" + targetId,
    label: "Explain " + targetId,
    targetId,
  }));
const preview = [
  node("goal", "question", "Learning goal", "What will you do?"),
  node("sources", "source", "Sources", "Check versions and documentation.", "goal"),
  node("plan", "step", "Track plan", "Arrange Topics by prerequisite.", "sources"),
  node("lesson", "finding", "Lesson", "Teach one idea with a worked example.", "plan"),
  node("code", "note", "Read code", "Follow the entry point.", "sources"),
  node("languages", "note", "Translations", "Keep the same learning goal.", "plan"),
  node("check", "decision", "Check learning", "Try a different case.", "lesson"),
  edge("goal", "sources", "Choose relevant materials"),
  edge("sources", "plan", "Group related ideas"),
  edge("plan", "lesson", "Illustrate each Topic"),
  edge("sources", "code", "For a software project", "conditional"),
  edge("plan", "languages", "In another language", "parallel"),
  edge("lesson", "check", "Ask for transfer"),
  ...steps("goal", "sources", "plan", "lesson", "check"),
];
const extension = [
  node("audit", "step", "Audit", "Compare answers with the goal.", "check"),
  node("repair", "note", "Repair", "Explain the missing idea.", "audit"),
  node("practice", "step", "Practice", "Change the example.", "repair"),
  node("review", "step", "Review", "Return a day later.", "practice"),
  node("result", "outcome", "Outcome", "Solve a new case.", "review"),
  edge("check", "audit", "Compare expected and actual work"),
  edge("audit", "repair", "If a gap remains", "repair"),
  edge("repair", "practice", "Test the explanation"),
  edge("practice", "review", "Check retention"),
  edge("review", "result", "Show the outcome"),
  ...steps("audit", "audit-repair", "repair", "practice", "practice-review", "review", "result"),
];

// Scripted MCP transport and rendering only. No external model or repository reader.
export async function checkBoardMcp(
  cookie: string,
  secret: string,
  scenario: "branch" | "placement" | "compact" = "branch",
) {
  const env = { DATABASE_URL: process.env.DATABASE_URL_TEST, NUXT_APP_SECRET: secret };
  const a = await startBuiltServer(env);
  const b = await startBuiltServer(env);
  const browser = await chromium.launch({ executablePath: chromePath() });
  const secondBrowser = await chromium.launch({ executablePath: chromePath() });
  try {
    const context = await browser.newContext({
      reducedMotion: "reduce",
      viewport: { width: 1404, height: 1080 },
    });
    const [name, value] = cookie.split("=");
    await context.addCookies([{ name: name!, value: value!, url: a.origin }]);
    const page = await context.newPage();
    const peer = await secondBrowser.newPage({ reducedMotion: "reduce" });
    await peer.context().addCookies([{ name: name!, value: value!, url: b.origin }]);
    await page.bringToFront();
    context.setDefaultTimeout(7500);
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    const issued = await context.request.post(a.origin + "/api/mcp-tokens", {
      data: { name: "Board desktop" },
    });
    expect(issued.status()).toBe(201);
    const token = await issued.json();
    const request = (origin: string, args: object, name = "apply_board_ops") =>
      fetch(origin + "/mcp", {
        method: "POST",
        headers: {
          authorization: "Bearer " + token.token,
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: { name, arguments: args },
        }),
      });
    async function revoke() {
      expect(
        (await context.request.delete(a.origin + "/api/mcp-tokens/" + token.id)).status(),
      ).toBe(204);
    }
    if (scenario !== "branch") {
      if (scenario === "compact") await checkBoardCompact(page, peer, a.origin, b.origin, request);
      else await checkBoardPlacement(page, peer, a.origin, b.origin, request);
      await revoke();
      return;
    }
    await page.goto(a.origin + "/boards");
    await page.waitForFunction("window.useNuxtApp?.().isHydrating === false");
    await button(en.boards.new).click();
    await page
      .getByRole("textbox", { name: en.boards.name })
      .fill("How does an agent build a Track?");
    await button(en.boards.create).click();
    await button(en.boards.addCard).waitFor();
    const route = new URL(page.url()).pathname;
    const boardId = route.split("/").at(-1)!;
    const opened = peer.waitForResponse(b.origin + "/api" + route + "/events");
    await peer.goto(b.origin + route);
    expect((await opened).status()).toBe(200);
    const input = (baseRevision: number, ops: unknown[]) => ({
      boardId,
      baseRevision,
      requestId: randomUUID(),
      ops,
    });
    const read = async () => (await context.request.get(a.origin + "/api" + route)).json();
    const count = async (n: number) => {
      for (const tab of [page, peer])
        await expect.poll(() => tab.locator(".s-board-node").count(), { timeout: 7500 }).toBe(n);
      // Let Vue Flow finish fitting or restoring the active camera before the assertions.
      await page.evaluate(
        () =>
          new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
          ),
      );
    };
    expect([preview.length, extension.length]).toEqual([18, 17]);
    const oversized = await request(b.origin, input(0, [...preview, ...extension]));
    expect((await oversized.json()).result.isError).toBe(true);
    expect((await read()).revision).toBe(0);
    const first = (await (await request(b.origin, input(0, preview))).json()).result
      .structuredContent;
    expect(first).toEqual({ boardId, revision: 1, replayed: false });
    await count(7);
    const card = page.locator('.s-board-node[title="Learning goal"]');
    await page.mouse.move(70, 170);
    await page.mouse.down();
    await page.mouse.move(114, 199, { steps: 9 });
    await page.mouse.up();
    const pane = page.locator(".vue-flow__transformationpane");
    const camera = () => pane.evaluate((el) => el.style.transform);
    const view = await camera();
    const start = (await card.boundingBox())!;
    const moved = page.waitForResponse(a.origin + "/api" + route + "/changes");
    await page.mouse.move(start.x + 55, start.y + 52);
    await page.mouse.down();
    await page.mouse.move(start.x + 112, start.y + 102, { steps: 10 });
    await page.mouse.up();
    expect(await (await moved).json()).toEqual({ revision: 2 });
    await page.getByText(en.boards.saved, { exact: true }).waitFor();
    const pinned = await card.boundingBox();
    expect(pinned).not.toEqual(start);
    const before = await read();
    expect(before.document.nodes[0].position.manual).toBe(true);
    expect(before.document.edges).toHaveLength(6);
    expect(before.document.focusSteps).toHaveLength(5);
    const branch = input(first.revision, extension);
    // Drop the reply after the commit and retry the unchanged request exactly once on A.
    const lost = await request(b.origin, branch);
    await lost.body!.cancel();
    const retry = await request(a.origin, branch);
    expect((await retry.json()).result.structuredContent).toEqual({
      boardId,
      revision: 3,
      replayed: true,
    });
    await count(12);
    const after = await read();
    expect(after.revision).toBe(3);
    expect(after.document.nodes.slice(0, 7)).toEqual(before.document.nodes);
    expect(after.document.edges).toHaveLength(11);
    expect(after.document.focusSteps).toHaveLength(12);
    expect(await camera()).toBe(view);
    expect(await card.boundingBox()).toEqual(pinned);
    const undo = async (revision: number) => {
      await button(en.boards.outline).click();
      await button(en.boards.history).click();
      await page.getByText(en.boards.agentChange).first().waitFor();
      await button(en.boards.undoRevision.replace("{revision}", String(revision))).press("Enter");
    };
    await undo(3);
    await count(7);
    expect(await read()).toMatchObject({ revision: 4, document: before.document });
    expect(await camera()).toBe(view);
    expect(await card.boundingBox()).toEqual(pinned);
    const retired = await request(b.origin, input(4, extension));
    expect((await retired.json()).result.structuredContent).toMatchObject({
      error: "DUPLICATE_ID",
      currentRevision: 4,
    });
    // Correct the existing branch in place. The old step and edge identities survive.
    const correction = input(4, [
      { op: "editNode", id: "plan", content: { label: "Prerequisite map" } },
      {
        op: "editEdge",
        id: "plan-languages",
        from: "sources",
        content: { label: "Check the translation against the source" },
      },
      {
        op: "editFocusStep",
        id: "show-lesson",
        targetId: "plan-languages",
        label: "Check translation",
        index: 2,
      },
      { op: "removeFocusStep", id: "show-check" },
      { op: "removeEdge", id: "sources-code" },
      { op: "removeNode", id: "code" },
    ]);
    const lostCorrection = await request(a.origin, correction);
    await lostCorrection.body!.cancel();
    const replay = await request(b.origin, correction);
    expect((await replay.json()).result.structuredContent).toEqual({
      boardId,
      revision: 5,
      replayed: true,
    });
    await count(6);
    for (const tab of [page, peer])
      await tab.locator('.s-board-node[title="Prerequisite map"]').waitFor();
    const corrected = await read();
    expect(corrected.revision).toBe(5);
    expect(corrected.document.edges).toHaveLength(5);
    expect(corrected.document.edges).toContainEqual(
      expect.objectContaining({
        id: "plan-languages",
        from: "sources",
        to: "languages",
        content: expect.objectContaining({ label: "Check the translation against the source" }),
      }),
    );
    expect(corrected.document.focusSteps).toHaveLength(4);
    expect(corrected.document.focusSteps[2]).toMatchObject({
      id: "show-lesson",
      targetId: "plan-languages",
    });
    expect(corrected.document.nodes[0]).toEqual(before.document.nodes[0]);
    expect(await camera()).toBe(view);
    expect(await card.boundingBox()).toEqual(pinned);
    await undo(5);
    await count(7);
    const restored = await read();
    expect(restored.revision).toBe(6);
    expect(restored.document.nodes[0]).toEqual(before.document.nodes[0]);
    expect(restored.document.nodes[2]).toEqual(before.document.nodes[2]);
    expect(restored.document.nodes[4]).toMatchObject({ id: "code", created: 6 });
    expect(restored.document.edges).toContainEqual(
      expect.objectContaining({ id: "plan-languages", from: "plan", to: "languages" }),
    );
    expect(restored.document.focusSteps).toMatchObject(
      before.document.focusSteps.map(
        ({ id, label, targetId }: { id: string; label: string; targetId: string }) => ({
          id,
          label,
          targetId,
        }),
      ),
    );
    expect(await camera()).toBe(view);
    expect(await card.boundingBox()).toEqual(pinned);
    // A real MCP edit must not replace the live human draft or become its new base.
    await page.locator('.s-board-node[title="Track plan"]').press("F2");
    const title = page.getByRole("textbox", { name: en.boards.label, exact: true });
    await title.fill("Local working text");
    const edit = input(6, [{ op: "editNode", id: "plan", content: { label: "Agent revision" } }]);
    expect((await (await request(b.origin, edit)).json()).result.structuredContent.revision).toBe(
      7,
    );
    await peer.locator('.s-board-node[title="Agent revision"]').waitFor();
    expect(await title.inputValue()).toBe("Local working text");
    await title.press("Control+Enter");
    await page.getByText(en.boards.editConflict).waitFor();
    expect(await title.inputValue()).toBe("Local working text");
    expect(await button(en.common.save).isDisabled()).toBe(true);
    await button(en.boards.discard).click();
    await page.locator('.s-board-node[title="Agent revision"]').waitFor();
    await checkBoardResize(page, peer, request);
    // Editing a manually resized card must preserve its geometry after reload.
    const resized = page.locator(".s-board-node.is-outcome");
    const dimensions = await resized.boundingBox();
    await resized.press("F2");
    expect(await page.locator(".s-board-resize").count()).toBe(0);
    await title.fill("Updated outcome");
    await title.press("Control+Enter");
    await page.locator('.s-board-node[title="Updated outcome"]').waitFor();
    await expect.poll(() => resized.boundingBox()).toEqual(dimensions);
    await page.reload();
    await page.locator('.s-board-node[title="Updated outcome"]').waitFor();
    await expect.poll(() => resized.boundingBox()).toEqual(dimensions);
    await revoke();
    expect((await request(b.origin, correction)).status).toBe(401);
    expect((await read()).revision).toBe(7);
  } finally {
    await Promise.all([browser.close(), secondBrowser.close()]);
    await Promise.all([a.close(), b.close()]);
  }
}

async function checkBoardPlacement(
  page: Page,
  peer: Page,
  origin: string,
  remote: string,
  request: (origin: string, args: object) => Promise<Response>,
) {
  const title = page.getByRole("textbox", { name: en.boards.label, exact: true });
  const camera = () =>
    page.locator(".vue-flow__transformationpane").evaluate((el) => el.style.transform);
  // Occupy the chosen spot from another process, both during typing at
  // the centre and just after measurement of an explicitly placed card.
  for (const racing of [false, true]) {
    const created = await page.request.post(origin + "/api/boards", {
      headers: { origin },
      data: { name: "Live placement", requestId: randomUUID() },
    });
    const { id } = await created.json();
    const path = "/boards/" + id;
    const api = origin + "/api" + path;
    const snapshot = async () => (await page.request.get(api)).json();
    await page.setViewportSize(racing ? { width: 390, height: 844 } : { width: 1280, height: 800 });
    await Promise.all([page.goto(origin + path), peer.goto(remote + path)]);
    for (const tab of [page, peer])
      await tab.waitForFunction("window.useNuxtApp?.().isHydrating === false");
    await page.getByRole("button", { name: en.boards.addCard, exact: true }).click();
    if (racing) {
      await page.getByRole("menuitem", { name: en.boards.choosePosition }).click();
      await page.getByText(en.boards.placeCard).waitFor();
      await page.mouse.click(230, 330);
    }
    await page.getByRole("menuitem", { name: en.boards.note, exact: true }).click();
    const explanation = page.getByRole("textbox", { name: en.boards.explanation, exact: true });
    const label = racing ? "Short" : "A human note that wraps across several lines of the card";
    const body = racing ? "Keep me" : "An observation from the first lesson.\nAnd a second line.";
    await title.fill(label);
    await explanation.fill(body);
    const editingCamera = await camera();
    const grid = Array.from({ length: 10 }, (_, i) =>
      node("n" + i, "note", i === 6 ? "W".repeat(64) : "Agent " + i, "Step " + i),
    );
    const links = grid.slice(1).map(({ id }, i) => edge("n" + i, id, "Next"));
    const addGrid = async () => {
      const result = await request(remote, {
        boardId: id,
        baseRevision: 0,
        requestId: randomUUID(),
        ops: [...grid, ...links],
      });
      expect((await result.json()).result.structuredContent.revision).toBe(1);
      return (await snapshot()).document;
    };
    let occupied: BoardDocument | undefined;
    if (!racing) {
      occupied = await addGrid();
      await page.locator('.s-board-node[title="Agent 9"]').waitFor();
      expect(await title.inputValue()).toBe(label);
      expect(await explanation.inputValue()).toBe(body);
      expect(await explanation.evaluate((el) => document.activeElement === el)).toBe(true);
      expect(await camera()).toBe(editingCamera);
    }
    const attempts: number[] = [];
    await page.route(api + "/changes", async (route) => {
      if (racing && !attempts.length) occupied = await addGrid();
      const response = await route.fetch();
      attempts.push(response.status());
      await route.fulfill({ response });
    });
    await explanation.press("Control+Enter");
    await explanation.waitFor({ state: "detached" });
    expect(attempts).toEqual(racing ? [409, 200] : [200]);
    expect(await camera()).toBe(editingCamera);
    const saved = await snapshot();
    expect(saved.revision).toBe(2);
    expect(saved.document.nodes).toHaveLength(11);
    expect(saved.document.nodes.slice(0, 10)).toEqual(occupied!.nodes);
    expect(saved.document.edges).toEqual(occupied!.edges);
    expect(saved.document.nodes[10].content).toEqual(content(label, body));
    await peer.locator('.s-board-node[title="' + label + '"]').waitFor();
    const overlaps = await peer.locator(".s-board-node").evaluateAll(async (cards, label) => {
      await document.fonts.ready;
      const human = cards.find((el) => el.getAttribute("title") === label)!;
      const box = human.getBoundingClientRect();
      return cards
        .filter((el) => {
          const other = el.getBoundingClientRect();
          return (
            el !== human &&
            other.right > box.left &&
            other.left < box.right &&
            other.bottom > box.top &&
            other.top < box.bottom
          );
        })
        .map((el) => el.getAttribute("title"));
    }, label);
    expect(overlaps).toEqual([]);
  }
}
