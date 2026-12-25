import assert from "node:assert/strict";
import messages from "../i18n/locales/en.json" with { type: "json" };
import { checkAccountLanguage } from "./product-navigation-screenshots.mjs";
import { checkCascade } from "./cascade.mjs";

export async function checkOnboarding({
  page,
  visit,
  owner,
  origin,
  publicOrigin,
  cascade,
  shot,
  directory,
}) {
  // A fresh account can connect from the hub without starting either product.
  await visit("/app");
  const account = page.getByRole("button", { name: messages.nav.account, exact: true });
  const settings = page
    .locator(".s-account__actions")
    .getByRole("link", { name: messages.nav.settings, exact: true });
  await account.click();
  await settings.click();
  await page.waitForURL(origin + "/settings");
  await page.locator("main a[href='/settings/connect']").click();
  await page.waitForURL(origin + "/settings/connect");
  await page.locator(".s-workspace-shell__back[href='/app']").click();
  await page.waitForURL(origin + "/app");
  await page.getByRole("link", { name: messages.platformEntry.openLearning, exact: true }).click();
  await page.waitForURL(origin + "/dashboard");
  const startHeading = page.getByRole("heading", { name: messages.homeStart.title, exact: true });
  await startHeading.waitFor();
  await page.getByRole("link", { name: messages.dashboard.connect, exact: true }).waitFor();
  await page.getByRole("link", { name: messages.homeStart.browse, exact: true }).waitFor();
  await checkAccountLanguage(page, messages);
  await account.click();
  assert.equal(await settings.getAttribute("href"), "/settings?from=learning");
  await page.keyboard.press("Escape");
  await account.and(page.locator(":focus")).waitFor();
  await page.locator(".s-rail a[href='/settings?from=learning']").click();
  await page.waitForURL(origin + "/settings?from=learning");
  await page.locator("main a[href='/settings/connect?from=learning']").waitFor();
  await page.locator(".s-workspace-shell__back[href='/dashboard']").click();
  await page.waitForURL(origin + "/dashboard");
  // Settings still has a Connect link with the same name while the Dashboard loads.
  await startHeading.waitFor();
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await shot("home-start-" + width);
  }
  await page.getByRole("link", { name: messages.dashboard.connect, exact: true }).click();
  await page.waitForURL(
    (url) => url.pathname === "/settings/connect" && url.searchParams.get("learn") === "1",
  );
  assert.equal((await owner.getProfile()).onboardedAt, null);
  await page.getByRole("heading", { name: messages.dashboard.connect, exact: true }).waitFor();
  if (cascade) await checkCascade(page, "/settings/connect");
  assert((await page.locator("main").innerText()).includes(publicOrigin + "/mcp"));
  await page.getByText(messages.agent.claudeAllow).waitFor();
  await page.getByRole("button", { name: messages.agent.advanced, exact: true }).waitFor();
  assert.equal(await page.getByLabel(messages.token.name).count(), 0);
  await shot("connect");
  for (const client of ["chatgpt", "grok", "other"]) {
    await page.getByRole("radio", { name: messages.agent[client + "Hint"] }).click();
    await page.getByText(messages.agent[client + "Add"]).waitFor();
    await page.getByText(messages.agent[client + "Allow"]).waitFor();
    if (cascade) await checkCascade(page, "/settings/connect");
  }
  await page.getByRole("button", { name: messages.agent.advanced, exact: true }).click();
  await page.getByLabel(messages.token.name).fill("Local demo");
  await page.getByRole("button", { name: messages.token.create }).click();
  await page.getByRole("button", { name: "Copy MCP Token" }).waitFor();
  const dismiss = page.getByRole("button", { name: messages.token.dismiss });
  for (const theme of ["light", "dark"]) {
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    const aligned = await dismiss.evaluate((button) => {
      const notice = button.closest(".s-notice");
      const title = notice.querySelector(".s-notice__title");
      const text = notice.querySelector(".s-notice__text");
      return (
        getComputedStyle(button).color === getComputedStyle(text).color &&
        Math.abs(button.getBoundingClientRect().top - title.getBoundingClientRect().top) <= 1
      );
    });
    assert.ok(aligned, "notice action alignment and ink in " + theme);
    if (directory) {
      await page
        .locator(".s-notice")
        .filter({ has: dismiss })
        .screenshot({
          path: directory + "/token-notice-" + theme + ".png",
          animations: "disabled",
        });
    }
  }
  await page.emulateMedia({ colorScheme: "light", reducedMotion: null });
  await dismiss.click();
  await page.getByRole("link", { name: messages.settings.back }).click();
  await page.waitForURL(origin + "/settings?from=learning");
}
