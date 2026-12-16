import { computed, ref, watch } from "vue";
import type { VisibleTask } from "../ui-types/exercise";

// One draft per signed-in learner and Step. The original Block Hash stays stable across Reading Languages.
// Drafts saved before the learner was part of the key are ignored. Without a learner id, nothing is stored.
export function useExerciseDraft(
  userId: string | undefined,
  exerciseId: string,
  hash: string,
  stepId: string | null,
  task: VisibleTask,
  referenceAnswer = false,
) {
  const prefix = userId ? `startodel:exercise-v2:${userId}:track:${exerciseId}:` : undefined;
  const version = prefix ? prefix + hash + ":" : undefined;
  const key = version ? version + (stepId ?? "") : undefined;
  const starters = referenceAnswer ? [] : task.files.filter((file) => file.role === "starter");
  const text =
    referenceAnswer || task.kind === "predict" || task.kind === "explain" || task.kind === "answer";
  const original: Record<string, string> = text
    ? { answer: "" }
    : Object.fromEntries(starters.map((file) => [file.path, file.content]));
  const edits = ref({ ...original });
  try {
    if (prefix && version && key) {
      for (const stored of Object.keys(localStorage)) {
        if (stored.startsWith(prefix) && !stored.startsWith(version))
          localStorage.removeItem(stored);
      }
      const saved = JSON.parse(localStorage.getItem(key) ?? "null");
      for (const path of Object.keys(original)) {
        if (typeof saved?.[path] === "string") edits.value[path] = saved[path];
      }
    }
  } catch {
    // Invalid or unavailable storage leaves the editor usable in memory.
  }
  const changed = computed(() =>
    Object.keys(original).some((path) => edits.value[path] !== original[path]),
  );
  watch(
    edits,
    () => {
      if (!key) return;
      try {
        if (changed.value) localStorage.setItem(key, JSON.stringify(edits.value));
        else localStorage.removeItem(key);
      } catch {
        // Storage may be full or disabled.
      }
    },
    { deep: true, flush: "sync" },
  );
  return { starters, text, original, edits, changed };
}
