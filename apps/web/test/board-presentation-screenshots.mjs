import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import ru from "../i18n/locales/ru.json" with { type: "json" };

const ownership = {
  label: "3. Кто владеет данными?",
  explanation:
    "Передать строку по значению часто значит передать ответственность за неё. Старое имя больше нельзя использовать.",
  details: [
    {
      type: "paragraph",
      text: "Заметка хранится в String. Присваивание b = a переносит владение строкой к b. Это не копирование всей строки и не удаление данных: меняется то, кто владеет ими.",
    },
    {
      type: "code",
      language: "rust",
      text: 'fn main() {\n    let a = String::from("заметка");\n    let b = a;\n    println!("{b}"); // работает\n    // println!("{a}"); // ошибка: значение перемещено\n}',
    },
    {
      type: "paragraph",
      text: "Раскомментируй последнюю строку: компилятор остановит сборку. Для обычных Copy-значений, например u32, присваивание оставляет исходное значение доступным. Для независимой копии String есть явный clone().",
    },
  ],
};
const long = {
  label: "Complete explanation with a deliberately long heading that fits.",
  explanation: "One complete introduction with separate examples and an exact outcome. "
    .repeat(6)
    .slice(0, 399)
    .trim(),
  details: [
    {
      type: "paragraph",
      text: "Keep every word of the first explanation; the reader needs each sentence. "
        .repeat(14)
        .slice(0, 1000)
        .trim(),
    },
    {
      type: "list",
      ordered: true,
      items: Array.from({ length: 8 }, (_, i) =>
        ("Item " + (i + 1) + ": ").repeat(24).slice(0, 200).trim(),
      ),
    },
    { type: "code", language: "rust", text: "fn main() {\n" + "x".repeat(1500) + "\n}\n" },
    {
      type: "paragraph",
      text: "The second explanation follows the code. ".repeat(25).slice(0, 1000).trim(),
    },
    { type: "code", text: "let example = 1;\nlet doubled = example * 2;\n" },
    {
      type: "list",
      ordered: false,
      items: ["The first final observation.", "The second final observation."],
    },
    { type: "paragraph", text: "This final sentence must not be hidden." },
    { type: "paragraph", text: "A separate concluding paragraph." },
  ],
};
// Exercise both per-block limits and the exact aggregate 6 KiB limit.
long.details.at(-1).text += "x".repeat(6144 - Buffer.byteLength(JSON.stringify(long.details)));
assert.equal(Buffer.byteLength(JSON.stringify(long.details)), 6144);
const short = { label: "Start here", explanation: "One readable thought." };
const done = { label: "Finished", explanation: "Now you can move on." };
const sample = {
  label: "Результат",
  explanation: "Один замер.",
  details: [
    { type: "paragraph", text: "Показание датчика." },
    { type: "code", language: "rust", text: "let value = 42;" },
  ],
};
const borderline = structuredClone(ownership);
borderline.label = "Владение строкой без копирования";
borderline.details.at(-1).text += " Перенос владения не копирует буфер строки.";

const edgeContent = {
  label: "Прямой обмен данными с обязательной проверкой условий в коде",
  explanation: "Объяснение последовательности действий должно быть доступно полностью. "
    .repeat(5)
    .trim(),
};
const fromLabel = "Распределение ответственности между компонентами в приложении";
const toLabel = "Управление состоянием и обработка исключений при выполнении";

