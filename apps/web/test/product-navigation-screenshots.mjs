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

async function checkBrand(brand, compact = false, inset = 16, center = 28) {
  assert.equal(await brand.count(), 1);
  const mark = brand.locator(".s-logo--tile svg:visible");
  const text = brand.locator(".s-brand-link__wordmark img:visible");
  const hit = await brand.boundingBox();
  const tile = await mark.boundingBox();
  assert(
    await brand.evaluate(
      (link) =>
        link.matches("a[href]") &&
        link.tabIndex === 0 &&
        !!link.getAttribute("aria-label") &&
        [...link.querySelectorAll("*")].every((child) => child.tabIndex < 0) &&
        [...link.children].every((child) => child.getAttribute("aria-hidden") === "true"),
    ),
  );
  closeTo(hit.height, 44);
  closeTo(hit.width, compact ? 44 : 147.75);
  closeTo(tile.height, 30);
  closeTo(tile.width, 30);
  closeTo(tile.y + tile.height / 2, hit.y + hit.height / 2);
  if (!(await brand.evaluate((el) => !!el.closest(".s-rail")))) closeTo(tile.y, center - 15);
  assert.equal(await text.count(), compact ? 0 : 1);
  if (compact) {
    closeTo(tile.x + tile.width / 2, hit.x + hit.width / 2);
    return;
  }
  const image = await text.evaluate(async (img) => {
    await img.decode();
    const theme = img.closest("[data-theme]")?.dataset.theme;
    const dark = theme ? theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
    return { dark, path: img.getAttribute("src"), alt: img.getAttribute("alt") };
  });
  assert.equal(image.path, image.dark ? "/brand/wordmark-dark.svg" : "/brand/wordmark.svg");
  assert.equal(image.alt, "");
  const word = await text.boundingBox();
  closeTo(tile.x, inset);
  closeTo(word.x - tile.x - tile.width, 6);
  closeTo(word.y, center - 12);
  closeTo(word.width, 111.75);
  closeTo(word.height, 24);
  closeTo(word.x + word.width, hit.x + hit.width);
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

async function checkAccount(bar, width, inset = 16, center = 28) {
  const account = bar.locator(".s-account");
  const hit = await account.boundingBox();
  const avatar = await account.locator(".s-avatar").boundingBox();
  closeTo(hit.width, 44);
  closeTo(hit.height, 44);
  closeTo(hit.x, width - inset - 44);
  closeTo(hit.y, center - 22);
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
  const inset = width <= 544 ? 6 : width <= 784 ? 10 : 22;
  const zoom = await page.locator(".s-zoom-controls").boundingBox();
  const pill = await bar.locator(".s-work__pill").boundingBox();
  const center = pill.y + pill.height / 2;
  closeTo(zoom.x, inset);
  closeTo(page.viewportSize().height - zoom.y - zoom.height, inset);
  closeTo(pill.y, inset);
  await checkBrand(brand, width < 360, inset, center);
  if (!guest) await checkAccount(bar, width, inset, center);
  assert.equal(await bar.locator(".s-work__pill .s-work__outline").count(), 1);
  assert.equal(await page.locator(".s-work__foot button").count(), 0);
  const logo = await brand.boundingBox();
  const tools = await bar.locator(".s-work__tools").boundingBox();
  const title = await bar.locator(".s-work__title").boundingBox();
  closeTo(logo.x, inset);
  closeTo(tools.x + tools.width, width - inset);
  assert(logo.x + logo.width <= tools.x);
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
    assert(tools.x - (logo.x + logo.width) >= 8);
    closeTo(title.y, tools.y + tools.height);
    closeTo(title.width, width - 2 * inset);
    closeTo(title.height, 44);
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
      slot.getBoundingClientRect().right -
      parseFloat(getComputedStyle(slot).paddingRight) -
      parseFloat(getComputedStyle(el.parentElement).paddingRight);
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

export async function checkBoardContents(page) {
  const popup = page.locator(".s-popover:has(.s-work__picker)");
  await popup.waitFor();
  const panel = await popup.boundingBox();
  const bar = await page.locator(".s-work__bar").boundingBox();
  const { width, height } = page.viewportSize();
  if (width <= 544) assert.equal(await popup.locator(".s-popup__arrow").isVisible(), false);
  assert(panel.y >= bar.y + bar.height, "Contents clears the title and controls");
  assert(panel.x >= 0 && panel.x + panel.width <= width && panel.y + panel.height <= height);
}
