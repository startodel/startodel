import { createHash, randomBytes } from "node:crypto";
import assert from "node:assert/strict";
import { checkCascade } from "./cascade.mjs";

export async function checkOAuth({
  page,
  visit,
  request,
  origin,
  publicOrigin,
  directory,
  cascade,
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
    const screenshots = async (stem, through) => {
      if (cascade) {
        await checkCascade(page);
        return;
      }
      for (const width of [390, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        await page.evaluate(() => document.fonts.ready);
        if (through) {
          await page.evaluate(() => window.scrollTo(0, 0));
          const bottom = await through.evaluate((el) => el.getBoundingClientRect().bottom);
          await page.setViewportSize({ width, height: Math.ceil(bottom) + 100 });
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        }
        if (stem.startsWith("consent-specimen") && width === 390) continue;
        await page.screenshot({
          path: directory + "/" + stem + "-" + width + ".png",
          animations: "disabled",
        });
      }
    };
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
    await page.route(origin + "/oauth/decision", async (route) => {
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
    });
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
    for (const locale of ["en", "ru"]) {
      await visit((locale === "ru" ? "/ru" : "") + "/settings");
      const group = page.locator("#connected-apps");
      await group.getByText("Grok Bot / Cursor", { exact: true }).waitFor();
      await group.getByText("www.cursor.com", { exact: true }).waitFor();
      await group.getByText("Study Bridge", { exact: true }).waitFor();
      await group.getByText("4.1", { exact: true }).waitFor();
      const tokens = page.locator(".s-tokens__list");
      await tokens.getByText("Study Desk", { exact: true }).waitFor();
      await tokens.getByText("2.3", { exact: true }).waitFor();
      await tokens.getByText(locale === "en" ? "Never connected" : "Ещё не подключался").waitFor();
      await screenshots("settings-connections-" + locale, tokens);
    }
    for (const { id } of [laptop, spare])
      assert.equal((await request.delete(origin + "/api/mcp-tokens/" + id)).status(), 204);
    await page.getByRole("button", { name: "Отключить", exact: true }).click();
    await page.getByText("Подключений пока нет", { exact: true }).waitFor();
  } finally {
    for (const table of ["oauth_connections", "oauth_requests", "oauth_clients"]) {
      const key = table === "oauth_clients" ? "id" : "client_id";
      await db.$client.query(`delete from ${table} where ${key}=$1`, [client_id]);
    }
  }
}
