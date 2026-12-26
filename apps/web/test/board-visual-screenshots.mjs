import { boardVisualText } from "../../../packages/core/src/board-visual.ts";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const pair = {
  type: "measure",
  variant: "pair",
  items: [
    { label: "Ускорение", value: 4, unit: "×", context: "Было 12 секунд, стало 3." },
    { label: "Размер файла", value: -75, unit: "%", context: "Было 8 МБ, стало 2 МБ." },
  ],
};
const bars = {
  type: "measure",
  variant: "bars",
  unit: "мс",
  items: [
    { label: "Сервер", value: 38 },
    { label: "Сеть", value: 44 },
    { label: "Браузер", value: 18 },
  ],
};
const dense = {
  ...bars,
  items: Array.from({ length: 5 }, (_, i) => ({
    label: String(i) + "Ж".repeat(47),
    value: 92 - i,
  })),
};
const change = {
  type: "compare",
  variant: "before-after",
  before: "К каждому письму прилагали копию.",
  after: "В письме одна ссылка на черновик.",
};
const options = {
  type: "compare",
  variant: "options",
  items: [
    { label: "Массив", text: "Сохранить порядок." },
    { label: "Map", text: "Найти по ключу." },
    { label: "Set", text: "Проверить наличие." },
  ],
};
const lookup = { ...options, items: options.items.slice(1) };
const tradeoff = {
  type: "compare",
  variant: "tradeoff",
  benefit: "Забрать по пути с работы.",
  limitation: "Успеть до закрытия.",
};
const matrix = {
  type: "tabular",
  variant: "matrix",
  heading: "Условие",
  columns: ["Курьер", "ПВЗ"],
  rows: [
    { label: "На дом", cells: [{ text: "Да", tone: "positive" }, { text: "Нет" }] },
    { label: "Самовывоз", cells: [{ text: "Нет" }, { text: "До 20:00", tone: "caution" }] },
  ],
};
const table = {
  type: "tabular",
  variant: "table",
  heading: "Файл",
  columns: [
    { label: "До", unit: "МБ" },
    { label: "После", unit: "МБ" },
  ],
  rows: [
    { label: "Карта", values: [8, 2] },
    { label: "Фото", values: [6, 5.5] },
    { label: "Текст", values: [2, 0.25] },
  ],
};
const fields = {
  type: "tabular",
  variant: "key-value",
  items: [
    { label: "Статус", text: "200 OK" },
    { label: "Тип", text: "application/json" },
    { label: "Тело", text: '{"ok":true}' },
  ],
};
const crowded = {
  ...matrix,
  columns: ["A", "B", "C"].map((c) => c.repeat(48)),
  rows: [0, 1, 2].map((i) => ({
    label: String(i) + "Я".repeat(47),
    cells: [0, 1, 2].map((j) => ({ text: i + ":" + j + "<img src=x>".padEnd(45, "Ж") })),
  })),
};
const steps = {
  type: "sequence",
  variant: "steps",
  items: [{ label: "План" }, { label: "Текст" }, { label: "Правки" }, { label: "Выпуск" }],
};
const schedule = {
  type: "sequence",
  variant: "timeline",
  spacing: "ordinal",
  events: [
    { at: "10:00", label: "Открытие" },
    { at: "12:00", label: "Экскурсия" },
    { at: "18:00", label: "Закрытие" },
  ],
};
const decision = {
  type: "relation",
  variant: "decision",
  question: "Товар есть на складе?",
  branches: [
    { label: "Да", text: "Отложить товар." },
    { label: "Нет", text: "Предложить подписку на уведомления." },
  ],
};
const pipeline = {
  type: "relation",
  variant: "pipeline",
  input: "Фото 8 МБ",
  change: "Сжатие",
  output: "Файл 2 МБ",
};
const group = {
  type: "relation",
  variant: "group",
  category: "Для рисования",
  members: ["Бумага", "Кисть", "Краски"],
};
const hierarchy = {
  type: "relation",
  variant: "hierarchy",
  parent: "Проект",
  children: ["Документы", "Медиа"],
};
const denseFork = {
  ...decision,
  question: "<script>".padEnd(100, "Ш"),
  branches: ["A", "B", "C"].map((label) => ({
    label: label.repeat(48),
    text: "<img src=x>".padEnd(100, label),
  })),
};
const fullSchedule = {
  ...schedule,
  events: [
    { at: "2026-02-03", label: "Приём заявок" },
    { at: "2026-03-12", label: "Проверка работ" },
    { at: "2026-03-15", label: "Выбор финалистов" },
    { at: "2026-04-04", label: "Награждение" },
  ],
};
const locations = {
  ...decision,
  question: "Где есть товар?",
  branches: [
    { label: "В магазине", text: "Отложить до вечера." },
    { label: "Только на складе", text: "Предложить доставку." },
    { label: "Нет в наличии", text: "Сообщить о поступлении." },
  ],
};
const folders = {
  ...hierarchy,
  children: ["Исходные фото", "Эскизы", "Макеты для печати", "Отчёт о работе"],
};
const diagrams = [
  { label: "Работа над статьёй", explanation: "Четыре этапа выпуска.", details: [steps] },
  { label: "Подготовка следующей статьи", explanation: "Этапы те же.", details: [steps] },
  { label: "День выставки", explanation: "Пример расписания.", details: [schedule] },
  {
    label: "Что ответить покупателю?",
    explanation: "Сначала проверим остаток.",
    details: [decision],
  },
  { label: "Как меняется файл?", explanation: "Пример сжатия фотографии.", details: [pipeline] },
  { label: "Что взять на занятие?", explanation: "Материалы одного набора.", details: [group] },
  {
    label: "Где хранить материалы?",
    explanation: "Две папки внутри проекта.",
    details: [hierarchy],
  },
  {
    label: "Что осталось после сжатия?",
    explanation: "Пример для одного файла.",
    details: [
      pipeline,
      {
        type: "tabular",
        variant: "key-value",
        items: [
          { label: "Формат", text: "JPEG" },
          { label: "Размер", text: "1600 × 900" },
        ],
      },
    ],
  },
  { label: "Конкурс иллюстраций", explanation: "Пример расписания.", details: [fullSchedule] },
  { label: "Варианты получения", explanation: "Сначала проверим остаток.", details: [locations] },
  { label: "Материалы проекта", explanation: "Четыре папки внутри проекта.", details: [folders] },
  { label: "Dense fork", explanation: "Keep all outcomes.", details: [denseFork] },
];

