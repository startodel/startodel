import { createHash, randomBytes } from "node:crypto";
import assert from "node:assert/strict";
import en from "../i18n/locales/en.json" with { type: "json" };
import ru from "../i18n/locales/ru.json" with { type: "json" };
import { checkCascade } from "./cascade.mjs";
import { checkPhoneHeader } from "./product-navigation-screenshots.mjs";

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
    const group = page.locator("#connections");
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
            .getByText(
              state === "empty" ? messages.settings.connectionsEmpty : "Grok Bot / Cursor",
              {
                exact: true,
              },
            )
            .first()
            .waitFor();
          const capture = (name, options) => screenshots([name, locale, theme].join("-"), options);
          if (state === "mixed") {
            const rows = group
              .getByRole("list", { name: messages.settings.connections })
              .getByRole("listitem");
            assert.equal(await rows.count(), 3);
            const app = rows.filter({ hasText: "Grok Bot / Cursor" });
            assert.equal(
              await app.locator(".s-agent-identity__name").innerText(),
              "Grok Bot / Cursor",
            );
            assert.equal(await group.getByText("Study Bridge", { exact: true }).count(), 0);
            assert.equal(await app.getByText("Grok Bot / Cursor", { exact: true }).count(), 1);
            await app.getByText("www.cursor.com", { exact: true }).waitFor();
            assert.equal(await app.getByText("4.1", { exact: true }).count(), 0);
            await app.getByText(messages.connectedAgent.oauth).waitFor();
            await app.getByRole("button", { name: messages.oauth.disconnect }).waitFor();
            const used = rows.filter({ hasText: "Study Desk" });
            await used.getByText("2.3", { exact: true }).waitFor();
            await used
              .getByText(messages.connectedAgent.tokenNamed.replace("{name}", "Laptop"))
              .waitFor();
            await rows
              .filter({ hasText: "Spare" })
              .getByText(messages.connectedAgent.unused)
              .waitFor();
            assert.equal(
              await group.getByRole("button", { name: messages.token.revoke }).count(),
              2,
            );
            if (deterministic) {
              await rows.nth(0).getByText("Spare", { exact: true }).waitFor();
              assert.equal(
                await rows.nth(1).locator(".s-agent-identity__name").innerText(),
                "Grok Bot / Cursor",
              );
              await rows.nth(2).getByText("Study Desk", { exact: true }).waitFor();
            }
          }
          await capture("settings-connections-" + state, { through: group });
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
          await page.setViewportSize({ width: 390, height: 900 });
          const viewport = main.locator(".s-connect__token pre");
          const dimensions = await viewport.evaluate((el) => {
            el.scrollLeft = el.scrollWidth;
            const result = {
              pageWidth: document.documentElement.scrollWidth,
              right: el.getBoundingClientRect().right,
              width: el.clientWidth,
              content: el.scrollWidth,
              reached: el.scrollLeft,
              overflow: getComputedStyle(el).overflowX,
            };
            el.scrollLeft = 0;
            return result;
          });
          assert.equal(dimensions.pageWidth, 390);
          assert.ok(dimensions.right <= 390 && dimensions.overflow === "auto");
          assert.ok(dimensions.reached >= dimensions.content - dimensions.width - 1);
          await capture("settings-connect-advanced", { through: waiting });
          await main.getByLabel(messages.token.name).fill("Workstation");
          const created = page.waitForResponse(
            (response) =>
              response.url() === origin + "/api/mcp-tokens" &&
              response.request().method() === "POST",
          );
          await main.getByRole("button", { name: messages.token.create }).click();
          const response = await created;
          assert.equal(response.status(), 201);
          const { id, token } = await response.json();
          const notice = main.getByRole("status").filter({ hasText: messages.token.once });
          await notice.getByRole("button", { name: messages.ui.copy }).waitFor();
          await capture("settings-connect-created", { through: waiting });
          await initialize(token, "Workstation", "1.0");
          await page.evaluate(() => window.dispatchEvent(new Event("focus")));
          await main.getByText("Workstation", { exact: true }).waitFor();
          assert.equal(await main.getByRole("radio").count(), 0);
          assert.equal(await waiting.count(), 0);
          await notice.getByRole("button", { name: messages.token.dismiss }).click();
          assert.equal(await notice.count(), 0);
          assert.equal((await request.delete(origin + "/api/mcp-tokens/" + id)).status(), 204);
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
      await page.setViewportSize({ width: 320, height: 700 });
      await checkPhoneHeader(page, true);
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
      await db.$client.query(
        "update mcp_tokens set created_at=$1, last_used_at=$2, token_prefix=$3 where id=$4",
        ["2026-06-14T12:00:00Z", "2026-06-18T12:00:00Z", "sto_laptop01", laptop.id],
      );
      await db.$client.query("update mcp_tokens set created_at=$1, token_prefix=$2 where id=$3", [
        "2026-06-16T12:00:00Z",
        "sto_spare001",
        spare.id,
      ]);
    }
    await settingsScreens("mixed");
    // Settings lists every connected agent. The connect page is the picker.
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.context().addCookies([{ name: "startodel-theme", value: "light", url: origin }]);
    await visit("/ru/settings");
    const listed = page
      .getByRole("list", { name: ru.settings.connections })
      .getByRole("listitem")
      .filter({ hasText: "www.cursor.com" });
    await listed.locator(".s-agent-identity__name").waitFor();
    assert.equal(await listed.locator(".s-agent-identity__name").innerText(), "Grok Bot / Cursor");
    assert.equal(await listed.getByText("Grok Bot / Cursor", { exact: true }).count(), 1);
    assert.equal(await listed.getByText("Study Bridge", { exact: true }).count(), 0);
    assert.equal(await listed.getByText("4.1", { exact: true }).count(), 0);
    await screenshots("onboarding-connect-agents-ru-light");
    await page.context().clearCookies({ name: "startodel-theme" });
    await page.emulateMedia({ reducedMotion: null });
    await visit("/ru/settings");
    // The picker renders before useConnectAgent has read the existing connections.
    // Start the new agent only after both initial responses, or it can join that snapshot.
    await Promise.all([
      page.waitForResponse(origin + "/api/connections"),
      page.waitForResponse(origin + "/api/mcp-tokens"),
      group.getByRole("link", { name: ru.agent.another }).click(),
    ]);
    await page.getByRole("radio", { name: ru.agent.otherHint }).waitFor();
    await initialize(spare.token, "Study Notebook", "1.2");
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await page.getByText("Study Notebook", { exact: true }).waitFor();
    assert.equal(await page.getByRole("radio").count(), 0);
    assert.equal(await page.getByText("Study Bridge", { exact: true }).count(), 0);
    assert.equal(await page.getByText("Study Desk", { exact: true }).count(), 0);
    await page.getByRole("link", { name: ru.settings.back }).click();
    await page.waitForURL(origin + "/ru/settings");
    await group.getByText("Study Notebook", { exact: true }).waitFor();
    await group.getByRole("button", { name: ru.oauth.disconnect }).click();
    await group.getByRole("button", { name: ru.oauth.disconnect }).waitFor({ state: "detached" });
    assert.equal(await group.getByText("Grok Bot / Cursor", { exact: true }).count(), 0);
    for (const client of ["Study Desk", "Study Notebook"]) {
      const row = group.getByRole("listitem").filter({ hasText: client });
      await row.getByRole("button", { name: ru.token.revoke }).click();
      await page
        .getByRole("dialog", { name: ru.settings.confirm })
        .getByRole("button", { name: ru.token.revoke })
        .click();
      await row.waitFor({ state: "detached" });
    }
    await group.getByText(ru.settings.connectionsEmpty, { exact: true }).waitFor();
    // An Owner already in Settings can replace their last Connection before onboarding.
    await group.getByRole("link").click();
    await page.waitForURL(origin + "/ru/settings/connect", { timeout: 5000 });
    await page.getByRole("heading", { name: ru.dashboard.connect, level: 1 }).waitFor();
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
