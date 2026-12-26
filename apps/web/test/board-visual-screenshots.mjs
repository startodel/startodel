import { boardVisualText } from "../../../packages/core/src/board-visual.ts";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const pair = {
  type: "measure",
  variant: "pair",
  items: [
    { label: "Ускорение", value: 4, unit: "×", context: "Было 12 секунд, стало 3." },
    { label: "Размер файла", value: -75, unit: "%", context: "Было 8 МБ, стало 2 МБ." },
  ],
};
const bars = {
  type: "measure",
  variant: "bars",
  unit: "мс",
  items: [
    { label: "Сервер", value: 38 },
    { label: "Сеть", value: 44 },
    { label: "Браузер", value: 18 },
  ],
};
const dense = {
  ...bars,
  items: Array.from({ length: 5 }, (_, i) => ({
    label: String(i) + "Ж".repeat(47),
    value: 92 - i,
  })),
};
const change = {
  type: "compare",
  variant: "before-after",
  before: "К каждому письму прилагали копию.",
  after: "В письме одна ссылка на черновик.",
};
const options = {
  type: "compare",
  variant: "options",
  items: [
    { label: "Массив", text: "Сохранить порядок." },
    { label: "Map", text: "Найти по ключу." },
    { label: "Set", text: "Проверить наличие." },
  ],
};
const lookup = { ...options, items: options.items.slice(1) };
const tradeoff = {
  type: "compare",
  variant: "tradeoff",
  benefit: "Забрать по пути с работы.",
  limitation: "Успеть до закрытия.",
};
const matrix = {
  type: "tabular",
  variant: "matrix",
  heading: "Условие",
  columns: ["Курьер", "ПВЗ"],
  rows: [
    { label: "На дом", cells: [{ text: "Да", tone: "positive" }, { text: "Нет" }] },
    { label: "Самовывоз", cells: [{ text: "Нет" }, { text: "До 20:00", tone: "caution" }] },
  ],
};
const table = {
  type: "tabular",
  variant: "table",
  heading: "Файл",
  columns: [
    { label: "До", unit: "МБ" },
    { label: "После", unit: "МБ" },
  ],
  rows: [
    { label: "Карта", values: [8, 2] },
    { label: "Фото", values: [6, 5.5] },
    { label: "Текст", values: [2, 0.25] },
  ],
};
const fields = {
  type: "tabular",
  variant: "key-value",
  items: [
    { label: "Статус", text: "200 OK" },
    { label: "Тип", text: "application/json" },
    { label: "Тело", text: '{"ok":true}' },
  ],
};
const crowded = {
  ...matrix,
  columns: ["A", "B", "C"].map((c) => c.repeat(48)),
  rows: [0, 1, 2].map((i) => ({
    label: String(i) + "Я".repeat(47),
    cells: [0, 1, 2].map((j) => ({ text: i + ":" + j + "<img src=x>".padEnd(45, "Ж") })),
  })),
};
const contrasts = [
  {
    label: "Одна версия документа",
    explanation: "Как изменился обмен правками.",
    details: [change],
  },
  {
    label: "Какую структуру выбрать?",
    explanation: "Выбор зависит от операции.",
    details: [options],
  },
  {
    label: "Как организовать поиск?",
    explanation: "Нужно значение или сам факт наличия?",
    details: [lookup],
  },
  {
    label: "Стоит ли выбрать ПВЗ?",
    explanation: "Пункт выдачи рядом с метро.",
    details: [tradeoff],
  },
  {
    label: "Как получить заказ?",
    explanation: "Пример правил одного магазина.",
    details: [matrix],
  },
  {
    label: "Что изменилось после сжатия?",
    explanation: "Пример для трёх файлов.",
    details: [table],
  },
  { label: "Из чего состоит ответ HTTP?", explanation: "Поля одного ответа.", details: [fields] },
  {
    label: "Самовывоз после работы",
    explanation: "Пример для ПВЗ у метро.",
    details: [matrix, tradeoff],
  },
  { label: "Dense grid", explanation: "Every cell counts.", details: [crowded] },
];