const share = {
  type: "measure",
  variant: "share",
  total: 100,
  unit: "мин",
  items: [
    { label: "Работа над текстом", value: 60 },
    { label: "Поиск источников", value: 25 },
    { label: "Перерыв", value: 15 },
  ],
};
const fullShare = {
  ...share,
  total: 2,
  unit: "кг",
  items: [
    { label: "Книги", value: 1.25 },
    { label: "Папки", value: 0 },
    { label: "Бумага", value: 0.5 },
    { label: "Пенал", value: 0.15 },
    { label: "Прочее", value: 0.1 },
  ],
};
const range = {
  type: "measure",
  variant: "range",
  min: 14,
  max: 34,
  band: { min: 18, max: 30 },
  marker: 22,
  unit: "°C",
};
const callout = {
  type: "accent",
  variant: "callout",
  text: "Один верный ответ ещё не доказывает понимания.",
};
const checklist = {
  type: "accent",
  variant: "checklist",
  items: [
    { label: "Факты проверены", status: "met" },
    { label: "Текст вычитан", status: "met" },
    { label: "Иллюстрация готова", status: "unmet" },
    { label: "Подпись согласована", status: "unknown" },
  ],
};
const denseShare = {
  ...fullShare,
  items: fullShare.items.map(({ label, value }) => ({ label: label.padEnd(48, "Ш"), value })),
};
const boundaries = [
  { ...range, min: -15, max: 5, marker: -15, band: { min: -15, max: 0 } },
  { ...range, min: -15, max: 5, marker: 5, band: { min: 0, max: 5 } },
];
const scales = [
  { label: "Куда ушли 100 минут?", explanation: "Пример одного сеанса.", details: [share] },
  {
    label: "Рабочая температура",
    explanation: "Пример показания датчика и рабочей зоны.",
    details: [range],
  },
  { label: "Что показал тест?", explanation: "Ученик решил знакомую задачу.", details: [callout] },
  {
    label: "Статья готова к выпуску?",
    explanation: "Пример редакторской проверки.",
    details: [checklist],
  },
  {
    label: "В пределах нормы?",
    explanation: "Пример заданных границ.",
    details: [
      range,
      { ...callout, intent: "caution", text: "Один замер не гарантирует стабильной температуры." },
    ],
  },
  { label: "Что в рюкзаке?", explanation: "Пример для пяти категорий.", details: [fullShare] },
  { label: "Два замера", explanation: "Показания на границах шкалы.", details: boundaries },
  {
    label: "Dense amounts",
    explanation: "Keep every item.",
    details: [
      denseShare,
      {
        ...checklist,
        items: checklist.items.map(({ label, status }) => ({
          label: ("<img>" + label).padEnd(48, "Ж"),
          status,
        })),
      },
    ],
  },
];

