import { exerciseV2 } from "./exercise-v2.ts";
import { fixtureIdentity } from "../../../packages/db/test/fixture-identity.ts";
import assert from "node:assert/strict";
import en from "../i18n/locales/en.json" with { type: "json" };
import ru from "../i18n/locales/ru.json" with { type: "json" };
import { checkCascade } from "./cascade.mjs";

export async function checkReadingSurfaces(page) {
  const { dark, cards, code } = await page.locator(".lesson").evaluate((lesson) => {
    const fills = (selector) =>
      [...lesson.querySelectorAll(selector)].map((el) => getComputedStyle(el).backgroundColor);
    const theme = document.documentElement.dataset.theme;
    return {
      dark: theme ? theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches,
      cards: fills(".s-block, .s-quiz:not(.s-quiz--embedded), .s-exercise, .s-video__frame"),
      code: fills(".s-code"),
    };
  });
  assert.ok(cards.length && code.length);
  assert.deepEqual([...new Set(cards)], [dark ? "rgb(36, 34, 31)" : "rgb(255, 255, 255)"]);
  assert.deepEqual([...new Set(code)], [dark ? "rgb(24, 23, 22)" : "rgb(246, 245, 243)"]);
}

async function checkBlockIndex(page, shot, locale, reader) {
  const name = locale === "ru" ? "Блоки урока" : "Lesson Blocks";
  const trigger = page.getByRole("button", { name: new RegExp(name) });
  assert.ok(await trigger.isVisible(), "A long Lesson has a mobile Block index");
  assert.equal(await trigger.getAttribute("aria-expanded"), "false");
  await trigger.focus();
  const capture = (state) =>
    shot(`lesson-index-${reader}-${locale}-390-${state}`, { fullPage: false });
  await capture("closed");
  await page.keyboard.press("Enter");
  const menu = page.getByRole("menu");
  await menu.waitFor();
  // The open menu temporarily hides the rest of the page from the accessibility tree.
  assert.equal(await page.locator(".lesson__jump button").getAttribute("aria-expanded"), "true");
  const blocks = page.locator(".lesson .s-block");
  assert.equal(await menu.getByRole("menuitem").count(), await blocks.count());
  await capture("open");
  await page.keyboard.press("Escape");
  await page.locator(".lesson__jump button:focus").waitFor();
  assert.equal(await trigger.getAttribute("aria-expanded"), "false");
  await page.keyboard.press("Enter");
  await menu.locator('[role="menuitem"]:focus').waitFor();
  await page.keyboard.press("Home");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await menu.waitFor({ state: "hidden" });
  await page.locator(".s-block:focus").waitFor();
  assert.ok(await blocks.nth(1).evaluate((el) => el === document.activeElement));
  const target = await blocks.nth(1).boundingBox();
  const bar = await trigger.boundingBox();
  const header = await page.locator(".s-site, .s-topbar").boundingBox();
  assert.ok(Math.abs(bar.y - (header.y + header.height)) <= 1);
  assert.ok(target.y >= bar.y + bar.height && target.y < 900);
  await page.evaluate(() => window.scrollTo(0, 0));
}

async function checkFades(code, at, left, right) {
  const fades = await code.evaluate(async (el, at) => {
    el.scrollLeft = at * (el.scrollWidth - el.clientWidth);
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return ["::before", "::after"].map((side) => {
      const style = getComputedStyle(el.parentElement, side);
      return style.content !== "none" && style.backgroundImage.includes("linear-gradient");
    });
  }, at);
  assert.deepEqual(fades, [left, right], "the code fades only at edges with more text");
}

