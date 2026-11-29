import type { PublicBlock } from "@startodel/core";

export function blockIcon(block: PublicBlock) {
  if (block.type === "comparison") return "diff";
  return block.type === "callout" ? block.variant : block.type;
}

/**
 * What the main button at the end of a Lesson does. It goes to the next Lesson, or back to the
 * Topic after the last one. Until the Lesson is read, pressing it marks the Lesson read first, and
 * a hint under it says so.
 */
export function lessonEndAction<To>({
  read,
  previous,
  next,
  topicTo,
}: {
  read?: boolean;
  previous?: { label: string; to: To };
  next?: { label: string; to: To };
  topicTo: To;
}) {
  return {
    to: next?.to ?? topicTo,
    label: next?.label,
    /** Pressing the button marks the Lesson read before it leaves. */
    marks: !read,
    hint: !read,
    /** A lone Lesson needs no back link: the main button already goes to the Topic. */
    back: !!(previous || next),
  } as const;
}