const contrasts = [
  {
    label: "Одна версия документа",
    explanation: "Как изменился обмен правками.",
    details: [change],
  },
  {
    label: "Какую структуру выбрать?",
    explanation: "Выбор зависит от операции.",
    details: [options],
  },
  {
    label: "Как организовать поиск?",
    explanation: "Нужно значение или сам факт наличия?",
    details: [lookup],
  },
  {
    label: "Стоит ли выбрать ПВЗ?",
    explanation: "Пункт выдачи рядом с метро.",
    details: [tradeoff],
  },
  {
    label: "Как получить заказ?",
    explanation: "Пример правил одного магазина.",
    details: [matrix],
  },
  {
    label: "Что изменилось после сжатия?",
    explanation: "Пример для трёх файлов.",
    details: [table],
  },
  { label: "Из чего состоит ответ HTTP?", explanation: "Поля одного ответа.", details: [fields] },
  {
    label: "Самовывоз после работы",
    explanation: "Пример для ПВЗ у метро.",
    details: [matrix, tradeoff],
  },
  { label: "Dense grid", explanation: "Every cell counts.", details: [crowded] },
];

// The browser can expose an animation before the timeline assigns its start.
async function animationStart(el) {
  const [entry] = el.getAnimations();
  if (!entry) return null;
  await entry.ready;
  return entry.startTime;
}

