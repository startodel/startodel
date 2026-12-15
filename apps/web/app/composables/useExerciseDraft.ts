import type { VisibleTask } from "../ui-types/exercise";

// One draft per Step. The original Block Hash stays stable across Reading Languages.
export function useExerciseDraft(
  lessonId: string,
  blockId: string,
  hash: string,
  stepId: string | null,
  task: VisibleTask,
) {
  const prefix = `startodel:exercise-v2:${lessonId}:${blockId}:`;
  const version = prefix + hash + ":";
  const key = version + (stepId ?? "");
  const starters = task.files.filter((file) => file.role === "starter");
  const original = Object.fromEntries(starters.map((file) => [file.path, file.content]));
  const edits = ref({ ...original });
  try {
    for (const stored of Object.keys(localStorage)) {
      if (stored.startsWith(prefix) && !stored.startsWith(version)) localStorage.removeItem(stored);
    }
    const saved = JSON.parse(localStorage.getItem(key) ?? "null");
    for (const { path } of starters) {
      if (typeof saved?.[path] === "string") edits.value[path] = saved[path];
    }
  } catch {
    // Invalid or unavailable storage leaves the editor usable in memory.
  }
  const changed = computed(() => starters.some((file) => edits.value[file.path] !== file.content));
  watch(
    edits,
    () => {
      try {
        if (changed.value) localStorage.setItem(key, JSON.stringify(edits.value));
        else localStorage.removeItem(key);
      } catch {
        // Storage may be full or disabled.
      }
    },
    { deep: true, flush: "sync" },
  );
  return { starters, original, edits, changed };
}
