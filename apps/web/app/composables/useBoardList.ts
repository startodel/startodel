import { isUuid } from "@startodel/core";
import type { BoardListing } from "../ui-types/board-workspace";

// The list and the workspace picker each own their cursor. Closing a page drops its results.
export function useBoardList() {
  const list = reactive<BoardListing>({ items: [], more: true, loading: false, failed: false });
  let before: string | null = null;
  async function load() {
    if (list.loading || !list.more) return;
    list.loading = true;
    list.failed = false;
    try {
      if (before && !isUuid(before)) throw new Error("Invalid Board cursor");
      const options = { retry: 0, timeout: 15000 };
      const page = before
        ? await $fetch(`/api/boards/before/${before}`, options)
        : await $fetch("/api/boards", options);
      list.items.push(...page.items);
      before = page.nextCursor;
      list.more = !!before;
    } catch {
      list.failed = true;
    } finally {
      list.loading = false;
    }
  }
  return { list, load };
}
