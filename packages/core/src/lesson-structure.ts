import { effectiveCodeMode } from "./code-mode.ts";
import type { Block, CodeBlockMode, LessonBlocks } from "./content.ts";

function record(counts: Map<string, number>, sequence: string[]) {
  const key = sequence.join(" ");
  counts.set(key, (counts.get(key) ?? 0) + 1);
}

// Bound the report even for long Tracks. A Lesson contributes once to each length.
function repeated(counts: Map<string, number>) {
  return [...counts]
    .filter(([, count]) => count > 1)
    .sort(([a, x], [b, y]) => y - x || (a < b ? -1 : a > b ? 1 : 0))
    .slice(0, 5)
    .map(([key, count]) => ({ sequence: key.split(" "), count }));
}

/** Descriptive only. Repeating a sequence can be intentional, for example in focused drills. */
export function lessonStructure(
  topics: readonly { lessons: readonly { blocks: LessonBlocks }[] }[],
) {
  const blockCounts: Record<Block["type"], number> = {
    theory: 0,
    code: 0,
    comparison: 0,
    diagram: 0,
    board: 0,
    callout: 0,
    link: 0,
    video: 0,
    quiz: 0,
  };
  const runnableModes: Record<CodeBlockMode, number> = {
    "predict-output": 0,
    "edit-code": 0,
    "run-only": 0,
  };
  const sequences = new Map<string, number>();
  const openings = new Map<string, number>();
  const endings = new Map<string, number>();
  let lessons = 0;
  for (const topic of topics) {
    for (const { blocks } of topic.lessons) {
      lessons++;
      if (!Array.isArray(blocks) || !blocks.length) continue;
      const sequence: string[] = [];
      for (const block of blocks) {
        if (!block || !Object.hasOwn(blockCounts, block.type)) continue;
        blockCounts[block.type]++;
        if (block.type === "code" && block.runnable) runnableModes[effectiveCodeMode(block)]++;
        sequence.push(block.type === "callout" ? "callout:" + block.variant : block.type);
      }
      if (!sequence.length) continue;
      record(sequences, sequence);
      for (let length = 1; length <= Math.min(3, sequence.length); length++) {
        record(openings, sequence.slice(0, length));
        record(endings, sequence.slice(-length));
      }
    }
  }
  return {
    lessons,
    blockCounts,
    runnableModes,
    distinctSequences: sequences.size,
    repeatedOpenings: repeated(openings),
    repeatedEndings: repeated(endings),
  };
}