async function checkTallDiagram(page) {
  const diagram = page.locator(".s-diagram");
  await diagram.scrollIntoViewIfNeeded();
  await diagram.getByRole("button", { name: "Expand" }).click();
  const dialog = page.getByRole("dialog");
  const image = dialog.locator("img");
  await image.evaluate((img) => img.decode());
  assert.ok(
    await image.evaluate(
      (img) => img.naturalHeight > 640 && img.offsetHeight === img.naturalHeight,
    ),
    "the expanded drawing can use its full intrinsic height",
  );
  const fit = dialog.getByRole("button", { name: "Fit view" });
  await fit.click();
  const fitted = await image.boundingBox();
  assert.ok(
    fitted.y + fitted.height <= (await fit.boundingBox()).y,
    "Fit keeps the drawing above the controls",
  );
  const x = Math.round(fitted.x + fitted.width / 2);
  const y = Math.round(fitted.y + fitted.height / 4);
  const anchor = (y - fitted.y) / fitted.height;
  await page.mouse.move(x, y);
  const readout = dialog.locator("output");
  const initial = await readout.innerText();
  await page.mouse.wheel(0, -1000);
  await dialog.getByText(initial, { exact: true }).waitFor({ state: "hidden" });
  const zoomed = await image.boundingBox();
  assert.ok(
    zoomed.height > (await image.evaluate((img) => img.naturalHeight)),
    "wheel zoom enlarges a tall diagram beyond natural size",
  );
  assert.ok(Math.abs(zoomed.y + zoomed.height * anchor - y) <= 1, "wheel zoom follows the cursor");
  await page.mouse.down();
  await page.mouse.move(x + 40, y + 30);
  await page.mouse.up();
  const panned = await image.boundingBox();
  assert.ok(
    Math.abs(panned.x - zoomed.x - 40) <= 1 && Math.abs(panned.y - zoomed.y - 30) <= 1,
    "drag pans the drawing",
  );
  await fit.click();
  const session = await page.context().newCDPSession(page);
  const fingers = (span) => [
    { x: x - span / 2, y, id: 1 },
    { x: x + span / 2, y, id: 2 },
  ];
  await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: fingers(80) });
  await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: fingers(160) });
  await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await session.detach();
  const pinched = await image.boundingBox();
  assert.ok(
    Math.abs(pinched.height - fitted.height * 2) <= 1,
    "spreading two fingers doubles the drawing",
  );
  await page.keyboard.press("Escape");
}