// Read native headers back with the cells they label. Paginated plain text
// must convey the same information in the same order, even for two blocks.
async function checkContrasts({ tab, panel, owner, width, tag, settle, directory }) {
  const roles = owner
    ? { before: "До", after: "После", benefit: "Преимущество", limitation: "Ограничение" }
    : { before: "Before", after: "After", benefit: "Benefit", limitation: "Limitation" };
  const diagramRoles = owner
    ? {
        ordinal: "Порядок событий · без масштаба",
        input: "Вход",
        change: "Изменение",
        output: "Выход",
        group: "Группа",
        parent: "Родитель",
        children: "Потомки",
      }
    : {
        ordinal: "Event order · not to scale",
        input: "Input",
        change: "Change",
        output: "Output",
        group: "Group",
        parent: "Parent",
        children: "Children",
      };
  const scaleRoles = owner
    ? {
        total: "Всего",
        minimum: "Минимум",
        maximum: "Максимум",
        band: "Интервал",
        marker: "Отметка",
        takeaway: "Главное",
        caution: "Важно",
        met: "Да",
        unmet: "Нет",
        unknown: "Неизвестно",
      }
    : {
        total: "Total",
        minimum: "Minimum",
        maximum: "Maximum",
        band: "Band",
        marker: "Marker",
        takeaway: "Key point",
        caution: "Caution",
        met: "Yes",
        unmet: "No",
        unknown: "Unknown",
      };
  let stepStart;
  for (const { label, details } of [...contrasts, ...diagrams, ...scales]) {
    const heading = panel.getByRole("heading", { name: label, exact: true });
    await heading.waitFor();
    const expected = details
      .map((block) =>
        boardVisualText(
          block,
          owner ? "ru" : "en",
          (key) => roles[key] ?? diagramRoles[key] ?? scaleRoles[key],
        ),
      )
      .join("");
    const variants = details.map((d) => d.variant);
    const pattern = details[0];
    const name =
      pattern === crowded || pattern === denseFork || pattern === denseShare
        ? "dense"
        : pattern === lookup
          ? "lookup"
          : label === diagrams[1].label
            ? "steps-repeat"
            : variants.join("-");
    const native = [];
    let actual = "";
    for (let part = 0; part < 40 && (await heading.count()); part++) {
      await checkFrame(panel);
      assert.equal(
        await panel.locator(".s-board-details :is(button,a,input,img,script,[tabindex])").count(),
        0,
      );
      if (width >= 1280 && name !== "dense") assert.equal(part, 0, tag + " split " + name);
      const blocks = await panel.locator(".s-board-details > *").evaluateAll((elements) =>
        elements.map((el) => {
          const variant = el.dataset.variant;
          if (!variant) return { text: el.textContent };
          const diagram = el.querySelector(".s-board-diagram");
          if (diagram) {
            const target = diagram.querySelector(
              ".s-board-diagram__copy, .s-board-diagram__wire, .s-board-diagram__group",
            );
            const copies = [...diagram.querySelectorAll(".s-board-diagram__copy")];
            const wires = [
              ...diagram.querySelectorAll(".s-board-diagram__wire,.s-board-diagram__rail"),
            ];
            const textNodes = document.createTreeWalker(diagram, NodeFilter.SHOW_TEXT);
            const range = document.createRange();
            const boxes = [];
            while (textNodes.nextNode()) {
              if (!textNodes.currentNode.textContent.trim()) continue;
              range.selectNodeContents(textNodes.currentNode);
              boxes.push(...range.getClientRects());
            }
            const tiles = diagram.querySelectorAll(
              ".s-board-diagram__fork strong, .s-board-diagram__fork :is(dt, dd), .s-board-diagram__path > div",
            );
            const contained = [...tiles].every(
              (tile) => getComputedStyle(tile).backgroundColor !== "rgba(0, 0, 0, 0)",
            );
            const connected =
              variant !== "hierarchy" ||
              wires.every((wire, i) => {
                if (!i) return true;
                const a = wires[i - 1].getBoundingClientRect(),
                  b = wire.getBoundingClientRect();
                return (
                  (Math.abs(a.top - b.top) < 1 && Math.abs(a.right - b.left) < 1) ||
                  (Math.abs(a.left - b.left) < 1 && Math.abs(a.bottom - b.top) < 1)
                );
              });
            const aligned =
              contained &&
              connected &&
              wires.every((w) => {
                const b = w.getBoundingClientRect();
                return (
                  w.getAttribute("aria-hidden") === "true" &&
                  b.width > 0 &&
                  b.height > 0 &&
                  boxes.every(
                    (t) =>
                      t.left >= b.right - 1 ||
                      t.right <= b.left + 1 ||
                      t.top >= b.bottom - 1 ||
                      t.bottom <= b.top + 1,
                  )
                );
              });
            const read = (selector) => diagram.querySelector(selector).textContent;
            const names = () =>
              [...diagram.querySelectorAll("li")].map((l) => l.textContent).join(" · ");
            let text;
            if (variant === "timeline")
              text = [
                read(".s-board-diagram__ordinal"),
                ...copies.map(
                  (c) =>
                    c.querySelector("time").dateTime +
                    " — " +
                    c.querySelector("strong").textContent,
                ),
              ].join("\n");
            if (variant === "steps")
              text = copies
                .map(
                  (c) =>
                    c.previousElementSibling.textContent +
                    ". " +
                    c.querySelector("strong").textContent +
                    (c.querySelector("div") ? " — " + c.querySelector("div").textContent : ""),
                )
                .join("\n");
            if (variant === "pipeline" || variant === "decision")
              text =
                (variant === "decision" ? read("strong") + "\n" : "") +
                [...diagram.querySelectorAll("dt")]
                  .map((dt) => dt.textContent + " — " + dt.nextElementSibling.textContent)
                  .join("\n");
            if (variant === "group" || variant === "hierarchy")
              text =
                read(".s-eyebrow") +
                " — " +
                read("strong") +
                "\n" +
                (variant === "hierarchy"
                  ? diagram.querySelector("ul").getAttribute("aria-label") + " — "
                  : "") +
                names();
            return {
              variant,
              aligned,
              text,
              animation: getComputedStyle(target).animationName,
              wires: wires.length,
              rows: new Set(
                [...diagram.querySelectorAll("li")].map((item) => item.getBoundingClientRect().top),
              ).size,
              delays: copies.map((c) => getComputedStyle(c).animationDelay),
            };
          }
          const grid = el.querySelector("table");
          const track = el.querySelector(".s-board-scale__track");
          const target =
            track ?? el.querySelector(".s-board-visual__compare > div") ?? el.firstElementChild;
          const bounds = track?.getBoundingClientRect();
          const pin = track?.querySelector(".s-board-scale__pin")?.getBoundingClientRect();
          const geometry = track && {
            width: bounds.width,
            spans: [...track.querySelectorAll(".s-board-scale__span")].map((span) => {
              const box = span.getBoundingClientRect();
              return [box.left - bounds.left, box.right - bounds.left];
            }),
            marker: pin && (pin.left + pin.right) / 2 - bounds.left,
            decorative: track.ariaHidden === "true",
          };
          const animation = getComputedStyle(target).animationName;
          const aligned = [...el.querySelectorAll("table,th,td,dt,dd")].every(
            (cell) =>
              cell.scrollWidth <= cell.clientWidth + 1 &&
              cell.scrollHeight <= cell.clientHeight + 1,
          );
          if (!grid)
            return {
              variant,
              animation,
              aligned,
              geometry,
              text: [...el.querySelectorAll("dt")]
                .map((dt) => dt.textContent + " — " + dt.nextElementSibling.textContent)
                .join("\n"),
            };
          const headings = [...grid.querySelectorAll("thead th[scope=col]")].map(
            (el) => el.textContent,
          );
          const text = [...grid.querySelectorAll("tbody tr")]
            .map((row) =>
              [...row.querySelectorAll("th[scope=row],td")]
                .map((cell, i) => headings[i] + " — " + cell.textContent)
                .join(" · "),
            )
            .join("\n");
          return { variant, animation, aligned, text };
        }),
      );
      for (const block of blocks) {
        actual += block.text;
        if (pattern === locations && actual !== expected && block.text)
          assert(actual.endsWith("\n"), tag + " interrupted a short branch");
        if (block.variant) {
          if (block.variant === "share" || block.variant === "range") {
            assert(block.geometry, tag + " missing scale " + name);
            // Compare actual pixels to the source, independent of the renderer.
            const scale = details[native.length];
            const { width: axis, spans, marker, decorative } = block.geometry;
            assert(axis > 0 && decorative);
            const close = (actual, fraction) =>
              assert(
                Math.abs(actual - fraction * axis) < 0.1,
                tag + " " + name + " got " + actual + " at " + fraction,
              );
            if (block.variant === "share") {
              assert.equal(spans.length, scale.items.length);
              let sum = 0;
              for (const [i, [start, end]] of spans.entries()) {
                close(start, sum / scale.total);
                sum += scale.items[i].value;
                close(end, sum / scale.total);
                if (!scale.items[i].value) assert.equal(start, end);
              }
            } else {
              const at = (n) => (n - scale.min) / (scale.max - scale.min);
              close(spans[0][0], at(scale.band.min));
              close(spans[0][1], at(scale.band.max));
              close(marker, at(scale.marker));
            }
          }
          native.push(block.variant);
          assert.equal(block.aligned, true, tag + " overflow " + name);
          if (block.wires !== undefined) {
            assert.equal(
              block.wires,
              {
                steps: 3,
                timeline: pattern.events?.length - 1,
                pipeline: 2,
                group: 0,
                hierarchy: pattern.children?.length,
                decision: pattern.branches?.length,
              }[block.variant],
              name,
            );
            if (pattern === fullSchedule || pattern === folders)
              assert.equal(block.rows, 4, tag + " narrow columns " + name);
            if (block.delays.length)
              assert.deepEqual(
                block.delays,
                block.delays.map((_, i) => (owner ? ["0s", "0.035s", "0.07s", "0.07s"][i] : "0s")),
              );
            if (block.variant === "steps") {
              const start = await panel
                .locator(".s-board-diagram__copy")
                .first()
                .evaluate(animationStart);
              if (owner) {
                assert.equal(typeof start, "number");
                if (stepStart !== undefined) assert(start > stepStart, tag + " step motion reused");
                stepStart = start;
              } else assert.equal(start, null);
            }
          }
          assert.equal(block.animation === "none", !owner, tag + " motion " + name);
        }
      }
      if (pattern.variant === "options" && blocks.some((block) => block.variant)) {
        const tiles = await panel.locator(".s-board-visual__compare > div").evaluateAll((items) =>
          items.map((el) => {
            const style = getComputedStyle(el);
            return {
              top: el.offsetTop,
              left: el.offsetLeft,
              width: el.offsetWidth,
              height: el.offsetHeight,
              border: style.borderWidth,
              surface: style.backgroundColor,
            };
          }),
        );
        assert.equal(tiles.length, pattern.items.length);
        for (const [i, tile] of tiles.entries()) {
          assert.equal(tile.border, "1px");
          assert.notEqual(tile.surface, "rgba(0, 0, 0, 0)");
          if (i === 0) continue;
          const prev = tiles[i - 1];
          assert(Math.abs(tile.width - prev.width) <= 1);
          if (width >= 1280) {
            assert.equal(tile.top, prev.top);
            assert(tile.left > prev.left + prev.width);
          } else if (width <= 390) {
            assert.equal(tile.left, prev.left);
            assert(tile.top > prev.top + prev.height);
          }
        }
      }
      if (
        owner &&
        name !== "dense" &&
        (width === 1280 || width === 390 || (width === 320 && name === "matrix-tradeoff"))
      )
        await tab.screenshot({
          path:
            directory +
            "/" +
            tag +
            "-" +
            ([fullSchedule, locations, folders, fullShare].includes(pattern) ? "max-" : "") +
            name +
            "-" +
            part +
            ".png",
          animations: "disabled",
        });
      await tab.keyboard.press("ArrowRight");
      await settle();
    }
    assert.equal(actual, expected, tag + " reading " + name);
    if (width >= 390 && name !== "dense") assert.deepEqual(native, variants, tag + " " + name);
    if (width === 320 && name === "dense") assert.deepEqual(native, []);
  }
}

