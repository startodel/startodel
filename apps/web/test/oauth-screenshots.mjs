import { createHash, randomBytes } from "node:crypto";
import assert from "node:assert/strict";
import en from "../i18n/locales/en.json" with { type: "json" };
import ru from "../i18n/locales/ru.json" with { type: "json" };
import { checkCascade } from "./cascade.mjs";

export async function checkOAuth({
  page,
  visit,
  request,
  origin,
  publicOrigin,
  directory,
  cascade,
  deterministic,
  owner,
  db,
}) {
  const redirect = "https://www.cursor.com/oauth/callback";
  const response = await request.post(origin + "/oauth/register", {
    data: { client_name: "Cursor", redirect_uris: [redirect], token_endpoint_auth_method: "none" },
  });
  assert.equal(response.status(), 201);
  const { client_id } = await response.json();
  try {
    const verifier = randomBytes(32).toString("base64url");
    const authorization = new URLSearchParams({
      client_id,
      redirect_uri: redirect,
      response_type: "code",
      resource: publicOrigin + "/mcp",
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
      code_challenge_method: "S256",
      state: "screen",
    });
    const begin = async () => {
      const r = await request.get(origin + "/oauth/authorize?" + authorization, {
        maxRedirects: 0,
      });
      assert.equal(r.status(), 302);
      return new URL(r.headers().location, origin).search;
    };
    const screenshots = async (stem, { through, section } = {}) => {
      if (cascade) {
        await checkCascade(page);
        return;
      }
      for (const width of [390, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        await page.evaluate(() => document.fonts.ready);
        if (through) {
          await page.evaluate(() => window.scrollTo(0, 0));
          const bottom = await through.evaluate(
            (el) => el.getBoundingClientRect().bottom + scrollY,
          );
          await page.setViewportSize({ width, height: Math.max(900, Math.ceil(bottom) + 100) });
          assert.ok(
            await through.evaluate((el) => el.getBoundingClientRect().bottom <= innerHeight),
          );
        }
        if (stem.startsWith("consent-specimen") && width === 390) continue;
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        await (section ?? page).screenshot({
          path: directory + "/" + stem + "-" + width + ".png",
          animations: "disabled",
        });
      }
    };
    const group = page.locator("#connected-apps");
    async function settingsScreens(state) {
      await page.emulateMedia({ reducedMotion: "reduce" });
      for (const [locale, messages] of Object.entries({ en, ru })) {
        const path = (locale === "ru" ? "/ru" : "") + "/settings";
        for (const theme of ["light", "dark"]) {
          await page.context().addCookies([{ name: "startodel-theme", value: theme, url: origin }]);
          await visit(path);
          const action = group.getByRole("link", {
            name: state === "empty" ? messages.dashboard.connect : messages.agent.another,
            exact: true,
          });
          assert.equal(await action.getAttribute("href"), path + "/connect");
          await group
            .getByText(state === "empty" ? messages.oauth.empty : "Study Bridge", { exact: true })
            .waitFor();
          const capture = (name, options) => screenshots([name, locale, theme].join("-"), options);
          await capture("settings-apps-" + state, { section: group });
          if (state === "empty") continue;
          await action.click();
          await page.waitForURL(origin + path + "/connect");
          const main = page.getByRole("main");
          assert.equal(await main.getByText("Study Bridge").count(), 0);
          const waiting = main.getByRole("status").filter({ hasText: messages.agent.waiting });
          for (const client of ["claude", "chatgpt", "grok", "other"]) {
            await main.getByRole("radio", { name: messages.agent[client + "Hint"] }).click();
            await main.getByText(messages.agent[client + "Add"]).waitFor();
            await main.getByText(messages.agent[client + "Allow"]).waitFor();
            await capture("settings-connect-" + client, { through: waiting });
          }
          await main.getByRole("button", { name: messages.agent.advanced }).click();
          await main.getByLabel(messages.token.name).waitFor();
          await capture("settings-connect-advanced", { through: waiting });
          await main.getByRole("link", { name: messages.settings.back }).click();
          await page.waitForURL(origin + path);
        }
      }
      await page.context().clearCookies({ name: "startodel-theme" });
      await page.emulateMedia({ reducedMotion: null });
    }
    const pending = await begin();
    for (const locale of ["en", "ru"]) {
      const prefix = locale === "en" ? "" : "/ru";
      await visit(prefix + "/consent" + pending);
      await page
        .getByRole("button", { name: locale === "en" ? "Allow" : "Разрешить", exact: true })
        .waitFor();
      await screenshots("consent-" + locale);
      await visit(prefix + "/design/screens/consent?chrome=0");
      await page.getByRole("heading", { name: /Grok Bot/ }).waitFor();
      await screenshots("consent-specimen-" + locale);
    }
    // Inspect the actual form POST and end navigation locally before following the callback.
    let location;
    await page.route(
      origin + "/oauth/decision",
      async (route) => {
        const response = await route.fetch({
          maxRedirects: 0,
          headers: { ...route.request().headers(), origin: publicOrigin },
        });
        location = response.headers().location;
        await route.fulfill({
          status: 200,
          contentType: "text/plain",
          body: String(response.status()),
        });
      },
      { times: 1 },
    );
    await visit("/consent" + pending);
    await page.getByRole("button", { name: "Allow", exact: true }).click();
    await page.waitForURL(origin + "/oauth/decision", { timeout: 10000 });
    assert.equal(await page.locator("body").innerText(), "303", "consent form response");
    const callback = new URL(location);
    assert.equal(callback.origin + callback.pathname, redirect);
    const code = callback.searchParams.get("code");
    assert.ok(code);
    const exchange = await request.post(origin + "/oauth/token", {
      form: {
        client_id,
        resource: publicOrigin + "/mcp",
        grant_type: "authorization_code",
        redirect_uri: redirect,
        code_verifier: verifier,
        code,
      },
    });
    assert.equal(exchange.status(), 200);
    const initialize = async (token, name, version) => {
      const response = await request.post(origin + "/mcp", {
        headers: {
          authorization: "Bearer " + token,
          accept: "application/json, text/event-stream",
        },
        data: {
          jsonrpc: "2.0",
          id: 1,
          method: "initialize",
          params: {
            protocolVersion: "2025-11-25",
            capabilities: {},
            clientInfo: { name, version },
          },
        },
      });
      assert.ok((await response.json()).result);
    };
    await initialize((await exchange.json()).access_token, "Study Bridge", "4.1");
    const createToken = async (name) => {
      const result = await request.post(origin + "/api/mcp-tokens", { data: { name } });
      assert.equal(result.status(), 201);
      return result.json();
    };
    const laptop = await createToken("Laptop");
    const spare = await createToken("Spare");
    await initialize(laptop.token, "Study Desk", "2.3");
    if (deterministic) {
      await db.$client.query(
        "update oauth_connections set created_at=$1, last_active_at=$1 where client_id=$2",
        ["2026-06-15T12:00:00Z", client_id],
      );
    }
    for (const locale of ["en", "ru"]) {
      await visit((locale === "ru" ? "/ru" : "") + "/settings");
      await group.getByText("Grok Bot / Cursor", { exact: true }).waitFor();
      await group.getByText("www.cursor.com", { exact: true }).waitFor();
      await group.getByText("Study Bridge", { exact: true }).waitFor();
      await group.getByText("4.1", { exact: true }).waitFor();
      const tokens = page.locator(".s-tokens__list");
      await tokens.getByText("Study Desk", { exact: true }).waitFor();
      await tokens.getByText("2.3", { exact: true }).waitFor();
      await tokens.getByText(locale === "en" ? "Never connected" : "Ещё не подключался").waitFor();
      await screenshots("settings-connections-" + locale, { through: tokens });
    }
    await settingsScreens("connected");
    await group.getByRole("link", { name: ru.agent.another }).click();
    await page.getByRole("radio", { name: ru.agent.otherHint }).waitFor();
    await initialize(spare.token, "Study Notebook", "1.2");
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await page.getByText("Study Notebook", { exact: true }).waitFor();
    assert.equal(await page.getByRole("radio").count(), 0);
    assert.equal(await page.getByText("Study Bridge", { exact: true }).count(), 0);
    assert.equal(await page.getByText("Study Desk", { exact: true }).count(), 0);
    await page.getByRole("link", { name: ru.settings.back }).click();
    await page.waitForURL(origin + "/ru/settings");
    await page.locator(".s-tokens__list").getByText("Study Notebook", { exact: true }).waitFor();
    for (const { id } of [laptop, spare])
      assert.equal((await request.delete(origin + "/api/mcp-tokens/" + id)).status(), 204);
    await page.getByRole("button", { name: "Отключить", exact: true }).click();
    await group.getByText(ru.oauth.empty, { exact: true }).waitFor();
    // An Owner already in Settings can replace their last Connection before onboarding.
    await group.getByRole("link").click();
    await page.waitForURL(origin + "/ru/settings/connect", { timeout: 5000 });
    await page.getByRole("link", { name: ru.settings.back }).click();
    await page.waitForURL(origin + "/ru/settings");
    assert.equal((await owner.getProfile()).onboardedAt, null);
    await owner.updateProfile({ onboardedAt: new Date() });
    await settingsScreens("empty");
  } finally {
    for (const table of ["oauth_connections", "oauth_requests", "oauth_clients"]) {
      const key = table === "oauth_clients" ? "id" : "client_id";
      await db.$client.query(`delete from ${table} where ${key}=$1`, [client_id]);
    }
  }
}
