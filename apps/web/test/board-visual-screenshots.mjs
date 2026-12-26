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
  const { id } = await send("", { name: "Примеры измерений", requestId: randomUUID() });
  const { token } = await (
    await request.post(origin + "/api/mcp-tokens", {
      data: { name: "Measures" },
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