// Read native headers back with the cells they label. Paginated plain text
// must convey the same information in the same order, even for two blocks.
async function checkContrasts({ tab, panel, owner, width, tag, settle, directory }) {
  const roles = owner
    ? { before: "До", after: "После", benefit: "Преимущество", limitation: "Ограничение" }
    : { before: "Before", after: "After", benefit: "Benefit", limitation: "Limitation" };
  for (const { label, details } of contrasts) {
    const heading = panel.getByRole("heading", { name: label, exact: true });
    await heading.waitFor();
    const expected = details
      .map((block) => boardVisualText(block, owner ? "ru" : "en", (key) => roles[key]))
      .join("");
    const variants = details.map((d) => d.variant);
    const pattern = details[0];
    const name = pattern === crowded ? "dense" : pattern === lookup ? "lookup" : variants.join("-");
    const native = [];
    let actual = "";
    for (let part = 0; part < 40 && (await heading.count()); part++) {
      await checkFrame(panel);
      assert.equal(
        await panel.locator(".s-board-details :is(button,a,input,img,script,[tabindex])").count(),
        0,
      );
      if (width >= 1280 && name !== "dense") assert.equal(part, 0, tag + " split " + name);
      const blocks = await panel.locator(".s-board-details > *").evaluateAll((elements) =>
        elements.map((el) => {
          const variant = el.dataset.variant;
          if (!variant) return { text: el.textContent };
          const grid = el.querySelector("table");
          const target = el.querySelector(".s-board-visual__compare > div") ?? el.firstElementChild;
          const animation = getComputedStyle(target).animationName;
          const aligned = [...el.querySelectorAll("table,th,td,dt,dd")].every(
            (cell) =>
              cell.scrollWidth <= cell.clientWidth + 1 &&
              cell.scrollHeight <= cell.clientHeight + 1,
          );
          if (!grid)
            return {
              variant,
              animation,
              aligned,
              text: [...el.querySelectorAll("dt")]
                .map((dt) => dt.textContent + " — " + dt.nextElementSibling.textContent)
                .join("\n"),
            };
          const headings = [...grid.querySelectorAll("thead th[scope=col]")].map(
            (el) => el.textContent,
          );
          const text = [...grid.querySelectorAll("tbody tr")]
            .map((row) =>
              [...row.querySelectorAll("th[scope=row],td")]
                .map((cell, i) => headings[i] + " — " + cell.textContent)
                .join(" · "),
            )
            .join("\n");
          return { variant, animation, aligned, text };
        }),
      );
      for (const block of blocks) {
        actual += block.text;
        if (block.variant) {
          native.push(block.variant);
          assert.equal(block.aligned, true, tag + " overflow " + name);
          assert.equal(block.animation === "none", !owner, tag + " motion " + name);
        }
      }
      if (pattern.variant === "options" && blocks.some((block) => block.variant)) {
        const tiles = await panel.locator(".s-board-visual__compare > div").evaluateAll((items) =>
          items.map((el) => {
            const style = getComputedStyle(el);
            return {
              top: el.offsetTop,
              left: el.offsetLeft,
              width: el.offsetWidth,
              height: el.offsetHeight,
              border: style.borderWidth,
              surface: style.backgroundColor,
            };
          }),
        );
        assert.equal(tiles.length, pattern.items.length);
        for (const [i, tile] of tiles.entries()) {
          assert.equal(tile.border, "1px");
          assert.notEqual(tile.surface, "rgba(0, 0, 0, 0)");
          if (i === 0) continue;
          const prev = tiles[i - 1];
          assert(Math.abs(tile.width - prev.width) <= 1);
          if (width >= 1280) {
            assert.equal(tile.top, prev.top);
            assert(tile.left > prev.left + prev.width);
          } else if (width <= 390) {
            assert.equal(tile.left, prev.left);
            assert(tile.top > prev.top + prev.height);
          }
        }
      }
      if (
        owner &&
        name !== "dense" &&
        (width === 1280 || width === 390 || (width === 320 && name === "matrix-tradeoff"))
      )
        await tab.screenshot({
          path: directory + "/" + tag + "-" + name + "-" + part + ".png",
          animations: "disabled",
        });
      await tab.keyboard.press("ArrowRight");
      await settle();
    }
    assert.equal(actual, expected, tag + " reading " + name);
    if (width >= 390 && name !== "dense") assert.deepEqual(native, variants, tag + " " + name);
    if (width === 320 && name === "dense") assert.deepEqual(native, []);
  }
}

