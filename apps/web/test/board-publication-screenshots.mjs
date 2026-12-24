import assert from "node:assert/strict";
import en from "../i18n/locales/en.json" with { type: "json" };
import ru from "../i18n/locales/ru.json" with { type: "json" };
import { signInFixture } from "./screenshot-server.mjs";

export async function checkBoardPublication({
  page,
  origin,
  publicOrigin,
  graphPath,
  localRequests,
  directory,
}) {
  const browser = page.context().browser();
  const owner = await browser.newContext({
    storageState: await page.context().storageState(),
    hasTouch: true,
    viewport: { width: 390, height: 844 },
    reducedMotion: "reduce",
  });
  const reader = await browser.newContext({ reducedMotion: "reduce" });
  const errors = [];
  try {
    const editor = await owner.newPage();
    const tab = await reader.newPage();
    for (const p of [editor, tab]) {
      await localRequests(p);
      p.on("pageerror", (e) => errors.push(e.message));
      p.setDefaultTimeout(7500);
    }
    const button = (p, name) => p.getByRole("button", { name, exact: true });
    const capture = async (p, name) => {
      await p.evaluate(() => document.fonts.ready);
      await p.mouse.move(0, 0);
      await p.screenshot({ path: directory + "/boards-" + name + ".png", animations: "disabled" });
    };
    await editor.goto(origin + "/ru" + graphPath);
    await editor.locator(".s-board-scene").waitFor();
    await button(editor, ru.boards.outline).tap();
    await button(editor, ru.boards.links).tap();
    const dialog = editor.getByRole("dialog");
    await button(editor, ru.boards.preview.replace("{revision}", "2")).tap();
    await dialog.locator(".s-board-node.as-folder").waitFor();
    assert.doesNotMatch(await dialog.innerText(), /source-canary|Private note canary|SKILL.md/);
    const publish = button(editor, ru.boards.publish);
    assert(await publish.isDisabled());
    assert(
      await dialog.locator(".s-modal__body").evaluate((el) => el.scrollWidth <= el.clientWidth),
    );
    await capture(editor, "review-ru-390");
    const boxes = dialog.getByRole("checkbox");
    await boxes.last().waitFor();
    for (const box of await boxes.all()) await box.tap();
    assert(await publish.isEnabled());
    const links = async () =>
      (await (await owner.request.get(origin + "/api" + graphPath + "/publications")).json()).items;
    assert.deepEqual(await links(), []);
    await publish.tap();
    const value = dialog.locator(".s-copy__value");
    const link = new URL(await value.innerText());
    assert.equal(link.origin, publicOrigin);
    assert.equal(link.pathname, "/ru/b/" + (await links())[0].versionId);
    await capture(editor, "links-ru-390");
    const privateCalls = [];
    tab.on("request", (r) => {
      if (new URL(r.url()).pathname.startsWith("/api/boards")) privateCalls.push(r.url());
    });
    let visitor = false;
    for (const [width, height, theme, language] of [
      [1404, 1080, "light", "ru"],
      [390, 844, "dark", "en"],
      [1404, 1080, "dark", "en"],
      [360, 800, "light", "ru"],
    ]) {
      if (!visitor && width === 1404 && theme === "dark") {
        await signInFixture(reader.request, origin, "board-visitor");
        visitor = true;
      }
      const copy = language === "ru" ? ru : en;
      const path = copy === ru ? link.pathname : link.pathname.slice(3);
      await tab.setViewportSize({ width, height });
      await tab.emulateMedia({ colorScheme: theme });
      assert.equal((await tab.goto(origin + path)).status(), 200);
      const card = tab.locator(".s-board-node.as-folder");
      await card.waitFor();
      assert(await tab.locator(".s-work__title h1").evaluate((el) => el.clientWidth > 100));
      assert.equal(await tab.locator(".s-work__rename,.s-work__add,.s-account").count(), 0);
      assert.equal(
        await tab
          .locator(".s-work__bar .s-lang__trigger")
          .innerText()
          .then((s) => s.toLowerCase()),
        copy === ru ? "ru" : "en",
      );
      assert(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await capture(tab, "public-" + width + "-" + theme);
      const transform = () => card.evaluate((el) => el.closest(".vue-flow__node").style.transform);
      const before = await transform();
      await card.press("Shift+ArrowRight");
      assert.equal(await transform(), before);
      await card.press("Enter");
      const panel = tab.locator(".s-work__detail");
      await panel.waitFor();
      assert.doesNotMatch(await panel.innerText(), /source-canary|Private note canary|SKILL.md/);
      assert.equal(await button(tab, copy.boards.privateNote).count(), 0);
      await capture(tab, "public-card-" + width + "-" + theme);
      await button(tab, copy.boards.close).click();
      await button(tab, copy.boards.nextStep).click();
      await tab.locator(".s-work__detail.is-step").waitFor();
      await tab.keyboard.press("ArrowRight");
      await tab.getByText(/2 \/ 18/).waitFor();
      await capture(tab, "public-focus-" + width + "-" + theme);
      await button(tab, copy.boards.overview).click();
      const pane = tab.locator(".vue-flow__transformationpane");
      const camera = () => pane.evaluate((el) => el.style.transform);
      const start = await camera();
      await button(tab, copy.board.zoomIn).click();
      assert.notEqual(await camera(), start);
      const zoomed = await camera();
      await tab.mouse.move(8, 150);
      await tab.mouse.down();
      await tab.mouse.move(65, 185, { steps: 5 });
      await tab.mouse.up();
      assert.notEqual(await camera(), zoomed);
      await button(tab, copy.boards.outline).click();
      for (const label of [copy.boards.history, copy.boards.links])
        assert.equal(await button(tab, label).count(), 0);
      await tab.keyboard.press("Escape");
    }
    assert.deepEqual(privateCalls, []);
    const back = await reader.newPage();
    await localRequests(back);
    await back.goto(origin + link.pathname);
    await back.locator(".s-board-scene").waitFor();
    await back.goto(origin + "/ru/privacy");
    await button(editor, ru.boards.revoke).tap();
    assert.equal((await links()).length, 1);
    await button(editor, ru.boards.stop).tap();
    await button(editor, ru.boards.preview.replace("{revision}", "2")).waitFor();
    assert.deepEqual(await links(), []);
    await editor.keyboard.press("Escape");
    await editor.locator(".s-work__outline:focus").waitFor();
    await tab.evaluate(() =>
      window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })),
    );
    await tab.getByText(ru.common.notFound, { exact: true }).waitFor();
    await back.goBack();
    await back.getByText(ru.common.notFound, { exact: true }).waitFor();
    assert.equal(await back.locator(".s-work").count(), 0);
    assert.equal((await tab.reload()).status(), 404);
    assert.equal(await tab.locator(".s-work").count(), 0);
    assert.deepEqual(errors, []);
  } finally {
    await reader.close();
    await owner.close();
    await page.bringToFront();
  }
}
