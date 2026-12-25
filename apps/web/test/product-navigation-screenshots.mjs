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

async function checkBrand(brand, compact = false, hitHeight = 44) {
  const logo = brand.locator(".s-brand-link__full img:visible, .s-brand-link__mark svg:visible");
  const box = await logo.boundingBox();
  const hit = await brand.boundingBox();
  closeTo(hit.height, hitHeight);
  closeTo(hit.width, compact ? 44 : 177.1875);
  closeTo(box.height, 30);
  closeTo(box.width, compact ? 30 : 177.1875);
  closeTo(box.x + box.width / 2, hit.x + hit.width / 2);
  closeTo(box.y + box.height / 2, hit.y + hit.height / 2);
  if (!compact) {
    const image = await logo.evaluate(async (img) => {
      await img.decode();
      const theme = img.closest("[data-theme]")?.dataset.theme;
      const dark = theme ? theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
      return { dark, path: img.getAttribute("src") };
    });
    assert.equal(image.path, image.dark ? "/brand/logo-dark.svg" : "/brand/logo.svg");
    closeTo(box.x, 16);
    closeTo(box.y, 13);
  }
}

export async function checkPhoneHeader(page, compact) {
  await page.evaluate(() => document.fonts.ready);
  const bar = page.locator(".s-site__inner, .s-focus__bar");
  const brand = bar.locator(".s-brand-link");
  const actions = await bar.locator(".s-site__actions, .s-focus__actions").boundingBox();
  closeTo((await bar.boundingBox()).height, 56);
  await checkBrand(brand, compact);
  const logo = await brand.boundingBox();
  assert(
    logo.x + logo.width <= actions.x && actions.x + actions.width <= page.viewportSize().width,
  );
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
  await page.evaluate(() => document.fonts.ready);
  await checkBrand(brand, width <= 384, 56);
  if (!guest) await checkAccount(bar, width);
  const logo = await brand.boundingBox();
  const tools = await bar.locator(".s-work__tools").boundingBox();
  const title = await bar.locator(".s-work__title").boundingBox();
  assert(logo.x + logo.width <= tools.x && tools.x + tools.width <= width);
  closeTo(tools.y + tools.height / 2, logo.y + logo.height / 2);
  assert(title.width > 100 && title.x + title.width <= width);
  if (width <= 416) {
    const targets = bar.locator(".s-work__pill button");
    assert(
      await targets.evaluateAll(
        (els) => els.length > 0 && els.every((el) => el.offsetHeight >= 44 && el.offsetWidth >= 44),
      ),
    );
  }
  if (width <= 544) {
    closeTo(title.y, logo.y + logo.height);
    closeTo(title.width, width - 32);
    if (!guest) closeTo((await bar.boundingBox()).height, 100);
  } else {
    assert(title.x >= logo.x + logo.width);
    closeTo(title.x + title.width, tools.x);
  }
  // The hit area ends with the name, even when the title row has room to spare.
  const name = bar.locator(guest ? ".s-work__title h1 span" : ".s-work__title h1 button");
  assert.equal(await name.innerText(), await name.getAttribute("title"));
  const { natural, available, client, scroll, overflow } = await name.evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const slot = el.closest(".s-work__title");
    const end =
      slot.getBoundingClientRect().right - parseFloat(getComputedStyle(slot).paddingRight);
    return {
      natural: range.getBoundingClientRect().width,
      available: end - el.getBoundingClientRect().left,
      client: el.clientWidth,
      scroll: el.scrollWidth,
      overflow: getComputedStyle(el).textOverflow,
    };
  });
  closeTo(client, Math.min(natural, available));
  if (natural > available + 1) {
    assert(scroll > client);
    assert.equal(overflow, "ellipsis");
  } else assert(scroll <= client + 1);
}
