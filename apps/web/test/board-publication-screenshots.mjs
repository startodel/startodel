import assert from "node:assert/strict";
import en from "../i18n/locales/en.json" with { type: "json" };
import ru from "../i18n/locales/ru.json" with { type: "json" };
import { checkBoardContents, checkBoardHeader } from "./product-navigation-screenshots.mjs";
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
  const phone = await browser.newContext({ reducedMotion: "reduce", hasTouch: true });
  const errors = [];
  try {
    const editor = await owner.newPage();
    const desktop = await reader.newPage();
    const mobile = await phone.newPage();
    const history = await owner.newPage();
    const privateCalls = [];
    for (const p of [editor, desktop, mobile, history]) {
      await localRequests(p);
      p.on("pageerror", (e) => errors.push(e.message));
      p.setDefaultTimeout(7500);
      if (p !== editor)
        p.on("request", (r) => {
          if (new URL(r.url()).pathname.startsWith("/api/boards")) privateCalls.push(r.url());
        });
    }
    const button = (p, name) => p.getByRole("button", { name, exact: true });
    // D3 suppresses compatibility mouse events just after a touch. Continue
    // with a finger on the phone, including the pan after tapping a card.
    const drag = async (p, x, y, dx, dy) => {
      if (p === desktop) {
        await p.mouse.move(x, y);
        await p.mouse.down();
        await p.mouse.move(x + dx, y + dy, { steps: 5 });
        await p.mouse.up();
        return;
      }
      const session = await p.context().newCDPSession(p);
      try {
        const touch = (type, touchPoints) =>
          session.send("Input.dispatchTouchEvent", { type, touchPoints });
        await touch("touchStart", [{ x, y }]);
        await touch("touchMove", [{ x: x + dx, y: y + dy }]);
        await touch("touchEnd", []);
      } finally {
        await session.detach();
      }
    };
    // A drag can pan the viewport. It must never move the card inside the graph.
    const checkFixedCard = async (p, card) => {
      const transform = () => card.evaluate((el) => el.closest(".vue-flow__node").style.transform);
      const before = await transform();
      await card.press("Shift+ArrowRight");
      assert.equal(await transform(), before);
      const box = await card.boundingBox();
      const x = box.x + box.width / 2,
        y = box.y + box.height / 2;
      await drag(p, x, y, 46, 32);
      assert.equal(await transform(), before);
    };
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
    assert.doesNotMatch(
      await dialog.innerHTML(),
      /source-canary|Private note canary|SKILL\.md|4b6cf64/,
    );
    const publish = button(editor, ru.boards.publish);
    assert(await publish.isDisabled());
    assert(
      await dialog.locator(".s-modal__body").evaluate((el) => el.scrollWidth <= el.clientWidth),
    );
    await capture(editor, "review-ru-390");
    const inspection = dialog.locator(".s-board-review [aria-live] strong");
    const goal = dialog.locator(".s-board-node.as-goal");
    const folder = dialog.locator(".s-board-node.as-folder");
    await goal.tap();
    assert.equal(await inspection.innerText(), await goal.getAttribute("title"));
    await folder.click();
    assert.equal(await inspection.innerText(), await folder.getAttribute("title"));
    await goal.press("Enter");
    assert.equal(await inspection.innerText(), await goal.getAttribute("title"));
    await checkFixedCard(editor, goal);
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
    const english = link.pathname.slice(3);
    const api = origin + "/api/public/boards/" + link.pathname.split("/").at(-1);

    await history.goto(origin + english);
    await history.locator(".s-board-node.as-goal").waitFor();
    const historyCamera = () =>
      history.locator(".vue-flow__transformationpane").evaluate((el) => el.style.transform);
    await button(history, en.board.zoomIn).click();
    const afterZoom = await historyCamera();
    const switchLanguage = async (p, name) => {
      await p.locator(".s-lang__trigger").click();
      await p.getByRole("menuitem", { name }).click();
    };
    const [fresh] = await Promise.all([
      history.waitForResponse(api),
      switchLanguage(history, /Русский/),
    ]);
    assert.equal(fresh.status(), 200);
    await history.waitForURL(origin + link.pathname);
    await history.locator(".s-board-node.as-goal").waitFor();
    assert.equal(await historyCamera(), afterZoom);
    let visitor = false;
    for (const [width, height, theme, language] of [
      [1404, 1080, "light", "ru"],
      [936, 720, "light", "en"],
      [390, 844, "dark", "en"],
      [320, 700, "dark", "ru"],
      [1404, 1080, "dark", "en"],
      [360, 800, "light", "ru"],
    ]) {
      if (!visitor && width === 1404 && theme === "dark") {
        await signInFixture(reader.request, origin, "board-visitor");
        await signInFixture(phone.request, origin, "board-visitor");
        visitor = true;
      }
      const tab = width < 500 ? mobile : desktop;
      const copy = language === "ru" ? ru : en;
      const path = copy === ru ? link.pathname : link.pathname.slice(3);
      await tab.setViewportSize({ width, height });
      await tab.emulateMedia({ colorScheme: theme });
      assert.equal((await tab.goto(origin + path)).status(), 200);
      const card = tab.locator(".s-board-node.as-folder");
      await card.waitFor();
      await checkBoardHeader(tab, copy === ru ? "/ru" : "", true);
      assert(await tab.locator(".s-work__title h1").evaluate((el) => el.clientWidth > 100));
      assert.equal(
        await tab
          .locator(".s-work__title button,.s-work__add,.s-board-resize,.s-account,.s-work__links")
          .count(),
        0,
      );
      assert.equal(
        await tab
          .locator(".s-work__bar .s-lang__trigger")
          .innerText()
          .then((s) => s.toLowerCase()),
        copy === ru ? "ru" : "en",
      );
      assert(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await capture(tab, "public-" + width + "-" + theme);
      const target = width < 500 ? tab.locator(".s-board-node.as-goal") : card;
      if (width < 500) await target.tap();
      else await target.click();
      const panel = tab.locator(".s-work__detail");
      await panel.waitFor();
      assert((await panel.innerText()).includes(await target.getAttribute("title")));
      await button(tab, copy.boards.close).click();
      await card.press("F2");
      assert.equal(await tab.locator(".s-card-editor").count(), 0);
      await card.press("Enter");
      await panel.waitFor();
      assert.equal(await panel.locator(".s-inspector__edit").count(), 0);
      assert.doesNotMatch(await panel.innerText(), /source-canary|Private note canary|SKILL.md/);
      assert.equal(await button(tab, copy.boards.privateNote).count(), 0);
      await capture(tab, "public-card-" + width + "-" + theme);
      await button(tab, copy.boards.close).click();
      assert.equal(await button(tab, copy.boards.addCard).count(), 0);
      const startExplanation = button(tab, copy.boards.startExplanation);
      if (width < 500) await startExplanation.tap();
      else await startExplanation.click();
      await tab.locator(".s-work__detail.is-step").waitFor();
      await tab.keyboard.press("ArrowRight");
      await tab.getByText(/2 \/ 18/).waitFor();
      assert.doesNotMatch(
        await tab.content(),
        /source-canary|Private note canary|SKILL\.md|4b6cf64/,
      );
      await capture(tab, "public-focus-" + width + "-" + theme);
      await button(tab, copy.boards.overview).click();
      await checkFixedCard(tab, target);
      const pane = tab.locator(".vue-flow__transformationpane");
      const camera = () => pane.evaluate((el) => el.style.transform);
      const start = await camera();
      await button(tab, copy.board.zoomIn).click();
      assert.notEqual(await camera(), start);
      const zoomed = await camera();
      await drag(tab, 8, 150, 57, 35);
      assert.notEqual(await camera(), zoomed);
      const panned = await camera();
      await button(tab, copy.boards.outline).click();
      await checkBoardContents(tab);
      await tab.locator(".s-work__picker").getByText(copy.boards.cards, { exact: true }).waitFor();
      for (const label of [
        copy.boards.history,
        copy.boards.links,
        copy.boards.addEdge,
        copy.boards.addStep,
        copy.boards.editItem.replace("{label}", "Источники"),
        copy.boards.editItem.replace("{label}", "Какие факты нужны?"),
        copy.boards.editItem.replace("{label}", "Кто будет учиться?"),
      ])
        assert.equal(await button(tab, label).count(), 0);
      await tab.keyboard.press("Escape");
      await tab.locator(".s-work__outline:focus").waitFor();
      assert.equal(await camera(), panned);
    }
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
    // A delayed read must not leave an interactive copy on a locale or history change.
    for (const [p, navigate, path, copy] of [
      [history, () => history.goBack(), english, en],
      [desktop, () => switchLanguage(desktop, /Русский/), link.pathname, ru],
    ]) {
      const release = Promise.withResolvers();
      await p.route(
        api,
        async (route) => {
          await release.promise;
          await route.continue();
        },
        { times: 1 },
      );
      try {
        const [firstFrame] = await Promise.all([
          p.waitForFunction(
            (target) =>
              location.pathname === target && { visible: !!document.querySelector(".s-work") },
            path,
          ),
          p.waitForRequest(api),
          navigate(),
        ]);
        assert.deepEqual(await firstFrame.jsonValue(), { visible: false });
        assert.equal(await p.locator(".s-work").count(), 0);
      } finally {
        release.resolve();
      }
      await p.getByText(copy.common.notFound, { exact: true }).waitFor();
      assert.equal(await p.locator(".s-work").count(), 0);
    }
    await mobile.evaluate(() =>
      window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })),
    );
    await mobile.getByText(ru.common.notFound, { exact: true }).waitFor();
    await back.goBack();
    await back.getByText(ru.common.notFound, { exact: true }).waitFor();
    assert.equal(await back.locator(".s-work").count(), 0);
    assert.equal((await mobile.reload()).status(), 404);
    assert.equal(await mobile.locator(".s-work").count(), 0);
    assert.deepEqual(privateCalls, []);
    assert.deepEqual(errors, []);
  } finally {
    await phone.close();
    await reader.close();
    await owner.close();
    await page.bringToFront();
  }
}
