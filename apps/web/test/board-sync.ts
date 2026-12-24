import { expect } from "vite-plus/test";
import { chromePath, chromium } from "./browser";
import { startBuiltServer } from "./built-server";
import en from "../i18n/locales/en.json";
import ru from "../i18n/locales/ru.json";

export async function checkBoardSync(cookie: string, secret: string) {
  const env = { DATABASE_URL: process.env.DATABASE_URL_TEST, NUXT_APP_SECRET: secret };
  const a = await startBuiltServer(env);
  const b = await startBuiltServer(env);
  const browser = await chromium.launch({ executablePath: chromePath() });
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  try {
    const context = await browser.newContext({ reducedMotion: "reduce" });
    const [name, value] = cookie.split("=");
    await context.addCookies([{ name: name!, value: value!, url: a.origin }]);
    const page = await context.newPage();
    const peer = await context.newPage();
    // Keep the tab receiving pointer gestures and animation frames in front.
    await page.bringToFront();
    page.setDefaultTimeout(7000);
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    await page.goto(a.origin + "/boards");
    await page.waitForFunction("window.useNuxtApp?.().isHydrating === false");
    await button(en.boards.new).click();
    await page.getByRole("textbox", { name: en.boards.name }).fill("Live Board");
    const opened = page.waitForResponse((r) => r.url().endsWith("/events"));
    await button(en.boards.create).click();
    expect((await opened).status()).toBe(200);
    const route = new URL(page.url()).pathname;
    const path = "/api" + route;
    await peer.goto(b.origin + route);
    await peer.locator(".s-board-scene").waitFor();
    const write = async (baseRevision: number, ops: unknown[]) => {
      const result = await peer.evaluate(
        async ({ path, baseRevision, ops }) => {
          const response = await fetch(path + "/changes", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ baseRevision, ops, requestId: crypto.randomUUID() }),
          });
          return response.json();
        },
        { path, baseRevision, ops },
      );
      expect(result).toEqual({ revision: baseRevision + 1 });
    };
    const content = (label: string) => ({
      label,
      explanation: label,
      evidence: { kind: "editorial" },
    });
    const node = (id: string, x: number) => ({
      op: "addNode",
      id,
      x,
      y: 0,
      kind: "step",
      content: content(id),
    });
    const cards = page.locator(".s-board-node");
    const pane = page.locator(".vue-flow__transformationpane");
    const camera = () => pane.evaluate((el) => el.style.transform);
    const frame = () =>
      page.evaluate(
        () =>
          new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
          ),
      );
    await write(0, [
      node("plan", 0),
      node("check", 350),
      { op: "addFocusStep", id: "start", targetId: "plan", label: "Make a plan" },
    ]);
    await cards.nth(1).waitFor();
    await frame();
    const firstView = await camera();

    // Let A's GET capture R2 and then hold it until A has saved and rendered R3.
    let capture!: (revision: number) => void;
    const captured = new Promise<number>((resolve) => {
      capture = resolve;
    });
    await page.route(
      a.origin + path + "/scene",
      async (route) => {
        const response = await route.fetch();
        capture((await response.json()).revision);
        await gate;
        await route.fulfill({ response });
      },
      { times: 1 },
    );
    await write(1, [
      node("fix", 700),
      {
        op: "addEdge",
        id: "repair",
        kind: "repair",
        from: "check",
        to: "fix",
        content: content("Retry"),
      },
    ]);
    expect(await captured).toBe(2);
    const card = cards.filter({ hasText: "plan" });
    const box = (await card.boundingBox())!;
    await page.mouse.move(box.x + 45, box.y + 48);
    await page.mouse.down();
    await page.mouse.move(box.x + 91, box.y + 100, { steps: 8 });
    // The save starts on release. Time the request independently of the gesture.
    const [saved] = await Promise.all([
      page.waitForRequest(a.origin + path + "/changes"),
      page.mouse.up(),
    ]);
    expect(saved.postDataJSON().baseRevision).toBe(1);
    expect(saved.postDataJSON().ops[0]).toMatchObject({ op: "moveNode", id: "plan" });
    await cards.nth(2).waitFor();
    await page.getByText(en.boards.saved, { exact: true }).waitFor();
    const moved = await card.boundingBox();
    expect(moved!.x).not.toBe(box.x);
    expect(await camera()).toBe(firstView);
    const late = page.waitForEvent(
      "requestfinished",
      (r) => r.url() === a.origin + path + "/scene",
    );
    release();
    await late;
    await frame();
    expect(await card.boundingBox()).toEqual(moved);
    expect(await camera()).toBe(firstView);
    expect(await card.getAttribute("aria-pressed")).toBe("true");
    expect(await cards.count()).toBe(3);
    expect(await page.locator(".s-board-resize").count()).toBe(1);

    await button(en.boards.startExplanation).click();
    await page
      .locator(".s-work__steps")
      .getByText(/1 \/ 1/)
      .waitFor();
    await frame();
    const stepView = await camera();
    expect(await page.locator(".s-board-resize").count()).toBe(0);
    await write(3, [node("source", 1200)]);
    await cards.nth(3).waitFor();
    await frame();
    expect(await camera()).toBe(stepView);
    expect(await card.getAttribute("aria-pressed")).toBe("true");

    // Stop receiving updates while hidden. Force a failed SSE handshake on resume.
    const show = (visible: boolean) =>
      page.evaluate((visible) => {
        Object.defineProperty(document, "visibilityState", {
          configurable: true,
          value: visible ? "visible" : "hidden",
        });
        document.dispatchEvent(new Event("visibilitychange"));
      }, visible);
    await show(false);
    await write(4, [node("result", 1600)]);
    expect(await cards.count()).toBe(4);
    await page.route(a.origin + path + "/events", (r) => r.abort(), { times: 1 });
    const probe = page.waitForResponse(a.origin + path + "/revision");
    const resumed = page.waitForResponse(a.origin + path + "/events");
    await show(true);
    expect((await probe).status()).toBe(200);
    await cards.nth(4).waitFor();
    expect((await resumed).status()).toBe(200);
    expect(await camera()).toBe(stepView);
    await button(en.boards.overview).click();
    await frame();
    await page.reload();
    await cards.nth(4).waitFor();
    await frame();
    expect(await card.boundingBox()).toEqual(moved);
    expect(await camera()).toBe(firstView);

    // A second writer moves the same card after pointer-down. Keep the
    // original base, surface the conflict and repaint the winning position.
    await page.mouse.move(moved!.x + 45, moved!.y + 48);
    await page.mouse.down();
    await page.mouse.move(moved!.x + 93, moved!.y + 85, { steps: 8 });
    await write(5, [{ op: "moveNode", id: "plan", x: 0, y: 130 }, node("next", 1900)]);
    await peer.locator(".s-board-node").nth(5).waitFor();
    await frame();
    expect(await cards.count()).toBe(5);
    const conflict = page.waitForResponse(a.origin + path + "/changes");
    await page.mouse.up();
    const response = await conflict;
    expect(response.request().postDataJSON().baseRevision).toBe(5);
    expect(response.status()).toBe(409);
    await page.getByText(en.boards.moved).waitFor();
    expect(await cards.count()).toBe(6);
    expect(await camera()).toBe(firstView);

    // Add an entire branch on B, then drag an unrelated card on A.
    await button(en.boards.dismiss).click();
    await write(6, [
      node("branch", 900),
      {
        op: "addEdge",
        kind: "parallel",
        id: "join",
        from: "check",
        to: "branch",
        content: content("Join"),
      },
      { op: "addFocusStep", id: "show", targetId: "join", label: "Show branch" },
    ]);
    const branch = cards.filter({ hasText: "branch" });
    const remoteBranch = peer.locator(".s-board-node").filter({ hasText: "branch" });
    await branch.waitFor();
    await remoteBranch.waitFor();
    await frame();
    const read = () => page.evaluate(async (path) => (await fetch(path)).json(), path);
    const prior = await read();
    const start = (await card.boundingBox())!;
    await page.mouse.move(start.x + 45, start.y + 48);
    await page.mouse.down();
    await page.mouse.move(start.x + 98, start.y + 91, { steps: 8 });
    const dragged = page.waitForResponse(a.origin + path + "/changes");
    await page.mouse.up();
    expect(await (await dragged).json()).toEqual({ revision: 8 });
    await page.getByText(en.boards.saved, { exact: true }).waitFor();
    const pin = await card.boundingBox();
    expect(pin).not.toEqual(start);
    const snapshot = await read();
    const openHistory = async () => {
      await button(en.boards.outline).click();
      await button(en.boards.history).click();
    };
    const undo = (revision: number) =>
      button(en.boards.undoRevision.replace("{revision}", String(revision)));
    await openHistory();
    await undo(7).waitFor();
    const receipt = page.waitForResponse(
      (r) => r.url() === a.origin + path + "/changes" && r.request().method() === "POST",
    );
    await undo(7).press("Enter");
    expect(await (await receipt).json()).toEqual({ revision: 9 });
    await branch.waitFor({ state: "detached" });
    await remoteBranch.waitFor({ state: "detached" });
    await frame();
    expect(await camera()).toBe(firstView);
    expect(await card.boundingBox()).toEqual(pin);
    expect(await card.getAttribute("aria-pressed")).toBe("true");
    const after = await read();
    expect(after.document).toEqual({
      ...snapshot.document,
      nodes: snapshot.document.nodes.slice(0, -1),
      edges: snapshot.document.edges.slice(0, -1),
      focusSteps: snapshot.document.focusSteps.slice(0, -1),
    });
    await page.reload();
    await card.waitFor();
    await frame();
    expect(await card.boundingBox()).toEqual(pin);
    expect(await camera()).toBe(firstView);
    await write(9, [node("unrelated", 2300)]);
    await cards.filter({ hasText: "unrelated" }).waitFor();
    await button(en.boards.startExplanation).click();
    await page.locator(".s-work__detail.is-step").waitFor();
    await frame();
    const focused = await camera();
    await openHistory();
    await undo(8).waitFor();
    // Drop a committed POST response, then use the real Retry control.
    const writes: unknown[] = [];
    await page.route(a.origin + path + "/changes", async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      writes.push(route.request().postDataJSON());
      const saved = await route.fetch();
      expect(await saved.json()).toEqual({ revision: 11 });
      if (writes.length === 1) return route.abort("connectionreset");
      await route.fulfill({ response: saved });
    });
    await undo(8).click();
    await page.getByText(en.boards.uncertain).waitFor();
    await button(en.common.retry).click();
    await page.getByText(en.boards.saved, { exact: true }).waitFor();
    expect(writes).toHaveLength(2);
    expect(writes[1]).toEqual(writes[0]);
    const restored = await read();
    expect(restored.revision).toBe(11);
    expect(restored.document.nodes[0].position).toEqual({
      ...prior.document.nodes[0].position,
      changed: 11,
    });
    expect(restored.document.nodes.at(-1).id).toBe("unrelated");
    expect(await camera()).toBe(focused);
    expect(await page.locator(".s-work__detail.is-step").isVisible()).toBe(true);
    await peer.reload();
    await peer.locator(".s-board-node").filter({ hasText: "unrelated" }).waitFor();
    expect(await remoteBranch.count()).toBe(0);
    await page.unroute(a.origin + path + "/changes");
    await button(en.boards.overview).click();
    const label = page.getByRole("textbox", { name: en.boards.label, exact: true });
    const explanation = page.getByRole("textbox", { name: en.boards.explanation, exact: true });
    const openEdit = async (name: string) => {
      await button(en.boards.outline).click();
      await button(en.boards.editItem.replace("{label}", name)).press("Enter");
      await label.waitFor();
    };
    const savedStatus = () => page.getByText(en.boards.saved, { exact: true }).waitFor();
    const saveEdit = async () => {
      await button(en.common.save).click();
      await savedStatus();
    };
    const choose = async (name: string, option: string) => {
      await page.getByRole("combobox", { name, exact: true }).click();
      await page.getByRole("option", { name: option, exact: true }).click();
    };
    await openEdit("plan");
    await label.fill("Our plan");
    await write(11, [{ op: "moveNode", id: "plan", x: 17, y: 35 }]);
    const attempts: unknown[] = [];
    await page.route(
      a.origin + path + "/changes",
      async (route) => {
        attempts.push(route.request().postDataJSON());
        const response = await route.fetch();
        if (attempts.length === 1) return route.abort("connectionreset");
        await route.fulfill({ response });
      },
      { times: 2 },
    );
    await button(en.common.save).click();
    await page.getByText(en.boards.uncertain).waitFor();
    await button(en.common.retry).click();
    await savedStatus();
    expect(attempts).toHaveLength(2);
    expect(attempts[1]).toEqual(attempts[0]);
    expect((await read()).document.nodes[0]).toMatchObject({
      position: { x: 17, y: 35 },
      content: { label: "Our plan" },
    });
    await openEdit("Our plan");
    await label.fill("Draft");
    await write(13, [{ op: "editNode", id: "plan", content: { label: "Their plan" } }]);
    await button(en.common.save).click();
    await page.getByText(en.boards.editConflict).waitFor();
    expect(await label.inputValue()).toBe("Draft");
    expect(await button(en.common.save).isDisabled()).toBe(true);
    await button(en.boards.discard).click();
    await cards.filter({ hasText: "Their plan" }).waitFor();

    await button(en.boards.outline).click();
    await button(en.boards.addEdge).click();
    await label.fill("Connect");
    await explanation.fill("Work through the example");
    await choose(en.boards.to, "source");
    await saveEdit();
    await openEdit("Connect");
    await choose(en.boards.relation, en.boardScene.conditional);
    await choose(en.boards.to, "result");
    await saveEdit();
    const link = (await read()).document.edges.at(-1);
    expect(link).toMatchObject({ from: "plan", to: "result", kind: "conditional" });
    await button(en.boards.outline).click();
    await button(en.boards.addStep).click();
    await label.fill("Explain");
    await choose(en.boards.target, "Connect · Their plan → result");
    await saveEdit();
    await openEdit("Explain");
    await choose(en.boards.order, "1");
    await saveEdit();
    expect((await read()).document.focusSteps[0]).toMatchObject({
      label: "Explain",
      targetId: link.id,
    });
    await openEdit("Connect");
    expect(await button(en.boards.remove).isDisabled()).toBe(true);
    await button(en.common.cancel).click();
    for (const name of ["Explain", "Connect", "result"]) {
      await openEdit(name);
      await button(en.boards.remove).click();
      await button(en.boards.confirm).click();
      await savedStatus();
    }
    await openHistory();
    await undo(21).click();
    await savedStatus();
    await peer.locator(".s-board-node").filter({ hasText: "result" }).waitFor();
    expect((await read()).revision).toBe(22);

    // On short screens Save is at the bottom of the connection editor.
    // The conflict must reveal the warning without covering the draft.
    const phone = await browser.newContext({
      storageState: await context.storageState(),
      viewport: { width: 360, height: 568 },
      colorScheme: "dark",
      reducedMotion: "reduce",
      hasTouch: true,
      isMobile: true,
    });
    await phone.grantPermissions(["clipboard-read", "clipboard-write"], { origin: a.origin });
    const tab = await phone.newPage();
    tab.setDefaultTimeout(7000);
    const tap = (name: string) => tab.getByRole("button", { name, exact: true }).tap();
    const transform = () =>
      tab.locator(".vue-flow__transformationpane").evaluate((el) => el.style.transform);
    await tab.goto(a.origin + "/ru" + route);
    await tab.waitForFunction("window.useNuxtApp?.().isHydrating === false");
    await tap(ru.boards.outline);
    await tap(ru.boards.editItem.replace("{label}", "Retry"));
    const field = tab.getByRole("textbox", { name: ru.boards.label, exact: true });
    const draft = "Черновик";
    await field.fill(draft);
    const view = await transform();
    await write(22, [{ op: "editEdge", id: "repair", content: { label: "Revisit" } }]);
    const rejected = tab.waitForResponse(a.origin + path + "/changes");
    await tap(ru.common.save);
    expect((await rejected).status()).toBe(409);
    const warning = tab.getByRole("alert").getByText(ru.boards.editConflict);
    await warning.waitFor();
    expect(
      await warning.evaluate((el) => {
        const { x, y, width, height } = el.getBoundingClientRect();
        return document.elementFromPoint(x + width / 2, y + height / 2) === el;
      }),
    ).toBe(true);
    // Double-tap a word at the actual input coordinates. Programmatic
    // selection would succeed even if a floating notice intercepted touch.
    const { x, y, height } = (await field.boundingBox())!;
    await tab.touchscreen.tap(x + 15, y + height / 2);
    await tab.touchscreen.tap(x + 15, y + height / 2);
    await tab.keyboard.press("ControlOrMeta+c");
    expect(await tab.evaluate(() => navigator.clipboard.readText())).toBe(draft);
    expect(await field.inputValue()).toBe(draft);
    expect(await transform()).toBe(view);
    await tap(ru.boards.discard);
    expect((await read()).document.edges[0].content.label).toBe("Revisit");
    await phone.close();
  } finally {
    release();
    await browser.close();
    await Promise.all([a.close(), b.close()]);
  }
}
