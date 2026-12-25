import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import ru from "../i18n/locales/ru.json" with { type: "json" };

// Three inputs share two destinations. Previously all five arrows occupied two ports.
export async function checkSharedRoutes({ page, post, visit, screen }) {
  const { id } = await post("", { name: "Как проверить решение?", requestId: randomUUID() });
  const content = (label) => ({
    label,
    explanation: "Проверить на данных",
    evidence: { kind: "editorial" },
  });
  const nodes = [
    ["a", 0, 0, "Пример"],
    ["b", 0, 180, "Гипотеза"],
    ["c", 560, 0, "Вывод"],
    ["d", 560, 180, "Проверка"],
    ["e", 0, 360, "Расчёт"],
  ].map(([id, x, y, label]) => ({
    op: "addNode",
    id,
    x,
    y,
    kind: id === "c" ? "outcome" : id === "d" ? "decision" : "step",
    content: content(label),
  }));
  const edges = ["ac", "bc", "ec", "ed", "bd"].map((id, i) => ({
    op: "addEdge",
    id,
    from: id[0],
    to: id[1],
    kind: i % 2 ? "parallel" : "sequence",
    content: content(["Иллюстрация", "Обоснование", "Результат", "Сверка", "Условие"][i]),
  }));
  for (const [baseRevision, ops] of [
    [0, [...nodes, ...edges]],
    [1, nodes.map(({ id }) => ({ op: "resizeNode", id, width: 214, height: 116 }))],
  ])
    await post("/" + id + "/changes", { requestId: randomUUID(), baseRevision, ops });
  for (const [width, height, theme] of [
    [1280, 720, "light"],
    [390, 844, "dark"],
  ]) {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    await visit("/ru/boards/" + id);
    await page.locator(".s-board-edge").nth(4).waitFor();
    await page.getByRole("button", { name: ru.board.fit, exact: true }).click();
    await screen("routes-" + width + "-" + theme);
    const arrows = await checkArrowheads(page);
    const { hitX, hitY } = arrows[2];
    await page.mouse.click(hitX, hitY);
    await page.locator(".s-board-edge").nth(2).and(page.locator('[aria-pressed="true"]')).waitFor();
  }
  await checkStack({ page, post, visit, screen });
  return id;
}

// The front card and the two solid backing papers have different silhouettes.
async function checkStack({ page, post, visit, screen }) {
  const { id } = await post("", { name: "Сопоставить наблюдения", requestId: randomUUID() });
  const content = (label) => ({
    label,
    explanation: "Сравнить данные",
    evidence: { kind: "editorial" },
  });
  const nodes = [
    ["pages", 0, 0, "Наблюдение"],
    ["e", 468, 0, "Справа"],
    ["n", 0, -275, "Сверху"],
    ["w", -468, 0, "Слева"],
    ["s", 0, 275, "Снизу"],
  ].map(([id, x, y, label]) => ({
    op: "addNode",
    id,
    x,
    y,
    kind: id === "pages" ? "finding" : "step",
    content: content(label),
  }));
  const edges = nodes.slice(1).map(({ id, content }) => ({
    op: "addEdge",
    id: "edge-" + id,
    from: id,
    to: "pages",
    kind: "parallel",
    content,
  }));
  for (const [baseRevision, ops] of [
    [...nodes, ...edges],
    nodes.map(({ id }) => ({ op: "resizeNode", id, width: 214, height: 116 })),
  ].entries())
    await post("/" + id + "/changes", { requestId: randomUUID(), baseRevision, ops });
  await page.setViewportSize({ width: 1280, height: 720 });
  await visit("/ru/boards/" + id);
  const tips = page.locator(".s-board-edge__tip");
  await tips.nth(3).waitFor();
  await page.getByRole("button", { name: ru.board.fit, exact: true }).click();
  await screen("parallel-pages");
  const geometry = await tips.evaluateAll((tips) =>
    tips.map((tip) => {
      const group = tip.parentElement;
      const end = (selector) => {
        const path = group.querySelector(selector);
        const { x, y } = path.getPointAtLength(path.getTotalLength());
        return [x, y];
      };
      const head = tip.transform.baseVal.getItem(0).matrix;
      const style = getComputedStyle(tip);
      return [
        end(".s-board-edge__hit"),
        [head.e, head.f],
        end(".s-board-edge__line"),
        style.fill === getComputedStyle(group).color &&
          style.stroke === "none" &&
          style.pointerEvents === "none" &&
          group.querySelector("circle")?.getAttribute("r") === "3.5",
      ];
    }),
  );
  assert.deepEqual(geometry, [
    [[214, 58], [226, 58], [238, 58], true],
    [[107, 0], [107, -12], [107, -24], true],
    [[0, 58], [0, 58], [-12, 58], true],
    [[107, 116], [107, 116], [107, 128], true],
  ]);
  const east = page.locator(".s-board-edge").first();
  for (const key of [null, "Enter", "Space"]) {
    if (key) await east.press(key);
    else {
      const box = await tips.first().boundingBox();
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    }
    await east.and(page.locator('[aria-pressed="true"]')).waitFor();
    await page.keyboard.press("Escape");
    await east.and(page.locator('[aria-pressed="false"]')).waitFor();
  }
}

