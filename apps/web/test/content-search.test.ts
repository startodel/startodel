import { expect, test } from "vite-plus/test";
import { searchBlocks } from "../server/mcp/content-search";

test("regex searches stop at their deadline and the next search can proceed", () => {
  const page = [
    {
      topicId: "topic-id",
      lessonId: "lesson",
      topicSlug: "topic",
      blocks: [{ type: "theory" as const, id: "body", markdown: "a".repeat(12_000) + "!" }],
    },
  ];
  expect(() => searchBlocks(page, { query: "^(a+)+$", regex: true })).toThrow(/timed out/);
  expect(searchBlocks(page, { query: "!" }).matches).toMatchObject([{ offset: 12_000 }]);
  expect(searchBlocks(page, { query: "^", regex: true }).matches).toEqual([]);
  expect(() => searchBlocks(page, { query: "[", regex: true })).toThrow(/Invalid search pattern/);
});
