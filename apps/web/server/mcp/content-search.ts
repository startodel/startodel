import { Script } from "node:vm";
import { visitBlockFields, type Block } from "@startodel/core";

const boundedScan = new Script("scan()");
const maxMatches = 10_000;

type MatchPosition = { lessonId: string; blockId: string; patchPath: string; offset: number };

type Match = {
  lessonId: string;
  topicSlug: string;
  blockId: string;
  blockType: Block["type"];
  patchPath: string;
  snippet: string;
  offset: number;
};

export function searchBlocks(
  lessons: { topicId: string; lessonId: string; topicSlug: string; blocks: Block[] }[],
  options: {
    query: string;
    regex?: boolean;
    caseSensitive?: boolean;
    fields?: ("text" | "code")[];
    blockTypes?: Block["type"][];
  },
  resume?: MatchPosition,
) {
  let pattern: RegExp;
  try {
    pattern = new RegExp(
      options.regex ? options.query : RegExp.escape(options.query),
      options.caseSensitive ? "gu" : "giu",
    );
  } catch {
    throw new RangeError("Invalid search pattern");
  }
  const matches: Match[] = [];
  let nextCursor: string | undefined;
  function scan() {
    for (const { topicId, lessonId, topicSlug, blocks } of lessons) {
      if (resume && resume.lessonId !== lessonId) continue;
      for (const block of blocks) {
        if (resume && resume.blockId !== block.id) continue;
        if (options.blockTypes && !options.blockTypes.includes(block.type)) continue;
        visitBlockFields(block, (patchPath, value, group) => {
          if (nextCursor || (resume && resume.patchPath !== patchPath)) return;
          if (options.fields && !options.fields.includes(group)) return;
          pattern.lastIndex = resume?.offset ?? 0;
          resume = undefined;
          for (const match of value.matchAll(pattern)) {
            if (!match[0].length) continue;
            const offset = match.index;
            if (matches.length === maxMatches) {
              nextCursor = [topicId, lessonId, block.id, patchPath, offset].join(":");
              return;
            }
            const start = Math.max(0, offset - 40);
            const end = Math.min(value.length, offset + Math.min(match[0].length, 80) + 40);
            const snippet =
              (start ? "…" : "") + value.slice(start, end) + (end < value.length ? "…" : "");
            matches.push({
              lessonId,
              topicSlug,
              blockId: block.id,
              blockType: block.type,
              patchPath,
              snippet,
              offset,
            });
          }
        });
        if (nextCursor) return;
      }
    }
    if (resume) throw new RangeError("Unknown cursor.");
  }
  if (options.regex) {
    // V8 can interrupt a running RegExp. One deadline covers every field on the page.
    try {
      boundedScan.runInNewContext({ scan }, { timeout: 100 });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ERR_SCRIPT_EXECUTION_TIMEOUT")
        throw new RangeError("Regex search timed out. Narrow the pattern or page by Topic.");
      throw error;
    }
  } else {
    scan();
  }
  return { matches, nextCursor };
}
