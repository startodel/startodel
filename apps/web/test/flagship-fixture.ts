import type { LessonRubric } from "@startodel/core";

// Hold format, program and output constant. Only the explanation and check change.
export const strong = { accuracy: 4, clarity: 4, practice: 4, pacing: 4, style: 4 };

function quiz(
  prompt: string,
  variant: string,
  right: string,
  wrong: string,
  feedback: string,
  source?: string,
) {
  return {
    id: "check",
    type: "quiz",
    questions: [
      {
        prompt,
        variants: [{ prompt: variant }],
        correctIndex: 0,
        options: [{ text: right }, { text: wrong, feedback }],
        ...(source && { code: { language: "javascript", source } }),
      },
    ],
  };
}

export function defaultsLesson(repaired: boolean, ru = false) {
  const code = "const count = 0;\nconsole.log(count ?? 10);";
  const label = 'const label = "";\nconsole.log(label ?? "Guest");';
  const markdown = repaired
    ? ru
      ? "Ноль означает, что повторов не будет. Оператор ?? берёт запасное значение только для null и undefined. Ноль и пустая строка уже заданы, хотя оба значения ложны в условии."
      : "Zero means no retries. The ?? operator uses the default only for null and undefined. Zero and an empty string are supplied data even though both are falsy."
    : ru
      ? "Для числа повторов используйте оператор ?? со значением 10. Пример выводит 0."
      : "Use the ?? operator with a default of 10 for retries. The example prints 0.";
  const check = repaired
    ? ru
      ? quiz(
          "Что получит пустая подпись?",
          "Что останется у пустой подписи?",
          "Пустую строку",
          "Текст Guest",
          "Пустая строка задана. Подстановка нужна только для null и undefined.",
          label,
        )
      : quiz(
          "What does an empty label keep?",
          "What remains for a blank label?",
          "An empty string",
          "The text Guest",
          "An empty string is supplied. Only null and undefined trigger the default.",
          label,
        )
    : ru
      ? quiz(
          "Какой оператор в примере?",
          "Что стоит перед числом 10?",
          "??",
          "||",
          "Перед числом 10 стоит ??.",
          code,
        )
      : quiz(
          "Which operator is shown?",
          "Which symbol comes before 10?",
          "??",
          "||",
          "The symbol before 10 is ??.",
          code,
        );
  return [
    {
      type: "code",
      id: "demo",
      code,
      language: "javascript",
      runtime: "node-26",
      runnable: true,
      mode: "run-only",
      ...(!ru && { expectedOutput: "0\n" }),
      notes: [{ line: 2, text: ru ? "Печатает число повторов." : "Prints the retry count." }],
    },
    { type: "theory", id: "rule", markdown },
    check,
  ] as const;
}

export const lessons = [
  {
    topic: "absence",
    title: "Missing input",
    translated: "Нет данных",
    blocks: (ru: boolean) => [
      {
        type: "theory",
        id: "rule",
        markdown: ru
          ? "Чтение отсутствующего поля обычного объекта даёт undefined. Для явного отказа здесь служит null. Как отличить пропуск от отказа в анкете? При пропуске поля нет."
          : "Reading a missing field on a plain object gives undefined. In this form, null records a refusal. How would a skipped survey item differ? The skipped field is absent.",
      },
      {
        type: "link",
        id: "source",
        title: ru ? "Оператор ??" : "Nullish coalescing",
        url: "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/Nullish_coalescing",
      },
    ],
  },
  {
    topic: "absence",
    title: "Retry count",
    translated: "Число повторов",
    blocks: (ru: boolean, repaired = false) => defaultsLesson(repaired, ru),
  },
  {
    topic: "defaults",
    title: "Choose a fallback",
    translated: "Запасное значение",
    blocks: (ru: boolean) => [
      {
        type: "theory",
        id: "rule",
        markdown: ru
          ? "Если поле равно null или undefined, берите значение из профиля. У Анны в профиле 3 повтора. Что даст пропуск поля запроса? Запрос унаследует 3 повтора."
          : "If the field is null or undefined, use the profile setting. Ana has 3 retries in her profile. What if the request omits the field? It inherits 3 retries.",
      },
    ],
  },
  {
    topic: "defaults",
    title: "Default order",
    translated: "Порядок выбора",
    blocks: (ru: boolean) => [
      {
        type: "theory",
        id: "rule",
        markdown: ru
          ? "Проверьте запрос, затем профиль. Если оба значения отсутствуют, действует системный лимит."
          : "Check the request, then the profile. If both are missing, use the system limit.",
      },
      ru
        ? quiz(
            "Лимита нет ни в запросе, ни в профиле. Что выбрать?",
            "Оба поля отсутствуют. Какой лимит действует?",
            "Системный",
            "Из профиля",
            "В профиле тоже нет лимита.",
          )
        : quiz(
            "Both limits are missing. Which limit applies?",
            "No request or profile limit is set. Which applies?",
            "System limit",
            "Profile limit",
            "The profile setting is missing too.",
          ),
    ],
  },
];

