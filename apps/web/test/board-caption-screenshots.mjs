import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import en from "../i18n/locales/en.json" with { type: "json" };
import ru from "../i18n/locales/ru.json" with { type: "json" };

// Inspect the rendered SVG, including rounded corners and the actual font.
// An opaque rectangle over a crossing must fail just like bare text would.
async function checkCaptionBounds(page, labels) {
  const captions = page.locator(".s-board-edge__caption");
  assert.deepEqual(await captions.locator("text").allTextContents(), labels);
  const result = await captions.evaluateAll((groups) => {
    const boxes = Array.from(
      document.querySelectorAll(".s-board-node, .s-board-edge > path[transform]"),
      (el) => el.getBoundingClientRect(),
    );
    const paths = Array.from(document.querySelectorAll(".s-board-edge__line"), (path) => {
      const matrix = path.getScreenCTM();
      const length = path.getTotalLength();
      return Array.from({ length: Math.ceil(length / 2) }, (_, i) =>
        path.getPointAtLength(2 * i).matrixTransform(matrix),
      );
    });
    return groups.map((group) => {
      const rect = group.querySelector("rect");
      const r = rect.getBoundingClientRect();
      const t = group.querySelector("text").getBoundingClientRect();
      const clear = !boxes.some(
        (b) => r.right > b.left && r.left < b.right && r.top < b.bottom && r.bottom > b.top,
      );
      boxes.push(r);
      const zoom = rect.getScreenCTM().a;
      const stroke = paths.some((points) =>
        points.some(
          (p) =>
            p.x > r.left - 5 * zoom &&
            p.x < r.right + 5 * zoom &&
            p.y > r.top - 5 * zoom &&
            p.y < r.bottom + 5 * zoom,
        ),
      );
      const hit =
        document
          .elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
          ?.closest(".s-board-edge") === group.parentElement;
      return {
        clear,
        stroke,
        hit,
        padded: t.left > r.left && t.right < r.right && t.top > r.top && t.bottom < r.bottom,
        visible: r.left > 0 && r.right < innerWidth && r.top > 0 && r.bottom < innerHeight,
      };
    });
  });
  for (const item of result)
    assert.deepEqual(item, { clear: true, stroke: false, hit: true, padded: true, visible: true });
}

export async function checkBoardCaptions({ page, post, visit, screen }) {
  const content = (label) => ({ label, explanation: "A → B", evidence: { kind: "editorial" } });
  const card = (id, x, y, kind = "step") => ({
    op: "addNode",
    id,
    x,
    y,
    kind,
    content: content(id.toUpperCase()),
  });
  const link = (from, to, label) => ({
    op: "addEdge",
    from,
    to,
    id: from + to,
    kind: "conditional",
    content: content(label),
  });
  async function create(nodes, edges) {
    const { id } = await post("", { name: "A → B", requestId: randomUUID() });
    for (const [baseRevision, ops] of [
      [...nodes, ...edges],
      nodes.map(({ id }) => ({ op: "resizeNode", id, width: 214, height: 116 })),
    ].entries())
      await post("/" + id + "/changes", { requestId: randomUUID(), baseRevision, ops });
    return id;
  }
  const buttons = page.locator(".s-board-edge");
  async function select(index, label, key) {
    const edge = buttons.nth(index);
    const name = await edge.getAttribute("aria-label");
    assert(name.startsWith(label));
    assert.equal(await edge.locator("title").textContent(), name);
    assert.equal(await edge.locator("[tabindex]").count(), 0);
    if (key) await edge.press(key);
    else await edge.locator(".s-board-edge__caption").click();
    await edge.and(page.locator('[aria-pressed="true"]')).waitFor();
    const subtitle = page.locator(".s-inspector__subtitle");
    await subtitle.waitFor();
    assert.equal(await subtitle.textContent(), label);
    await page.keyboard.press("Escape");
    await subtitle.waitFor({ state: "hidden" });
  }
  const cards = [
    card("a", 0, 0, "decision"),
    card("b", 280, 0),
    card("c", 560, 0, "outcome"),
    card("d", 840, 0, "outcome"),
  ];
  for (const [copy, labels] of [
    [ru, ["Хочешь ближе к железу?", "Хочешь делать инструменты?"]],
    [en, ["Closer to the hardware?", "Prefer building tools?"]],
  ]) {
    const nodes = cards.slice();
    const edges = [link("a", "c", labels[0]), link("a", "d", labels[1])];
    if (copy === en) {
      // A perpendicular wire through the old midpoint leaves room on both sides.
      nodes.push(card("p", 418, -240), card("q", 418, 240));
      edges.push(link("p", "q", "Other path"));
    }
    const id = await create(nodes, edges);
    const fit = page.getByRole("button", { name: copy.board.fit, exact: true });
    for (const [width, height, theme] of [
      [1280, 720, "light"],
      [390, 844, "dark"],
    ]) {
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
      await visit((copy === ru ? "/ru" : "") + "/boards/" + id);
      await buttons.nth(edges.length - 1).waitFor();
      await page.evaluate(() => document.fonts.ready);
      await fit.click();
      await screen("captions-" + (copy === ru ? "ru" : "en") + "-" + width + "-" + theme);
      await checkCaptionBounds(page, labels);
      await page.getByRole("button", { name: copy.board.zoomOut, exact: true }).click();
      await checkCaptionBounds(page, labels);
      await fit.click();
      await select(0, labels[0]);
      await select(1, labels[1], "Enter");
    }
  }
  const wrapped = "Данные готовы для следующей попытки?";
  const dense = "Проверить результаты предыдущей попытки перед продолжением?";
  const id = await create(
    [cards[0], card("b", 470, 0, "outcome"), card("c", 0, 240), card("d", 370, 240, "outcome")],
    [link("a", "b", wrapped), link("c", "d", dense)],
  );
  await visit("/ru/boards/" + id);
  await buttons.nth(1).waitFor();
  await page.evaluate(() => document.fonts.ready);
  await page.getByRole("button", { name: ru.board.fit, exact: true }).click();
  await screen("captions-wrap-390-dark");
  await checkCaptionBounds(page, [wrapped]);
  assert.equal(await buttons.first().locator("tspan").count(), 2);
  await select(1, dense, "Space");
}
