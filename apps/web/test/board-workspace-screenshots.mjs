import { checkBoardCaptions } from "./board-caption-screenshots.mjs";
import { checkSharedRoutes } from "./board-route-screenshots.mjs";
import { checkBoardPresentation } from "./board-presentation-screenshots.mjs";
import {
  checkBoardContents,
  checkBoardHeader,
  checkProductHeader,
} from "./product-navigation-screenshots.mjs";
import { checkBoardPublication } from "./board-publication-screenshots.mjs";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import en from "../i18n/locales/en.json" with { type: "json" };
import ru from "../i18n/locales/ru.json" with { type: "json" };

export async function checkBoardWorkspace({
  page,
  visit,
  directory,
  signIn,
  request,
  origin,
  publicOrigin,
}) {
  page.setDefaultTimeout(7500);
  await page.context().clearCookies();
  await signIn("board-owner");
  await page.setViewportSize({ width: 936, height: 720 });
  const screen = async (name) => {
    await page.evaluate(() => document.fonts.ready);
    await page.mouse.move(0, 0);
    await page.screenshot({ path: directory + "/boards-" + name + ".png", animations: "disabled" });
  };
  const button = (name) => page.getByRole("button", { name, exact: true });
  const box = (name) => page.getByRole("textbox", { name, exact: true });
  const menuItem = (tab, name) => tab.getByRole("menuitem", { name, exact: true });
  const productHome = (tab, copy) =>
    tab
      .getByRole("link", { name: copy.nav.productHub, exact: true })
      .and(
        tab.locator(
          ".s-rail__home:visible, .s-topbar__home:visible, .s-workspace-shell__home:visible",
        ),
      );
  const boardsEntry = (tab, copy) =>
    tab.getByRole("link", { name: copy.platformEntry.openBoards, exact: true });
  async function openBoards(tab, copy, touch = false) {
    const activate = (item) => (touch ? item.tap() : item.click());
    await activate(productHome(tab, copy));
    await activate(boardsEntry(tab, copy));
  }
  async function openAdd(role, tab = page, touch = false, copy = ru) {
    const activate = (item) => (touch ? item.tap() : item.click());
    await activate(tab.getByRole("button", { name: copy.boards.addCard, exact: true }));
    await activate(menuItem(tab, copy.boards[role]));
  }
  async function dismissAdd(tab, x, y, touch = false) {
    // Reka installs its outside listener after the opening pointerdown.
    // Wait for an actionable item before sending the next real press.
    await menuItem(tab, ru.boards.note).click({ trial: true });
    if (touch) await tab.touchscreen.tap(x, y);
    else await tab.mouse.click(x, y);
    await tab.getByRole("menu").waitFor({ state: "hidden" });
    await tab.locator(".s-work__add:focus").waitFor();
  }
  const api = origin + "/api/boards";
  const post = async (path, data) => {
    const response = await request.post(api + path, { data, headers: { origin: publicOrigin } });
    assert.equal(response.status(), 200);
    return response.json();
  };
  const read = async (id) => (await request.get(api + "/" + id)).json();
  const headers = (route) => ({ ...route.request().headers(), origin: publicOrigin });
  // The full deterministic walkthrough configures the public callback on startodel.example.
  async function localRequests(tab) {
    await tab.route("**/*", (route) => {
      const url = route.request().url();
      if (!url.startsWith(origin + "/")) return route.abort();
      if (
        publicOrigin !== origin &&
        (url === api || url.startsWith(api + "/")) &&
        route.request().method() === "POST"
      )
        return route
          .fetch({ headers: headers(route) })
          .then((response) => route.fulfill({ response }));
      return route.continue();
    });
  }
  await localRequests(page);
  const scene = page.locator(".s-board-scene");
  const checkSymbols = async () => {
    const broken = await scene.locator(".s-board-node__symbol").evaluateAll((symbols) =>
      symbols.flatMap((symbol) => {
        const card = symbol.parentElement;
        const box = card.getBoundingClientRect();
        const scale = box.width / card.offsetWidth;
        const badge = symbol.getBoundingClientRect();
        const icon = symbol.querySelector("svg").getBoundingClientRect();
        const face = card.querySelector(
          ".s-board-node__face :is(rect, path:not(.s-board-node__tab))",
        );
        const inside = (x, y) => {
          if (face) {
            const p = new DOMPoint(x, y).matrixTransform(face.getScreenCTM().inverse());
            return face.isPointInFill(p) && !face.isPointInStroke(p);
          }
          const radius = Math.min(
            box.height / 2,
            box.width / 2,
            parseFloat(getComputedStyle(card).borderRadius) * scale,
          );
          const dx = Math.max(0, box.left + radius - x, x - box.right + radius);
          const dy = Math.max(0, box.top + radius - y, y - box.bottom + radius);
          return Math.hypot(dx, dy) <= radius - 4 * scale;
        };
        const contained = (rect) =>
          [rect.left, rect.right].every((x) => [rect.top, rect.bottom].every((y) => inside(x, y)));
        const copy = card.querySelector(".s-board-node__copy").getBoundingClientRect();
        if (badge.bottom > copy.top + 0.1) return [card.title + " overlaps the copy"];
        if (
          !card.matches(".as-folder,.as-list") &&
          Math.abs(copy.top - box.top - (box.bottom - copy.bottom)) > scale
        )
          return [card.title + " is off centre"];
        const cx = (badge.left + badge.right) / 2;
        const cy = (badge.top + badge.bottom) / 2;
        // Straddle the real edge, including scaled SVGs and the curved top
        // of a tall capsule. A keyboard focus stroke must stop at the gap.
        if (face) {
          const point = new DOMPoint(cx, cy).matrixTransform(face.getScreenCTM().inverse());
          if (
            face.isPointInStroke(point) ||
            Math.abs(point.y - (card.matches(".as-folder") ? 12 : 1)) > 0.1
          )
            return [card.title + " SVG gap"];
        } else if (
          inside(cx, badge.top) ||
          !inside(cx, badge.bottom) ||
          getComputedStyle(card, "::before").clipPath === "none"
        )
          return [card.title + " outline"];
        const ends = card
          .closest(".s-board-scene")
          .querySelectorAll(
            ".s-board-edge circle,.s-board-edge > path[transform],.s-board-edge__caption rect",
          );
        for (const end of ends) {
          const r = end.getBoundingClientRect();
          if (
            badge.left < r.right &&
            badge.right > r.left &&
            badge.top < r.bottom &&
            badge.bottom > r.top
          )
            return [card.title + " connector"];
        }
        if (
          card.matches(".as-plan,.as-assessment") &&
          symbol.querySelector("path")?.getAttribute("d") !==
            "M2.5 3.5h7v4h-7zM6.5 9.5h7v3.5h-7zM7 7.5v2"
        )
          return [card.title + " stage"];
        // Measure the actual lines against the curve, including long unbroken labels.
        if (card.matches(".is-expanded:is(.as-goal,.as-outcome,.as-repair)")) {
          const text = new Range();
          text.selectNodeContents(card.querySelector("strong"));
          if (![...text.getClientRects()].every(contained)) return [card.title];
        }
        return Math.abs(badge.width - badge.height) < 0.1 &&
          Math.abs(icon.width - icon.height) < 0.1 &&
          Math.abs(icon.width - 26 * scale) < 0.1 &&
          Math.abs(cx - box.left - box.width / 2) >= Math.min(20 * scale, box.width * 0.09) &&
          Math.abs(badge.width - 26 * scale) < 0.1 &&
          !card.matches(":has(~ .s-board-resize)") &&
          symbol.getAttribute("aria-hidden") === "true" &&
          getComputedStyle(symbol).pointerEvents === "none" &&
          symbol.tabIndex < 0 &&
          !symbol.querySelector("button,a,[tabindex]")
          ? []
          : [card.title];
      }),
    );
    assert.deepEqual(broken, []);
  };
  const frame = page.locator(".s-work");
  const language = page.locator(".s-account__language .s-lang__trigger");
  const account = frame.locator(".s-account .s-avatar");
  const menu = page.getByRole("menu");
  async function switchLanguage(code, keyboard = false) {
    const opener = frame.locator(".s-account");
    if (keyboard) await opener.press("Enter");
    else await opener.click();
    if (keyboard) await language.press("Enter");
    else await language.click();
    const option = menu.getByRole("menuitem", { name: code === "en" ? /English/ : /Русский/ });
    await option.waitFor();
    if (keyboard) await option.press("Enter");
    else await option.click();
    await menu.waitFor({ state: "hidden" });
  }
  const status = async (copy = ru) => page.getByText(copy.boards.saved, { exact: true }).waitFor();
  const ssr = async (path) => (await request.get(origin + path)).text();
  await visit("/ru/dashboard");
  // Finish the hub's recent Board read before failing the list request.
  await productHome(page, ru).click();
  await boardsEntry(page, ru).waitFor();
  const loading = Promise.withResolvers();
  await page.route(
    api,
    async (route) => {
      await loading.promise;
      await route.fulfill({ status: 503 });
    },
    { times: 1 },
  );
  await boardsEntry(page, ru).click();
  await page.locator("main .s-skeleton-list").waitFor();
  loading.resolve();
  await button(ru.common.retry).click();
  await page.getByText(ru.boards.none).waitFor();
  await screen("empty");
  // The account is shared. Boards must not detour through Learning on the way
  // to Connections, language preferences or back to the list.
  const listShell = page.locator(".s-workspace-shell");
  await productHome(page, ru).press("Enter");
  await page.waitForURL(origin + "/ru/app");
  const hubAccount = page.locator(".s-focus__bar .s-account");
  await hubAccount.press("Enter");
  await page.locator(".s-account__theme").getByText(ru.nav.themeDark).waitFor();
  await language.waitFor();
  await page.locator(".s-account__actions a[href='/ru/settings']").waitFor();
  await screen("hub-account");
  await page.keyboard.press("Escape");
  await hubAccount.and(page.locator(":focus")).waitFor();
  await boardsEntry(page, ru).press("Enter");
  await page.waitForURL(origin + "/ru/boards");
  await listShell.getByRole("button", { name: ru.nav.account }).click();
  await listShell.getByRole("button", { name: ru.nav.account }).waitFor();
  await page.getByRole("link", { name: ru.nav.settings, exact: true }).click();
  await page.waitForURL(origin + "/ru/settings?from=boards");
  await page.locator(".s-workspace-shell__back[href='/ru/boards']").waitFor();
  await page.locator("main a[href='/ru/settings/connect?from=boards']").click();
  await page.waitForURL(origin + "/ru/settings/connect?from=boards");
  await page.getByRole("link", { name: ru.settings.back, exact: true }).click();
  await page.waitForURL(origin + "/ru/settings?from=boards");
  await page.locator(".s-workspace-shell__back").click();
  await page.waitForURL(origin + "/ru/boards");
  await button(ru.boards.new).click();
  const title = "Как агент собирает учебный трек?";
  await box(ru.boards.name).fill(title);
  const creations = [];
  await page.route(
    api,
    async (route) => {
      creations.push(route.request().postDataJSON());
      const response = await route.fetch({ headers: headers(route) });
      assert.equal(response.status(), 200);
      if (creations.length === 1) return route.abort("connectionreset");
      await route.fulfill({ response });
    },
    { times: 2 },
  );
  await button(ru.boards.create).click();
  await page.getByText(ru.boards.createFailed).waitFor();
  await button(ru.boards.create).click();
  await frame.waitFor();
  const id = page.url().split("/").at(-1);
  assert.equal((await read(id)).name, title);
  assert.deepEqual(creations[1], creations[0]);
  assert.equal((await (await request.get(api)).json()).items.length, 1);
  assert.equal(await page.locator(".s-shell").count(), 0);
  await scene.waitFor();
  const add = button(ru.boards.addCard);
  await add.waitFor();
  assert.equal(await frame.locator(".s-work__steps").count(), 0);
  assert.equal(await account.innerText(), "МО");
  assert.equal(await account.locator("img").count(), 0);
  await screen("blank");
  const cardTitle = box(ru.boards.label);
  const draftWrites = [];
  const trackWrites = (r) => {
    if (r.method() === "POST" && r.url().endsWith("/changes")) draftWrites.push(r.url());
  };
  page.on("request", trackWrites);
  await frame.locator("h1 button").focus();
  await page.keyboard.press("Tab");
  assert(await add.evaluate((el) => document.activeElement === el));
  await page.keyboard.press("Enter");
  await menu.waitFor();
  await screen("add");
  await page.keyboard.press("Escape");
  await frame.locator(".s-work__add:focus").waitFor();
  await add.click();
  await dismissAdd(page, 100, 200);
  const roles = ["note", "question", "step", "decision", "source", "finding", "outcome"];
  for (const role of roles) {
    await openAdd(role);
    await scene.locator(".s-board-node.is-" + role + " textarea:focus").waitFor();
    assert.equal(await page.locator(".s-work__compose,[role=dialog]").count(), 0);
    assert(await button(ru.common.save).isDisabled());
    await cardTitle.press("Escape");
    await cardTitle.waitFor({ state: "detached" });
  }
  assert.equal((await read(id)).revision, 0);
  assert.deepEqual(draftWrites, []);
  page.off("request", trackWrites);
  await add.press("Enter");
  await menuItem(page, ru.boards.note).waitFor();
  await page.keyboard.press("Home");
  await page.keyboard.press("Enter");
  await page.locator(".s-card-editor__label:focus").waitFor();
  const label = "Что уже знает ученик?";
  await cardTitle.fill(label);
  await cardTitle.press("Enter");
  await scene.locator("textarea:focus").waitFor();
  assert(await box(ru.boards.explanation).evaluate((el) => el === document.activeElement));
  await box(ru.boards.explanation).fill("От чего можно оттолкнуться при выборе первого урока?");
  await screen("inline-create");
  await button(ru.common.save).click();
  const node = scene.locator(".s-board-node.is-note");
  await node.waitFor();
  await status();
  await screen("note");
  assert.equal((await read(id)).revision, 1);
  const rename = frame.locator("h1 button");
  await rename.click();
  const input = box(ru.boards.name);
  await input.fill("Тема");
  await screen("title-settings");
  await input.press("Escape");
  assert(await rename.evaluate((el) => document.activeElement === el));
  assert.equal(await frame.locator("h1").innerText(), title);
  await button(ru.boards.close).click();
  const before = (await read(id)).document.nodes[0].position;
  const rect = await node.boundingBox();
  await page.mouse.move(rect.x + 50, rect.y + 50);
  await page.mouse.down();
  await page.mouse.move(rect.x + 116, rect.y + 82, { steps: 10 });
  await page.mouse.up();
  await status();
  const moved = await read(id);
  assert.equal(moved.revision, 2);
  assert.notEqual(moved.document.nodes[0].position.x, before.x);
  await button(ru.board.zoomIn).click();
  await page.mouse.move(42, 160);
  await page.mouse.down();
  await page.mouse.move(94, 198, { steps: 8 });
  await page.mouse.up();
  await node.focus();
  await node.press("Enter");
  await page.locator(".s-work__detail").waitFor();
  const pane = scene.locator(".vue-flow__transformationpane");
  const settled = async (element = pane) =>
    element.evaluate(
      (el) =>
        new Promise((resolve) => {
          let transform = el.style.transform,
            stable = 0;
          const frame = () => {
            if (transform === el.style.transform) stable++;
            else {
              transform = el.style.transform;
              stable = 0;
            }
            if (stable >= 4) resolve(transform);
            else requestAnimationFrame(frame);
          };
          requestAnimationFrame(frame);
        }),
    );
  const camera = () => pane.evaluate((el) => el.style.transform);
  const view = await settled();
  const writes = [];
  const gate = Promise.withResolvers();
  const committed = Promise.withResolvers();
  const changes = api + "/" + id + "/changes";
  await page.route(changes, async (route) => {
    writes.push(route.request().postDataJSON());
    const response = await route.fetch({ headers: headers(route) });
    assert.equal(response.status(), 200);
    if (writes.length === 1) {
      committed.resolve();
      await gate.promise;
      return route.abort("connectionreset");
    }
    await route.fulfill({ response });
  });
  await node.press("Shift+ArrowLeft");
  await committed.promise;
  await switchLanguage("en");
  assert.equal(page.url(), origin + "/ru/boards/" + id);
  await frame
    .locator(".s-work__foot [role=status]")
    .filter({ hasText: ru.boards.saving })
    .waitFor();
  assert.equal(await frame.locator(".s-work__feedback").count(), 0);
  gate.resolve();
  await button(ru.common.retry).waitFor();
  await frame.getByRole("link", { name: ru.boards.mine }).click();
  assert.equal(page.url(), origin + "/ru/boards/" + id);
  await button(ru.common.retry).click();
  await status();
  assert.deepEqual(writes[1], writes[0]);
  assert.equal((await read(id)).revision, 3);
  assert.equal(await camera(), view);
  await switchLanguage("en");
  await page.waitForURL(origin + "/boards/" + id);
  await status(en);
  await node.waitFor();
  assert.equal(await camera(), view);
  assert.equal(await node.getAttribute("aria-pressed"), "true");
  assert.equal(await frame.locator("h1").innerText(), title);
  assert((await node.innerText()).includes(label));
  await page.unroute(changes);
  assert.equal(
    (await page.context().cookies()).find((c) => c.name === "startodel_language")?.value,
    "en",
  );
  await screen("restored");
  await switchLanguage("ru", true);
  await page.waitForURL(origin + "/ru/boards/" + id);
  await rename.click();
  await input.fill("   ");
  assert(await button(ru.common.save).isDisabled());
  const next = "Цикл событий в Node.js";
  await input.fill(next);
  await input.dispatchEvent("keydown", { key: "Enter", isComposing: true });
  assert.equal((await read(id)).revision, 3);
  const renameSaved = Promise.withResolvers();
  const reply = Promise.withResolvers();
  await page.route(
    changes,
    async (route) => {
      const response = await route.fetch({ headers: headers(route) });
      assert.equal(response.status(), 200);
      renameSaved.resolve();
      await reply.promise;
      await route.fulfill({ response });
    },
    { times: 1 },
  );
  await input.press("Enter");
  await renameSaved.promise;
  await page.getByRole("dialog").getByText(ru.boards.saving).waitFor();
  assert.equal(await frame.locator(".s-work__foot [role=status]").count(), 0);
  assert.equal(page.url(), origin + "/ru/boards/" + id);
  reply.resolve();
  await status();
  await switchLanguage("en");
  await page.waitForURL(origin + "/boards/" + id);
  await status(en);
  await node.waitFor();
  assert.equal(await camera(), view);
  assert.equal(await node.getAttribute("aria-pressed"), "true");
  assert.equal(await frame.locator("h1").innerText(), next);
  assert.equal((await read(id)).revision, 4);
  const other = await post("", { name: "Холодный аудит урока", requestId: randomUUID() });
  const boards = frame.getByRole("link", { name: en.boards.mine });
  const openBoard = async (target) => {
    await boards.click();
    await page.locator(".s-boards__link[href='/boards/" + target + "']").click();
  };
  await openAdd("source", page, false, en);
  await box(en.boards.label).fill("Ещё без пояснения");
  await boards.click();
  await button(en.boards.stay).click();
  assert.equal(await box(en.boards.label).inputValue(), "Ещё без пояснения");
  await switchLanguage("ru", true);
  await button(en.boards.stay).click();
  assert.equal(
    (await page.context().cookies()).find((c) => c.name === "startodel_language")?.value,
    "en",
  );
  await box(en.boards.label).press("Escape");
  await rename.click();
  await box(en.boards.name).fill("Черновик");
  // A concurrent title is a conflict even when the loser entered a valid draft.
  const second = await page.context().newPage();
  try {
    await localRequests(second);
    await second.goto(origin + "/boards/" + id);
    await second.waitForFunction(() => window.useNuxtApp?.().isHydrating === false);
    await second.locator(".s-work h1 button").click();
    const competing = second.getByRole("textbox", { name: en.boards.name });
    await competing.fill("План урока");
    await competing.press("Enter");
    await second.locator(".s-work h1 button").filter({ hasText: "План урока" }).waitFor();
  } finally {
    await second.close();
  }
  await button(en.common.save).click();
  await button(en.boards.resubmit).waitFor();
  assert((await page.getByRole("dialog").innerText()).includes("План урока"));
  assert.equal(await box(en.boards.name).inputValue(), "Черновик");
  await screen("conflict");
  // A receipt followed by a failed refresh can only retry the read.
  const posted = [];
  page.on("request", (req) => {
    if (req.url() === changes) posted.push(req.postDataJSON());
  });
  await page.route(api + "/" + id + "/scene", (route) => route.abort("connectionreset"), {
    times: 1,
  });
  await button(en.boards.resubmit).click();
  await page.getByText(en.boards.refresh).waitFor();
  await button(en.common.retry).click();
  await status(en);
  assert.equal(posted.length, 1);
  assert.equal((await read(id)).revision, 6);
  assert.equal((await read(id)).name, "Черновик");
  await rename.click();
  await box(en.boards.name).fill(next);
  await box(en.boards.name).press("Enter");
  await status(en);
  await openBoard(other.id);
  await page.waitForURL(origin + "/boards/" + other.id);
  await button(en.boards.addCard).waitFor();
  assert.equal(await frame.locator("h1").innerText(), other.name);
  assert.equal((await read(other.id)).revision, 0);
  assert.equal((await read(id)).revision, 7);
  await openBoard(id);
  await node.waitFor();
  assert.equal(await camera(), view);

  // Drive the same inline editor through native pointer, keyboard and touch events.
  for (const touch of [false, true]) {
    const direct = await post("", { name: title, requestId: randomUUID() });
    const context = await page
      .context()
      .browser()
      .newContext({
        hasTouch: touch,
        isMobile: touch,
        reducedMotion: "reduce",
        viewport: touch ? { width: 390, height: 844 } : { width: 1280, height: 800 },
        storageState: await page.context().storageState(),
      });
    try {
      const tab = await context.newPage();
      tab.setDefaultTimeout(7500);
      await localRequests(tab);
      await tab.goto(origin + "/ru/boards/" + direct.id);
      await tab.waitForFunction(() => window.useNuxtApp?.().isHydrating === false);
      const activate = (item) => (touch ? item.tap() : item.click());
      const action = (name) => tab.getByRole("button", { name, exact: true });
      const field = (name) => tab.getByRole("textbox", { name, exact: true });
      const save = () => tab.getByText(ru.boards.saved, { exact: true }).waitFor();
      const capture = async (name) => {
        await tab.evaluate(() => document.fonts.ready);
        await tab.screenshot({
          path: directory + "/boards-" + name + (touch ? "-phone" : "-desktop") + ".png",
          animations: "disabled",
        });
      };
      const titleButton = tab.locator(".s-work h1 button");
      assert(await titleButton.evaluate((el) => el.scrollHeight <= el.clientHeight + 1));
      await activate(titleButton);
      await field(ru.boards.name).fill("От наблюдения к выводу");
      await activate(action(ru.common.save));
      await save();
      await tab.reload();
      await titleButton.filter({ hasText: "От наблюдения к выводу" }).waitFor();
      await tab.waitForFunction(() => window.useNuxtApp?.().isHydrating === false);
      const label = field(ru.boards.label);
      const text = field(ru.boards.explanation);
      const complete = "Проверьте источник.\nУкажите дату.";
      await openAdd("source", tab, touch);
      await tab.locator(".s-board-node.is-source textarea:focus").waitFor();
      await label.fill("Данные");
      if (touch) {
        // Shrink the available viewport, as happens when a phone keyboard opens.
        await tab.setViewportSize({ width: 390, height: 360 });
        await settled(tab.locator(".vue-flow__transformationpane"));
        const top = await label.boundingBox();
        const tick = await action(ru.common.save).boundingBox();
        assert(top.y > 95 && tick.y + tick.height < 360);
        await tab.setViewportSize({ width: 390, height: 844 });
      }
      await label.press("Enter");
      await text.fill("Проверьте источник.");
      await text.press("Enter");
      await tab.keyboard.insertText("Укажите дату.");
      assert.equal(await text.inputValue(), complete);
      await text.dispatchEvent("keydown", { key: "Enter", ctrlKey: true, isComposing: true });
      assert.equal((await read(direct.id)).revision, 1);
      await capture("source");
      if (touch) await activate(action(ru.common.save));
      else await text.press("Control+Enter");
      await save();
      const source = tab.locator(".s-board-node.is-source");
      const first = (await read(direct.id)).document.nodes[0];
      assert.equal(first.kind, "source");
      assert.equal(first.content.explanation, complete);
      await activate(action(ru.boards.close));
      if (touch) {
        await source.tap();
        await activate(action(ru.boards.editItem.replace("{label}", "Данные")));
      } else await source.dblclick();
      await label.fill("Первоисточник");
      assert.equal(await text.inputValue(), complete);
      await capture("direct-edit");
      if (touch) await activate(action(ru.common.save));
      else await tab.mouse.click(100, 220);
      await save();
      const edited = (await read(direct.id)).document.nodes[0];
      assert.equal(edited.id, first.id);
      assert.equal(edited.content.label, "Первоисточник");
      assert.deepEqual(edited.position, first.position);
      await activate(action(ru.boards.close));
      if (!touch) {
        await source.press("F2");
        await tab.getByRole("combobox", { name: ru.boards.cardKind }).selectOption("decision");
        await tab.locator(".s-board-node.is-decision textarea").first().waitFor();
        await label.press("Escape");
        await source.waitFor();
        assert.equal((await read(direct.id)).revision, 3);
        const box = await source.boundingBox();
        await tab.mouse.move(box.x + 45, box.y + 55);
        await tab.mouse.down();
        await tab.mouse.move(box.x - 110, box.y + 95, { steps: 10 });
        await tab.mouse.up();
        await save();
        assert.notEqual((await read(direct.id)).document.nodes[0].position.x, first.position.x);
      }
      await openAdd("finding", tab, touch);
      await label.fill("Наблюдение");
      await text.fill("Данные совпадают.");
      await activate(action(ru.common.save));
      await save();
      await activate(action(ru.boards.close));
      await activate(action(ru.boards.outline));
      await activate(action(ru.boards.addEdge));
      await label.fill("Сравнить");
      await text.fill("Сверьте обе даты.");
      await activate(action(ru.common.save));
      await save();
      const graph = (await read(direct.id)).document;
      assert.deepEqual(
        graph.nodes.map((n) => n.kind),
        ["source", "finding"],
      );
      assert.equal(graph.edges.length, 1);
      assert.equal(graph.edges[0].from, first.id);
      assert.equal(graph.edges[0].to, graph.nodes[1].id);
      await activate(action(ru.board.fit));
      await capture("connected");

      // Anchor near a corner on a transformed canvas. Measure in the world
      // before the editor temporarily pans the camera to reveal the draft.
      await activate(action(ru.board.zoomOut));
      const { width, height } = tab.viewportSize();
      const x = width - 14,
        y = height - 160;
      const at = () => (touch ? tab.touchscreen.tap(x, y) : tab.mouse.click(x, y));
      const before = await read(direct.id);
      const anchor = async () => {
        await openAdd("choosePosition", tab, touch);
        await tab.getByText(ru.boards.placeCard).waitFor();
        await at();
        const popup = tab.getByRole("menu");
        await menuItem(tab, ru.boards.note).waitFor();
        await capture("anchor");
        const bounds = await popup.boundingBox();
        assert(
          bounds.x >= 0 &&
            bounds.y >= 0 &&
            bounds.x + bounds.width <= width &&
            bounds.y + bounds.height <= height &&
            bounds.y > 120,
          JSON.stringify(bounds),
        );
        assert.equal(await popup.getByRole("menuitem").count(), 7);
      };
      const target = await tab.locator(".vue-flow__transformationpane").evaluate(
        (el, point) => {
          const transform = new DOMMatrix(getComputedStyle(el).transform);
          const world = transform.inverse().transformPoint(point);
          return { x: world.x, y: world.y, zoom: transform.a };
        },
        { x, y },
      );
      assert.notEqual(target.zoom, 1);
      await anchor();
      await tab.keyboard.press("Escape");
      await tab.locator(".s-work__add:focus").waitFor();
      assert.equal((await read(direct.id)).revision, before.revision);
      await anchor();
      await activate(menuItem(tab, ru.boards.note));
      const draft = tab.locator(".s-board-node.is-editing");
      const size = await draft.evaluate((el) => ({
        width: el.parentElement.offsetWidth,
        height: el.parentElement.offsetHeight,
      }));
      await label.fill("На полях");
      await text.fill("Вернуться к этому месту.");
      await activate(action(ru.common.save));
      await save();
      const after = await read(direct.id);
      assert.deepEqual(after.document.nodes.slice(0, 2), before.document.nodes);
      assert.equal(after.document.nodes[2].position.x, Math.round(target.x - size.width / 2));
      assert.equal(after.document.nodes[2].position.y, Math.round(target.y - size.height / 2));
    } finally {
      await context.close();
    }
  }

  const question = "Как агент собирает учебный трек?";
  const graph = await post("", { name: question, requestId: randomUUID() });
  const reference = { kind: "web", url: "https://example.org/source-canary", date: "2026-02-01" };
  const guide = {
    kind: "git",
    repository: "startodel/startodel",
    commit: "4b6cf64fef98dac1ea9c4190e569a3cad7ce9c62",
    path: "packages/skills/skills/startodel-build-track/SKILL.md",
    line: 23,
  };
  const hidden =
    /SKILL\.md|4b6cf64|startodel\/startodel|example\.org|source-canary|Private note canary/;
  const content = (label, explanation, kind = "editorial") => ({
    label,
    explanation,
    ...(kind === "instruction" ? { presenterNote: "Private note canary" } : {}),
    evidence:
      kind === "editorial"
        ? { kind }
        : { kind, source: kind === "instruction" ? guide : reference },
  });
  const card = (id, kind, x, y, label, explanation, evidence) => ({
    op: "addNode",
    id,
    kind,
    x,
    y,
    content: content(label, explanation, evidence),
  });
  const edge = (id, kind, from, to, label, explanation) => ({
    op: "addEdge",
    id,
    kind,
    from,
    to,
    content: content(label, explanation),
  });
  // Persist the reference scene using only native operations. The large
  // question is a free-standing node, not an editor title or a template.
  const cards = [
    card("heading", "question", 14, 0, question, "Вопрос зрителя"),
    card(
      "goal",
      "question",
      12,
      134,
      "Цель ученика",
      "Чему научимся?\nКакой результат ученик сможет показать сам? Например, объяснить порядок вывода в Node.js.",
    ),
    card(
      "sources",
      "source",
      334,
      133,
      "Источники",
      "Документация и версии\nНа чём основано объяснение? Для Node.js сверим документацию с кодом или заметками к выпуску.\nДо составления плана агент проверяет утверждения и записывает для каждого ссылку и версию. Источники зависят от предмета.",
      "instruction",
    ),
    card(
      "repo",
      "note",
      327,
      343,
      "Репозиторий",
      "Коммит, вызов и тест\nРазбираем конкретный проект? Зафиксируем коммит и проследим один вызов от входа до теста.",
      "observation",
    ),
    card(
      "plan",
      "step",
      653,
      131,
      "План трека",
      "Темы и связи между ними\nЧто нужно знать раньше? До разбора таймера покажем, когда заканчивается синхронный код.",
    ),
    card(
      "lang",
      "note",
      651,
      343,
      "Языки",
      "Перевод по согласованию\nПока ученик решает, нужен ли перевод, агент пишет уроки на основном языке.",
    ),
    card(
      "lessons",
      "finding",
      981,
      132,
      "Уроки",
      "Пример и новый случай\nПокажем, что вывел код. А если поменять строки местами, что изменится и почему?",
    ),
    card(
      "task",
      "note",
      986,
      343,
      "Практика",
      "Отдельное задание\nА если пропустить задание? Следующий урок всё равно должен быть понятен.",
    ),
    card(
      "pre",
      "step",
      1061,
      546,
      "Сверка с планом",
      "Все цели раскрыты?\nМожно заполнить все темы и всё же упустить главное. Где ученик сам объясняет результат?",
    ),
    card(
      "cold",
      "step",
      796,
      546,
      "Холодный аудит",
      "Читаем без ответов\nСпрячем ответы и изменим условие. Можно ли объяснить результат, опираясь на пройденное?",
    ),
    card(
      "rubric",
      "step",
      537,
      546,
      "Оценка уроков",
      "Пять критериев\nЗа что поставлена оценка? Укажем конкретный фрагмент урока и покажем, что он объясняет.",
    ),
    card(
      "checks",
      "decision",
      279,
      546,
      "Проверки",
      "Структура и код\nПрограмма выдаёт верный ответ. Достаточно ли этого, чтобы понять её работу?",
    ),
    card(
      "repair",
      "note",
      519,
      754,
      "Исправления",
      "Ищем причину\nЕсли ученик споткнулся о таймер, возможно, пропуск был ещё в объяснении очередей.",
    ),
    card(
      "ready",
      "outcome",
      12,
      554,
      "Трек готов",
      "Только для автора\nКак понять, что трек готов? По каждой цели есть доказательства, проверки пройдены, пробелы устранены.",
    ),
    card(
      "example",
      "note",
      5,
      323,
      "Почему таймер с нулевой задержкой ждёт?",
      "Node.js · Event loop\nТаймер записан первым. Какая буква появится в консоли первой и почему?",
    ),
  ];
  const links = [
    edge(
      "goal-sources",
      "sequence",
      "goal",
      "sources",
      "Какие факты нужны?",
      "Цель определяет, что агент проверит в источниках до составления плана.",
    ),
    edge(
      "sources-repo",
      "conditional",
      "sources",
      "repo",
      "Если изучают проект",
      "Только для задачи, привязанной к конкретной кодовой базе, нужна зафиксированная ревизия.",
    ),
    edge(
      "repo-plan",
      "conditional",
      "repo",
      "plan",
      "Ссылки на код",
      "Проверенные пути и коммит попадут в источники трека. Дальше действует общий порядок.",
    ),
    edge(
      "sources-plan",
      "sequence",
      "sources",
      "plan",
      "Сначала факты",
      "Агент сверяет утверждения, затем сохраняет источники вместе с полным планом.",
    ),
    edge(
      "plan-lang",
      "parallel",
      "plan",
      "lang",
      "Параллельно",
      "Можно писать оригинал, пока ученик решает, нужен ли перевод. Приложение само не переводит.",
    ),
    edge(
      "plan-lessons",
      "sequence",
      "plan",
      "lessons",
      "План сохранён",
      "Сначала весь граф тем. Затем уроки по порядку, если ученик не попросил сначала показать план.",
    ),
    edge(
      "lessons-task",
      "conditional",
      "lessons",
      "task",
      "По желанию",
      "Для самостоятельной практики агент создаёт отдельное задание после нужных уроков. Оно не блокирует обучение.",
    ),
    edge(
      "lessons-pre",
      "sequence",
      "lessons",
      "pre",
      "Читаем по порядку",
      "Агент сверяет все сохранённые уроки с целями. Одного подсчёта заполненных тем недостаточно.",
    ),
    edge(
      "pre-cold",
      "sequence",
      "pre",
      "cold",
      "Взгляд ученика",
      "После авторской сверки рецензент читает материал с учётом знаний ученика и скрывает ответы.",
    ),
    edge(
      "cold-rubric",
      "sequence",
      "cold",
      "rubric",
      "Сначала объяснение",
      "До выставления оценок рецензент решает изменённый пример и объясняет причину. Затем сверяет ключи, блоки и переходы.",
    ),
    edge(
      "rubric-checks",
      "sequence",
      "rubric",
      "checks",
      "Итоговая сверка",
      "Здесь объединены итоговые проверки. Структуру можно проверять и раньше. Оценки уроков и проверка кода отвечают на разные вопросы.",
    ),
    edge(
      "checks-repair",
      "repair",
      "checks",
      "repair",
      "Есть пробел",
      "Недочёт может обнаружиться на любом этапе. На доске все возвраты для краткости собраны в одну петлю.",
    ),
    edge(
      "repair-cold",
      "repair",
      "repair",
      "cold",
      "Новый аудит",
      "После правки нужно перечитать изменённый материал и зависимые уроки. Новая проверка проводится на другом случае.",
    ),
    edge(
      "checks-ready",
      "sequence",
      "checks",
      "ready",
      "Всё проверено",
      "Готовность подтверждают по каждой цели. Все ошибки исправлены, предупреждения разобраны. Доступ меняется отдельно.",
    ),
    edge(
      "goal-example",
      "sequence",
      "goal",
      "example",
      "Пример с таймером",
      "Ученик сможет объяснить порядок вывода. Пример с Node.js выбран для этой доски.",
    ),
  ];
  const graphPath = "/boards/" + graph.id;
  const extra = new Set(["task", "lang", "example"]);
  const initial = cards.filter((n) => !extra.has(n.id));
  const firstLinks = links.filter((e) => !extra.has(e.to));
  await post("/" + graph.id + "/changes", {
    requestId: randomUUID(),
    baseRevision: 0,
    ops: [...initial, ...firstLinks],
  });
  await visit("/ru" + graphPath);
  await scene.locator(".s-board-node.as-goal").waitFor();
  assert.equal(await scene.locator(".s-board-node").count(), 12);
  await screen("twelve-ru-936");
  await post("/" + graph.id + "/changes", {
    requestId: randomUUID(),
    baseRevision: 1,
    ops: [
      ...cards.filter((n) => extra.has(n.id)),
      ...links.filter((e) => extra.has(e.to)),
      { op: "addFocusStep", id: "learner", targetId: "goal", label: "Кто будет учиться?" },
      { op: "addFocusStep", id: "result", targetId: "goal", label: "Какой результат он покажет?" },
      { op: "addFocusStep", id: "one", targetId: "goal-sources", label: "Какие факты нужны?" },
      { op: "addFocusStep", id: "two", targetId: "sources-plan", label: "Сначала факты" },
      ...cards.slice(1).map((n) => ({
        op: "addFocusStep",
        id: "focus-" + n.id,
        targetId: n.id,
        label: n.content.label,
      })),
    ],
  });
  assert.doesNotMatch(await ssr(graphPath), /source-canary|Private note canary/);
  async function checkStep(item) {
    const detail = frame.locator(".s-work__detail.is-step");
    await detail.waitFor();
    assert.equal(await detail.locator(".s-inspector__edit,.s-inspector__kind").count(), 0);
    if (item.from)
      assert.equal(
        await detail.locator(".s-inspector__subtitle").innerText(),
        [item.from, item.to].map((id) => cards.find((n) => n.id === id).content.label).join(" → "),
      );
    assert.equal(await detail.locator("h2").innerText(), item.content.label);
    assert.equal(
      await detail
        .locator(".s-inspector__lead,.s-inspector__body")
        .allTextContents()
        .then((parts) => parts.join("\n")),
      item.content.explanation,
    );
    assert.doesNotMatch(await detail.innerHTML(), hidden);
    await settled();
    assert(
      await detail.evaluate((el) => {
        const box = el.getBoundingClientRect();
        return (
          el.scrollHeight <= el.clientHeight + 1 &&
          box.left >= 0 &&
          box.right <= innerWidth &&
          box.bottom <= innerHeight
        );
      }),
      "The authored explanation fits in the visible area",
    );
    const note = await detail.boundingBox();
    for (const id of item.from ? [item.from, item.to] : [item.id]) {
      const node = scene
        .locator(".s-board-node")
        .filter({ hasText: cards.find((n) => n.id === id).content.label });
      const box = await node.boundingBox();
      assert(
        box.x >= 0 &&
          box.y >= 68 &&
          box.x + box.width <= page.viewportSize().width + 1 &&
          (box.y + box.height <= note.y ||
            (box.x + box.width <= note.x && box.y + box.height <= page.viewportSize().height - 74)),
        JSON.stringify({ id, box, note }),
      );
    }
  }
  const checkWidth = async () => {
    assert(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <= innerWidth &&
          [
            ...document.querySelectorAll(
              ".s-work__bar button,.s-work__bar a,.s-topbar a,.s-topbar button,.s-workspace-shell__bar a,.s-workspace-shell__bar button",
            ),
          ].every((el) => el.getBoundingClientRect().right <= innerWidth + 1),
      ),
    );
  };
  for (const lang of ["ru", "en"]) {
    const prefix = lang === "ru" ? "/ru" : "";
    const copy = lang === "ru" ? ru : en;
    for (const [width, height, theme] of [
      [1404, 1080, "light"],
      [1404, 1080, "dark"],
      [936, 720, "light"],
      [936, 720, "dark"],
      [390, 844, "light"],
      [360, 800, "dark"],
    ]) {
      await page.setViewportSize({ width, height });
      await page.emulateMedia({
        colorScheme: theme,
        reducedMotion: theme === "dark" ? "reduce" : "no-preference",
      });
      await visit(prefix + "/dashboard");
      await checkWidth();
      const dashboardReads = [];
      const recordDashboard = (r) => {
        if (new URL(r.url()).pathname === "/api/dashboard") dashboardReads.push(r.url());
      };
      page.on("request", recordDashboard);
      const version = lang + "-" + width + "-" + theme;
      await checkProductHeader(page, prefix);
      await productHome(page, copy).click();
      await boardsEntry(page, copy).waitFor();
      await checkProductHeader(page, prefix);
      await screen("hub-" + version);
      await boardsEntry(page, copy).click();
      const link = page.locator(".s-boards__link[href='" + prefix + graphPath + "']");
      await link.waitFor();
      await checkWidth();
      page.off("request", recordDashboard);
      assert.deepEqual(dashboardReads, []);
      assert.equal(await page.locator(".s-tabbar__item").count(), 0);
      assert.equal(await page.locator(".s-rail").count(), 0);
      await checkProductHeader(page, prefix);
      await screen("index-" + version);
      await link.click();
      await scene.locator(".s-board-node.as-goal").waitFor();
      await checkWidth();
      assert.equal(await scene.locator(".s-board-edge").count(), 15);
      assert.equal(await scene.locator(".s-board-node").count(), 15);
      assert.equal(await scene.locator(".as-heading strong").innerText(), question);
      assert.equal(await scene.locator(".s-board-node__kind").count(), 0);
      assert.equal(await scene.evaluate((el) => el.getBoundingClientRect().top), 0);
      // Glyphs can extend beyond the line box by a couple of pixels.
      assert(
        await scene
          .locator(".as-example strong")
          .evaluate(
            (el) =>
              el.scrollHeight - el.clientHeight < parseFloat(getComputedStyle(el).lineHeight) / 4,
          ),
      );
      const caption = scene.locator(".as-example .s-board-node__caption");
      assert.equal((await caption.textContent()).trim(), "Node.js · Event loop");
      assert(await caption.evaluate((el) => el.clientHeight >= 16));
      assert.equal(await frame.locator(".s-lang__trigger,.s-work__rename").count(), 0);
      assert.equal(await button(copy.boards.addCard).count(), 1);
      assert.equal(
        await frame.locator(".s-work__tools .s-work__pill button").count(),
        await page.evaluate(() => (document.fullscreenEnabled ? 3 : 2)),
      );
      const toolbar = frame.locator(".s-work__tools .s-work__pill button");
      assert.equal(await toolbar.nth(0).getAttribute("aria-label"), copy.boards.addCard);
      assert.equal(await toolbar.nth(1).getAttribute("aria-label"), copy.boards.outline);
      if (await page.evaluate(() => document.fullscreenEnabled))
        assert.equal(await toolbar.nth(2).getAttribute("aria-label"), copy.boards.full);
      assert.equal(await button(copy.boards.nextStep).count(), 0);
      assert.equal(
        await button(copy.boards.startExplanation).getAttribute("aria-description"),
        copy.boards.stepCount.replace("{count}", "18"),
      );
      await checkBoardHeader(page, prefix);
      assert.equal(await frame.locator("h1 button").getAttribute("title"), question);
      assert.equal(await frame.locator(".s-lang__option").count(), 0);
      assert.equal(await account.innerText(), "МО");
      assert.equal(await account.evaluate((el) => getComputedStyle(el).borderTopWidth), "0px");
      await screen("editor-" + version);
      await checkSymbols();
      if (lang === "ru" && width >= 936) {
        const manual = frame.locator(".s-work__detail.is-manual");
        const initial = await settled();
        await scene.locator(".as-folder").click();
        await manual.locator(".s-inspector__note").waitFor();
        await settled();
        assert.equal(await manual.locator("h2").innerText(), "Источники");
        assert.equal(await scene.locator(".s-board-edge.is-active").count(), 3);
        assert.match(await manual.innerText(), /На чём основано объяснение/);
        assert.match(await manual.innerText(), /До составления плана/);
        assert.doesNotMatch(await manual.innerHTML(), hidden);
        const box = await scene.locator(".as-folder").boundingBox();
        assert(box.x + box.width <= (await manual.boundingBox()).x);
        await screen("clicked-card-" + version);
        const inspected = await settled();
        await button(copy.boards.outline).press("Enter");
        await checkBoardContents(page);
        await page.keyboard.press("ArrowRight");
        await page.keyboard.press("Escape");
        await frame.locator(".s-work__outline:focus").waitFor();
        assert.equal(await manual.locator("h2").innerText(), "Источники");
        assert.equal(await settled(), inspected);
        await manual.getByText(/Связи на доске/).press("Enter");
        await manual
          .locator(".s-inspector__links button")
          .filter({ hasText: "Цель ученика" })
          .press("Enter");
        await manual.getByRole("heading", { name: "Цель ученика → Источники" }).waitFor();
        await manual
          .locator(".s-inspector__links button")
          .filter({ hasText: "Цель ученика" })
          .press("Enter");
        await manual.getByRole("heading", { name: "Цель ученика" }).waitFor();
        await page.keyboard.press("Escape");
        assert.equal(await settled(), initial);
        const path = scene
          .getByRole("button", { name: /^Какие факты нужны/ })
          .locator(".s-board-edge__line");
        const point = await path.evaluate((line) => {
          const middle = line
            .getPointAtLength(line.getTotalLength() / 2)
            .matrixTransform(line.getScreenCTM());
          return { x: middle.x, y: middle.y };
        });
        await page.mouse.click(point.x, point.y);
        await scene.locator(".s-board-edge.is-selected").waitFor();
        await manual.getByRole("heading", { name: "Цель ученика → Источники" }).waitFor();

        assert.match(await manual.innerText(), /Цель определяет/);
        assert.equal(await manual.locator(".s-inspector__links button").count(), 2);
        await screen("clicked-edge-" + version);
        await button(copy.boards.close).click();
        await scene.locator(".as-pages").click();
        await frame.locator(".is-manual.is-west").waitFor();
        await page.keyboard.press("Escape");
        assert.equal(await settled(), initial);
      }
      assert.equal(
        await frame.getByRole("button", { name: /^(Эфир|Present|Exit presentation)$/ }).count(),
        0,
      );
      if (lang === "ru" && (width === 1404 || width === 936 || width === 360)) {
        const original = await camera();
        await pane.evaluate((el) => {
          window.cameraFrames = [];
          const observe = new MutationObserver(() => window.cameraFrames.push(el.style.transform));
          observe.observe(el, { attributes: true, attributeFilter: ["style"] });
        });
        // No prior focus, click, Enter or inspection is required to read a step.
        await page.keyboard.press("ArrowRight");
        await checkStep(cards[1]);
        const counter = frame.locator(".s-work__steps");
        const note = frame.locator(".s-work__detail.is-step");
        assert.match(await counter.innerText(), /1 \/ 18/);
        assert.equal(await note.getAttribute("aria-description"), "Кто будет учиться?");
        const samples = await page.evaluate(() => new Set(window.cameraFrames).size);
        if (theme === "dark") assert(samples <= 1, "Reduced motion changes the camera immediately");
        else assert(samples > 1, "The camera has intermediate positions");
        const first = await camera();
        assert.notEqual(first, original);
        await add.click();
        await menu.waitFor();
        await page.keyboard.press("ArrowRight");
        await page.keyboard.press("Escape");
        await frame.locator(".s-work__add:focus").waitFor();
        assert.equal(await camera(), first);
        assert.match(await counter.innerText(), /1 \/ 18/);
        await openAdd("question");
        await scene.locator(".s-card-editor textarea:focus").waitFor();
        await page.keyboard.press("Escape");
        await scene.locator(".s-card-editor").waitFor({ state: "detached" });
        assert.equal(await settled(), first);
        assert.match(await counter.innerText(), /1 \/ 18/);
        await page.keyboard.press("ArrowRight");
        await checkStep(cards[1]);
        assert.match(await counter.innerText(), /2 \/ 18/);
        assert.equal(await note.getAttribute("aria-description"), "Какой результат он покажет?");
        assert.equal(await camera(), first);
        await screen("step-" + version);
        await page.keyboard.press("ArrowRight");
        await checkStep(links[0]);
        assert.match(await counter.innerText(), /3 \/ 18/);
        await screen("connection-" + version);
        await page.keyboard.press("ArrowLeft");
        await checkStep(cards[1]);
        assert.match(await counter.innerText(), /2 \/ 18/);
        assert.equal(await note.getAttribute("aria-description"), "Какой результат он покажет?");
        assert.equal(await camera(), first);
        await page.keyboard.press("ArrowRight");
        await page.keyboard.press("ArrowRight");
        await checkStep(links[3]);
        if (theme === "dark") {
          for (const card of cards.slice(1)) {
            await page.keyboard.press("ArrowRight");
            await checkStep(card);
          }
          assert.match(await counter.innerText(), /18 \/ 18/);
        }
        assert.equal(await frame.locator(".s-account,.s-work__add,.s-zoom-controls").count(), 3);
        await page.keyboard.press("Escape");
        assert.equal(await settled(), original);
        assert.equal(await scene.locator(".is-selected").count(), 0);
      }
      if (width === 360 || (width === 1404 && theme === "light")) {
        const before = await settled();
        await button(copy.boards.outline).click();
        await checkBoardContents(page);
        await button(copy.boards.history).click();
        const history = page.locator(".s-work__history");
        const undo = button(copy.boards.undoRevision.replace("{revision}", "2"));
        await undo.waitFor();
        assert.equal(await history.getByRole("button").count(), 1);
        assert.equal(await history.getByText(copy.boards.dependent).count(), 1);
        assert(await history.evaluate((el) => el.scrollWidth <= el.clientWidth));
        const bounds = await undo.boundingBox();
        assert(bounds.x >= 0 && bounds.x + bounds.width <= width);
        assert(bounds.y >= 0 && bounds.y + bounds.height <= height);
        await screen("history-" + version);
        await page.keyboard.press("Escape");
        await history.waitFor({ state: "hidden" });
        assert.equal(await settled(), before);
      }
      if (lang === "ru" && (width === 360 || (width === 1404 && theme === "light"))) {
        const beforeMenu = await camera();
        await button(copy.nav.account).press("Enter");
        assert.equal(await language.textContent(), lang);
        await language.press("ArrowDown");
        await menu.waitFor();
        assert.equal(await menu.getByRole("menuitem").count(), 2);
        const bounds = await menu.boundingBox();
        assert(bounds.x >= 0 && bounds.x + bounds.width <= width);
        await page.keyboard.press("ArrowDown");
        await page.keyboard.press("ArrowRight");
        await screen("language-" + version);
        await page.keyboard.press("Escape");
        await menu.waitFor({ state: "hidden" });
        // Reka restores focus after the menu has been unmounted.
        await page.locator(".s-account__language .s-lang__trigger:focus").waitFor();
        assert.equal(await frame.locator(".s-work__detail").count(), 0);
        assert.equal(await camera(), beforeMenu);
        const identity = page.locator(".s-account__identity");
        await identity.waitFor();
        assert.match(await identity.innerText(), /Мария Орлова/);
        assert.match(await identity.innerText(), /@board-owner/);
        await screen("profile-" + version);
        await page.keyboard.press("Escape");
        await identity.waitFor({ state: "hidden" });
      }
      if (width === 360) {
        // A text glyph can extend a few pixels beyond its CSS line box.
        // Clamping a line would cost a whole line height.
        assert(
          await scene
            .locator(".as-heading strong")
            .evaluate(
              (el) =>
                el.getBoundingClientRect().right <= innerWidth &&
                el.scrollHeight - el.clientHeight < parseFloat(getComputedStyle(el).lineHeight) / 4,
            ),
        );
        await rename.click();
        await box(copy.boards.name).fill("Т".repeat(100));
        await checkWidth();
        await box(copy.boards.name).press("Escape");
        const initialCamera = await camera();
        await button(copy.boards.startExplanation).click();
        await button(copy.boards.previousStep).click();
        await scene.locator(".as-example.is-selected").waitFor();
        await button(copy.boards.overview).click();
        assert.equal(await settled(), initialCamera);
        if (lang === "en") {
          await button(copy.nav.account).click();
          await page.locator(".s-account__theme").getByText(copy.nav.themeLight).click();
          await page.locator("html[data-theme=light]").waitFor();
          await page.locator(".s-account__theme").getByText(copy.nav.themeDark).click();
          await page.keyboard.press("Escape");
          await page.locator("html[data-theme=dark]").waitFor();
        }
      }
      if (lang === "ru" && width === 1404 && theme === "light") {
        await button(copy.boards.repair).click();
        assert.equal(await scene.locator(".s-board-edge.is-active").count(), 2);
        await button(copy.boards.repair).click();
        assert.equal(await scene.locator(".s-board-edge.is-active").count(), 0);
        const fullMap = await camera();
        await scene.locator(".as-goal").click();
        await button(copy.boards.startExplanation).waitFor();
        assert.equal(await frame.locator(".s-work__detail.is-step").count(), 0);
        assert.equal(await camera(), fullMap);
        await button(copy.boards.close).click();
        await button(copy.boards.startExplanation).press("Enter");
        await checkStep(cards[1]);
        await button(copy.boards.nextStep).click();
        await checkStep(cards[1]);
        await button(copy.boards.nextStep).click();
        await checkStep(links[0]);
        await button(copy.boards.previousStep).press("Enter");
        await checkStep(cards[1]);
        await button(copy.boards.overview).press("Enter");
        assert.equal(await settled(), fullMap);
        await button(copy.boards.outline).click();
        await page
          .locator(".s-work__picker button")
          .getByText("Сначала факты", { exact: true })
          .click();
        await scene.locator(".s-board-edge.is-selected").waitFor();
        await button(copy.boards.close).click();
        assert.equal(await settled(), fullMap);
        await scene.locator(".s-board-node.is-source").click();
        await button(copy.boards.privateNote).click();
        await page.getByText("Private note canary").waitFor();
        assert.doesNotMatch(await scene.innerText(), /source-canary|Private note canary/);
        await button(copy.boards.close).click();
        assert.equal(await frame.locator(".s-work__detail").count(), 0);
        assert.equal((await read(graph.id)).revision, 2);
        if (await button(copy.boards.full).isVisible()) {
          const glyph = (label) => button(label).locator("svg path").getAttribute("d");
          const fit = await glyph(copy.board.fit);
          const expand = await glyph(copy.boards.full);
          assert.notEqual(expand, fit);
          await button(copy.boards.full).press("Enter");
          await button(copy.boards.window).waitFor();
          assert(await page.evaluate(() => !!document.fullscreenElement));
          assert(![fit, expand].includes(await glyph(copy.boards.window)));
          await button(copy.boards.outline).press("Space");
          await checkBoardContents(page);
          await page.keyboard.press("Escape");
          await frame.locator(".s-work__outline:focus").waitFor();
          assert(await page.evaluate(() => !!document.fullscreenElement));
          await button(copy.board.zoomIn).click();
          const zoomed = await camera();
          await button(copy.board.fit).press("Space");
          assert.notEqual(await settled(), zoomed);
          assert(await page.evaluate(() => !!document.fullscreenElement));
          await button(copy.nav.account).click();
          await page.locator(".s-account__theme").waitFor();
          await page.keyboard.press("Escape");
          await button(copy.boards.window).click();
          await button(copy.boards.full).waitFor();
          assert(await page.evaluate(() => !document.fullscreenElement));
          assert.equal((await read(graph.id)).revision, 2);
        }
      }
    }
  }
  await checkBoardPublication({ page, origin, publicOrigin, graphPath, localRequests, directory });
  // A manual inspection during a step keeps the route position and the
  // original camera. Exercise the actual coordinates, not rounded zoom text.
  async function emptySpot(tab, from = 140, touch = false) {
    // At a different zoom a fixed point can hit a card or an edge.
    // Chromium can retarget a tap to a nearby button. Leave an entire
    // fingertip clear of the cards and the edge hit areas.
    const gap = await tab.locator(".vue-flow__pane").evaluate(
      (el, { from, touch }) => {
        const offsets = touch ? [-14, 0, 14] : [0];
        for (let y = from; y < innerHeight - 150; y += 8) {
          for (let x = 20; x < innerWidth - 80; x += 16) {
            if (
              offsets.every((dx) =>
                offsets.every((dy) => document.elementFromPoint(x + dx, y + dy) === el),
              )
            )
              return { x, y };
          }
        }
      },
      { from, touch },
    );
    assert(gap);
    return gap;
  }
  async function clickGap(tab, touch) {
    const { x, y } = await emptySpot(tab, 140, touch);
    if (touch) await tab.touchscreen.tap(x, y);
    else await tab.mouse.click(x, y);
  }
  async function detour(tab, touch = false) {
    const map = tab.locator(".s-board-scene");
    const viewport = () => settled(map.locator(".vue-flow__transformationpane"));
    const action = (name) => tab.getByRole("button", { name, exact: true });
    const activate = (el) => (touch ? el.tap() : el.click());
    const step = tab.locator(".s-work__detail.is-step");
    const manual = tab.locator(".s-work__detail.is-manual");
    const counter = tab.locator(".s-work__steps");
    await tab.goto(origin + "/ru/dashboard");
    await tab.waitForFunction(() => window.useNuxtApp?.().isHydrating === false);
    await openBoards(tab, ru, touch);
    await activate(tab.locator(".s-boards__link[href='/ru" + graphPath + "']"));
    const source = map.locator(".as-folder");
    await source.waitFor();
    const initial = await viewport();
    const right = async () => {
      if (!touch) return tab.keyboard.press("ArrowRight");
      await activate(
        action(
          (await action(ru.boards.startExplanation).isVisible())
            ? ru.boards.startExplanation
            : ru.boards.nextStep,
        ),
      );
    };
    async function inspectSource() {
      await activate(source);
      await manual.getByRole("heading", { name: "Источники" }).waitFor();
      assert.doesNotMatch(await manual.innerHTML(), hidden);
      assert.equal(await manual.locator(".s-inspector__note").count(), 0);
      await viewport();
      const box = await source.boundingBox();
      const panel = await manual.boundingBox();
      assert(
        box.y + box.height <= panel.y ||
          box.x + box.width <= panel.x ||
          box.x >= panel.x + panel.width,
      );
    }
    await right();
    await step.waitFor();
    assert.notEqual(await viewport(), initial);
    await inspectSource();
    assert.match(await counter.innerText(), /1 \/ 18/);
    await tab.keyboard.press("Escape");
    await manual.waitFor({ state: "hidden" });
    assert.equal(await viewport(), initial);
    await activate(action(ru.board.zoomIn));
    if (!touch) {
      const zoomed = await viewport();
      const gap = await emptySpot(tab);
      await tab.mouse.move(gap.x, gap.y);
      await tab.mouse.down();
      await tab.mouse.move(gap.x + 33, gap.y + 36, { steps: 8 });
      await tab.mouse.up();
      assert.notEqual(await viewport(), zoomed);
      assert.equal((await read(graph.id)).revision, 2);
    }
    const custom = await viewport();
    assert.notEqual(custom, initial);
    await right();
    await step.waitFor();
    await viewport();
    await inspectSource();
    await right();
    await step.waitFor();
    assert.match(await counter.innerText(), /2 \/ 18/);
    assert.equal(await step.getAttribute("aria-description"), "Какой результат он покажет?");
    await viewport();
    await inspectSource();
    if (touch) await activate(action(ru.boards.overview));
    else await tab.keyboard.press("Escape");
    await manual.waitFor({ state: "hidden" });
    assert.equal(await viewport(), custom);
    await right();
    await step.waitFor();
    const focused = await viewport();
    await activate(action(ru.boards.addCard));
    await dismissAdd(tab, 20, 230, touch);
    assert(await step.isVisible());
    assert.equal(await viewport(), focused);
    if (touch) {
      const session = await tab.context().newCDPSession(tab);
      const fingers = (span) => [
        { x: 180 - span, y: 145, id: 1 },
        { x: 180 + span, y: 145, id: 2 },
      ];
      await session.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: fingers(35),
      });
      await session.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: fingers(55),
      });
      await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await session.detach();
    } else {
      const gap = await emptySpot(tab);
      await tab.mouse.move(gap.x, gap.y);
      await tab.mouse.down();
      await tab.mouse.move(gap.x + 42, gap.y + 14, { steps: 8 });
      await tab.mouse.up();
    }
    assert.notEqual(await viewport(), focused);
    assert(await step.isVisible());
    await clickGap(tab, touch);
    await step.waitFor({ state: "hidden" });
    assert.equal(await viewport(), custom);
    await right();
    await step.waitFor();
    await viewport();
    await inspectSource();
    await clickGap(tab, touch);
    await manual.waitFor({ state: "hidden" });
    assert.equal(await viewport(), custom);
    const switchTo = async (target) => {
      await activate(tab.locator(".s-work__brand"));
      await tab.waitForURL(origin + "/ru/boards");
      await activate(tab.locator(".s-boards__link[href='/ru/boards/" + target + "']"));
      await tab.waitForURL(origin + "/ru/boards/" + target);
    };
    await switchTo(other.id);
    await action(ru.boards.addCard).waitFor();
    await switchTo(graph.id);
    await source.waitFor();
    assert.equal(await viewport(), custom);
    await tab.reload();
    await source.waitFor();
    assert.equal(await viewport(), custom);
    assert.equal(await tab.locator(".s-work__detail").count(), 0);
  }
  for (const [width, height] of [
    [936, 720],
    [1404, 1080],
  ]) {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme: "light", reducedMotion: "no-preference" });
    await detour(page);
  }
  const phone = await page
    .context()
    .browser()
    .newContext({
      hasTouch: true,
      viewport: { width: 390, height: 844 },
      storageState: await page.context().storageState(),
    });
  try {
    const tab = await phone.newPage();
    tab.setDefaultTimeout(7500);
    await localRequests(tab);
    await detour(tab, true);
  } finally {
    await phone.close();
  }
  // A real drag near the edge also pans the map. The new camera must
  // survive step entry and exit even though the user did not drag the pane.
  const beforeAutoPan = await settled();
  const moving = await scene.locator(".as-folder").boundingBox();
  await page.mouse.move(Math.min(moving.x + 20, page.viewportSize().width - 20), moving.y + 40);
  await page.mouse.down();
  await page.mouse.move(page.viewportSize().width - 5, moving.y + 64, { steps: 5 });
  await page.waitForFunction(
    (initial) =>
      document.querySelector(".vue-flow__transformationpane")?.style.transform !== initial,
    beforeAutoPan,
  );
  await page.mouse.up();
  await status();
  assert.equal((await read(graph.id)).revision, 3);
  const dragged = await settled();
  await page.keyboard.press("ArrowRight");
  await frame.locator(".s-work__detail.is-step").waitFor();
  await settled();
  await page.keyboard.press("Escape");
  assert.equal(await settled(), dragged);
  // At fit zoom the first line fits inside its card, but renders at 5–7px.
  // Both sentences must still appear in the inspector at normal text size.
  await page.context().clearCookies({ name: "startodel-theme" });
  const recipe = await post("", { name: "Снять с плиты", requestId: randomUUID() });
  const firstLine = "Сначала погаси огонь.";
  const secondLine = "Затем сними кастрюлю с плиты.";
  const noteText = firstLine + "\n" + secondLine;
  const recipeCard = card("stove", "note", 0, 0, "Как снять кастрюлю?", noteText, "instruction");
  await post("/" + recipe.id + "/changes", {
    requestId: randomUUID(),
    baseRevision: 0,
    ops: [
      recipeCard,
      card("off", "outcome", 920, 0, "Готово", "Теперь можно подавать на стол."),
      edge("then", "sequence", "stove", "off", "Порядок действий", "Проверь, что плита выключена."),
    ],
  });
  const responsive = async (tab, width, height, theme, touch = false, steps = true) => {
    await tab.setViewportSize({ width, height });
    await tab.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    await tab.goto(origin + "/ru/boards/" + recipe.id);
    await tab.waitForFunction(() => window.useNuxtApp?.().isHydrating === false);
    const map = tab.locator(".s-board-scene");
    const note = map.locator(".as-note");
    const panel = tab.locator(".s-work__detail");
    const controls = tab.locator(".s-work__steps");
    const action = (name) => tab.getByRole("button", { name, exact: true });
    const activate = (el) => (touch ? el.tap() : el.click());
    const wait = () => settled(map.locator(".vue-flow__transformationpane"));
    const capture = async (name) => {
      await tab.evaluate(() => document.fonts.ready);
      await tab.mouse.move(0, 0);
      await tab.screenshot({
        path: directory + "/boards-" + name + "-ru-" + width + "x" + height + "-" + theme + ".png",
        animations: "disabled",
      });
    };
    async function checkInspector(focused) {
      await panel.getByRole("heading", { name: "Как снять кастрюлю?" }).waitFor();
      assert.equal(await panel.evaluate((el) => el.classList.contains("is-step")), focused);
      assert.doesNotMatch(await panel.innerHTML(), hidden);
      await wait();
      const stats = await panel.evaluate((el) => {
        const box = el.getBoundingClientRect();
        const controls = [
          ...document.querySelectorAll(
            ".s-work__steps,.s-zoom-controls,.s-work__outline,.s-work__bar",
          ),
        ];
        const overlapping = controls
          .filter((control) => {
            const r = control.getBoundingClientRect();
            return (
              r.right > box.left && r.left < box.right && r.bottom > box.top && r.top < box.bottom
            );
          })
          .map((el) => el.className);
        const text = [...el.querySelectorAll(".s-inspector__lead,.s-inspector__body")];
        const [zoom, pill] = [".s-zoom-controls", ".s-work__steps"].map((selector) =>
          document.querySelector(selector)?.getBoundingClientRect(),
        );
        if (pill && zoom.right > pill.left && zoom.top < pill.bottom)
          overlapping.push("zoom vs steps");
        return {
          overlapping,
          inside:
            box.top >= 0 && box.bottom <= innerHeight && box.left >= 0 && box.right <= innerWidth,
          lines: text.map((p) => p.textContent),
          readable: text.every(
            (p) =>
              parseFloat(getComputedStyle(p).fontSize) >= 16 &&
              p.getBoundingClientRect().top >= box.top - 1 &&
              p.getBoundingClientRect().bottom <= box.bottom + 1,
          ),
        };
      });
      assert.deepEqual(stats.overlapping, [], "Inspector clear of persistent controls");
      assert(stats.inside);
      assert.deepEqual(stats.lines, [firstLine, secondLine]);
      assert(
        stats.readable,
        "Both authored sentences are visible immediately at " + width + "x" + height,
      );
      assert.doesNotMatch(await panel.innerText(), /Private note canary/);
    }
    await note.waitFor();
    await wait();
    if (touch) await note.tap();
    else await note.press("Enter");
    await controls.waitFor({ state: steps ? "visible" : "detached" });
    await tab.locator(".s-work__detail.is-manual").waitFor();
    await checkInspector(false);
    if (!steps) {
      await tab.keyboard.press("Escape");
      await panel.waitFor({ state: "hidden" });
      return;
    }
    await capture("thought-card");
    const zoom = await wait();
    await activate(action(ru.board.zoomOut));
    assert.notEqual(await wait(), zoom);
    await checkInspector(false);
    const connections = panel.locator("summary").filter({ hasText: ru.boards.connections });
    if (touch) await connections.tap();
    else await connections.press("Enter");
    const relation = panel.locator(".s-inspector__links button");
    await relation.waitFor();
    // Scroll to the very end with the last disclosure, without revealing the note.
    const last = panel.locator(".s-inspector__note");
    await last.focus();
    const disclosure = await last.boundingBox();
    assert(
      await panel.evaluate(
        (el) =>
          el.scrollWidth <= el.clientWidth + 1 &&
          (el.scrollHeight <= el.clientHeight + 1 || el.scrollTop > 0),
      ),
    );
    const bottom = await panel.boundingBox();
    const pill = await controls.boundingBox();
    assert(
      disclosure.y >= bottom.y && disclosure.y + disclosure.height <= bottom.y + bottom.height + 1,
    );
    assert(
      bottom.y + bottom.height <= pill.y ||
        bottom.x >= pill.x + pill.width ||
        bottom.x + bottom.width <= pill.x,
    );
    assert.doesNotMatch(await panel.innerText(), /Private note canary/);
    if (width < 500) await capture("thought-disclosures");
    await tab.keyboard.press("Escape");
    await panel.waitFor({ state: "hidden" });
    await tab.keyboard.press("ArrowRight");
    await checkInspector(true);
    await capture("thought-step");
    const focused = await wait();
    await activate(action(ru.board.zoomOut));
    assert.notEqual(await wait(), focused);
    await checkInspector(true);
    await tab.keyboard.press("ArrowRight");
    await panel.getByRole("heading", { name: "Готово" }).waitFor();
    await tab.keyboard.press("ArrowLeft");
    await checkInspector(true);
    await activate(action(ru.boards.overview));
    await panel.waitFor({ state: "hidden" });
  };
  await responsive(page, 360, 568, "light", false, false);
  await post("/" + recipe.id + "/changes", {
    requestId: randomUUID(),
    baseRevision: 1,
    ops: [
      { op: "addFocusStep", id: "first", targetId: "stove", label: "Безопасность" },
      { op: "addFocusStep", id: "serve", targetId: "off", label: "На стол" },
    ],
  });
  for (const [width, height] of [
    [936, 720],
    [1404, 1080],
  ])
    await responsive(page, width, height, "light");
  const touchContext = await page
    .context()
    .browser()
    .newContext({ hasTouch: true, storageState: await page.context().storageState() });
  try {
    const tab = await touchContext.newPage();
    tab.setDefaultTimeout(7500);
    await localRequests(tab);
    for (const [width, height, theme] of [
      [390, 844, "light"],
      [360, 800, "dark"],
      [360, 568, "light"],
      [667, 375, "dark"],
      [640, 360, "light"],
      [568, 320, "dark"],
    ])
      await responsive(tab, width, height, theme, true);
  } finally {
    await touchContext.close();
  }

  // A single revision in the automatic four-column layout with continuous prose.
  const lesson = await post("", { name: "Учебный маршрут", requestId: randomUUID() });
  const prose =
    "Проверяем, сможет ли человек применить изученное в незнакомой ситуации. Меняем условия задачи и просим объяснить решение своими словами.";
  const routeCards = [
    card("goal", "question", 0, 0, "Чему человек хочет научиться?", prose),
    card("plan", "step", 328, 0, "Маршрут к результату", prose),
    card("first", "decision", 656, 0, "Что нужно объяснить сначала?", prose),
    card("practice", "step", 984, 0, "Уроки и практика", prose),
    card("check", "decision", 984, 220, "Понимание или просто правильный ответ?", prose),
    card("result", "outcome", 656, 220, "Готовый учебный маршрут", prose),
  ];
  const checkCards = async (cards, crowdedIds = []) => {
    await scene.locator(".as-outcome").first().waitFor();
    await page.evaluate(() => document.fonts.ready);
    await settled();
    const nodes = scene.locator(".s-board-node");
    assert.deepEqual(
      await nodes.locator("strong").allTextContents(),
      cards.map((n) => n.content.label),
    );
    const broken = await nodes.evaluateAll((items) =>
      items
        .filter((item) => {
          const box = item.getBoundingClientRect();
          const title = item.querySelector("strong");
          const label = title.getBoundingClientRect();
          const preview = item.querySelector(".s-board-node__sub").getBoundingClientRect();
          const capsule = item.matches(".as-goal,.as-outcome");
          const radius = capsule ? box.height / 2 : 0;
          // Use the narrowest horizontal chord crossing the preview, not the
          // bounding rectangle of the capsule.
          const dy = preview.bottom - box.top - radius;
          const inset = capsule
            ? radius - Math.sqrt(Math.max(0, radius ** 2 - dy ** 2))
            : item.matches(".as-decision")
              ? box.width * 0.1
              : 0;
          return (
            title.scrollHeight - title.clientHeight > 4 ||
            title.scrollWidth > title.clientWidth + 1 ||
            label.bottom > preview.top ||
            preview.height === 0 ||
            preview.bottom > box.bottom ||
            preview.left < box.left + inset ||
            preview.right > box.right - inset
          );
        })
        .map((item) => item.title),
    );
    assert.deepEqual(broken, []);
    const marked = await nodes
      .locator(".s-board-node__symbol")
      .evaluateAll((symbols) => symbols.map((el) => el.parentElement.dataset.cardId));
    assert.deepEqual(
      marked,
      cards.map((card) => card.id).filter((id) => !crowdedIds.includes(id)),
    );
    await checkSymbols();
  };
  const path = "/" + lesson.id + "/changes";
  await post(path, {
    requestId: randomUUID(),
    baseRevision: 0,
    ops: [
      ...routeCards,
      ...routeCards
        .slice(1)
        .map((n, i) =>
          edge(
            "link" + i,
            i === 4 ? "conditional" : "sequence",
            routeCards[i].id,
            n.id,
            "Дальше",
            prose,
          ),
        ),
      { op: "addFocusStep", id: "why", targetId: "check", label: "Проверка" },
      { op: "addFocusStep", id: "done", targetId: "result", label: "Итог" },
    ],
  });
  const routePath = "/ru/boards/" + lesson.id;
  for (const [width, height, theme] of [
    [936, 720, "dark"],
    [1404, 1080, "light"],
    [390, 844, "dark"],
  ]) {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    await visit(routePath);
    await checkCards(routeCards);
    await screen("route-" + width);
    const before = await camera();
    await page.keyboard.press("ArrowRight");
    const detail = frame.locator(".s-work__detail.is-step");
    await detail.waitFor();
    await settled();
    const active = scene.locator(".as-decision.is-selected");
    assert.equal(await active.evaluate((el) => getComputedStyle(el).outlineStyle), "none");
    assert(
      await active
        .locator(".s-board-node__face")
        .evaluate((el) => parseFloat(getComputedStyle(el).strokeWidth) >= 3),
    );
    const selected = await active.boundingBox();
    const panel = await detail.boundingBox();
    if (width > 784) {
      assert(panel.width >= width * 0.4 - 1);
      assert(Math.abs(selected.y + selected.height / 2 - height / 2) < 4);
      assert(selected.x + selected.width < panel.x);
      // The centre three quarters are used in a vertical crop.
      assert(selected.x >= width / 8 - 1 && panel.x + panel.width <= (width * 7) / 8 + 1);
    } else assert(selected.y + selected.height < panel.y);
    await screen("route-step-" + width);
    await page.keyboard.press("Escape");
    assert.equal(await settled(), before);
  }
  // A realistic title fits on desktop. The rest of its row is still canvas.
  const rustName = "Rust и владение данными: перемещение, ссылки и время жизни значений";
  const rust = await post("", { name: rustName, requestId: randomUUID() });
  await post("/" + rust.id + "/changes", {
    requestId: randomUUID(),
    baseRevision: 0,
    ops: [card("ownership", "question", 0, 0, "Кто владеет значением?", "Владение в Rust")],
  });
  await page.setViewportSize({ width: 1280, height: 720 });
  await visit("/ru/boards/" + rust.id);
  await scene.locator(".s-board-node").waitFor();
  await settled();
  for (const [width, height] of [
    [1280, 720],
    [1440, 900],
  ]) {
    await page.setViewportSize({ width, height });
    await checkBoardHeader(page, "/ru");
    assert(await rename.evaluate((el) => el.clientWidth > 480 && el.scrollWidth <= el.clientWidth));
    await screen("rust-" + width);
  }
  const nameBox = await rename.boundingBox();
  const toolsBox = await frame.locator(".s-work__tools").boundingBox();
  const gapX = (nameBox.x + nameBox.width + toolsBox.x) / 2;
  const gapY = nameBox.y + nameBox.height / 2;
  assert(
    await scene
      .locator(".vue-flow__pane")
      .evaluate((el, [x, y]) => document.elementFromPoint(x, y) === el, [gapX, gapY]),
  );
  await page.mouse.click(gapX, gapY);
  assert.equal(await input.count(), 0);
  const beforePan = await settled();
  await page.mouse.down();
  await page.mouse.move(gapX, gapY + 64, { steps: 6 });
  await page.mouse.up();
  assert.notEqual(await settled(), beforePan);
  await rename.press("Enter");
  assert.equal(await input.inputValue(), rustName);
  await input.press("Escape");
  await frame.locator("h1 button:focus").waitFor();

  // A full-length title over a live graph, with one continuous paragraph
  // in the inspector. Pan beneath the real header, leaving saved nodes intact.
  const longName =
    "Как агент составляет план уроков по Node.js с учётом опыта ученика, цели курса и доступного времени?";
  assert.equal(longName.length, 100);
  const dense = await post("", { name: longName, requestId: randomUUID() });
  await post("/" + dense.id + "/changes", {
    requestId: randomUUID(),
    baseRevision: 0,
    ops: [
      // Centre the wider two-line preview between its neighbours.
      ...cards.map((n) =>
        n.id === "checks" ? card(n.id, n.kind, 249, 534, n.content.label, prose) : n,
      ),
      ...links,
      { op: "addFocusStep", id: "audit", targetId: "checks", label: "Какие проверки нужны?" },
      { op: "addFocusStep", id: "end", targetId: "ready", label: "Результат" },
    ],
  });
  await page.setViewportSize({ width: 320, height: 700 });
  await visit("/ru/boards/" + dense.id);
  await rename.waitFor();
  await checkBoardHeader(page, "/ru");
  assert.equal(await rename.getAttribute("title"), longName);
  await screen("long-320");
  for (const [width, height] of [
    [1280, 720],
    [1440, 900],
    [1920, 1080],
    [390, 844],
  ]) {
    for (const theme of ["light", "dark"]) {
      const version = width + "x" + height + "-" + theme;
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
      await visit("/ru/boards/" + dense.id);
      const goal = scene.locator(".as-goal");
      await goal.waitFor();
      await settled();
      await checkWidth();
      assert.equal(await rename.getAttribute("title"), longName);
      assert.equal(
        await rename.getAttribute("aria-label"),
        ru.boards.editItem.replace("{label}", longName),
      );
      await checkBoardHeader(page, "/ru");
      assert(
        await frame.locator(".s-work__bar,.s-work__title").evaluateAll(
          (els) =>
            els.length === 2 &&
            els.every((el) => {
              const style = getComputedStyle(el);
              return style.backgroundColor === "rgba(0, 0, 0, 0)" && style.boxShadow === "none";
            }),
        ),
      );
      await rename.click();
      assert.equal(await input.inputValue(), longName);
      await input.press("Escape");
      await frame.locator("h1 button:focus").waitFor();
      await button(ru.board.fit).click();
      await settled();
      const checks = await scene.locator('.s-board-node[title="Проверки"]').boundingBox();
      const rubric = await scene.locator('.s-board-node[title="Оценка уроков"]').boundingBox();
      assert(checks.x + checks.width < rubric.x);
      await screen("long-" + version);
      const spot = await emptySpot(page, Math.round(height * 0.55));
      const box = await goal.boundingBox();
      await page.mouse.move(spot.x, spot.y);
      await page.mouse.down();
      await page.mouse.move(spot.x, spot.y + 45 - box.y - box.height / 2, { steps: 10 });
      await page.mouse.up();
      const prior = await settled();
      const behind = await goal.boundingBox();
      assert(behind.y < 60 && behind.y + behind.height > 30);
      assert.equal(
        await scene.locator(".vue-flow__viewport").evaluate((el) => getComputedStyle(el).maskImage),
        "none",
        "Panning under the header must leave exposed cards and role marks visible",
      );
      await screen("overlap-" + version);
      await button(ru.boards.startExplanation).click();
      const detail = frame.locator(".s-work__detail.is-step");
      await detail.waitFor();
      await settled();
      assert.equal(await detail.locator(".s-inspector__lead").innerText(), prose);
      const panel = await detail.boundingBox();
      const active = await scene.locator(".is-selected.as-decision").boundingBox();
      if (width > 784) {
        assert(
          active.x >= width / 8 - 1 &&
            active.x + active.width < panel.x &&
            panel.x + panel.width <= (width * 7) / 8 + 1,
        );
      } else assert(active.y + active.height < panel.y);
      await screen("focus-" + version);
      if (width > 784)
        await page.screenshot({
          path: directory + "/boards-focus-centre-" + version + ".png",
          clip: { x: width / 8, y: 0, width: (width * 3) / 4, height },
        });
      await button(ru.boards.close).click();
      assert.equal(await settled(), prior);
    }
  }
  assert.equal((await read(dense.id)).revision, 1);
  const maxCards = routeCards.map((n, i) => ({
    id: n.id,
    op: "editNode",
    content: {
      label:
        i === 0 || i === 2 || n.id === "result"
          ? (n.id === "result" ? "W" : "Ш").repeat(64)
          : "Какие важные предпосылки учитывает автор при составлении уроков?",
      explanation: prose.repeat(4).slice(0, 399) + ".",
    },
  }));
  await post(path, {
    requestId: randomUUID(),
    baseRevision: 1,
    ops: maxCards,
  });
  await visit(routePath);
  // The 64-letter decision leaves less room than the lower half of the
  // mark plus the stretched rule. Restore the uninterrupted top stroke.
  await checkCards(maxCards, ["first"]);
  const first = scene.locator('[data-card-id="first"].as-decision');
  assert.equal(
    await first.locator(".s-board-node__face path").getAttribute("stroke-dasharray"),
    null,
  );
  assert(
    await first.evaluate(
      (el) => el.querySelector(".s-board-node__copy").offsetTop < el.offsetHeight / 132 + 13,
    ),
  );
  await page.keyboard.press("ArrowRight");
  await frame.locator(".s-work__detail.is-step").waitFor();
  assert.equal(
    await frame.locator(".s-inspector__lead").textContent(),
    maxCards[4].content.explanation,
  );
  await page.keyboard.press("Escape");

  for (let i = 0; i < 21; i++) await post("", { name: "Одно название", requestId: randomUUID() });
  await visit("/boards");
  await button(en.boards.more).click();
  await page.locator(".s-boards__link[href='/boards/" + id + "']").click();
  await node.waitFor();
  await page.reload();
  await node.waitFor();
  assert.equal(await frame.locator("h1").innerText(), next);
  assert.equal(
    (await read(id)).document.nodes[0].position.x,
    moved.document.nodes[0].position.x - 8,
  );
  await boards.click();
  await page.locator(".s-boards__link").first().waitFor();

  await checkSharedRoutes({ page, post, visit, screen });
  // The north tip touches the back sheet. The mark belongs on the front one.
  const stack = scene.locator(".as-pages .s-board-node__symbol");
  assert.equal(await stack.count(), 1);
  assert.equal(await stack.evaluate((el) => el.offsetTop), 0);
  await checkSymbols();
  await checkBoardCaptions({ page, post, visit, screen });

  // At the minimum size the old badge row hid the entire preview.
  const results = await post("", { name: "Results", requestId: randomUUID() });
  const pills = [
    card("ready", "outcome", 0, 0, "Трек готов", "Только для автора"),
    card("done", "outcome", 320, 0, "Ready", "For the author"),
  ];
  for (const [baseRevision, width, height] of [
    [0, 214, 116],
    [1, 192, 96],
    [2, 264, 156],
  ]) {
    await post("/" + results.id + "/changes", {
      requestId: randomUUID(),
      baseRevision,
      ops:
        baseRevision === 0
          ? pills
          : pills.map(({ id }) => ({ op: "resizeNode", id, width, height })),
    });
    const saved = await read(results.id);
    await page.setViewportSize({ width: 720, height: 720 });
    await visit("/boards/" + results.id);
    await button(en.board.fit).click();
    await checkCards(pills);
    await button(en.board.zoomIn).click();
    await checkCards(pills);
    for (const pill of pills) {
      const node = scene.locator('[data-card-id="' + pill.id + '"]');
      const size = await node.evaluate((el) => [el.offsetWidth, el.offsetHeight]);
      assert.deepEqual(size, [width, height]);
      const preview = node.locator(".s-board-node__sub");
      assert.equal(await preview.textContent(), pill.content.explanation);
      assert(await preview.evaluate((el) => el.scrollHeight - el.clientHeight <= 4));
    }
    const ready = scene.locator('[data-card-id="ready"]');
    const copyPosition = () =>
      ready
        .locator("strong,.s-board-node__sub")
        .evaluateAll((lines) =>
          lines.map((el) => [el.offsetLeft, el.offsetTop, el.offsetWidth, el.offsetHeight]),
        );
    const beforeSelection = await copyPosition();
    const icon = await ready.locator(".s-board-node__symbol").boundingBox();
    // The lower half of the decorative mark is part of the button.
    await page.mouse.click(icon.x + icon.width / 2, icon.y + icon.height * 0.75);
    const selected = scene.locator('[data-card-id="ready"].is-selected');
    await selected.waitFor();
    await page.keyboard.press("Escape");
    await selected.waitFor({ state: "hidden" });
    await ready.press("Enter");
    await selected.waitFor();
    await settled();
    assert.equal(await selected.locator(".s-board-node__symbol").count(), 0);
    assert.deepEqual(await copyPosition(), beforeSelection);
    await checkSymbols();
    await page.keyboard.press("Escape");
    const current = await read(results.id);
    assert.equal(current.revision, saved.revision);
    assert.deepEqual(current.document.nodes, saved.document.nodes);
  }

  // SVG outlines stretch with the card, including their keyboard-focus stroke.
  // The tall capsule beside them should keep its mark near the rounded end.
  const currentRevision = (await read(results.id)).revision;
  const tall = [
    card("tall-list", "step", 320, 1820, "Ш".repeat(64), "Ш".repeat(400)),
    card("tall-decision", "decision", 640, 1820, "Ш".repeat(64), "Ш".repeat(400)),
  ];
  await post("/" + results.id + "/changes", {
    requestId: randomUUID(),
    baseRevision: currentRevision,
    ops: [
      card("wide", "source", 320, 220, "Source", "Reference"),
      card("dense", "outcome", 320, 430, "Ш".repeat(64), "Reference"),
      card("crowded", "step", 640, 430, "Ш".repeat(64), "Reference"),
      card("pages", "finding", 0, 920, "Pages", "Reference"),
      card("list", "step", 320, 920, "List", "Check the sources"),
      edge("next", "sequence", "pages", "list", "Next", "Check the sources"),
      ...tall,
      edge("more", "sequence", "pages", "tall-list", "More", "Check the sources"),
    ],
  });
  await post("/" + results.id + "/changes", {
    requestId: randomUUID(),
    baseRevision: currentRevision + 1,
    ops: [
      { op: "resizeNode", id: "wide", width: 1024, height: 96 },
      { op: "resizeNode", id: "dense", width: 264, height: 171 },
      { op: "resizeNode", id: "list", width: 1024, height: 768 },
      { op: "resizeNode", id: "ready", width: 192, height: 768 },
      ...tall.map(({ id }) => ({ op: "resizeNode", id, width: 192, height: 768 })),
    ],
  });
  await visit("/boards/" + results.id);
  await scene.locator(".as-list").nth(1).waitFor();
  await page.evaluate(() => document.fonts.ready);
  await button(en.board.fit).press("Enter");
  for (const role of [".as-folder", '.as-list[data-card-id="list"]']) {
    const wide = scene.locator(role);
    await wide.focus();
    await wide.and(page.locator(":focus-visible")).waitFor();
    await settled();
    assert.equal(await wide.evaluate((el) => el.offsetWidth), 1024);
    const symbol = wide.locator(".s-board-node__symbol");
    assert.equal(await symbol.count(), 1);
    assert(Math.abs((await symbol.evaluate((el) => el.offsetLeft)) - 1024 * 0.84) < 1);
    await checkSymbols();
  }
  // At 192×768 the top SVG rule drops nearly 6px. The copy takes
  // precedence over the mark, including the last complete preview line.
  for (const [index, { id }] of tall.entries()) {
    const node = scene.locator('[data-card-id="' + id + '"]');
    assert.equal(await node.locator(".s-board-node__symbol").count(), 0);
    assert.equal(
      await node.locator(".s-board-node__face path").getAttribute("stroke-dasharray"),
      null,
    );
    const lines = await node
      .locator(".s-board-node__sub")
      .evaluate((el) => Math.round(el.clientHeight / parseFloat(getComputedStyle(el).lineHeight)));
    assert.equal(lines, index === 0 ? 23 : 26);
  }
  // A natural rectangular card can also fill its entire available height.
  const crowded = scene.locator('[data-card-id="crowded"].as-plan');
  assert.equal(await crowded.locator(".s-board-node__symbol").count(), 0);
  assert(
    await crowded.evaluate((el) => {
      const title = el.querySelector("strong");
      return (
        el.querySelector(".s-board-node__copy").offsetTop <= 13 &&
        title.scrollHeight - title.clientHeight <= 4 &&
        el.querySelector(".s-board-node__sub").clientHeight > 0 &&
        getComputedStyle(el, "::before").clipPath === "none"
      );
    }),
  );
  const denseTitle = scene.locator('[data-card-id="dense"] strong');
  // At 171px, applying the curved footer inset twice loses the seventh line.
  assert.equal(
    await denseTitle.evaluate((el) =>
      Math.round(el.clientHeight / parseFloat(getComputedStyle(el).lineHeight)),
    ),
    7,
  );
  const mark = scene.locator('[data-card-id="ready"] .s-board-node__symbol');
  assert(await mark.evaluate((el) => el.offsetTop < el.parentElement.offsetWidth / 2));

  // A second locally authenticated profile has a picture. A failed load
  // must expose the same native fallback as an account with no picture.
  await page.context().clearCookies();
  await signIn("board-visitor");
  const visitor = await post("", { name: "Own Board", requestId: randomUUID() });
  await visit("/boards");
  await page.locator(".s-boards__link[href='/boards/" + visitor.id + "']").click();
  const photo = account.locator("img");
  await photo.waitFor();
  assert.equal(await photo.getAttribute("src"), "/brand/icon-maskable.svg");
  await photo.evaluate((img) => img.decode());
  await page.route(origin + "/brand/icon-maskable.svg", (route) => route.abort());
  await visit("/boards/" + visitor.id);
  await account.getByText("BV", { exact: true }).waitFor();
  assert.equal(await photo.count(), 0);
  await checkBoardPresentation({ page, origin, publicOrigin, directory });
}
