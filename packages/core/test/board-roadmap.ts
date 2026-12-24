import { BoardDocument } from "@startodel/core";

// Synthetic presentation. Insertion order and the direction of the second row differ.
const labels = {
  goal: "Зачем изучать Rust?",
  what: "Где нужен Rust",
  setup: "Установка и Cargo",
  basics: "Типы и функции",
  ownership: "Владение значениями",
  borrow: "Ссылки и заимствование",
  direction: "Куда двигаться дальше?",
  result: "Проверка результата",
  project: "Структура проекта",
  errors: "Обработка ошибок",
  model: "Модель данных",
  win: "Первый проект",
  backend: "Серверные приложения",
  async: "Асинхронный код",
  threads: "Потоки и каналы",
  traits: "Общие возможности типов",
  collections: "Коллекции",
  difficulty: "Что вызывает трудности?",
  systems: "Системная разработка",
  devtools: "Инструменты разработчика",
};
const ids = Object.keys(labels);
const route = [...ids.slice(0, 6), ...ids.slice(6, 12).reverse()];
const links = [
  ...route.slice(1).map((id, i) => [route[i]!, id]),
  ["model", "collections"],
  ["model", "traits"],
  ["direction", "backend"],
  ["direction", "systems"],
  ["direction", "devtools"],
  ["backend", "async"],
  ["systems", "threads"],
  ["traits", "collections"],
  ["ownership", "threads"],
  ["errors", "async"],
];
const content = (label: string) => ({
  label,
  explanation: "Сравните решения на небольшом примере.",
  presenterNote: "private cue",
  evidence: {
    kind: "instruction",
    source: { kind: "web", url: "https://example.invalid/", date: "2026-03-14" },
  },
});
export const roadmap = BoardDocument.parse({
  v: 1,
  nodes: Object.entries(labels).map(([id, label], i) => ({
    id,
    created: 1,
    kind:
      id === "goal" ? "question" : id === "direction" ? "decision" : i >= 18 ? "outcome" : "step",
    content: content(label),
    position: {
      x: -1968 + (i % 10) * 328,
      y: i < 10 ? 0 : i < 16 ? 320 : i < 19 ? 640 : 880,
      manual: false,
      changed: 1,
    },
  })),
  edges: links.map(([from, to], i) => ({
    id: "link" + i,
    created: 2,
    from,
    to,
    kind: i < 11 ? "sequence" : "conditional",
    content: content("Дальше"),
  })),
  focusSteps: [...route, ...ids.slice(12)].map((targetId, i) => ({
    id: "show" + i,
    label: "Шаг " + i,
    targetId,
    created: 3,
  })),
});

// Closely spaced short captions fit better than tall collision reserves suggest.
const kinds = ["step", "decision", "source", "finding", "outcome", "note", "question"];
const follow = { explanation: "Follow", evidence: { kind: "editorial" } };
export const shortChain = BoardDocument.parse({
  v: 1,
  nodes: Array.from({ length: 13 }, (_, i) => ({
    id: "n" + i,
    created: 1,
    kind: kinds[i % kinds.length],
    content: { label: "Step " + i, ...follow },
    position: { x: (i % 5) * 328, y: Math.floor(i / 5) * 170, manual: false, changed: 1 },
  })),
  edges: Array.from({ length: 12 }, (_, i) => ({
    id: "e" + i,
    created: 1,
    kind: "sequence",
    from: "n" + i,
    to: "n" + (i + 1),
    content: { label: "Next", ...follow },
  })),
  focusSteps: [],
});
