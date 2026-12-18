export interface EndCardCopy {
  line1: string;
  line2?: string;
  sub: string;
  tag?: string;
}

/** Approved calls to action. None promise a schedule, a price, or Telegram. */
export const END_CARD_PRESETS = {
  github: {
    line1: "Поставь звезду",
    line2: "на GitHub",
    sub: "startodel/startodel",
    tag: "@kosarev_space",
  },
  node: {
    line1: "Трек Node.js",
    line2: "на Стартоделе",
    sub: "startodel.com",
    tag: "@kosarev_space",
  },
  boosty: {
    line1: "Полный стрим на Бусти",
    line2: "уровень Инсайдер",
    sub: "boosty.to/hmbanan666",
    tag: "@kosarev_space",
  },
  donate: {
    line1: "Поддержать стрим",
    sub: "donationalerts.com/r/hmbanan666",
    tag: "@kosarev_space",
  },
  subscribe: {
    line1: "Подпишись",
    line2: "на канал",
    sub: "@kosarev_space",
    tag: "startodel",
  },
  comment: {
    line1: "Напиши, что разобрать",
    line2: "в комментарии",
    sub: "@kosarev_space",
    tag: "startodel",
  },
} as const satisfies Record<string, EndCardCopy>;

type EndCardPreset = keyof typeof END_CARD_PRESETS;

const FORBIDDEN: { pattern: RegExp; message: string }[] = [
  { pattern: /бесплатно/iu, message: "Do not say бесплатно." },
  { pattern: /\bfree\b/iu, message: "Do not say free." },
  {
    pattern: /каждую\s+неделю|каждый\s+день|еженедельно/iu,
    message: "Do not promise a schedule.",
  },
  { pattern: /t\.me\/|telegram/iu, message: "Do not use a Telegram CTA on YouTube." },
  { pattern: /[«»“”„‟‘’]/u, message: "Do not use typographic quotes." },
  { pattern: /[—–]/u, message: "Do not use an em dash or an en dash." },
];

export function forbiddenCopy(text: string) {
  return FORBIDDEN.filter((rule) => rule.pattern.test(text)).map((rule) => rule.message);
}

export class ForbiddenCopyError extends Error {
  readonly messages: string[];
  constructor(messages: string[]) {
    super(messages.join(" "));
    this.name = "ForbiddenCopyError";
    this.messages = messages;
  }
}

export function assertAllowedCopy(text: string) {
  const messages = forbiddenCopy(text);
  if (messages.length > 0) throw new ForbiddenCopyError(messages);
}

export function endCardText(copy: EndCardCopy) {
  return [copy.line1, copy.line2 ?? "", copy.sub, copy.tag ?? ""].join("\n");
}

export function presetCopy(name: string): EndCardCopy {
  if (!Object.hasOwn(END_CARD_PRESETS, name)) {
    throw new Error(
      `Unknown end card preset "${name}". Use ${Object.keys(END_CARD_PRESETS).join(", ")}.`,
    );
  }
  return END_CARD_PRESETS[name as EndCardPreset];
}
