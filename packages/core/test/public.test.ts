import { expect, test } from "vite-plus/test";
import { overlayPublicBlocks, type PublicBlock } from "@startodel/core";

const blocks: PublicBlock[] = [
  { type: "theory", id: "t", markdown: "Original." },
  {
    type: "quiz",
    id: "q",
    questions: [{ prompt: "Pick", options: ["A", "B"] }],
  },
  {
    type: "exercise",
    id: "e",
    prompt: "Do it",
    hints: ["Start"],
    starterCode: "code",
    language: "js",
  },
];

test("a public Translation replaces text and leaves answer keys out", () => {
  const overlaid = overlayPublicBlocks(
    blocks,
    {
      t: { type: "theory", markdown: "Перевод." },
      q: {
        type: "quiz",
        questions: [
          {
            prompt: "Выбери",
            options: [{ text: "А" }, { text: "Б", feedback: "secret feedback" }],
            explanation: "secret",
          },
        ],
      },
      e: { type: "exercise", prompt: "Сделай", hints: ["Начни"], solution: "secret" },
      gone: { type: "theory", markdown: "Ignored." },
    },
    true,
  );
  expect(overlaid[0]).toEqual({ type: "theory", id: "t", markdown: "Перевод." });
  expect(overlaid[1]).toEqual({
    type: "quiz",
    id: "q",
    questions: [{ prompt: "Выбери", options: ["А", "Б"] }],
  });
  expect(overlaid[2]).toMatchObject({ prompt: "Сделай", hints: ["Начни"], starterCode: "code" });
  expect(JSON.stringify(overlaid)).not.toContain("secret");
});
