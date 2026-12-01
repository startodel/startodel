import assert from "node:assert/strict";
import { checkCascade } from "./cascade.mjs";

export async function checkLessonBlocks({ page, owner, profilePath, visit, shot, cascade }) {
  const [topic] = await owner.upsertTopics([{ slug: "delivery", title: "Job delivery" }]);
  const track = await owner.createTrack({ title: "Working with queues", language: "en" });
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
      before: longLine,
      after: 'await queue.publish("invoice.created", invoice.toMessage());',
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
    { id: "worker", type: "code", language: "js", code: "await worker.start();" },
  ];
  const lesson = await owner.createLesson({
    topicId: topic.id,
    title: "Deliver an invoice",
    blocks,
  });
  await owner.setTrackVisibility(track.id, true, true);
  for (const reader of ["owner", "public"]) {
    if (reader === "public") await page.context().clearCookies();
    for (const locale of ["en", "ru"]) {
      const prefix = locale === "ru" ? "/ru" : "";
      const path =
        prefix +
        (reader === "public" ? profilePath + "/" + track.slug : "") +
        "/lessons/" +
        lesson.id;
      for (const width of [390, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        await page.emulateMedia({ colorScheme: locale === "ru" ? "dark" : "light" });
        await visit(path);
        await page.evaluate(() => document.fonts.ready);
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
        const surfaces = await toggle.evaluate((button) => {
          const collapsible = button.parentElement;
          const figure = collapsible.previousElementSibling;
          const fills = [];
          for (let el = figure.parentElement; el && !el.matches(".s-block"); el = el.parentElement)
            fills.push(getComputedStyle(el).backgroundColor);
          return {
            fills,
            gap: collapsible.getBoundingClientRect().top - figure.getBoundingClientRect().bottom,
            card: getComputedStyle(figure).backgroundColor,
            caption: getComputedStyle(figure.lastElementChild).backgroundColor,
            header: getComputedStyle(figure.firstElementChild).backgroundColor,
          };
        });
        assert.ok(
          surfaces.fills.every((fill) => fill === "rgba(0, 0, 0, 0)"),
          "only the Diagram card and the source control paint surfaces: " + surfaces.fills,
        );
        assert.ok(surfaces.gap > 0, "the source control sits below the card");
        assert.equal(surfaces.card, surfaces.header, "card shares the header surface");
        assert.ok(
          [surfaces.card, "rgba(0, 0, 0, 0)"].includes(surfaces.caption),
          "caption uses the card surface",
        );
        await toggle.click();
        assert.ok((await diagram.locator("pre").innerText()).includes("Invoice --> Queue"));
        await toggle.click();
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
        await diagram.locator(".s-diagram__expand").click();
        const enlarged = page.getByRole("dialog").locator("img");
        await enlarged.evaluate((img) => img.decode());
        assert.equal(await enlarged.getAttribute("src"), sourceUrl);
        // This short, horizontal Mermaid chart keeps its natural size unless the stage is narrower.
        const fitsStage = await enlarged.evaluate((img) => {
          const stage = img.parentElement;
          const style = getComputedStyle(stage);
          const available =
            stage.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
          return (
            Math.abs(img.getBoundingClientRect().width - Math.min(available, img.naturalWidth)) <= 1
          );
        });
        assert.ok(fitsStage, "diagram fits the dialog at its natural size");
        await page.keyboard.press("Escape");
        const diff = page.locator(".s-diff").first();
        assert.deepEqual(
          await page.locator(".s-diff__word").allTextContents(),
          locale === "ru" ? ["До", "После", "Плохо", "Хорошо"] : ["Before", "After", "Bad", "Good"],
        );
        const pre = diff.locator("pre").first();
        // The entire long line must be reachable inside the pane, including its final character.
        const checkLine = async () => {
          const reachable = await pre.evaluate((el) => {
            const text = el.querySelector(".s-diff__text");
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
        const panes = diff.locator(".s-diff__pane");
        const left = await panes.first().boundingBox();
        const right = await panes.last().boundingBox();
        if (width === 1440) assert.ok(right.x >= left.x + left.width - 1, "wide split view");
        else {
          assert.ok(right.y >= left.y + left.height - 1, "narrow stacked view");
        }
        assert.ok(
          await pre.evaluate((el) => el.scrollWidth > el.clientWidth),
          "wide code scrolls inside its pane",
        );
        await checkLine();
        await diff.locator(".s-segmented__option").last().click();
        await checkLine();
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
      if (cascade) await checkCascade(page, path);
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
  await visit(profilePath + "/" + track.slug + "/lessons/" + invalid.id);
  const failed = page.locator(".s-diagram");
  await failed.scrollIntoViewIfNeeded();
  await failed.getByText("Queue --> [", { exact: false }).waitFor();
  assert.deepEqual(await failed.locator(cardCaption).allTextContents(), [identifier]);
  for (const selector of [cardCaption, ".s-diff .s-prose"]) {
    assert.ok(
      await page.locator(selector).evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      "long words stay inside the rail in " + selector,
    );
  }
  assert.equal(await failed.locator(".s-diagram__expand").count(), 0);
}