const items = [
  {
    label: "Сколько продержится датчик?",
    explanation: "Условный пример. Датчик тратит заряд только при замере.",
    details: [
      {
        type: "measure",
        variant: "fact",
        label: "Одного заряда хватит на",
        value: 60,
        unit: "дней",
        context: "При одном замере в час.",
      },
    ],
  },
  {
    label: "Передача быстрее, трафика меньше",
    explanation: "Два результата сжатия одного файла.",
    details: [pair],
  },
  // Different cards, identical visual variant and row keys.
  ...["Куда ушли 100 мс?", "Повторный замер"].map((label) => ({
    label,
    explanation: "Условный замер трёх последовательных этапов.",
    details: [
      bars,
      { type: "paragraph", text: "Сеть заняла больше всего времени. Начнём исследование с неё." },
    ],
  })),
  ...contrasts,
  {
    label: "Limits",
    explanation: "All labels must survive.",
    details: [
      dense,
      {
        type: "measure",
        variant: "fact",
        label: "<img src=x onerror=alert(1)>",
        value: 0.125,
        unit: "ms",
        context: "<script>throw 1</script>",
      },
    ],
  },
];

async function checkFrame(panel) {
  const fit = await panel.evaluate((el) => {
    const paper = el.getBoundingClientRect();
    const text = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    while (text.nextNode()) {
      if (!text.currentNode.textContent.trim()) continue;
      range.selectNodeContents(text.currentNode);
      for (const r of range.getClientRects()) {
        if (
          r.left < paper.left - 1 ||
          r.right > paper.right + 1 ||
          r.top < paper.top - 1 ||
          r.bottom > paper.bottom + 1
        )
          return text.currentNode.textContent;
      }
    }
    return (
      el.scrollHeight <= el.clientHeight + 1 &&
      el.scrollWidth <= el.clientWidth + 1 &&
      el.scrollTop === 0
    );
  });
  assert.equal(fit, true);
}

