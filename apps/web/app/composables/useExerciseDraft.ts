import { itemsInOrder, ExerciseOrder } from "@startodel/core";
import { computed, onMounted, ref, watch } from "vue";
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
  // A solved or closed Step already shows its saved attempt. Leave that text alone.
  keepInitial = false,
) {
  const prefix = userId ? `startodel:exercise-v2:${userId}:track:${exerciseId}:` : undefined;
  const version = prefix ? prefix + hash + ":" : undefined;
  const key = version ? version + (stepId ?? "") : undefined;
  const starters = referenceAnswer ? [] : task.files.filter((file) => file.role === "starter");
  const text =
    referenceAnswer || task.kind === "predict" || task.kind === "explain" || task.kind === "answer";
  const items = task.items;
  const original: Record<string, string> = items
    ? { answer: JSON.stringify(items.map((item) => item.id)) }
    : text
      ? { answer: "" }
      : Object.fromEntries(starters.map((file) => [file.path, file.content]));
  const edits = ref({ ...original });
  // Storage is read after mount so the server render and the first client render match.
  let hydrated = false;
  function loadDraft() {
    try {
      if (!prefix || !version || !key) return;
      for (const stored of Object.keys(localStorage)) {
        if (stored.startsWith(prefix) && !stored.startsWith(version))
          localStorage.removeItem(stored);
      }
      if (keepInitial) return;
      const saved = JSON.parse(localStorage.getItem(key) ?? "null");
      if (items && saved) {
        // Ignore invalid or incomplete saved permutations.
        const order = ExerciseOrder.parse(JSON.parse(saved.answer));
        itemsInOrder(items, order);
      }
      for (const path of Object.keys(original)) {
        if (typeof saved?.[path] === "string") edits.value[path] = saved[path];
      }
    } catch {
      // Invalid or unavailable storage leaves the editor usable in memory.
    }
  }
  onMounted(() => {
    loadDraft();
    hydrated = true;
  });
  const changed = computed(() =>
    Object.keys(original).some((path) => edits.value[path] !== original[path]),
  );
  watch(
    edits,
    () => {
      if (!hydrated || !key) return;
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
