import assert from "node:assert/strict";

export async function checkAccountLanguage(page, copy) {
  const account = page.getByRole("button", { name: copy.nav.account, exact: true });
  await account.click();
  const language = page.getByRole("button", { name: copy.nav.language });
  await language.click();
  await page.getByRole("menuitem", { name: /English/ }).waitFor();
  await page.keyboard.press("Escape");
  await language.and(page.locator(":focus")).waitFor();
  await page.keyboard.press("Escape");
  await account.and(page.locator(":focus")).waitFor();
}

const closeTo = (actual, expected) =>
  assert(Math.abs(actual - expected) <= 1, `Expected ${actual} to be within 1px of ${expected}`);

async function checkBrand(brand, compact = false) {
  const logo = brand.locator(".s-brand-link__full img:visible, .s-brand-link__mark svg:visible");
  const box = await logo.boundingBox();
  closeTo(box.height, 24);
  closeTo(box.width, compact ? 24 : 141.75);
  if (!compact) {
    const image = await logo.evaluate(async (img) => {
      await img.decode();
      const theme = img.closest("[data-theme]")?.dataset.theme;
      const dark = theme ? theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
      return { dark, path: img.getAttribute("src") };
    });
    assert.equal(image.path, image.dark ? "/brand/logo-dark.svg" : "/brand/logo.svg");
    closeTo(box.x, 16);
    closeTo(box.y, 16);
  }
}

async function checkAccount(bar, width) {
  const account = bar.locator(".s-account");
  const hit = await account.boundingBox();
  const avatar = await account.locator(".s-avatar").boundingBox();
  closeTo(hit.width, 44);
  closeTo(hit.height, 44);
  closeTo(hit.x, width - 60);
  closeTo(hit.y, 6);
  closeTo(avatar.width, 40);
  closeTo(avatar.height, 40);
  closeTo(avatar.x, hit.x + 2);
  closeTo(avatar.y, hit.y + 2);
}

export async function checkProductHeader(page, prefix) {
  const width = page.viewportSize().width;
  const brand = page.locator(".s-brand-link:visible");
  assert.equal(await brand.getAttribute("href"), prefix + "/app");
  assert.equal(await page.locator(".s-products,.s-hub__shared,.s-hub__account-links").count(), 0);
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const rail = (await page.locator(".s-rail:visible").count()) === 1;
  await checkBrand(brand, rail);
  if (!rail) {
    const bar = page.locator(".s-chrome-bar:visible");
    closeTo((await bar.boundingBox()).height, 56);
    await checkAccount(bar, width);
  }
}

export async function checkBoardHeader(page, prefix, guest = false) {
  const bar = page.locator(".s-work__bar");
  const brand = bar.locator(".s-work__brand");
  const width = page.viewportSize().width;
  assert.equal(await brand.getAttribute("href"), guest ? prefix || "/" : prefix + "/boards");
  assert.equal(await bar.locator(".s-work__links").count(), 0);
  await checkBrand(brand, guest && width <= 352);
  if (!guest) await checkAccount(bar, width);
  const logo = await brand.boundingBox();
  const tools = await bar.locator(".s-work__tools").boundingBox();
  const title = await bar.locator(".s-work__title").boundingBox();
  assert(logo.x + logo.width <= tools.x && tools.x + tools.width <= width);
  closeTo(tools.y + tools.height / 2, logo.y + logo.height / 2);
  assert(title.width > 100 && title.x + title.width <= width);
  if (width <= 544) assert(title.y >= logo.y + logo.height);
  else assert(title.x >= logo.x + logo.width && title.x + title.width <= tools.x);
}