export async function checkBoardVisuals({ page, origin, publicOrigin, directory }) {
  const request = page.context().request;
  const send = async (path, data) => {
    const response = await request.post(origin + "/api/boards" + path, {
      data,
      headers: { origin: publicOrigin },
    });
    assert.equal(response.status(), 200, await response.text());
    return response.json();
  };
  const { id } = await send("", { name: "Примеры для презентации", requestId: randomUUID() });
  const { token } = await (
    await request.post(origin + "/api/mcp-tokens", {
      data: { name: "Board visuals" },
      headers: { origin: publicOrigin },
    })
  ).json();
  const call = async (name, args = {}) => {
    const response = await fetch(origin + "/mcp", {
      method: "POST",
      headers: {
        authorization: "Bearer " + token,
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name, arguments: { boardId: id, ...args } },
      }),
    });
    const { result } = await response.json();
    assert(!result.isError, result.content[0].text);
    return result.structuredContent;
  };
  const batch = {
    baseRevision: 0,
    requestId: randomUUID(),
    ops: items.flatMap((content, i) => [
      {
        op: "addNode",
        id: "n" + i,
        kind: "finding",
        content: { ...content, evidence: { kind: "editorial" } },
      },
      { op: "addFocusStep", id: "s" + i, targetId: "n" + i, label: content.label },
    ]),
  };
  const rehearsal = await call("apply_board_ops", { ...batch, dryRun: true });
  assert.equal(rehearsal.writeBlocked, null);
  assert.equal((await call("get_board")).revision, 0);
  assert.equal((await call("apply_board_ops", batch)).revision, 1);
  const { layout } = await call("get_board_review", { layout: { width: 1280, height: 720 } });
  assert.equal(
    layout.focus.totalBodyChars,
    rehearsal.items.reduce((sum, item) => sum + item.bodyChars, 0),
  );
  const { preview } = await (
    await request.get(origin + "/api/boards/" + id + "/publications")
  ).json();
  const { versionId } = await send("/" + id + "/publish", {
    review: preview.review,
    confirm: true,
    acceptTerms: true,
  });
  const guest = await page.context().browser().newPage({ reducedMotion: "reduce" });
  const errors = [];
  guest.on("pageerror", (error) => errors.push(error.message));
  try {
    for (const tab of [page, guest]) {
      const owner = tab === page;
      for (const [width, height] of [
        [320, 568],
        [1280, 720],
        [390, 844],
      ]) {
        for (const theme of ["light", "dark"]) {
          const tag = "measures-" + (owner ? "owner" : "guest") + "-" + width + "-" + theme;
          await tab.setViewportSize({ width, height });
          await tab.emulateMedia({
            colorScheme: theme,
            reducedMotion: owner ? "no-preference" : "reduce",
          });
          await tab.goto(origin + (owner ? "/ru/boards/" + id : "/b/" + versionId));
          await tab.waitForFunction(() => window.useNuxtApp?.().isHydrating === false);
          await tab.evaluate(() => document.fonts.ready);
          await tab.keyboard.press("ArrowRight");
          const panel = tab.locator(".s-work__detail.is-step");
          const settle = async () =>
            tab.evaluate(async () => {
              await new Promise(requestAnimationFrame);
              await new Promise(requestAnimationFrame);
            });
          let chartStart;
          for (const [i, variant] of ["fact", "pair", "bars", "bars"].entries()) {
            await panel.getByRole("heading", { name: items[i].label }).waitFor();
            await settle();
            const visual = panel.locator('.s-board-visual[data-variant="' + variant + '"]');
            let rendered = 0;
            let fallback = "";
            for (let part = 0; part < 8; part++) {
              if (!(await panel.getByRole("heading", { name: items[i].label }).count())) break;
              await checkFrame(panel);
              if (width >= 1280) assert.equal(part, 0, tag + " split " + variant);
              if (await visual.count()) {
                rendered++;
                assert.equal(await visual.locator("button,input,a").count(), 0);
                const target = visual
                  .locator(variant === "bars" ? ".s-board-visual__track > span" : ".s-stat")
                  .first();
                const animation = await target.evaluate((el) => getComputedStyle(el).animationName);
                assert.equal(animation === "none", !owner);
                if (variant === "pair") {
                  const metrics = await visual.locator(".s-stat").evaluateAll((cards) =>
                    cards.map((card) => {
                      const style = getComputedStyle(card);
                      return {
                        border: style.borderWidth,
                        surface: style.backgroundColor,
                        value: getComputedStyle(card.querySelector(".s-stat__value")).color,
                        ink: getComputedStyle(card.querySelector(".s-stat__unit")).color,
                        delay: style.animationDelay,
                      };
                    }),
                  );
                  assert.equal(metrics.length, 2);
                  for (const metric of metrics) {
                    assert.equal(metric.border, "1px");
                    assert.notEqual(metric.surface, "rgba(0, 0, 0, 0)");
                  }
                  assert.notEqual(metrics[0].value, metrics[0].ink);
                  assert.equal(metrics[1].value, metrics[1].ink);
                  assert.equal(metrics[1].delay, owner ? "0.035s" : "0s");
                }
                if (variant === "bars") {
                  const start = await target.evaluate(async (el) => {
                    const [entry] = el.getAnimations();
                    if (!entry) return null;
                    await entry.ready;
                    return entry.startTime;
                  });
                  if (owner) {
                    assert.equal(typeof start, "number");
                    if (chartStart !== undefined)
                      assert(start > chartStart, tag + " reused bar animation");
                    chartStart = start;
                  } else assert.equal(start, null);
                  assert.deepEqual(await visual.locator("dt").allTextContents(), [
                    "Сеть",
                    "Сервер",
                    "Браузер",
                  ]);
                  const lengths = await visual
                    .locator(".s-board-visual__track > span")
                    .evaluateAll((els) =>
                      els.map(
                        (el) =>
                          el.getBoundingClientRect().width /
                          el.parentElement.getBoundingClientRect().width,
                      ),
                    );
                  for (const [n, v] of [44, 38, 18].entries())
                    assert(Math.abs(lengths[n] - v / 44) < 0.002);
                }
                if (i < 3 && owner && width !== 320)
                  await tab.screenshot({
                    path: directory + "/" + tag + "-" + variant + ".png",
                    animations: "disabled",
                  });
              }
              fallback += await panel
                .locator(".s-board-details > p")
                .evaluateAll((els) => els.map((el) => el.textContent).join(""));
              await tab.keyboard.press("ArrowRight");
              await settle();
            }
            if (width === 320 && !rendered) {
              const expected = {
                fact: "Одного заряда хватит на — 60 дней · При одном замере в час.",
                pair: "Ускорение — 4 × · Было 12 секунд, стало 3.\nРазмер файла — -75 % · Было 8 МБ, стало 2 МБ.",
                bars: "Сеть — 44 мс\nСервер — 38 мс\nБраузер — 18 мс",
              };
              assert(fallback.startsWith(expected[variant]), tag + " " + variant + " " + fallback);
            } else assert.equal(rendered, 1, tag + " " + variant);
            if (variant === "bars") assert(fallback.endsWith(items[i].details[1].text));
          }
          await checkContrasts({ tab, panel, owner, width, tag, settle, directory });
          await panel.getByRole("heading", { name: "Limits" }).waitFor();
          let all = "";
          for (let i = 0; i < 30; i++) {
            await settle();
            await checkFrame(panel);
            assert.equal(await panel.locator("img,script,svg:not(.s-icon),a").count(), 0);
            const delays = await panel
              .locator(".s-board-visual__track > span")
              .evaluateAll((els) => els.map((el) => getComputedStyle(el).animationDelay));
            if (delays.length) {
              assert.deepEqual(
                delays,
                owner ? ["0s", "0.035s", "0.07s", "0.07s", "0.07s"] : Array(5).fill("0s"),
              );
            }
            all += await panel
              .locator(".s-board-details")
              .evaluateAll((els) => els.map((el) => el.textContent).join(""));
            const part = (await tab.locator(".s-work__steps").innerText()).match(
              /(\d+)\s*\/\s*(\d+)\s*$/,
            );
            assert(part);
            if (part[1] === part[2]) break;
            await tab.keyboard.press("ArrowRight");
          }
          for (const row of dense.items) assert.equal(all.split(row.label).length, 2);
          assert(all.includes("<img src=x onerror=alert(1)>"));
          assert(all.includes(owner ? "0,125" : "0.125"));
          assert(all.includes("<script>throw 1</script>"));
          if (!owner) assert.equal(await tab.locator(".s-work__add").count(), 0);
          if (width === 320 && theme === "light") {
            // The last detail follows a long measurement paginated as text.
            // Returning to native bars on a wide screen must retain this detail.
            await tab.setViewportSize({ width: 1920, height: 1080 });
            await settle();
            await panel.locator('.s-board-visual[data-variant="fact"]').waitFor();
            await checkFrame(panel);
            assert.match(await panel.innerText(), /throw 1/);
            await tab.keyboard.press("ArrowLeft");
            await settle();
            await checkFrame(panel);
          }
          console.log("PASS", tag);
        }
      }
    }
  } finally {
    await guest.close();
  }
  assert.deepEqual(errors, []);
}