export const clarity = {
  blockId: "demo",
  nextBlockId: "rule",
  comment: "The prose repeats 0 without explaining why the default is skipped.",
  correction:
    "Contrast zero retries with an absent count. Show why an empty label must survive too.",
};

export function assessment(index: number, repaired: boolean): LessonRubric {
  const weak = index === 1 && !repaired;
  const observations = [
    [
      "An absent field differs from a refusal.",
      "A skipped survey item has no field, unlike a refusal recorded as null.",
      "The field read yields undefined.",
      "The survey follows the form example.",
      "Refusal names a concrete choice.",
    ],
    [
      weak
        ? "It never says that zero is supplied data while null denotes absence."
        : "Falsy values can be present.",
      "An empty label stays empty because it is neither null nor undefined.",
      "The example prints zero retries.",
      "Count precedes the label comparison.",
      "The explanation keeps the retry terminology from the example.",
    ],
    [
      "Missing requests inherit the profile.",
      "A new profile limit of 7 gives 7 when the request omits it.",
      "Both null and undefined select the profile.",
      "The example changes one setting.",
      "Profile refers to one source.",
    ],
    [
      "A system limit applies after both lookups fail.",
      "If a profile sets 3, stop there before using the system.",
      "The fallback order checks the request first.",
      "The system is introduced after the profile.",
      "The Quiz keeps the same names for the limits.",
    ],
  ] as const;
  const [distinction, changedCase, accuracy, pacing, style] = observations[index]!;
  const atRule = (comment: string) => ({ blockId: "rule", comment });
  return {
    ...strong,
    ...(weak && { clarity: 2, practice: 2 }),
    evidence: { blockId: "rule", distinction, changedCase },
    findings: {
      accuracy: atRule(accuracy),
      pacing: atRule(weak ? "The output appears before the symbol check." : pacing),
      style: atRule(style),
      clarity: weak ? clarity : atRule(distinction),
      practice: weak
        ? {
            blockId: "check",
            comment: "Copying the symbol is enough.",
            correction: "Ask what an empty label retains and why.",
          }
        : { blockId: index === 1 || index === 3 ? "check" : "rule", comment: changedCase },
    },
  };
}

export const exercises = [
  {
    title: "Name the refusal marker",
    translated: "Назовите признак отказа",
    task: { kind: "answer", mode: "text", acceptedAnswers: ["null"] },
  },
  {
    title: "Predict the retry count",
    translated: "Определите число повторов",
    task: {
      kind: "predict",
      files: [
        { role: "readonly", path: "main.js", content: "console.log(null ?? 10);" },
        { role: "solution", path: "answer.txt", content: "10\n" },
      ],
    },
  },
  {
    title: "Explain profile inheritance",
    translated: "Объясните выбор из профиля",
    task: { kind: "explain", rubric: ["Names the missing request field."] },
  },
  {
    title: "Order the lookups",
    translated: "Задайте порядок проверки",
    task: {
      kind: "order",
      items: [
        { id: "r", text: "Request" },
        { id: "p", text: "Profile" },
        { id: "s", text: "System" },
      ],
    },
  },
];
