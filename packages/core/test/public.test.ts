import { expect, test } from "vite-plus/test";
import { overlayPublicBlocks, type PublicBlock } from "@startodel/core";

const blocks: PublicBlock[] = [
  { type: "theory", id: "t", markdown: "Original." },
  {
    type: "quiz",
    id: "q",
    questions: [{ prompt: "Pick", options: ["A", "B"] }],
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
  expect(JSON.stringify(overlaid)).not.toContain("secret");
});
