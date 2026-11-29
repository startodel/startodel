import assert from "node:assert/strict";
import ru from "../i18n/locales/ru.json" with { type: "json" };

async function initialize(request, origin, token, name, version) {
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
  assert.ok((await response.json()).result, name + " initialize");
}

async function issue(request, origin, name) {
  const response = await request.post(origin + "/api/mcp-tokens", { data: { name } });
  assert.equal(response.status(), 201);
  return response.json();
}

/**
 * Russian connect screen once an agent is already connected: the list, the picker,
 * and the Grok Bot and other-agent instructions at desktop and phone width.
 */
export async function checkConnectAnother({ page, visit, request, origin, directory, cascade }) {
  const laptop = await issue(request, origin, "Laptop");
  await initialize(request, origin, laptop.token, "Grok Bot", "1.4.2");
  await visit("/ru/onboarding/connect");
  await page.getByRole("button", { name: ru.agent.another, exact: true }).waitFor();
  await page.getByText("1.4.2", { exact: true }).waitFor();
  await page.getByText(ru.agent.connected, { exact: true }).waitFor();
  assert.equal(await page.getByRole("radio", { name: ru.agent.grokHint }).count(), 0);

  const shot = async (name) => {
    if (cascade || !directory) return;
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({
        path: directory + "/" + name + "-ru-" + width + ".png",
        animations: "disabled",
        fullPage: true,
      });
      console.log(name + "-ru-" + width);
    }
  };

  await shot("connect-another-connected");
  await page.getByRole("button", { name: ru.agent.another, exact: true }).click();
  for (const hint of [
    ru.agent.chatgptHint,
    ru.agent.claudeHint,
    ru.agent.grokHint,
    ru.agent.otherHint,
  ])
    await page.getByRole("radio", { name: hint }).waitFor();
  await page.getByText("1.4.2", { exact: true }).waitFor();
  await page.getByText(ru.agent.claudeAllow).waitFor();
  await shot("connect-another-picker");

  await page.getByRole("radio", { name: ru.agent.grokHint }).click();
  await page.getByText(ru.agent.grokAdd).waitFor();
  await page.getByText(ru.agent.grokAllow).waitFor();
  await shot("connect-another-grok");

  const desk = await issue(request, origin, "Desk");
  await initialize(request, origin, desk.token, "Codex", "0.3.1");
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.getByText("0.3.1", { exact: true }).waitFor();
  await page.getByText("1.4.2", { exact: true }).waitFor();

  await page.getByRole("radio", { name: ru.agent.otherHint }).click();
  await page.getByText(ru.agent.otherAdd).waitFor();
  await page.getByText(ru.agent.otherAllow).waitFor();
  await page.getByRole("tab", { name: ru.agent.claudeCode }).waitFor();
  await shot("connect-another-other");

  await page.setViewportSize({ width: 1280, height: 900 });
  await visit("/dashboard");
}
