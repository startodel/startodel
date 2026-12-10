const sentences = new Intl.Segmenter("en", { granularity: "sentence" });
const leadLimit = 200;
const outcomeLimit = 6;
const bullet = /^[-*+][ \t]+(\S.*)$/;

/**
 * The first plain bullet list of the overview holds what the Track teaches a learner to do.
 * It moves out of the overview, together with a line that only introduces it.
 * A longer or nested list stays in the overview as ordinary Markdown.
 */
function splitOutcomes(overview: string) {
  const lines = overview.split("\n");
  const start = lines.findIndex((line) => bullet.test(line));
  if (start < 0) return { overview, outcomes: [] };
  let end = start;
  while (end < lines.length && bullet.test(lines[end]!)) end++;
  const nested = /^[ \t]+\S/.test(lines[end] ?? "");
  if (end - start < 2 || end - start > outcomeLimit || nested) return { overview, outcomes: [] };
  let from = start;
  while (from > 0 && !lines[from - 1]!.trim()) from--;
  if (from > 0 && /[:：]\s*$/.test(lines[from - 1]!)) from--;
  else from = start;
  return {
    overview: [...lines.slice(0, from), "", ...lines.slice(end)]
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim(),
    outcomes: lines.slice(start, end).map((line) => bullet.exec(line)![1]!.trim()),
  };
}

/**
 * Keep the opening pitch short while preserving Markdown blocks in the overview. A short bullet
 * list in the description becomes the outcomes of the Track.
 */
export function splitTrackDescription(description?: string | null) {
  const text = description?.trim().replace(/\r\n?/g, "\n") ?? "";
  const blockEnd = text.search(/\n[ \t]*(?:\n|(?:[-*+]|\d+[.)])\s)/);
  const firstBlock = blockEnd < 0 ? text : text.slice(0, blockEnd);
  let lead = "";
  let count = 0;
  for (const { index, segment } of sentences.segment(firstBlock)) {
    const end = index + segment.trimEnd().length;
    if (end > leadLimit) break;
    lead = firstBlock.slice(0, end);
    if (++count === 2) break;
  }
  if (!lead && firstBlock) {
    // Preserve an overlong first sentence intact for readers below the story.
    const excerpt = firstBlock.slice(0, leadLimit).replace(/\s+\S*$/, "");
    return { lead: excerpt + "…", ...splitOutcomes(text) };
  }
  return {
    lead: lead.replace(/^(?:[-*+]|\d+[.)])\s+/, ""),
    ...splitOutcomes(text.slice(lead.length).trim()),
  };
}
