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
  const frame = page.locator(".s-work");
  const status = async (copy = ru) => page.getByText(copy.boards.saved, { exact: true }).waitFor();
  const ssr = async (path) => (await request.get(origin + path)).text();
  await visit("/ru/dashboard");
  const cabinet = page.locator(".s-rail a[href='/ru/boards']");
  const loading = Promise.withResolvers();
  await page.route(
    api,
    async (route) => {
      await loading.promise;
      await route.fulfill({ status: 503 });
    },
    { times: 1 },
  );
  await cabinet.click();
  await page.locator("main .s-skeleton-list").waitFor();
  loading.resolve();
  await button(ru.common.retry).click();
  await page.getByText(ru.boards.none).waitFor();
  await screen("empty");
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
  await button(ru.boards.first).click();
  const label = "Что уже знает ученик?";
  await box(ru.boards.note).fill(label);
  await box(ru.boards.explanation).fill("От чего можно оттолкнуться при выборе первого урока?");
  await button(ru.common.save).click();
  const node = scene.locator(".s-board-node.is-note");
  await node.waitFor();
  await status();
  await screen("note");
  assert.equal((await read(id)).revision, 1);
  const rename = button(ru.boards.rename);
  await rename.click();
  const input = box(ru.boards.name);
  await input.fill("Тема");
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
  const camera = () =>
    scene.locator(".vue-flow__transformationpane").evaluate((el) => el.style.transform);
  const view = await camera();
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
  await page.locator(".s-lang a[lang=en]").click();
  assert.equal(page.url(), origin + "/ru/boards/" + id);
  await page.getByText(ru.boards.saving).waitFor();
  gate.resolve();
  await button(ru.common.retry).waitFor();
  await frame.getByRole("link", { name: ru.boards.mine }).click();
  assert.equal(page.url(), origin + "/ru/boards/" + id);
  await button(ru.common.retry).click();
  await status();
  assert.deepEqual(writes[1], writes[0]);
  assert.equal((await read(id)).revision, 3);
  assert.equal(await camera(), view);
  await page.locator(".s-lang a[lang=en]").click();
  await page.waitForURL(origin + "/boards/" + id);
  await status(en);
  await node.waitFor();
  assert.equal(await camera(), view);
  assert.equal(await node.getAttribute("aria-pressed"), "true");
  assert.equal(await frame.locator("h1").innerText(), title);
  assert((await node.innerText()).includes(label));
  await page.unroute(changes);
  await screen("restored");
  await page.locator(".s-lang a[lang=ru]").click();
  await page.waitForURL(origin + "/ru/boards/" + id);
  await rename.click();
  await input.fill("   ");
  assert(await button(ru.common.save).isDisabled());
  const next = "Как собрать учебный трек?";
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
  await page.locator(".s-lang a[lang=en]").click();
  assert.equal(page.url(), origin + "/ru/boards/" + id);
  reply.resolve();
  await page.waitForURL(origin + "/boards/" + id);
  await status(en);
  await node.waitFor();
  assert.equal(await camera(), view);
  assert.equal(await node.getAttribute("aria-pressed"), "true");
  assert.equal(await frame.locator("h1").innerText(), next);
  assert.equal((await read(id)).revision, 4);
  const other = await post("", { name: "Вторая доска", requestId: randomUUID() });
  const picker = async (target) => {
    await button(en.boards.switch).click();
    await page.locator(".s-work__picker a[href='/boards/" + target + "']").click();
  };
  await button(en.boards.rename).click();
  await box(en.boards.name).fill("Черновик");
  await picker(other.id);
  await button(en.boards.stay).click();
  assert.equal(await box(en.boards.name).inputValue(), "Черновик");
  await page.locator(".s-lang a[lang=ru]").click();
  await button(en.boards.stay).click();
  assert.equal(
    (await page.context().cookies()).find((c) => c.name === "startodel_language")?.value,
    "en",
  );

  // A concurrent title is a conflict even when the loser entered a valid draft.
  const second = await page.context().newPage();
  try {
    await localRequests(second);
    await second.goto(origin + "/boards/" + id);
    await second.waitForFunction(() => window.useNuxtApp?.().isHydrating === false);
    await second.getByRole("button", { name: en.boards.rename }).click();
    const competing = second.getByRole("textbox", { name: en.boards.name });
    await competing.fill("План урока");
    await competing.press("Enter");
    await second.getByRole("heading", { name: "План урока" }).waitFor();
  } finally {
    await second.close();
  }
  await button(en.common.save).click();
  await button(en.boards.resubmit).waitFor();
  assert((await page.locator(".s-work__feedback").innerText()).includes("План урока"));
  assert.equal(await box(en.boards.name).inputValue(), "Черновик");
  await screen("conflict");
  // A receipt followed by a failed refresh can only retry the read.
  const posted = [];
  page.on("request", (req) => {
    if (req.url() === changes) posted.push(req.postDataJSON());
  });
  await page.route(api + "/" + id, (route) => route.abort("connectionreset"), { times: 1 });
  await button(en.boards.resubmit).click();
  await page.getByText(en.boards.refresh).waitFor();
  await button(en.common.retry).click();
  await status(en);
  assert.equal(posted.length, 1);
  assert.equal((await read(id)).revision, 6);
  assert.equal((await read(id)).name, "Черновик");
  await button(en.boards.rename).click();
  await box(en.boards.name).fill(next);
  await picker(other.id);
  await page.locator(".s-work__feedback").getByRole("button", { name: en.common.save }).click();
  await page.waitForURL(origin + "/boards/" + other.id);
  await button(en.boards.first).waitFor();
  assert.equal(await frame.locator("h1").innerText(), other.name);
  assert.equal((await read(other.id)).revision, 0);
  assert.equal((await read(id)).revision, 7);
  await picker(id);
  await node.waitFor();
  assert.equal(await camera(), view);

  const question = "Как агент собирает учебный трек?";
  const graph = await post("", { name: question, requestId: randomUUID() });
  const reference = { kind: "web", url: "https://example.org/source-canary", date: "2026-02-01" };
  const content = (label, explanation, kind = "editorial") => ({
    label,
    explanation,
    presenterNote: "Presenter canary",
    evidence: kind === "editorial" ? { kind } : { kind, source: reference },
  });
  const card = (id, kind, x, y, label, explanation, evidence) => ({
    op: "addNode",
    id,
    kind,
    x,
    y,
    content: content(label, explanation, evidence),
  });
  const edge = (id, kind, from, to, label) => ({
    op: "addEdge",
    id,
    kind,
    from,
    to,
    content: content(label, "Переходим к следующему шагу объяснения."),
  });
  await post("/" + graph.id + "/changes", {
    requestId: randomUUID(),
    baseRevision: 0,
    ops: [
      card("goal", "question", 0, 0, "Чему научиться?", "Начинаем с вопроса ученика."),
      card(
        "source",
        "source",
        312,
        0,
        "Открыть руководство",
        "Сверяемся с правилами построения трека.",
        "instruction",
      ),
      card(
        "proof",
        "finding",
        624,
        0,
        "Проверить примеры",
        "Сравниваем примеры с работающим кодом.",
        "observation",
      ),
      card(
        "exercise",
        "step",
        0,
        180,
        "Выбрать задание",
        "Выбираем проверяемый результат.",
        "instruction",
      ),
      card(
        "topics",
        "decision",
        312,
        180,
        "Хватит ли основ?",
        "Проверяем, знакомы ли ученику необходимые темы.",
      ),
      card(
        "gap",
        "note",
        624,
        180,
        "Если нет — добавить тему",
        "Вставляем короткое объяснение перед заданием.",
      ),
      card(
        "plan",
        "step",
        0,
        360,
        "Связать темы",
        "Указываем, что нужно изучить раньше.",
        "observation",
      ),
      card("lesson", "outcome", 312, 360, "Первый урок готов", "Возвращаемся к цели ученика."),
      edge("find", "sequence", "goal", "source", "Уточнить правила"),
      edge("verify", "sequence", "source", "proof", "Сверить пример"),
      edge("split", "parallel", "source", "topics", "Проверить пробелы"),
      edge("need", "conditional", "topics", "gap", "Не хватает основ"),
      edge("return", "repair", "gap", "proof", "Дополнить примеры"),
      edge("yes", "sequence", "topics", "exercise", "Основы знакомы"),
      edge("choose", "sequence", "exercise", "plan", "Проверить порядок"),
      edge("start", "sequence", "plan", "lesson", "Собрать урок"),
      { op: "addFocusStep", id: "one", targetId: "find", label: "Уточнить правила" },
      { op: "addFocusStep", id: "two", targetId: "verify", label: "Сверить пример" },
      { op: "addFocusStep", id: "three", targetId: "topics", label: "Проверить пробелы" },
    ],
  });
  const graphPath = "/boards/" + graph.id;
  assert.doesNotMatch(await ssr(graphPath), /source-canary|Presenter canary/);
  const checkWidth = async () => {
    assert(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <= innerWidth &&
          [
            ...document.querySelectorAll(
              ".s-work__bar button,.s-work__bar a,.s-topbar a,.s-topbar button",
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
      [936, 720, "dark"],
      [390, 844, "light"],
      [360, 800, "dark"],
    ]) {
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ colorScheme: theme });
      await visit(prefix + "/dashboard");
      await checkWidth();
      const entry = page
        .locator(width > 832 ? ".s-rail__nav" : ".s-topbar")
        .getByRole("link", { name: copy.boards.mine });
      await entry.click();
      const link = page.locator(".s-boards__link[href='" + prefix + graphPath + "']");
      await link.waitFor();
      await checkWidth();
      if (width < 400) assert.equal(await page.locator(".s-tabbar__item").count(), 6);
      await screen("index-" + lang + "-" + width);
      await link.click();
      await scene.locator(".s-board-node.is-question").waitFor();
      await checkWidth();
      assert.equal(await scene.locator(".s-board-edge").count(), 8);
      await screen("editor-" + lang + "-" + width);
      if (width === 360) {
        await button(copy.boards.rename).click();
        await box(copy.boards.name).fill("Т".repeat(100));
        await checkWidth();
        await box(copy.boards.name).press("Escape");
      }
      if (lang === "ru" && width === 1404) {
        await button(copy.boards.outline).click();
        await page
          .locator(".s-work__picker button")
          .getByText("Сверить пример", { exact: true })
          .click();
        await scene.locator(".s-board-edge.is-selected").waitFor();
        await scene.locator(".s-board-node.is-source").click();
        await button(copy.boards.inspect).click();
        await page.getByText("Presenter canary").waitFor();
        assert.doesNotMatch(await scene.innerText(), /source-canary|Presenter canary/);
        await button(copy.boards.present).click();
        await button(copy.boards.exit).waitFor();
        assert.equal(
          await page.locator(".s-work__detail,.s-account,.s-lang,.s-zoom-controls").count(),
          0,
        );
        await screen("presenter");
        await page.keyboard.press("Escape");
        await button(copy.boards.present).waitFor();
        if (await button(copy.boards.full).isVisible()) {
          await button(copy.boards.full).click();
          await button(copy.boards.window).waitFor();
          await button(copy.nav.account).click();
          await page.locator(".s-account__theme").waitFor();
          await page.keyboard.press("Escape");
          await button(copy.boards.window).click();
          await button(copy.boards.full).waitFor();
        }
      }
    }
  }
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
  await frame.getByRole("link", { name: en.boards.mine }).click();
  await page.locator(".s-boards__link").first().waitFor();
}
