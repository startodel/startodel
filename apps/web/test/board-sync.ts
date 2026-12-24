import { expect } from "vite-plus/test";
import { chromePath, chromium } from "./browser";
import { startBuiltServer } from "./built-server";
import en from "../i18n/locales/en.json";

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
      a.origin + path,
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
    const late = page.waitForEvent("requestfinished", (r) => r.url() === a.origin + path);
    release();
    await late;
    await frame();
    expect(await card.boundingBox()).toEqual(moved);
    expect(await camera()).toBe(firstView);
    expect(await card.getAttribute("aria-pressed")).toBe("true");
    expect(await cards.count()).toBe(3);

    await button(en.boards.nextStep).click();
    await page
      .locator(".s-work__steps")
      .getByText(/1 \/ 1/)
      .waitFor();
    await frame();
    const stepView = await camera();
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
  } finally {
    release();
    await browser.close();
    await Promise.all([a.close(), b.close()]);
  }
}