async function checkExercisePractice({ page, visit, shot, lesson, next, cascade }) {
  const card = page.locator("#lesson-block-increment");
  const dialog = page.getByRole("dialog", { name: exerciseV2.statement.goal, exact: true });
  const button = (parent, name) => parent.getByRole("button", { name, exact: true });
  const solve = button(card, en.exercisePractice.solve);
  const later = button(card, en.exercisePractice.later);
  const queued = card.getByText(en.exercisePractice.queued, { exact: true });
  const scroll = () => page.evaluate(() => window.scrollY);
  const practice = async (id, control, body) => {
    const response = page.waitForResponse((res) =>
      res.url().endsWith(`/api/lessons/${id}/exercise/increment/practice`),
    );
    await control.click();
    const saved = await response;
    assert.equal(saved.status(), 200);
    assert.deepEqual(saved.request().postDataJSON(), body);
  };
  const path = "/lessons/" + lesson.id + "#lesson-block-increment";
  await page.context().clearCookies({ name: "startodel-theme" });
  await visit(path);
  await page.evaluate(() => document.fonts.ready);
  assert.ok(await later.isVisible());
  assert.equal(await queued.count(), 0);
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    for (const theme of ["light", "dark"]) {
      await page.emulateMedia({ colorScheme: theme });
      await card.evaluate((el) => el.scrollIntoView({ behavior: "instant" }));
      const before = await scroll();
      assert.ok(before > 0);
      await shot(`lesson-exercise-card-${theme}-${width}`, { fullPage: false });
      await solve.press("Enter");
      await dialog.waitFor();
      const panel = await dialog.boundingBox();
      assert.equal(panel.x + panel.width, width);
      assert.equal(panel.height, 900);
      assert.equal(panel.x === 0, width === 390);
      assert.ok(
        await dialog.locator(".s-modal__body").evaluate((el) => el.scrollWidth <= el.clientWidth),
      );
      const content = await dialog.innerText();
      for (const text of [
        "Practice addition.",
        "Increment a number.",
        "Return the result.",
        "Correct the increment.",
        "inc.js",
        "inc.test.js",
        "fixture.js",
        "Increments two",
      ])
        assert.ok(content.includes(text), text);
      assert.doesNotMatch(content, /private-/);
      await shot(`lesson-exercise-panel-${theme}-${width}`, { fullPage: false });
      if (cascade && theme === "light") await checkCascade(page, "/lessons/" + lesson.id, [width]);
      if (width === 390) {
        await dialog.getByRole("tab", { name: "inc.test.js" }).click();
        const test = dialog.locator(".cm-content");
        await test.waitFor();
        assert.equal(await test.getAttribute("contenteditable"), "false");
        assert.match(await test.innerText(), /test\('positive'/);
        for (const target of [
          button(dialog, en.ui.close),
          button(dialog, en.exercisePractice.done),
        ]) {
          const box = await target.boundingBox();
          assert.ok(box.width >= 44 && box.height >= 44);
        }
      }
      for (const key of ["Shift+Tab", "Tab", "Tab"]) {
        await page.keyboard.press(key);
        assert.ok(await dialog.evaluate((el) => el.contains(document.activeElement)));
      }
      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "hidden" });
      await card.locator("button:focus").waitFor();
      assert.ok(await solve.evaluate((el) => el === document.activeElement));
      assert.equal(await scroll(), before);
    }
  }
  await practice(lesson.id, later, { action: "later", stepId: "first" });
  await queued.waitFor();
  assert.equal(await later.count(), 0);
  await visit(path);
  await queued.waitFor();
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await card.evaluate((el) => el.scrollIntoView({ behavior: "instant" }));
    await shot(`lesson-exercise-queued-dark-${width}`, { fullPage: false });
  }
  await visit("/progress");
  const links = page.locator(`#practice a[href="${path}"]`);
  assert.equal(await links.count(), 1);
  await links.click();
  await page.waitForURL((url) => url.pathname + url.hash === path);
  await page.waitForFunction(() => {
    const card = document.querySelector("#lesson-block-increment");
    if (!card) return false;
    const { top, bottom } = card.getBoundingClientRect();
    return top >= 0 && bottom <= innerHeight;
  });
  await queued.waitFor();

  // Leave a fresh, single-task Exercise without marking the Lesson read.
  await page.setViewportSize({ width: 390, height: 700 });
  await visit("/ru/lessons/" + next.id);
  await page.locator(".s-diagram img").evaluate((img) => img.decode());
  await card.evaluate((el) => el.scrollIntoView({ behavior: "instant" }));
  const before = await scroll();
  const start = button(card, ru.exercisePractice.solve);
  const sheet = page.getByRole("dialog", { name: exerciseV2.statement.goal, exact: true });
  await start.click();
  assert.ok(
    await sheet.locator(".s-modal__body").evaluate((el) => {
      el.scrollTop = el.scrollHeight;
      return el.scrollTop > 0;
    }),
  );
  const done = button(sheet, ru.exercisePractice.done);
  await page.route("**/exercise/increment/practice", (route) => route.abort(), { times: 1 });
  await done.click();
  await sheet.getByText(ru.exercisePractice.error).waitFor();
  await practice(next.id, done, { action: "done-for-now" });
  await card.getByText(ru.exercisePractice.queued).waitFor();
  await sheet.waitFor({ state: "hidden" });
  await card.locator("button:focus").waitFor();
  assert.ok(await start.evaluate((el) => el === document.activeElement));
  assert.equal(await scroll(), before);
  const read = await page
    .context()
    .request.get(new URL("/api/lessons/" + next.id, page.url()).href);
  const details = await read.json();
  assert.equal(details.readAt, null);
  assert.deepEqual(details.exerciseAttempts, []);
  assert.deepEqual(details.exercisePractice[0].steps, [
    { stepId: null, solved: false, queued: true, hintTiers: ["nudge", "concept", "near-solution"] },
  ]);
  assert.deepEqual(
    await (
      await page
        .context()
        .request.get(
          new URL("/api/lessons/" + next.id + "/exercise/increment/attempts", page.url()).href,
        )
    ).json(),
    [],
  );
}

