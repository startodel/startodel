import assert from "node:assert/strict";
import messages from "../i18n/locales/en.json" with { type: "json" };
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
  await visit("/dashboard");
  const forward = page.getByRole("button", { name: messages.onboarding.forward, exact: true });
  assert.equal(await forward.isDisabled(), true);
  const terms = page.getByRole("checkbox", { name: /Publishing rules/ });
  const privacy = page.getByRole("checkbox", { name: /personal data/ });
  await terms.check();
  assert.equal(await forward.isDisabled(), true);
  await privacy.check();
  assert.equal(await forward.isEnabled(), true);
  await forward.click();
  for (const message of [
    messages.onboarding.needGoal,
    messages.onboarding.needStack,
    messages.onboarding.needGrade,
  ])
    await page.getByRole("link", { name: message }).waitFor();
  await page.getByText(messages.onboarding.internals, { exact: true }).click();
  await page.getByText(messages.skill.typescript, { exact: true }).click();
  await page.getByLabel(messages.onboarding.technologies).fill("SQL,");
  await page.getByLabel(messages.onboarding.technologies).press("Enter");
  await page.getByRole("radio", { name: messages.onboarding.levelSenior }).click();
  await page.getByRole("button", { name: messages.onboarding.more }).click();
  await page.getByLabel(messages.onboarding.notes).fill("Browser internals");
  await page.getByLabel(messages.onboarding.years).fill("8");
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await shot("onboarding-" + width);
  }
  await forward.click();
  await page.waitForURL(origin + "/onboarding/connect");
  const profile = await owner.getProfile();
  assert.deepEqual(profile.stack, ["TypeScript", "SQL"]);
  assert.deepEqual(profile.goals, ["Understand internals"]);
  assert.equal(profile.experience, "senior");
  assert.equal(profile.yearsOfExperience, 8);
  assert.equal(profile.notes, "Browser internals");
  await page.getByRole("heading", { name: messages.agent.connect, exact: true }).waitFor();
  if (cascade) await checkCascade(page, "/onboarding/connect");
  assert((await page.locator("main").innerText()).includes(publicOrigin + "/mcp"));
  await page.getByText(messages.agent.claudeAllow).waitFor();
  await page.getByRole("button", { name: messages.agent.advanced, exact: true }).waitFor();
  assert.equal(await page.getByLabel(messages.token.name).count(), 0);
  await shot("connect");
  for (const client of ["chatgpt", "grok", "other"]) {
    await page.getByRole("radio", { name: messages.agent[client + "Hint"] }).click();
    await page.getByText(messages.agent[client + "Add"]).waitFor();
    await page.getByText(messages.agent[client + "Allow"]).waitFor();
    if (cascade) await checkCascade(page, "/onboarding/connect");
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
  await page.getByRole("link", { name: messages.agent.skip }).click();
  await page.getByRole("link", { name: messages.dashboard.connect, exact: true }).waitFor();
}
