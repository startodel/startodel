import assert from "node:assert/strict";

export async function checkBoardScene({ page, visit, directory }) {
  await page.context().clearCookies({ name: "startodel-theme" });
  await page.emulateMedia({ colorScheme: "light" });
  await page.setViewportSize({ width: 1440, height: 980 });
  await visit("/design/components#specimen-board-scene");
  const specimen = page.locator("#specimen-board-scene");
  const scene = specimen.locator(".s-board-scene");
  const goal = scene.locator(".s-board-node.is-question");
  const edge = scene.getByRole("button", { name: /^Scope the search/ });
  const note = specimen.locator(".s-notice");
  const surface = () => scene.evaluate((el) => getComputedStyle(el).backgroundColor);
  const camera = () =>
    scene.locator(".vue-flow__transformationpane").evaluate((el) => el.style.transform);
  await goal.waitFor();
  await edge.waitFor();
  await page.evaluate(() => document.fonts.ready);
  await specimen.scrollIntoViewIfNeeded();
  await page.mouse.move(0, 0);
  await specimen.screenshot({ path: directory + "/board-scene.png" });
  assert.equal(await scene.locator(".s-board-node").count(), 5);
  assert.equal(await scene.locator(".s-board-edge.is-active").count(), 3);
  async function checkLanes() {
    const paths = [];
    for (const name of ["Scope the search", "Check a release", "Correct the question"]) {
      const link = scene.getByRole("button", { name });
      const line = link.locator(".s-board-edge__line");
      const mid = await line.evaluate((path) => {
        const at = (t) =>
          path.getPointAtLength(path.getTotalLength() * t).matrixTransform(path.getScreenCTM());
        // Test the rendered hit areas, including the bends and any cards in front.
        for (let i = 1; i < 20; i++) {
          const p = at(i / 20);
          if (document.elementFromPoint(p.x, p.y)?.closest(".s-board-edge") !== path.parentElement)
            return null;
        }
        const { x, y } = at(0.5);
        return { x, y };
      });
      assert(mid, name + " has an obstructed lane");
      await page.mouse.click(mid.x, mid.y);
      assert.equal(await link.getAttribute("aria-pressed"), "true");
      assert((await note.innerText()).includes(name));
      paths.push(await line.getAttribute("d"));
    }
    return paths;
  }
  await checkLanes();
  await goal.click();
  assert.match(await note.innerText(), /Explain a request/);
  const hit = edge.locator(".s-board-edge__hit");
  const stroke = () => hit.evaluate((el) => getComputedStyle(el).stroke);
  const unfocused = await stroke();
  await edge.focus();
  await page.keyboard.press("Enter");
  assert.match(await note.innerText(), /Scope the search/);
  assert.notEqual(await stroke(), unfocused);
  await goal.focus();
  await page.keyboard.press("Enter");
  assert.match(await note.innerText(), /Explain a request/);
  const light = await surface();
  const source = scene.locator(".s-board-node.is-source");
  const fixed = await source.boundingBox();
  const original = await goal.boundingBox();
  const before = await edge.locator(".s-board-edge__line").getAttribute("d");
  await page.keyboard.press("Shift+ArrowRight");
  await page.waitForFunction(
    (x) => document.querySelector(".s-board-node.is-question").getBoundingClientRect().x > x,
    original.x,
  );
  const box = await goal.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 14, box.y + box.height / 2 + 30, { steps: 8 });
  await page.mouse.up();
  const moved = await goal.boundingBox();
  assert(moved.y > box.y + 15);
  assert.notEqual(await edge.locator(".s-board-edge__line").getAttribute("d"), before);
  assert.deepEqual(await source.boundingBox(), fixed);
  const lanes = await checkLanes();
  await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "dark" });
  await page.mouse.move(0, 0);
  await specimen.screenshot({ path: directory + "/board-scene-dark.png" });
  assert.notEqual(await surface(), light);
  assert.deepEqual(await checkLanes(), lanes);
  const scale = await camera();
  await scene.locator(".s-zoom-controls button").nth(1).click();
  assert.notEqual(await camera(), scale);
  const view = await camera(),
    anchor = await goal.boundingBox();
  await specimen.getByRole("button", { name: "Add branch" }).click();
  await scene.locator(".s-board-node.is-note").waitFor();
  assert.equal(await camera(), view);
  assert.equal(await scene.locator(".s-board-node.is-outcome").count(), 1);
  assert.equal(await scene.locator(".s-board-edge.is-conditional").count(), 2);
  assert.deepEqual(await goal.boundingBox(), anchor);
  assert.deepEqual(await checkLanes(), lanes);
  await scene.locator(".s-zoom-controls button").last().click();
  await specimen.getByRole("button", { name: "Hide controls" }).click();
  assert.equal(await scene.locator(".s-zoom-controls").count(), 0);
  assert.equal(await note.count(), 0);
  await specimen.getByRole("button", { name: "Show controls" }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await visit("/ru/design/components#specimen-board-scene");
  await goal.waitFor();
  await page.evaluate(() => document.fonts.ready);
  await scene.locator(".s-zoom-controls button").last().waitFor();
  assert.equal(await scene.locator(".s-board-node").count(), 5);
  assert.match(await goal.innerText(), /Пояснение/);
  const mobileGoal = await goal.boundingBox();
  const bounds = await scene.boundingBox();
  assert(mobileGoal.x >= bounds.x && mobileGoal.x + mobileGoal.width <= bounds.x + bounds.width);
  await specimen.scrollIntoViewIfNeeded();
  assert(await scene.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
  await specimen.screenshot({ path: directory + "/board-scene-mobile.png" });
}
