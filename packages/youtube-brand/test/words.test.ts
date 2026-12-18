import { expect, test } from "vite-plus/test";
import { END_CARD_PRESETS, endCardText, forbiddenCopy } from "../src/copy.ts";
import { easeMechanical, popScale, tiltAngle } from "../src/motion.ts";
import {
  captionEvents,
  clampWordTiming,
  classifyWord,
  displayForm,
  emojiFile,
  groupWords,
  mergeTokens,
  type CaptionWord,
} from "../src/words.ts";

const word = (text: string, start: number, end: number): CaptionWord => ({ text, start, end });

test("joins Node and js, startodel and com, and event and loop", () => {
  expect(
    mergeTokens([
      word("Node", 0, 0.2),
      word("js", 0.2, 0.4),
      word("startodel", 0.5, 0.8),
      word(".com", 0.8, 1),
      word("event", 1.1, 1.3),
      word("loop", 1.3, 1.6),
    ]).map((item) => item.text),
  ).toEqual(["Node.js", "startodel.com", "event loop"]);
});

test("groups a short pair, keeps a brand alone, and does not glue two long words", () => {
  const groups = groupWords([
    word("этот", 0, 0.3),
    word("курс", 0.32, 0.7),
    word("стартодел", 1.2, 1.7),
    word("оченьдлинноеслово", 2.2, 2.6),
    word("ещёоднодлинное", 2.62, 3.1),
  ]);
  expect(groups.map((group) => group.map((item) => item.text))).toEqual([
    ["этот", "курс"],
    ["стартодел"],
    ["оченьдлинноеслово"],
    ["ещёоднодлинное"],
  ]);
});

test("does not join words across a hook cut", () => {
  const groups = groupWords([word("этот", 0, 0.2), word("курс", 0.25, 0.6)], { breakAt: 0.22 });
  expect(groups).toHaveLength(2);
});

test("holds a short word for 100 ms and refuses to cross the next word", () => {
  const timed = clampWordTiming([word("я", 0, 0.03), word("тут", 0.4, 0.7)]);
  expect(timed[0]?.end).toBe(0.1);
  expect(timed[0]?.end).toBeLessThanOrEqual(timed[1]?.start ?? 0);

  const overlap = clampWordTiming([word("раз", 0, 0.5), word("два", 0.2, 0.6)]);
  expect(overlap[0]?.end).toBeLessThanOrEqual(overlap[1]?.start ?? 0);
  expect((overlap[0]?.end ?? 0) - (overlap[0]?.start ?? 0)).toBeGreaterThan(0);
});

test("splits a bunched pair by length instead of leaving one word as a flash", () => {
  const timed = clampWordTiming([word("аа", 0, 0.05), word("бббб", 0.04, 0.5)]);
  expect(timed[1]?.start).toBeGreaterThan(timed[0]?.start ?? 0);
  expect(timed[0]?.end).toBeLessThanOrEqual(timed[1]?.start ?? 0);
  expect((timed[1]?.end ?? 0) - (timed[0]?.start ?? 0)).toBeGreaterThan(0.3);
});

test("merges a caption shorter than 120 ms into its neighbour", () => {
  const events = captionEvents([word("стартодел", 0, 0.04), word("node.js", 0.05, 0.08)]);
  expect(events).toHaveLength(1);
  expect(events[0]?.words.map((item) => item.raw)).toEqual(["стартодел", "node.js"]);
  expect((events[0]?.t1 ?? 0) - (events[0]?.t0 ?? 0)).toBeGreaterThanOrEqual(0.12);
  expect((events[0]?.t1 ?? 1) <= (events[1]?.t0 ?? Infinity)).toBe(true);
});

test("clamps overlapping caption groups so one ends as the next begins", () => {
  const events = captionEvents([
    word("этот", 0, 0.4),
    word("курс", 0.4, 0.9),
    word("готов", 1.1, 1.6),
  ]);
  for (let i = 0; i < events.length - 1; i++) {
    expect(events[i]?.t1).toBeLessThanOrEqual(events[i + 1]?.t0 ?? 0);
  }
  expect(events.every((event) => event.t1 - event.t0 >= 0.12)).toBe(true);
});

test("matches keywords and Twemoji, and does not accent бесплатно", () => {
  expect(classifyWord("Стартодел")).toMatchObject({ renderKey: true, punch: true, emoji: "🚀" });
  expect(classifyWord("агентам")).toMatchObject({ groupKey: true, emoji: "🤖" });
  expect(classifyWord("курс")).toMatchObject({ renderKey: true, emoji: "📚" });
  expect(classifyWord("Node.js")).toMatchObject({ renderKey: true, emoji: "⚙️" });
  expect(classifyWord("бесплатно")).toEqual({
    groupKey: false,
    renderKey: false,
    punch: false,
    emoji: null,
  });
  expect(emojiFile("⚙️")).toBe("2699.png");
  expect(emojiFile("🚀")).toBe("1f680.png");
  expect(emojiFile("📚")).toBe("1f4da.png");
});

test("numbers only get a punch when the clip asks for one", () => {
  for (const text of ["684", "75", "512", "537", "100к"]) {
    expect(classifyWord(text)).toMatchObject({ punch: false, renderKey: false });
  }
  expect(classifyWord("512", { punches: ["512"] }).punch).toBe(true);
});

test("a custom keyword map replaces the defaults", () => {
  expect(classifyWord("курс", { keywords: { трек: "🌐" } }).renderKey).toBe(false);
  expect(classifyWord("трек", { keywords: { трек: "🌐" } })).toMatchObject({
    renderKey: true,
    emoji: "🌐",
  });
});

test("display form is uppercase and drops typographic quotes and dashes", () => {
  expect(displayForm("node.js")).toBe("NODE.JS");
  expect(displayForm("«привет»")).toBe("ПРИВЕТ");
  expect(displayForm("раз — два")).toBe("РАЗ ДВА");
  expect(displayForm("PostgreSQL")).toBe("POSTGRESQL");
});

test("the spring pop overshoots and the end card ease holds its ends", () => {
  expect(popScale(-0.1)).toBe(0);
  expect(popScale(0)).toBe(0);
  expect(popScale(0.09)).toBeGreaterThan(1);
  expect(popScale(0.18)).toBe(1);
  expect(easeMechanical(0)).toBeCloseTo(0, 6);
  expect(easeMechanical(1)).toBeCloseTo(1, 6);
  expect(easeMechanical(0.5)).toBeGreaterThan(0.5);
  const angle = tiltAngle("КУРС", 1.3);
  expect(angle).toBeGreaterThanOrEqual(-4);
  expect(angle).toBeLessThanOrEqual(4);
  expect(tiltAngle("КУРС", 1.3)).toBe(angle);
});

test("approved end card presets contain no forbidden copy", () => {
  for (const preset of Object.values(END_CARD_PRESETS)) {
    expect(forbiddenCopy(endCardText(preset))).toEqual([]);
  }
  expect(forbiddenCopy("это бесплатно")).toContain("Do not say бесплатно.");
  expect(forbiddenCopy("it is free")).toContain("Do not say free.");
  expect(forbiddenCopy("каждую неделю")).toContain("Do not promise a schedule.");
  expect(forbiddenCopy("t.me/kosarevspace")).toContain("Do not use a Telegram CTA on YouTube.");
  expect(forbiddenCopy("раз — два")).toContain("Do not use an em dash or an en dash.");
  expect(forbiddenCopy("«да»")).toContain("Do not use typographic quotes.");
});