export async function checkBoardPresentation({ page, origin, publicOrigin, directory }) {
  const request = page.context().request;
  const post = async (path, data) => {
    const response = await request.post(origin + "/api/boards" + path, {
      data,
      headers: { origin: publicOrigin },
    });
    assert.equal(response.status(), 200, await response.text());
    return response.json();
  };
  const board = await post("", { name: "Ownership presentation", requestId: randomUUID() });
  const contents = [short, ownership, long, done];
  await post("/" + board.id + "/changes", {
    requestId: randomUUID(),
    baseRevision: 0,
    ops: contents.flatMap((content, i) => [
      {
        op: "addNode",
        id: "n" + i,
        kind: "step",
        x: 360 * i,
        y: 0,
        content: { ...content, evidence: { kind: "editorial" } },
      },
      { op: "addFocusStep", id: "s" + i, targetId: "n" + i, label: content.label },
    ]),
  });
  const path = "/ru/boards/" + board.id;
  const camera = (tab) =>
    tab.locator(".vue-flow__transformationpane").evaluate((el) => el.style.transform);
  // Await actual frames; no arbitrary sleep and no scrollIntoView on the explanation itself.
  const settled = async (tab) => {
    await tab.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
    return camera(tab);
  };
  const fragments = (content) =>
    [
      content.explanation.split("\n").join(""),
      ...(content.details ?? []).flatMap((block) =>
        block.type === "list" ? block.items : [block.text],
      ),
    ].join("");
  const inspect = async (panel) => {
    return panel.evaluate((el) => {
      const bounds = el.getBoundingClientRect();
      const parts = Array.from(
        el.querySelectorAll(
          ".s-inspector__lead,.s-inspector__body,.s-board-details > p,.s-board-details li,.s-board-details code",
        ),
      );
      const text = parts.map((p) => p.textContent).join("");
      const inside = parts.every((p) => {
        const rect = p.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(p);
        return (
          rect.top >= bounds.top - 1 &&
          rect.bottom <= bounds.bottom + 1 &&
          parseFloat(getComputedStyle(p).fontSize) >= (p.tagName === "CODE" ? 14 : 16) &&
          [...range.getClientRects()].every(
            (r) =>
              r.left >= bounds.left - 1 &&
              r.right <= bounds.right + 1 &&
              r.top >= bounds.top - 1 &&
              r.bottom <= bounds.bottom + 1,
          )
        );
      });
      const fonts = {};
      for (const selector of ["h2", ".s-inspector__lead", ".s-board-details > p", "pre code"]) {
        const node = el.querySelector(selector);
        if (node) fonts[selector] = getComputedStyle(node).font;
      }
      return {
        fonts,
        heading: el.querySelector("h2").getBoundingClientRect().toJSON(),
        text,
        inside,
        width: el.clientWidth,
        height: el.clientHeight,
        scrollWidth: el.scrollWidth,
        scrollHeight: el.scrollHeight,
        overflow: getComputedStyle(el).overflowY,
        top: el.scrollTop,
        lists: [...el.querySelectorAll("ol")].map((ol) => ({
          start: ol.start,
          size: ol.children.length,
        })),
      };
    });
  };
  const checkFrame = async (tab, panel) => {
    // Wait for the same lazy grammar as the Lesson reader before checking fit.
    await settled(tab);
    const rust = panel.locator('figure:has(figcaption:text-is("rust")) pre code');
    for (const code of await rust.all()) {
      await code.locator("span").first().waitFor({ state: "attached" });
      const colors = await code.evaluate((el) => {
        const plain = getComputedStyle(el);
        const metrics = ["font", "lineHeight", "tabSize", "whiteSpace", "overflowWrap"];
        const colors = new Set();
        for (const span of el.children) {
          const style = getComputedStyle(span);
          if (metrics.some((key) => style[key] !== plain[key])) return null;
          colors.add(style.color);
        }
        return colors.size;
      });
      assert(colors, "Tokens preserve the plain source metrics used to fit the paper");
      if ((await code.textContent()).includes("fn main"))
        assert(colors >= 3, "Rust keywords, functions and plain text are distinct");
    }
    assert(
      await panel
        .locator("pre")
        .evaluateAll((blocks) =>
          blocks.every(
            (el) => el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1,
          ),
        ),
      "Highlighted code still wraps without an inner scroller",
    );
    const actual = await inspect(panel);
    assert(actual.inside, JSON.stringify(actual));
    assert(
      actual.scrollHeight <= actual.height + 1 && actual.scrollWidth <= actual.width + 1,
      JSON.stringify(actual),
    );
    assert.equal(actual.top, 0);
    return actual;
  };
  const readStep = async (tab, content, next, name) => {
    const panel = tab.locator(".s-work__detail.is-step");
    await panel.getByRole("heading", { name: content.label, exact: true }).waitFor();
    let heading;
    const fonts = {};
    let text = "",
      pages = 0,
      ordered = 1;
    let total = 0,
      capturedCode = false;
    const originalCamera = await settled(tab),
      seen = [];
    while (await panel.getByRole("heading", { name: content.label, exact: true }).count()) {
      const actual = await checkFrame(tab, panel);
      heading ??= actual.heading;
      assert.deepEqual(actual.heading, heading, "Only the body moves on a page turn");
      for (const [role, font] of Object.entries(actual.fonts)) {
        fonts[role] ??= font;
        assert.equal(font, fonts[role]);
      }
      text += actual.text;
      for (const list of actual.lists) {
        assert.equal(list.start, ordered);
        ordered += list.size;
      }
      assert.equal(await camera(tab), originalCamera, "Continuation must not move the camera");
      const indicator = (await tab.locator(".s-work__steps").innerText()).match(
        /часть (\d+)\/(\d+)/,
      );
      if (indicator) {
        assert.equal(Number(indicator[1]), pages + 1);
        total ||= Number(indicator[2]);
        assert.equal(Number(indicator[2]), total);
      } else assert.equal(pages, 0, "Continuation exposes its position");
      if (!capturedCode && (await panel.locator("pre code").count())) {
        capturedCode = true;
        await tab.screenshot({
          path: directory + "/boards-presentation-code-" + name + ".png",
          animations: "disabled",
        });
      }
      seen.push(actual.text);
      if (++pages === 1)
        await tab.screenshot({
          path: directory + "/boards-presentation-" + name + ".png",
          animations: "disabled",
        });
      assert(pages < 60, "Pagination must make progress");
      await next();
      await settled(tab);
    }
    assert.equal(text, fragments(content), "All original text must appear exactly and in order");
    if (pages > 1) assert.equal(total, pages);
    return { fonts, pages, last: seen.at(-1), first: seen[0] };
  };
  const typography = await post("", { name: "One more line", requestId: randomUUID() });
  await post("/" + typography.id + "/changes", {
    requestId: randomUUID(),
    baseRevision: 0,
    ops: [borderline, sample].flatMap((content, i) => [
      {
        op: "addNode",
        id: "type" + i,
        kind: "step",
        x: i * 360,
        y: 0,
        content: { ...content, evidence: { kind: "editorial" } },
      },
      { op: "addFocusStep", id: "type-step" + i, targetId: "type" + i, label: content.label },
    ]),
  });
  for (const [width, height, theme] of [
    [1280, 720, "light"],
    [1280, 720, "dark"],
    [1440, 900, "light"],
    [1920, 1080, "dark"],
    [390, 844, "light"],
  ]) {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    await page.goto(origin + "/ru/boards/" + typography.id);
    await page.waitForFunction(() => window.useNuxtApp?.().isHydrating === false);
    await page.evaluate(() => document.fonts.ready);
    await page.keyboard.press("ArrowRight");
    const panel = page.locator(".s-work__detail.is-step");
    await panel.getByRole("heading", { name: borderline.label, exact: true }).waitFor();
    await settled(page);
    const next = () => page.keyboard.press("ArrowRight");
    const result = await readStep(
      page,
      borderline,
      next,
      "borderline-" + width + "x" + height + "-" + theme,
    );
    await panel.getByRole("heading", { name: sample.label, exact: true }).waitFor();
    const brief = await checkFrame(page, panel);
    assert.equal(Object.keys(brief.fonts).length, 4);
    assert.deepEqual(
      result.fonts,
      brief.fonts,
      "The amount of copy never sets the size of the type",
    );
    assert(result.pages > 1, "A long card continues at the same scale");
    if (width === 1280 && theme === "light") {
      const copy = panel.locator(".s-inspector__copy");
      const motion = () => copy.evaluate((el) => getComputedStyle(el).animationName);
      await page.keyboard.press("ArrowLeft");
      assert.equal((await checkFrame(page, panel)).text, result.last);
      await page.keyboard.press("ArrowLeft");
      assert.equal(await motion(), "none", "Reduced motion turns instantly");
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await next();
      assert.notEqual(await motion(), "none");
      await page.keyboard.press("ArrowLeft");
      await next();
      await copy.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
      assert.equal((await checkFrame(page, panel)).text, result.last, "No queued or stale page");
      await next();
      assert.equal(await motion(), "none", "No page turn across steps");
    }
  }
  const edgeBoard = await post("", {
    name: "Landscape edge presentation",
    requestId: randomUUID(),
  });
  await post("/" + edgeBoard.id + "/changes", {
    requestId: randomUUID(),
    baseRevision: 0,
    ops: [
      {
        op: "addNode",
        id: "from",
        kind: "step",
        x: 0,
        y: 0,
        content: {
          label: fromLabel,
          explanation: "A starting point.",
          evidence: { kind: "editorial" },
        },
      },
      {
        op: "addNode",
        id: "to",
        kind: "outcome",
        x: 380,
        y: 0,
        content: { label: toLabel, explanation: done.explanation, evidence: { kind: "editorial" } },
      },
      {
        op: "addEdge",
        id: "relation",
        from: "from",
        to: "to",
        kind: "sequence",
        content: { ...edgeContent, evidence: { kind: "editorial" } },
      },
      {
        op: "addFocusStep",
        id: "edge-step",
        targetId: "relation",
        label: "Explain the relationship",
      },
      { op: "addFocusStep", id: "end", targetId: "to", label: "Next step" },
    ],
  });
  const phone = await page
    .context()
    .browser()
    .newContext({
      isMobile: true,
      hasTouch: true,
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 1,
      storageState: await page.context().storageState(),
    });
  try {
    const mobile = await phone.newPage();
    for (const [width, height] of [
      [844, 390],
      [667, 375],
      [320, 568],
    ]) {
      const errors = [];
      const record = (error) => errors.push(error.message);
      mobile.on("pageerror", record);
      try {
        await mobile.setViewportSize({ width, height });
        await mobile.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
        await mobile.goto(origin + "/ru/boards/" + edgeBoard.id);
        await mobile.waitForFunction(() => window.useNuxtApp?.().isHydrating === false);
        await mobile.evaluate(() => document.fonts.ready);
        const button = (name) => mobile.getByRole("button", { name, exact: true });
        await button(ru.boards.startExplanation).tap();
        const panel = mobile.locator(".s-work__detail.is-step");
        await panel.getByRole("heading", { name: edgeContent.label, exact: true }).waitFor();
        const next = () => button(ru.boards.nextStep).tap();
        let text = "",
          part = 0;
        while (await panel.getByRole("heading", { name: edgeContent.label, exact: true }).count()) {
          const frame = await checkFrame(mobile, panel);
          if (width === 320)
            assert(
              await panel.evaluate((el) => el.classList.contains("is-roomy")),
              "Narrow portrait uses the available reading area",
            );

          assert(
            await panel.evaluate((el) => {
              const box = el.getBoundingClientRect();
              const crosses = (a, b) =>
                a.left < b.right - 1 &&
                a.right > b.left + 1 &&
                a.top < b.bottom - 1 &&
                a.bottom > b.top + 1;
              const controls = [
                ...document.querySelectorAll(
                  ".s-work__bar,.s-work__steps,.s-zoom-controls,.s-work__outline",
                ),
              ];
              const zoom = document.querySelector(".s-zoom-controls")?.getBoundingClientRect();
              const steps = document.querySelector(".s-work__steps")?.getBoundingClientRect();
              return (
                controls.every((control) => {
                  const r = control.getBoundingClientRect();
                  return !crosses(box, r) && r.left >= -1 && r.right <= innerWidth + 1;
                }) &&
                (!zoom || !steps || !crosses(zoom, steps))
              );
            }),
            "Landscape paper and navigation must not overlap",
          );

          assert.equal(
            await panel.locator(".s-inspector__subtitle").textContent(),
            fromLabel + " → " + toLabel,
          );
          assert(
            await panel.evaluate((el) => {
              const box = el.getBoundingClientRect();
              const header = [...el.querySelectorAll("h2,.s-inspector__subtitle")];
              return header.every((h) => {
                const range = document.createRange();
                range.selectNodeContents(h);
                return [...range.getClientRects()].every(
                  (r) =>
                    r.left >= box.left - 1 &&
                    r.right <= box.right + 1 &&
                    r.top >= box.top - 1 &&
                    r.bottom <= box.bottom + 1,
                );
              });
            }),
            "Both complete labels fit",
          );
          text += frame.text;
          if (++part === 1)
            await mobile.screenshot({
              path: directory + "/boards-presentation-landscape-" + width + "x" + height + ".png",
              animations: "disabled",
            });
          assert(part < 20);
          await next();
          await settled(mobile);
        }
        assert.equal(text, edgeContent.explanation);
        await panel.getByRole("heading", { name: toLabel, exact: true }).waitFor();
        assert.deepEqual(errors, []);
        console.log("landscape edge", width, height, part, "pages");
      } finally {
        mobile.off("pageerror", record);
      }
    }

    for (const [width, height] of [
      [1440, 900],
      [1280, 720],
      [390, 844],
    ]) {
      for (const theme of ["light", "dark"]) {
        const tab = width === 390 ? mobile : page;
        await tab.setViewportSize({ width, height });
        await tab.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
        await tab.goto(origin + path);
        await tab.waitForFunction(() => window.useNuxtApp?.().isHydrating === false);
        await tab.evaluate(() => document.fonts.ready);
        const button = (name) => tab.getByRole("button", { name, exact: true });
        const next = () =>
          width === 390 ? button(ru.boards.nextStep).tap() : tab.keyboard.press("ArrowRight");
        const prev = () =>
          width === 390 ? button(ru.boards.previousStep).tap() : tab.keyboard.press("ArrowLeft");
        if (width === 390) await button(ru.boards.startExplanation).tap();
        else await tab.keyboard.press("ArrowRight");
        const panel = tab.locator(".s-work__detail.is-step");
        await panel.getByRole("heading", { name: short.label }).waitFor();
        const brief = await checkFrame(tab, panel);
        assert.equal(brief.text, short.explanation);
        assert.equal(await tab.locator(".s-work__part").count(), 0);
        await next();
        const tag = width + "x" + height + "-" + theme;
        const own = await readStep(tab, ownership, next, "ownership-" + tag);
        assert(own.pages > 1, "Keep reading type for prose and code across continuations");
        const many = await readStep(tab, long, next, "long-" + tag);
        assert(many.pages > 1, "An oversized card needs continuation frames");
        await panel.getByRole("heading", { name: done.label }).waitFor();
        await prev();
        await panel.getByRole("heading", { name: long.label }).waitFor();
        assert.equal(
          (await checkFrame(tab, panel)).text,
          many.last,
          "Back from the next step opens the final continuation",
        );
        for (let i = 1; i < many.pages; i++) await prev();
        assert.equal(
          (await checkFrame(tab, panel)).text,
          many.first,
          "Reverse navigation reaches the original first continuation",
        );
        await tab.setViewportSize({ width, height: height + 80 });
        await settled(tab);
        await panel.getByRole("heading", { name: long.label }).waitFor();
        await checkFrame(tab, panel);
        await next();
        await settled(tab);
        await checkFrame(tab, panel);
        if (width === 390 && theme === "dark") {
          const frameBefore = await checkFrame(tab, panel);
          for (const key of ["Home", "End"]) await tab.keyboard.press(key);
          assert.equal((await checkFrame(tab, panel)).text, frameBefore.text);
          await tab.keyboard.press("Escape");
          await panel.waitFor({ state: "detached" });
          await button(ru.boards.startExplanation).tap();
          await panel.getByRole("heading", { name: short.label }).waitFor();
          const pane = tab.locator(".vue-flow__pane");
          const point = await pane.evaluate((el) => {
            for (let y = 105; y < 240; y += 10)
              for (let x = 10; x < innerWidth - 10; x += 10)
                if (document.elementFromPoint(x, y) === el) return { x, y };
          });
          assert(point, "Find unobscured canvas to dismiss focus");
          await tab.touchscreen.tap(point.x, point.y);
          await panel.waitFor({ state: "detached" });
          await button(ru.board.fit).tap();
          await settled(tab);
          await tab.locator('.s-board-node[title="' + ownership.label + '"]').tap();
          const manual = tab.locator(".s-work__detail.is-manual");
          await manual.getByRole("heading", { name: ownership.label }).waitFor();
          await manual.locator('pre code span[style*="--shiki-token-keyword"]').first().waitFor();
          assert.equal(await manual.locator("pre code").textContent(), ownership.details[1].text);
          assert.equal(await manual.locator(".s-board-details > p").count(), 2);
          assert.equal(await manual.evaluate((el) => getComputedStyle(el).overflowY), "auto");
        }
        console.log(
          "presentation",
          tag,
          "ownership pages",
          own.pages,
          "oversized pages",
          many.pages,
        );
      }
    }
    // Read the same immutable snapshot anonymously without any editor UI.
    const { preview } = await (
      await request.get(origin + "/api/boards/" + board.id + "/publications")
    ).json();
    const publication = await post("/" + board.id + "/publish", {
      review: preview.review,
      confirm: true,
      acceptTerms: true,
    });
    const reader = await page
      .context()
      .browser()
      .newPage({ viewport: { width: 1280, height: 720 }, reducedMotion: "reduce" });
    try {
      await reader.goto(origin + "/ru/b/" + publication.versionId);
      await reader.waitForFunction(() => window.useNuxtApp?.().isHydrating === false);
      await reader.evaluate(() => document.fonts.ready);
      await reader.keyboard.press("ArrowRight");
      await reader.getByRole("heading", { name: short.label }).waitFor();
      const next = () => reader.keyboard.press("ArrowRight");
      await next();
      await readStep(reader, ownership, next, "public-ownership");
      await readStep(reader, long, next, "public-long");
      assert.equal(
        await reader.getByRole("button", { name: ru.boards.addCard, exact: true }).count(),
        0,
      );
    } finally {
      await reader.close();
    }
  } finally {
    await phone.close();
  }
}
