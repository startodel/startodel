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
  return id;
}

export async function checkArrowheads(page) {
  const arrows = await page.locator(".s-board-edge__line").evaluateAll((lines) => {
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
      return {
        x: tip.x,
        y: tip.y,
        onOutline,
        shared,
        hitX: hit.x,
        hitY: hit.y,
        hit: document.elementFromPoint(hit.x, hit.y)?.closest(".s-board-edge") === group,
        samePath:
          group.querySelector(".s-board-edge__hit").getAttribute("d") === line.getAttribute("d"),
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
      !arrow.shared && arrow.onOutline && arrow.hit && arrow.samePath && arrow.aligned,
      JSON.stringify(arrow),
    );
    for (const other of arrows)
      if (arrow !== other) assert(Math.hypot(arrow.x - other.x, arrow.y - other.y) >= 16);
  }
  return arrows;
}
