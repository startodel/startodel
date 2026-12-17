import { baseCompile } from "@intlify/message-compiler";
import { expect, test } from "vite-plus/test";
import { checkMessages } from "./i18n.mjs";
import en from "../apps/web/i18n/locales/en.json";
import ru from "../apps/web/i18n/locales/ru.json";

const messageNode = { resource: 0, plural: 1, message: 2, text: 3, named: 4, literal: 9 } as const;

function textOf(node: {
  type: number;
  value?: string;
  key?: string;
  items?: { type: number; value?: string; key?: string }[];
  cases?: { type: number }[];
  body?: { type: number };
}): string {
  if (node.type === messageNode.text || node.type === messageNode.literal) return node.value ?? "";
  if (node.type === messageNode.named) return "{" + (node.key ?? "") + "}";
  if (node.type === messageNode.message) return (node.items ?? []).map(textOf).join("");
  if (node.type === messageNode.plural) return (node.cases ?? []).map(textOf).join("");
  if (node.type === messageNode.resource && node.body) return textOf(node.body);
  return "";
}

function render(message: string) {
  const errors: string[] = [];
  const { ast } = baseCompile(message, { onError: (error) => errors.push(error.message) });
  expect(errors).toEqual([]);
  return textOf(ast);
}

test("Mastery 1 hints identify Quizzes as the only automatic route to level 2", () => {
  expect(en.mastery.evidence1).toContain("Only Quiz results");
  expect(ru.mastery.evidence1).toContain("Только результаты тестов");
  expect(en.mastery.evidence1).not.toContain("Exercise");
  expect(ru.mastery.evidence1).not.toContain("задач");
});

test("Mastery 2 hints give the passing score for each Quiz in both languages", () => {
  for (const hint of [en.review.levelTwoHint, en.mastery.evidence2]) {
    expect(hint).toContain("at least 80%");
    expect(hint).toContain("latest attempt at each Quiz");
    expect(hint).toContain("including Practice");
    expect(hint).not.toContain("Lesson Quiz");
  }
  for (const hint of [ru.review.levelTwoHint, ru.mastery.evidence2]) {
    expect(hint).toContain("не менее 80 %");
    expect(hint).toContain("последней попытке каждого теста");
    expect(hint).toContain("включая тренировочный тест");
  }
  expect(en.mastery.evidence2).toContain("at least one Quiz");
  expect(en.mastery.evidence2).not.toContain("Exercise");
  expect(ru.mastery.evidence2).toContain("хотя бы один тест");
  expect(ru.mastery.evidence2).not.toContain("задач");
});

test("UI copy matches the rules the product actually applies", () => {
  expect(en.oauth.canDo).toContain("Profile");
  expect(en.oauth.canDo).toContain("Invite Codes");
  expect(en.oauth.canDo).toContain("progress reset");
  expect(en.oauth.canDo).toContain("approve");
  expect(ru.oauth.canDo).toContain("профиль");
  expect(ru.oauth.canDo).toContain("коды доступа");
  expect(ru.oauth.canDo).toContain("сброс прогресса");
  expect(ru.oauth.canDo).toContain("подтверждаете");
  expect(en.audit.inviteReady).not.toMatch(/invite/i);
  expect(en.audit.inviteReady).toContain("Content checks");
  expect(ru.audit.inviteReady).not.toContain("по коду");
  expect(ru.audit.inviteReady).toContain("Проверки контента");
  expect(en.audit.inviteNotReady).toContain("Content checks");
  expect(ru.audit.inviteNotReady).toContain("Проверки контента");
  expect(en.track.leavePrivate).not.toMatch(/rejoin to pick up/i);
  expect(en.track.leavePrivate).toContain("private");
  expect(en.track.leaveText).toContain("Rejoin");
  expect(ru.track.leavePrivate).not.toContain("вернётесь");
  expect(ru.track.leavePrivate).toContain("закрыт");
  expect(en.invite.confirm).toContain("lose access");
  expect(en.invite.confirmUnused).not.toContain("lose access");
  expect(en.invite.confirmUnused).toContain("start the Track");
  expect(ru.invite.confirm).toContain("потеряет доступ");
  expect(ru.invite.confirmUnused).not.toContain("потеряет доступ");
  expect(ru.invite.confirmUnused).toContain("Начать трек");
  for (const hint of [en.publicProfile.handleHint, ru.publicProfile.handleHint]) {
    const text = render(hint);
    expect(text).toContain("/t/{slug}");
    expect(text).toContain("/u/{handle}/{slug}");
  }
  expect(en.publicProfile.handleHint).toContain("stop working");
  expect(en.publicProfile.handleHint).toContain("stay the same");
  expect(ru.publicProfile.handleHint).toContain("перестают работать");
  expect(ru.publicProfile.handleHint).toContain("сохраняются");
  expect(render(en.invite.confirmUnused)).toContain("{tail}");
  expect(render(ru.invite.confirmUnused)).toContain("{tail}");
  expect(en.grill.once).toContain("here");
  expect(ru.grill.once).toContain("здесь");
  expect(en.mastery.evidence3).toContain("usual way");
  expect(en.mastery.evidence4).toContain("usual way");
  expect(ru.mastery.evidence3).toContain("Обычно");
  expect(ru.mastery.evidence4).toContain("Обычно");
  const changed = [
    ru.review.levelTwoHint,
    ru.mastery.evidence2,
    ru.mastery.evidence3,
    ru.mastery.evidence4,
    ru.grill.once,
    ru.track.leavePrivate,
    ru.publicProfile.handleHint,
    ru.oauth.canDo,
    ru.invite.confirmUnused,
    ru.audit.inviteReady,
    ru.audit.inviteNotReady,
  ];
  for (const message of changed) {
    expect(message).not.toMatch(/[—–]/);
    expect(message).not.toMatch(/(?:^|\s)(?:мы|наш|наша|наше|наши|нам|нами)(?:\s|$)/iu);
  }
});

test("reports missing, extra, empty, unknown and unused messages", () => {
  expect(
    checkMessages(
      { ui: { label: "Тема", missing: "Трек", empty: "", unused: "Урок" } },
      { ui: { label: "Topic", extra: "Extra", empty: "Empty", unused: "Lesson" } },
      ["ui.label", "ui.missing", "ui.empty", "ui.extra", "ui.unknown"],
    ),
  ).toEqual(
    expect.arrayContaining([
      "en: missing ui.missing",
      "ru: missing ui.extra",
      "ru: empty ui.empty",
      "unknown key ui.unknown",
      "unused key ui.unused",
    ]),
  );
});

test("a bare @ identifies the locale, key and literal escape", () => {
  const messages = { field: { email: "name@example.com" } };
  expect(
    checkMessages(messages, { field: { email: "name{'@'}example.com" } }, ["field.email"]),
  ).toEqual(["ru: bare @ in field.email (write {'@'} for a literal @)"]);
  const linked = { label: "@:name / @.lower:name", name: "Name" };
  expect(checkMessages(linked, linked, ["label", "name"])).toEqual([]);
});

test("allow-unused keeps missing translations and unknown references strict", () => {
  expect(
    checkMessages({ pending: "Урок", missing: "Тема" }, { pending: "Lesson" }, ["unknown"], {
      allowUnused: true,
    }),
  ).toEqual(["en: missing missing", "unknown key unknown"]);
});
