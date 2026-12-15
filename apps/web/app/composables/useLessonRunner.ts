import type { RunResult } from "@startodel/core";

export type LessonOutput = Omit<RunResult, "memory">;
type Sources = ({ code: string } | { files: Record<string, string> }) & { stdin?: string };
type RunFailure = "busy" | "limited" | "invalid" | "unavailable" | "guest";
export type LessonRunner =
  | "guest"
  | "unavailable"
  | ((blockId: string, sources: Sources) => Promise<LessonOutput | RunFailure>);

export function useLessonRunner(lessonId: string, available: () => boolean, track?: string) {
  const { loggedIn } = useUserSession();
  return computed<LessonRunner>(() => {
    if (!loggedIn.value) return "guest";
    if (!available()) return "unavailable";
    return async (blockId, sources) => {
      try {
        return await $fetch(`/api/lessons/${lessonId}/code/${encodeURIComponent(blockId)}/run`, {
          method: "POST",
          body: { track, ...sources },
        });
      } catch (error) {
        const failure = error as { status?: number; data?: { data?: { code?: string } } };
        if (failure.status === 401) return "guest";
        if (failure.status === 429) return "limited";
        if (failure.status === 400) return "invalid";
        if (failure.data?.data?.code === "runner_busy") return "busy";
        return "unavailable";
      }
    };
  });
}