const items = [
  {
    label: "Сколько продержится датчик?",
    explanation: "Условный пример. Датчик тратит заряд только при замере.",
    details: [
      {
        type: "measure",
        variant: "fact",
        label: "Одного заряда хватит на",
        value: 60,
        unit: "дней",
        context: "При одном замере в час.",
      },
    ],
  },
  {
    label: "Передача быстрее, трафика меньше",
    explanation: "Два результата сжатия одного файла.",
    details: [pair],
  },
  // Different cards, identical visual variant and row keys.
  ...["Куда ушли 100 мс?", "Повторный замер"].map((label) => ({
    label,
    explanation: "Условный замер трёх последовательных этапов.",
    details: [
      bars,
      { type: "paragraph", text: "Сеть заняла больше всего времени. Начнём исследование с неё." },
    ],
  })),
  ...contrasts,
  ...diagrams,
  ...scales,
  {
    label: "Limits",
    explanation: "All labels must survive.",
    details: [
      dense,
      {
        type: "measure",
        variant: "fact",
        label: "<img src=x onerror=alert(1)>",
        value: 0.125,
        unit: "ms",
        context: "<script>throw 1</script>",
      },
    ],
  },
];

async function checkFrame(panel) {
  const fit = await panel.evaluate((el) => {
    const paper = el.getBoundingClientRect();
    const text = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    while (text.nextNode()) {
      if (!text.currentNode.textContent.trim()) continue;
      range.selectNodeContents(text.currentNode);
      for (const r of range.getClientRects()) {
        if (
          r.left < paper.left - 1 ||
          r.right > paper.right + 1 ||
          r.top < paper.top - 1 ||
          r.bottom > paper.bottom + 1
        )
          return text.currentNode.textContent;
      }
    }
    return (
      el.scrollHeight <= el.clientHeight + 1 &&
      el.scrollWidth <= el.clientWidth + 1 &&
      el.scrollTop === 0
    );
  });
  assert.equal(fit, true);
}

