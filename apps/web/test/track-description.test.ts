import { expect, test } from "vite-plus/test";
import { splitTrackDescription } from "../shared/utils/track-description";

test("a short pitch belongs entirely in the hero", () => {
  const pitch = "Understand the event loop. Trace a timer through Node.js.";
  expect(splitTrackDescription("  " + pitch + "  ")).toEqual({
    lead: pitch,
    overview: "",
    outcomes: [],
  });
});

test("the rest of a paragraph stays in the overview after two sentences", () => {
  expect(splitTrackDescription("Как работает Node.js? Проверим! Затем запустим таймер.")).toEqual({
    lead: "Как работает Node.js? Проверим!",
    overview: "Затем запустим таймер.",
    outcomes: [],
  });
});

test("the first paragraph ends the pitch and keeps overview Markdown intact", () => {
  const overview = "Follow one callback.\n\n1. Register it\n2. Inspect the queue\n\n> A note.";
  expect(splitTrackDescription("Study timers.\r\n\r\n" + overview)).toEqual({
    lead: "Study timers.",
    overview,
    outcomes: [],
  });
});

test("a short bullet list becomes the outcomes and leaves the overview", () => {
  expect(splitTrackDescription("Study timers.\n- Register a timer\n- Inspect the queue")).toEqual({
    lead: "Study timers.",
    overview: "",
    outcomes: ["Register a timer", "Inspect the queue"],
  });
  // The line that only introduces the list goes with it. The rest stays as Markdown.
  expect(
    splitTrackDescription(
      "Study timers.\n\nFollow one callback.\n\nAfter this Track you can:\n\n* Register a timer\n* Inspect the `queue`\n\nBring Node.js 26.",
    ),
  ).toEqual({
    lead: "Study timers.",
    overview: "Follow one callback.\n\nBring Node.js 26.",
    outcomes: ["Register a timer", "Inspect the `queue`"],
  });
});

test.each([
  ["a single bullet", "- Register a timer"],
  ["a long list", Array.from({ length: 7 }, (_, i) => "- Step " + i).join("\n")],
  ["a nested list", "- Register a timer\n- Inspect the queue\n  - microtasks"],
])("%s stays in the overview", (_, list) => {
  expect(splitTrackDescription("Study timers.\n\n" + list)).toEqual({
    lead: "Study timers.",
    overview: list,
    outcomes: [],
  });
});

test("an unusually long opening sentence gets an excerpt and stays readable in full", () => {
  const description = "Follow the callback through " + "every queue ".repeat(30) + "until it runs.";
  const { lead, overview } = splitTrackDescription(description);
  expect(lead.length).toBeLessThanOrEqual(201);
  expect(lead).toMatch(/…$/);
  expect(description.startsWith(lead.slice(0, -1))).toBe(true);
  expect(overview).toBe(description);
});

test.each([undefined, null, " \n "])("missing or blank descriptions have no overview", (text) => {
  expect(splitTrackDescription(text)).toEqual({ lead: "", overview: "", outcomes: [] });
});
