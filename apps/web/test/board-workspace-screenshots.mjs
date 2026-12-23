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
  await scene.waitFor();
  await button(ru.boards.first).waitFor();
  await screen("blank");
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
  const other = await post("", { name: "Холодный аудит урока", requestId: randomUUID() });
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
    card("goal", "question", 20, 142, "Цель ученика", "Что нужно уметь?"),
    card("sources", "source", 354, 136, "Источники", "Сверить факты и версию", "instruction"),
    card("repo", "note", 353, 361, "Репозиторий", "От вызова до теста", "observation"),
    card("plan", "step", 683, 140, "План трека", "Связать темы по порядку"),
    card("lang", "note", 683, 361, "Перевод", "По согласованию"),
    card("lessons", "finding", 1012, 140, "Уроки", "Объяснить на примере"),
    card("task", "note", 1012, 361, "Практика", "Отдельное задание"),
    card("pre", "step", 1045, 548, "Сверка с планом", "Все цели раскрыты?"),
    card("cold", "step", 788, 548, "Холодный аудит", "Без готовых ответов"),
    card("rubric", "step", 530, 548, "Оценка уроков", "По пяти критериям"),
    card("checks", "decision", 272, 548, "Проверки", "Структура, код, задания"),
    card("repair", "note", 479, 756, "Исправления", "Новый пример для аудита"),
    card("ready", "outcome", 14, 548, "Трек готов", "Доступ у автора"),
    card(
      "example",
      "note",
      14,
      349,
      "Почему таймер на 0 мс сработает последним?",
      "Node.js · Event loop",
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
      "Пример из эфира",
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
      [1404, 1080, "dark"],
      [936, 720, "light"],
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
      const version = lang + "-" + width + "-" + theme;
      await screen("index-" + version);
      await link.click();
      await scene.locator(".s-board-node.as-goal").waitFor();
      await checkWidth();
      assert.equal(await scene.locator(".s-board-edge").count(), 15);
      assert.equal(await scene.locator(".s-board-node").count(), 15);
      assert.equal(await scene.locator(".as-heading strong").innerText(), question);
      assert.equal(await scene.locator(".s-board-node__kind").count(), 0);
      assert.equal(await scene.evaluate((el) => el.getBoundingClientRect().top), 0);
      assert(
        await scene
          .locator(".as-example strong")
          .evaluate((el) => el.scrollHeight <= el.clientHeight + 1),
      );
      const caption = scene.locator(".as-example .s-board-node__caption");
      assert.equal(await caption.innerText(), "Node.js · Event loop");
      assert(await caption.evaluate((el) => el.clientHeight >= 16));
      await screen("editor-" + version);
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
        await button(copy.boards.rename).click();
        await box(copy.boards.name).fill("Т".repeat(100));
        await checkWidth();
        await box(copy.boards.name).press("Escape");
        if (lang === "en") {
          await button(copy.nav.theme).click();
          await page.locator("html[data-theme=light]").waitFor();
          await button(copy.nav.theme).click();
          await page.locator("html[data-theme=dark]").waitFor();
        }
      }
      if (lang === "ru" && width === 1404 && theme === "light") {
        await button(copy.boards.repair).click();
        assert.equal(await scene.locator(".s-board-edge.is-active").count(), 2);
        await button(copy.boards.all).click();
        await button(copy.boards.nextStep).click();
        await scene.locator(".s-board-edge.is-selected").waitFor();
        await button(copy.boards.close).click();
        await button(copy.boards.outline).click();
        await page
          .locator(".s-work__picker button")
          .getByText("Сначала факты", { exact: true })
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
