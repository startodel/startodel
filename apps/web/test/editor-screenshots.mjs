import assert from "node:assert/strict";
import { pointAtWord } from "./browser.ts";

export async function checkEditor({ page, visit, directory }) {
  for (const width of [1440, 390]) {
    const mobile = width === 390;
    await page.setViewportSize({ width, height: mobile ? 844 : 900 });
    for (const theme of ["light", "dark"]) {
      await page.emulateMedia({ colorScheme: theme });
      await visit("/design/components");
      const block = page.locator("#specimen-editor-intelligence");
      await block.getByRole("button", { name: "Try it", exact: true }).click();
      const editor = page.getByRole("dialog", { name: "main.ts" }).locator(".cm-content:visible");
      await editor.waitFor();
      await page.evaluate(() => document.fonts.ready);
      await editor.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
      async function show(line, word) {
        const { x, y } = await pointAtWord(line, word);
        if (mobile) await page.touchscreen.tap(x, y);
        else await page.mouse.move(x, y);
      }
      async function capture(state, selector) {
        const tip = page.locator(selector);
        await tip.waitFor();
        await tip.evaluate(
          () =>
            new Promise((resolve) =>
              requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
            ),
        );
        assert.ok(
          await tip.evaluate((el) => {
            const rect = el.getBoundingClientRect();
            return (
              rect.left >= 0 &&
              rect.right <= innerWidth &&
              rect.top >= 0 &&
              rect.bottom <= innerHeight &&
              el.scrollWidth <= el.clientWidth + 1
            );
          }),
          state + " overflows at " + width,
        );
        const name = "editor-" + state + "-" + theme + "-" + width;
        await page.screenshot({ path: directory + "/" + name + ".png", animations: "disabled" });
        console.log(name);
      }
      await show(editor.locator(".cm-line").nth(1), "twice");
      await capture("hover", ".s-editor-info");
      await page.mouse.move(0, 0);
      await editor.focus();
      await page.keyboard.press("Control+End");
      await page.keyboard.press("Enter");
      await page.keyboard.type("total.to");
      await page.getByRole("option").filter({ hasText: "toFixed" }).waitFor();
      await capture("completion", ".cm-tooltip-autocomplete");
      if (mobile) {
        await page.getByRole("option").filter({ hasText: "toFixed" }).tap();
        await editor.locator(".cm-line").filter({ hasText: "total.toFixed" }).waitFor();
      } else await page.keyboard.press("Escape");
      await page.keyboard.press("Shift+Home");
      await page.keyboard.insertText("const label: string = total;");
      await editor.locator(".cm-lintRange-error").filter({ hasText: "label" }).waitFor();
      await show(editor.locator(".cm-line").last(), "label");
      await capture("diagnostic", ".cm-tooltip-hover:has(.cm-tooltip-lint)");
    }
  }
}
