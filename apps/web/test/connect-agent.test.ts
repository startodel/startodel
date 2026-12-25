import { readFileSync } from "node:fs";
import { expect, test } from "vite-plus/test";
import en from "../i18n/locales/en.json";
import ru from "../i18n/locales/ru.json";
import { isFirstTrackConnect, pollsForAnotherAgent } from "../app/utils/connect-agents";

const component = readFileSync(
  new URL("../app/components/ui/ConnectAgent.vue", import.meta.url),
  "utf8",
);
const clients = ["chatgpt", "claude", "grok", "other"] as const;
const catalogs = { en, ru } as const;

test("both starter prompts ask for Lessons, Quizzes and a way to resume", () => {
  expect(en.next.buildPrompt).toMatch(
    /get_guide.*\{goals\}.*objectives.*2-6 Lessons per Topic.*Quiz.*prompt/i,
  );
  expect(ru.next.buildPrompt).toMatch(/get_guide.*\{goals\}.*цели.*от 2 до 6 уроков.*квиз.*запрос/);
});

test("each client has its own instructions and the picker reads them from the catalogs", () => {
  for (const client of clients) {
    const add = (client + "Add") as keyof typeof en.agent;
    const allow = (client + "Allow") as keyof typeof en.agent;
    expect(en.agent[add], add).toMatch(/URL|url|адрес/i);
    expect(ru.agent[add]).toMatch(/адрес/);
    expect(en.agent[allow]).toMatch(/open the sign-in window/i);
    expect(en.agent[allow]).toMatch(/sign in to Startodel/i);
    expect(en.agent[allow]).toMatch(/“Allow”/);
    expect(ru.agent[allow]).toMatch(/откройте окно входа/);
    expect(ru.agent[allow]).toMatch(/войдите в Startodel/);
    expect(ru.agent[allow]).toMatch(/«Разрешить»/);
    for (const locale of ["en", "ru"] as const) {
      for (const key of [add, allow]) {
        expect(catalogs[locale].agent[key], locale + " " + key).not.toMatch(
          /agent opens|opens Startodel|откроет страницу|агент откроет|Откроется Startodel/i,
        );
      }
    }
    expect(component).toContain(`t('agent.${add}')`);
    expect(component).toContain(`t('agent.${allow}')`);
    expect(component).toContain(`client === '${client}'`);
  }
  expect(en.agent.grok).toBe("Grok Bot");
  expect(ru.agent.grok).toBe("Grok Bot");
  expect(en.agent.grokAdd).toMatch(/custom connector/i);
  expect(ru.agent.grokAdd).toMatch(/коннектор/);
  expect(en.agent.other).toBe("Other agent");
  expect(ru.agent.other).toBe("Другой агент");
  expect(en.agent.otherAdd).toMatch(/Codex/);
  expect(en.agent.otherAdd).toMatch(/Claude Code/);
  expect(component).toContain("v-else-if=\"client === 'other'\"");
  expect(en.agent.advanced).toBe("Advanced");
  expect(ru.agent.advanced).toBe("Дополнительно");
  expect(en.agent.tokenText).toMatch(/CLI/);
  expect(en.agent.tokenText).toMatch(/automation/);
  expect(ru.agent.tokenText).toMatch(/автоматизац/);
  expect(en.agent.tokenText + ru.agent.tokenText).not.toMatch(
    /open a browser|opens a page|откроет страницу|не открывает браузер/i,
  );
  expect(component).toContain("t('agent.advanced')");
  expect(component).toContain("token.create");
  expect(component).not.toContain("tokenTitle");
});

test("a connected page keeps every live agent and offers another", () => {
  expect(en.agent.another).toBe("Connect another agent");
  expect(ru.agent.another).toBe("Подключить ещё агента");
  expect(component).toContain('t("agent.another")');
  expect(component).toContain("<UiAgentIdentity");
  expect(component).toContain('v-if="showSetup"');
  expect(pollsForAnotherAgent({ connected: true, adding: false, busy: false, hidden: false })).toBe(
    false,
  );
  expect(pollsForAnotherAgent({ connected: true, adding: true, busy: false, hidden: false })).toBe(
    true,
  );
  expect(
    pollsForAnotherAgent({ connected: false, adding: false, busy: false, hidden: false }),
  ).toBe(true);
  expect(pollsForAnotherAgent({ connected: true, adding: true, busy: true, hidden: false })).toBe(
    false,
  );
  expect(pollsForAnotherAgent({ connected: false, adding: false, busy: false, hidden: true })).toBe(
    false,
  );
});

test("a first-time connection shows the shared starter prompt and a way back to Tracks", () => {
  expect(en.dashboard.returnTracks).toBe("Return to my Tracks");
  expect(ru.dashboard.returnTracks).toBe("К моим трекам");
  for (const text of [
    en.dashboard.returnTracks,
    ru.dashboard.returnTracks,
    ru.dashboard.sendPrompt,
  ]) {
    expect(text, text).not.toMatch(/[—–]/);
    expect(text, text).not.toMatch(/(^|\s)(мы|наш\w*)\b/iu);
  }
  expect(component).toContain('t("dashboard.sendPrompt")');
  expect(component).toContain('t("dashboard.returnTracks")');
  expect(component).toContain('t("agent.ask")');
  expect(component).toContain('t("settings.back")');
  expect(component).toContain('tracksTo: "/dashboard"');
  expect(component).toContain('v-if="firstTrack && !adding"');
  expect(component).toContain('v-else-if="!settings"');
  expect(isFirstTrackConnect("1")).toBe(true);
  expect(isFirstTrackConnect(["1"])).toBe(true);
  expect(isFirstTrackConnect(undefined)).toBe(false);
  expect(isFirstTrackConnect("0")).toBe(false);

  const page = readFileSync(new URL("../app/pages/settings/connect.vue", import.meta.url), "utf8");
  const dashboard = readFileSync(new URL("../app/pages/dashboard.vue", import.meta.url), "utf8");
  expect(page).toContain("useFirstTrackPrompt()");
  expect(page).toContain("isFirstTrackConnect(route.query.learn)");
  expect(page).toContain(':first-track="learning"');
  expect(page).toContain(':prompt="learning ? firstPrompt : undefined"');
  expect(page).toContain("settingsDestination(");
  expect(page).toContain("settingsOrigin(route.query.from)");
  expect(dashboard).toContain("connectTo: firstTrackConnectTo");
  expect(dashboard).toContain("settingsDestination('/settings/connect', 'learning')");
});