export async function checkBoardVisuals({ page, origin, publicOrigin, directory }) {
  const request = page.context().request;
  const send = async (path, data) => {
    const response = await request.post(origin + "/api/boards" + path, {
      data,
      headers: { origin: publicOrigin },
    });
    assert.equal(response.status(), 200, await response.text());
    return response.json();
  };
  const { id } = await send("", { name: "Примеры для презентации", requestId: randomUUID() });
  const { token } = await (
    await request.post(origin + "/api/mcp-tokens", {
      data: { name: "Board visuals" },
      headers: { origin: publicOrigin },
    })
  ).json();
  const call = async (name, args = {}) => {
    const response = await fetch(origin + "/mcp", {
      method: "POST",
      headers: {
        authorization: "Bearer " + token,
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name, arguments: { boardId: id, ...args } },
      }),
    });
    const { result } = await response.json();
    assert(!result.isError, result.content[0].text);
    return result.structuredContent;
  };
  const ops = items.flatMap((content, i) => [
    {
      op: "addNode",
      id: "n" + i,
      kind: "finding",
      content: { ...content, evidence: { kind: "editorial" } },
    },
    { op: "addFocusStep", id: "s" + i, targetId: "n" + i, label: content.label },
  ]);
  let totalBodyChars = 0;
  for (let start = 0; start < ops.length; start += 32) {
    const baseRevision = start / 32;
    const batch = { requestId: randomUUID(), baseRevision, ops: ops.slice(start, start + 32) };
    const rehearsal = await call("apply_board_ops", { ...batch, dryRun: true });
    assert.equal(rehearsal.writeBlocked, null);
    assert.equal((await call("get_board")).revision, baseRevision);
    assert.equal((await call("apply_board_ops", batch)).revision, baseRevision + 1);
    totalBodyChars += rehearsal.items.reduce((sum, item) => sum + item.bodyChars, 0);
  }
  const { layout } = await call("get_board_review", { layout: { width: 1280, height: 720 } });
  assert.equal(layout.focus.totalBodyChars, totalBodyChars);
  const { preview } = await (
    await request.get(origin + "/api/boards/" + id + "/publications")
  ).json();
  const { versionId } = await send("/" + id + "/publish", {
    review: preview.review,
    confirm: true,
    acceptTerms: true,
  });
  const guest = await page.context().browser().newPage({ reducedMotion: "reduce" });
  const errors = [];
  guest.on("pageerror", (error) => errors.push(error.message));
  try {
    for (const tab of [page, guest]) {
      const owner = tab === page;
      for (const [width, height] of [
        [320, 568],
        [1280, 720],
        [390, 844],
      ]) {
        for (const theme of ["light", "dark"]) {
          const tag = "measures-" + (owner ? "owner" : "guest") + "-" + width + "-" + theme;
          await tab.setViewportSize({ width, height });
          await tab.emulateMedia({
            colorScheme: theme,
            reducedMotion: owner ? "no-preference" : "reduce",
          });
          await tab.goto(origin + (owner ? "/ru/boards/" + id : "/b/" + versionId));
          await tab.waitForFunction(() => window.useNuxtApp?.().isHydrating === false);
          await tab.evaluate(() => document.fonts.ready);
          await tab.keyboard.press("ArrowRight");
          const panel = tab.locator(".s-work__detail.is-step");
          const settle = async () =>
            tab.evaluate(async () => {
              await new Promise(requestAnimationFrame);
              await new Promise(requestAnimationFrame);
            });
          let chartStart;
          for (const [i, variant] of ["fact", "pair", "bars", "bars"].entries()) {
            await panel.getByRole("heading", { name: items[i].label }).waitFor();
            await settle();
            const visual = panel.locator('.s-board-visual[data-variant="' + variant + '"]');
            let rendered = 0;
            let fallback = "";
            for (let part = 0; part < 8; part++) {
              if (!(await panel.getByRole("heading", { name: items[i].label }).count())) break;
              await checkFrame(panel);
              if (width >= 1280) assert.equal(part, 0, tag + " split " + variant);
              if (await visual.count()) {
                rendered++;
                assert.equal(await visual.locator("button,input,a").count(), 0);
                const target = visual
                  .locator(variant === "bars" ? ".s-board-visual__track > span" : ".s-stat")
                  .first();
                const animation = await target.evaluate((el) => getComputedStyle(el).animationName);
                assert.equal(animation === "none", !owner);
                if (variant === "pair") {
                  const metrics = await visual.locator(".s-stat").evaluateAll((cards) =>
                    cards.map((card) => {
                      const style = getComputedStyle(card);
                      return {
                        border: style.borderWidth,
                        surface: style.backgroundColor,
                        value: getComputedStyle(card.querySelector(".s-stat__value")).color,
                        ink: getComputedStyle(card.querySelector(".s-stat__unit")).color,
                        delay: style.animationDelay,
                      };
                    }),
                  );
                  assert.equal(metrics.length, 2);
                  for (const metric of metrics) {
                    assert.equal(metric.border, "1px");
                    assert.notEqual(metric.surface, "rgba(0, 0, 0, 0)");
                  }
                  assert.notEqual(metrics[0].value, metrics[0].ink);
                  assert.equal(metrics[1].value, metrics[1].ink);
                  assert.equal(metrics[1].delay, owner ? "0.035s" : "0s");
                }
                if (variant === "bars") {
                  const start = await target.evaluate(animationStart);
                  if (owner) {
                    assert.equal(typeof start, "number");
                    if (chartStart !== undefined)
                      assert(start > chartStart, tag + " reused bar animation");
                    chartStart = start;
                  } else assert.equal(start, null);
                  assert.deepEqual(await visual.locator("dt").allTextContents(), [
                    "Сеть",
                    "Сервер",
                    "Браузер",
                  ]);
                  const lengths = await visual
                    .locator(".s-board-visual__track > span")
                    .evaluateAll((els) =>
                      els.map(
                        (el) =>
                          el.getBoundingClientRect().width /
                          el.parentElement.getBoundingClientRect().width,
                      ),
                    );
                  for (const [n, v] of [44, 38, 18].entries())
                    assert(Math.abs(lengths[n] - v / 44) < 0.002);
                }
                if (i < 3 && owner && width !== 320)
                  await tab.screenshot({
                    path: directory + "/" + tag + "-" + variant + ".png",
                    animations: "disabled",
                  });
              }
              fallback += await panel
                .locator(".s-board-details > p")
                .evaluateAll((els) => els.map((el) => el.textContent).join(""));
              await tab.keyboard.press("ArrowRight");
              await settle();
            }
            if (width === 320 && !rendered) {
              const expected = {
                fact: "Одного заряда хватит на — 60 дней · При одном замере в час.",
                pair: "Ускорение — 4 × · Было 12 секунд, стало 3.\nРазмер файла — -75 % · Было 8 МБ, стало 2 МБ.",
                bars: "Сеть — 44 мс\nСервер — 38 мс\nБраузер — 18 мс",
              };
              assert(fallback.startsWith(expected[variant]), tag + " " + variant + " " + fallback);
            } else assert.equal(rendered, 1, tag + " " + variant);
            if (variant === "bars") assert(fallback.endsWith(items[i].details[1].text));
          }
          await checkContrasts({ tab, panel, owner, width, tag, settle, directory });
          await panel.getByRole("heading", { name: "Limits" }).waitFor();
          let all = "";
          for (let i = 0; i < 30; i++) {
            await settle();
            await checkFrame(panel);
            assert.equal(await panel.locator("img,script,svg:not(.s-icon),a").count(), 0);
            const delays = await panel
              .locator(".s-board-visual__track > span")
              .evaluateAll((els) => els.map((el) => getComputedStyle(el).animationDelay));
            if (delays.length) {
              assert.deepEqual(
                delays,
                owner ? ["0s", "0.035s", "0.07s", "0.07s", "0.07s"] : Array(5).fill("0s"),
              );
            }
            all += await panel
              .locator(".s-board-details")
              .evaluateAll((els) => els.map((el) => el.textContent).join(""));
            const part = (await tab.locator(".s-work__steps").innerText()).match(
              /(\d+)\s*\/\s*(\d+)\s*$/,
            );
            assert(part);
            if (part[1] === part[2]) break;
            await tab.keyboard.press("ArrowRight");
          }
          for (const row of dense.items) assert.equal(all.split(row.label).length, 2);
          assert(all.includes("<img src=x onerror=alert(1)>"));
          assert(all.includes(owner ? "0,125" : "0.125"));
          assert(all.includes("<script>throw 1</script>"));
          if (!owner) assert.equal(await tab.locator(".s-work__add").count(), 0);
          if (width === 320 && theme === "light") {
            // The last detail follows a long measurement paginated as text.
            // Returning to native bars on a wide screen must retain this detail.
            await tab.setViewportSize({ width: 1920, height: 1080 });
            await settle();
            await panel.locator('.s-board-visual[data-variant="fact"]').waitFor();
            await checkFrame(panel);
            assert.match(await panel.innerText(), /throw 1/);
            await tab.keyboard.press("ArrowLeft");
            await settle();
            await checkFrame(panel);
          }
          console.log("PASS", tag);
        }
      }
    }
  } finally {
    await guest.close();
  }
  assert.deepEqual(errors, []);
}
