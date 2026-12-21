import type { CheckInput } from "../ui-types/exercise";

type Submission = Exclude<CheckInput, { attemptId: string } | { rubric: true }>;

// Each mounted Exercise page owns its pending deliveries. A receipt belongs to
// one submitted payload, not to whichever draft happens to be visible later.
export function createExerciseSubmissions() {
  const pending = new Map<string | null, { signature: string; id: string }>();
  return {
    clear: () => pending.clear(),
    begin(stepId: string | null, input: Submission) {
      const snapshot =
        "files" in input
          ? {
              files: Object.fromEntries(
                Object.keys(input.files)
                  .sort()
                  .map((key) => [key, input.files[key]!]),
              ),
            }
          : "order" in input
            ? { order: [...input.order] }
            : { ...input };
      const signature = JSON.stringify(snapshot);
      let delivery = pending.get(stepId);
      if (delivery?.signature !== signature) {
        delivery = { signature, id: crypto.randomUUID() };
        pending.set(stepId, delivery);
      }
      return {
        body: { ...snapshot, stepId: stepId ?? undefined, submissionId: delivery.id },
        settle() {
          if (pending.get(stepId) === delivery) pending.delete(stepId);
        },
      };
    },
  };
}