export async function checkLessonBlocks({ page, owner, visit, shot, cascade, deterministic }) {
  const [topic] = await owner.upsertTopics([{ slug: "delivery", title: "Job delivery" }]);
  const track = await owner.createTrack({
    title: "Node.js backend: the event loop, streams and asynchronous job delivery",
    slug: deterministic ? undefined : fixtureIdentity("lesson-blocks"),
    language: "en",
  });
  await owner.attachTopics(track.id, [topic.slug]);
  const longLine =
    'await queue.publish("invoice.created", { customerId: invoice.customerId, invoiceId: invoice.id, total: invoice.total });';
  const source = "flowchart LR\n  Invoice --> Queue --> Worker";
  const cardCaption = "figure.s-diagram__plate > figcaption:last-child";
  const blocks = [
    {
      id: "publish",
      type: "comparison",
      labels: "before-after",
      title: "Publish an invoice",
      before: `async function publishInvoice(invoice) {
  ${longLine}
}`,
      after: `async function publishInvoice(invoice) {
  await queue.publish("invoice.created", invoice.toMessage());
}`,
      language: "js",
      explanation: "Build the message in one place so each publisher sends the same fields.",
    },
    {
      id: "ack",
      type: "comparison",
      labels: "bad-good",
      title: "When to acknowledge",
      before: "Acknowledge the message.\nSave the invoice.",
      after: "Save the invoice.\nAcknowledge the message.",
      language: "text",
      explanation:
        "A worker that stops before saving can retry a message it has not yet acknowledged.",
    },
    {
      id: "delivery",
      type: "diagram",
      title: "Invoice delivery",
      source,
      caption:
        "The invoice publisher adds a message to the queue. The worker takes the message and saves the invoice.",
    },
    {
      id: "reference",
      type: "callout",
      title: "Invoice reference",
      variant: "production",
      markdown: [
        "https://example.test/" + "invoice-reference".repeat(20),
        "",
        "| " + Array(18).fill("Reference").join(" | ") + " |",
        "| " + Array(18).fill("---").join(" | ") + " |",
        "| " + Array(18).fill("Invoice").join(" | ") + " |",
      ].join("\n"),
    },
    { id: "worker", type: "code", language: "js", code: longLine },
    { id: "short", type: "code", language: "js", code: "publish(invoice);" },
    exerciseV2,
    { id: "source", type: "link", title: "Queue reference", url: "https://example.test/queue" },
  ];
  const previous = await owner.createLesson({
    topicId: topic.id,
    title: "Prepare an invoice for delivery through an asynchronous message queue",
    blocks: [{ type: "theory", markdown: "Give each invoice a message ID." }],
  });
  await owner.markLessonRead(previous.id);
  const lesson = await owner.createLesson({
    topicId: topic.id,
    title: "Deliver an invoice",
    blocks,
  });
  const { steps, ...shared } = exerciseV2;
  const { id: _stepId, ...task } = steps[0];
  const next = await owner.createLesson({
    topicId: topic.id,
    title: "Retry invoice delivery after a worker loses its connection to the queue",
    blocks: [
      {
        ...blocks[2],
        source: "flowchart TD\n  " + Array.from({ length: 16 }, (_, i) => "Step" + i).join(" --> "),
      },
      { ...shared, ...task },
    ],
  });
  const translation = {
    language: "ru",
    title: "Работа с очередями",
    description: "Доставка заданий.",
  };
  await owner.updateTrack(track.id, {
    availableLanguages: ["en", "ru"],
    translation,
  });
  await owner.updateTopic(topic.id, { language: "ru", title: "Доставка заданий" });
  await owner.updateLesson(lesson.id, { title: "Доставить счёт" }, "ru");
  await owner.setTrackVisibility(track.id, "public", true);
  await visit("/t/" + track.slug + "/lessons/" + next.id);
  await checkTallDiagram(page);
  for (const reader of ["owner", "public"]) {
    if (reader === "public") await page.context().clearCookies();
    for (const locale of ["en", "ru"]) {
      const prefix = locale === "ru" ? "/ru" : "";
      const path =
        prefix +
        (reader === "public" ? "/t/" + track.slug : "") +
        "/lessons/" +
        lesson.id +
        (reader === "owner" ? "?track=" + track.slug : "");
      for (const width of [390, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        await page.emulateMedia({ colorScheme: locale === "ru" ? "dark" : "light" });
        await visit(path);
        await page.evaluate(() => document.fonts.ready);
        await checkReadingSurfaces(page);
        const exercise = page.locator("#lesson-block-increment");
        assert.match(await exercise.innerText(), /Increment a number[.]/);
        assert.doesNotMatch(await exercise.innerText(), /private-/);
        if (reader === "owner") {
          const messages = locale === "en" ? en : ru;
          for (const text of [
            exerciseV2.introduction,
            messages.practiceQueue.easy,
            messages.lesson.minutes.replace("{n}", "7"),
            messages.exercisePractice.solve,
            messages.exercisePractice.later,
          ])
            assert.ok((await exercise.innerText()).includes(text), text);
          assert.equal(await exercise.locator("pre").count(), 0);
        }
        // Leave room for both sticky bars around the full Block in the crop.
        if (width === 390) await page.setViewportSize({ width, height: 1100 });
        await shot(`lesson-exercise-v2-${reader}-${locale}-${width}`, { locator: exercise });
        if (width === 390) {
          await page.setViewportSize({ width, height: 900 });
          if (reader === "public") {
            const test = exercise.locator("pre").filter({ hasText: "test('positive'" });
            assert.ok(await test.evaluate((el) => el.scrollWidth > el.clientWidth));
          }
          await checkBlockIndex(page, shot, locale, reader);
          const footer = page.locator("footer.lesson__end");
          const buttons =
            reader === "public"
              ? [
                  footer.getByRole("link", {
                    name: locale === "en" ? track.title : translation.title,
                    exact: true,
                  }),
                ]
              : [
                  footer.getByRole("link", { name: (locale === "en" ? en : ru).lesson.toTopic }),
                  footer.getByRole("button", {
                    name: (locale === "en" ? en : ru).lesson.next,
                    exact: true,
                  }),
                ];
          const bounds = await footer.boundingBox();
          for (const button of buttons) {
            const box = await button.boundingBox();
            assert.ok(
              box.x >= bounds.x && box.x + box.width <= bounds.x + bounds.width,
              path + ": navigation fits inside the Lesson footer",
            );
          }
          assert.equal(
            await page.evaluate(() => document.documentElement.scrollWidth),
            width,
            path,
          );
          const toaster = await page
            .locator(".s-toaster")
            .evaluate((el) => el.getBoundingClientRect().toJSON());
          assert.ok(
            toaster.left >= 0 && toaster.right <= width,
            path + ": toaster fits inside the viewport",
          );
          for (const selector of ["#lesson-block-worker pre", "#lesson-block-reference table"]) {
            const box = await page.locator(selector).evaluate((el) => ({
              viewport: el.clientWidth,
              content: el.scrollWidth,
              right: el.getBoundingClientRect().right,
            }));
            assert.ok(
              box.content > box.viewport && box.right <= width,
              selector + " scrolls inside the Lesson",
            );
          }
        }
        const code = page.locator("#lesson-block-worker pre");
        await code.locator("code span[style]").first().waitFor();
        assert.equal(await code.evaluate((el) => getComputedStyle(el).whiteSpace), "pre");
        await checkFades(code, 0, false, true);
        await checkFades(code, 0.5, true, true);
        await checkFades(code, 1, true, false);
        await checkFades(code, 0, false, true);
        await checkFades(page.locator("#lesson-block-short pre"), 0, false, false);
        const rail = await page.locator("#lesson-block-worker .s-block__body").boundingBox();
        for (const id of ["publish", "ack", "delivery"]) {
          const body = await page.locator(`#lesson-block-${id} .s-block__body`).boundingBox();
          assert.equal(body.x, rail.x, id + " starts on the Code Block rail");
          assert.equal(body.width, rail.width, id + " fits the Code Block rail");
        }
        const diagram = page.locator(".s-diagram");
        await diagram.scrollIntoViewIfNeeded();
        const drawing = diagram.locator("img");
        await drawing.waitFor();
        await drawing.evaluate((img) => img.decode());
        assert.deepEqual(await diagram.locator(cardCaption).allTextContents(), [blocks[2].caption]);
        assert.ok(await drawing.evaluate((img) => img.naturalWidth > 0 && img.naturalHeight > 0));
        const svg = await drawing.evaluate(async (img) => (await fetch(img.src)).text());
        for (const node of ["Invoice", "Queue", "Worker"]) assert.ok(svg.includes(node), node);
        const toggle = diagram.getByRole("button", {
          name: locale === "ru" ? "Показать исходник" : "Show source",
        });
        assert.equal(await toggle.count(), 0, "the Lesson offers no Diagram source control");
        assert.equal(await diagram.locator("pre").count(), 0);
        const surfaces = await diagram.locator("figure").evaluate((figure) => {
          const fills = [];
          for (let el = figure.parentElement; el && !el.matches(".s-block"); el = el.parentElement)
            fills.push(getComputedStyle(el).backgroundColor);
          return {
            fills,
            card: getComputedStyle(figure).backgroundColor,
            caption: getComputedStyle(figure.lastElementChild).backgroundColor,
            header: getComputedStyle(figure.firstElementChild).backgroundColor,
          };
        });
        assert.ok(
          surfaces.fills.every((fill) => fill === "rgba(0, 0, 0, 0)"),
          "only the Diagram card paints a surface: " + surfaces.fills,
        );
        assert.equal(surfaces.card, surfaces.header, "card shares the header surface");
        assert.ok(
          [surfaces.card, "rgba(0, 0, 0, 0)"].includes(surfaces.caption),
          "caption uses the card surface",
        );
        if (
          reader === "public" &&
          ((locale === "en" && width === 1440) || (locale === "ru" && width === 390))
        ) {
          await page.mouse.move(0, 0);
          await diagram.evaluate((el) =>
            el.scrollIntoView({ block: "center", behavior: "instant" }),
          );
          await shot(`lesson-diagram-${locale === "en" ? "light" : "dark"}-${width}`, {
            fullPage: false,
          });
        }
        const sourceUrl = await drawing.getAttribute("src");
        const expandLabel = locale === "ru" ? "Развернуть" : "Expand";
        const diagramExpand = diagram.getByRole("button", { name: expandLabel });
        await diagramExpand.focus();
        await page.keyboard.press("Enter");
        const expandedDiagram = page.getByRole("dialog");
        const enlarged = expandedDiagram.locator("img");
        await enlarged.evaluate((img) => img.decode());
        assert.equal(await enlarged.getAttribute("src"), sourceUrl);
        const canvasStyle = (stage) => {
          const style = getComputedStyle(stage);
          return { background: style.background, ink: style.color };
        };
        assert.deepEqual(
          await diagram.locator(".s-diagram__stage").evaluate(canvasStyle),
          await expandedDiagram.locator(".s-diagram__stage").evaluate(canvasStyle),
          "the inline and expanded Diagram canvases share a background, grid and ink",
        );
        assert.equal(
          await diagram
            .locator(".s-diagram__stage")
            .evaluate((el) => getComputedStyle(el).backgroundColor),
          await diagram.evaluate((el) => getComputedStyle(el.closest(".s-root")).backgroundColor),
          "the drawing uses the theme canvas color",
        );
        // This short, horizontal Mermaid chart keeps its natural size unless the stage is narrower.
        const viewport = expandedDiagram.getByRole("img", { name: blocks[2].title });
        const fitsStage = () =>
          viewport.evaluate((frame) => {
            const img = frame.querySelector("img");
            const drawing = img.getBoundingClientRect();
            const bounds = frame.getBoundingClientRect();
            return (
              Math.abs(drawing.width - Math.min(bounds.width, img.naturalWidth)) <= 1 &&
              Math.abs(drawing.left + drawing.width / 2 - (bounds.left + bounds.width / 2)) <= 1 &&
              Math.abs(drawing.top + drawing.height / 2 - (bounds.top + bounds.height / 2)) <= 1
            );
          });
        // The viewport fits on mount and again after the dialog finishes resizing.
        const settled = async () => {
          for (let attempt = 0; attempt < 30; attempt++) {
            if (await fitsStage()) return true;
            await page.waitForTimeout(100);
          }
          return false;
        };
        assert.ok(await settled(), "diagram fits the dialog at its natural size");
        if (reader === "public" && locale === "en" && width === 1440)
          await shot("lesson-diagram-light-1440-expand", { fullPage: false });
        const [zoomOut, zoomIn, fit] =
          locale === "ru"
            ? ["Уменьшить", "Увеличить", "Показать целиком"]
            : ["Zoom out", "Zoom in", "Fit view"];
        const readout = expandedDiagram.locator("output");
        const percent = async () => parseInt(await readout.innerText());
        const initialZoom = await percent();
        async function activateNext(label) {
          await page.keyboard.press("Tab");
          const control = expandedDiagram.getByRole("button", { name: label, exact: true });
          assert.ok(await control.evaluate((button) => button === document.activeElement), label);
          await page.keyboard.press("Enter");
        }
        await viewport.focus();
        await activateNext(zoomOut);
        assert.ok((await percent()) < initialZoom);
        await activateNext(zoomIn);
        await page.keyboard.press("Enter");
        assert.ok((await percent()) > initialZoom);
        await activateNext(fit);
        assert.ok(await fitsStage(), "Fit restores the centered diagram");
        await page.keyboard.press("Escape");
        await diagramExpand.and(page.locator(":focus")).waitFor();
        const diff = page.locator("#lesson-block-publish .s-diff");
        assert.deepEqual(
          await page.locator(".s-diff__word").allTextContents(),
          locale === "ru" ? ["До", "После", "Плохо", "Хорошо"] : ["Before", "After", "Bad", "Good"],
        );
        const pre = diff.locator("pre").first();
        // The entire long line must be reachable inside the pane, including its final character.
        const checkLine = async () => {
          const reachable = await pre.evaluate((el) => {
            const text = el.querySelector(".is-removed .s-diff__text");
            const range = document.createRange();
            range.selectNodeContents(text);
            el.scrollLeft = el.scrollWidth;
            const end = range.getBoundingClientRect().right;
            const bounds = el.getBoundingClientRect();
            el.scrollLeft = 0;
            return end <= bounds.right + 1 && bounds.right <= innerWidth + 1;
          });
          assert.ok(
            reachable,
            reader + " " + locale + " at " + width + ": end of diff line is reachable",
          );
        };
        async function checkSplit(comparison) {
          const panes = await comparison
            .locator(".s-diff__pane")
            .evaluateAll((elements) => elements.map((el) => el.getBoundingClientRect().toJSON()));
          assert.equal(panes.length, 2);
          const [before, after] = panes;
          if (width === 1440) assert.ok(after.left >= before.right - 1, "wide split view");
          else assert.ok(after.top >= before.bottom - 1, "narrow stacked view");
        }
        await checkSplit(diff);
        assert.ok(
          await pre.evaluate((el) => el.scrollWidth > el.clientWidth),
          "wide code scrolls inside its pane",
        );
        await checkLine();
        await diff.locator(".s-segmented__option").last().click();
        await checkLine();
        await diff.locator(".s-segmented__option").first().click();
        if (reader === "public" && locale === "en" && width === 1440) {
          await diff.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
          await page.mouse.move(0, 0);
          await shot("lesson-comparison-light-1440", { fullPage: false });
        }
        const expand = diff.getByRole("button", { name: expandLabel });
        assert.equal(await expand.count(), 1, "Comparison offers Expand");
        await expand.focus();
        await page.keyboard.press("Space");
        const dialog = page.getByRole("dialog", { name: blocks[0].title });
        await dialog.waitFor();
        assert.equal(
          (await dialog.boundingBox()).width,
          width,
          "Comparison fills the viewport width",
        );
        await checkSplit(dialog);
        if (reader === "public" && locale === "en" && width === 1440) {
          await shot("lesson-comparison-expanded-light-1440", { fullPage: false });
        }
        const options = dialog.locator(".s-segmented__option");
        await options.last().click();
        assert.equal(await dialog.locator(".s-diff__pane").count(), 1);
        await page.context().grantPermissions(["clipboard-read", "clipboard-write"], {
          origin: new URL(page.url()).origin,
        });
        await dialog.locator(".s-diff__copy").click();
        assert.equal(await page.evaluate(() => navigator.clipboard.readText()), blocks[0].after);
        await page.keyboard.press("Escape");
        await expand.and(page.locator(":focus")).waitFor();
        await page.locator("#lesson-block-worker .s-code__copy").click();
        assert.equal(await page.evaluate(() => navigator.clipboard.readText()), longLine);
        assert.equal(
          await diff.locator(".s-diff__pane").count(),
          1,
          "the Lesson keeps the selected view",
        );
        await diff.locator(".s-segmented__option").first().click();
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
        await page.mouse.move(0, 0);
        // Keep the fixed mobile tab bar at the foot of a full-page capture.
        if (reader === "owner" && width === 390) {
          const height = await page.evaluate(() => document.documentElement.scrollHeight);
          await page.setViewportSize({ width, height });
        }
        await shot(`lesson-blocks-${reader}-${locale}-${width}`);
      }
      if (cascade) {
        const expected = new URL(path, page.url());
        assert.equal(new URL(page.url()).search, expected.search);
        await checkCascade(page, expected.pathname);
      }
    }
    if (reader === "owner") {
      // Next and completion work without opening or queuing the Exercise.
      await visit("/lessons/" + lesson.id + "?track=" + track.slug);
      const footer = page.locator(".lesson-end");
      await footer.getByRole("button", { name: en.lesson.next, exact: true }).click();
      await page.waitForURL((url) => url.pathname === "/lessons/" + next.id);
      await visit("/lessons/" + lesson.id + "?track=" + track.slug);
      const status = footer.getByRole("status");
      await status.getByText(en.lesson.read).waitFor();
      assert.equal(await footer.getByRole("button").count(), 0);
      const forward = footer.getByRole("link", { name: en.lesson.next, exact: true });
      assert.equal(
        await forward.getAttribute("href"),
        "/lessons/" + next.id + "?track=" + track.slug,
      );
      for (const width of [390, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        const bounds = await footer.boundingBox();
        const back = await footer.getByRole("link", { name: en.lesson.toTopic }).boundingBox();
        const primary = await forward.boundingBox();
        const read = await status.boundingBox();
        for (const box of [back, primary, read]) {
          assert.ok(box.x >= bounds.x - 1 && box.x + box.width <= bounds.x + bounds.width + 1);
        }
        if (width === 390) {
          assert.ok(read.y + read.height <= primary.y);
          assert.ok(primary.width < bounds.width);
        }
        assert.ok(
          width === 390
            ? primary.y + primary.height <= back.y
            : primary.x + primary.width <= back.x,
          "Next and Back to Topic share a row on desktop and stack on mobile",
        );
        await shot("lesson-footer-read-" + width, { locator: footer });
      }
      await checkExercisePractice({ page, visit, shot, lesson, next, cascade });
    }
  }
  const identifier = "invoice_reference_".repeat(10);
  const invalid = await owner.createLesson({
    topicId: topic.id,
    title: "Incomplete drawing",
    blocks: [
      { ...blocks[2], source: "flowchart LR\n  Queue --> [", caption: identifier },
      { ...blocks[0], explanation: identifier },
    ],
  });
  await visit("/t/" + track.slug + "/lessons/" + invalid.id);
  const failed = page.locator(".s-diagram");
  await failed.scrollIntoViewIfNeeded();
  await failed.getByText("The diagram could not be drawn", { exact: true }).waitFor();
  assert.equal(await failed.getByText("Queue --> [", { exact: false }).count(), 0);
  assert.equal(await failed.getByRole("button", { name: "Show source" }).count(), 0);
  assert.deepEqual(await failed.locator(cardCaption).allTextContents(), [identifier]);
  for (const selector of [cardCaption, ".s-diff .s-prose"]) {
    assert.ok(
      await page.locator(selector).evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      "long words stay inside the rail in " + selector,
    );
  }
  assert.equal(await failed.getByRole("button", { name: "Expand" }).count(), 0);
}