export async function checkArrowheads(page) {
  // The full hit path still reaches the canonical port for every relation.
  const arrows = await page.locator(".s-board-edge__hit").evaluateAll((lines) => {
    const face = document.querySelector(".as-decision .s-board-node__face path");
    const pill = document.querySelector(".as-outcome").getBoundingClientRect();
    const samples = lines.map((line) =>
      Array.from({ length: Math.floor(line.getTotalLength() / 2) }, (_, i) =>
        line.getPointAtLength(2 * i),
      ),
    );
    return lines.map((line, index) => {
      const group = line.parentElement;
      const end = line.getTotalLength();
      const tip = line.getPointAtLength(end);
      const screenTip = tip.matrixTransform(line.getScreenCTM());
      const radius = pill.height / 2;
      const onOutline =
        screenTip.y < pill.bottom
          ? Math.abs(
              Math.hypot(screenTip.x - pill.left - radius, screenTip.y - pill.top - radius) -
                radius,
            ) < 0.1
          : face.isPointInStroke(screenTip.matrixTransform(face.getScreenCTM().inverse()));
      const hit = line.getPointAtLength(end - 56).matrixTransform(line.getScreenCTM());
      // Ignore a single crossing but reject a shared run on the rendered curves.
      let consecutive = 0;
      const shared = samples[index].some((p) => {
        const near = samples.some(
          (other, i) =>
            i !== index &&
            other.some((q) => Math.abs(q.x - p.x) < 1.1 && Math.abs(q.y - p.y) < 1.1),
        );
        consecutive = near ? consecutive + 1 : 0;
        return consecutive >= 4;
      });
      const matrix = group.querySelector("path[transform]").transform.baseVal;
      const translation = matrix.getItem(0).matrix;
      const tangent = line.getPointAtLength(end - 4);
      const rail = group.querySelector(".s-board-edge__line");
      const paint = rail.getAttribute("d");
      const base = line.getPointAtLength(end - 12);
      const finish = rail.getPointAtLength(rail.getTotalLength());
      const painted = group.classList.contains("is-parallel")
        ? group.querySelector(".s-board-edge__gap").getAttribute("d") === paint &&
          group.querySelector(".s-board-edge__tip").getAttribute("d") === "M0 0L-12 -6V6Z" &&
          Math.abs(end - rail.getTotalLength() - 12) < 0.01 &&
          Math.hypot(finish.x - base.x, finish.y - base.y) < 0.01
        : paint === line.getAttribute("d") &&
          group.querySelector("path[transform]").getAttribute("d") === "M-10 -5L-2 0L-10 5";
      return {
        x: tip.x,
        y: tip.y,
        onOutline,
        shared,
        hitX: hit.x,
        hitY: hit.y,
        hit: document.elementFromPoint(hit.x, hit.y)?.closest(".s-board-edge") === group,
        painted,
        aligned:
          Math.hypot(translation.e - tip.x, translation.f - tip.y) < 0.01 &&
          Math.abs(matrix.getItem(1).matrix.a - (tip.x - tangent.x) / 4) < 0.01 &&
          Math.abs(matrix.getItem(1).matrix.b - (tip.y - tangent.y) / 4) < 0.01,
      };
    });
  });
  assert.equal(arrows.length, 5);
  for (const arrow of arrows) {
    assert(
      !arrow.shared && arrow.onOutline && arrow.hit && arrow.painted && arrow.aligned,
      JSON.stringify(arrow),
    );
    for (const other of arrows)
      if (arrow !== other) assert(Math.hypot(arrow.x - other.x, arrow.y - other.y) >= 16);
  }
  return arrows;
}
