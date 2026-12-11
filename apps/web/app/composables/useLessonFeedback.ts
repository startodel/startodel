import type { FlagInput } from "@startodel/core";
import type { LessonFeedback, PersonalFlag } from "../ui-types/comments";

export function useLessonFeedback(
  scope: "public" | "workspace",
  track: () => string | undefined,
  lessonId: string,
) {
  const { user, fetch: fetchSession } = useUserSession();
  // Public SSR deliberately removes the sealed Session from the page payload.
  onMounted(() => {
    if (scope === "public" && !user.value) void fetchSession();
  });
  const url = computed(() =>
    track() && user.value
      ? (`/api/lesson-flags/${scope}/${encodeURIComponent(track()!)}/${lessonId}` as const)
      : undefined,
  );
  // Keep the public Lesson payload independent of the Session. Load personal state after hydration.
  const key = computed(() => `lesson-flags:${user.value?.id ?? ""}:${url.value ?? ""}`);
  const { data } = useAsyncData(
    key,
    async () => (url.value ? $fetch<PersonalFlag[]>(url.value) : []),
    { server: false },
  );
  async function save(input: FlagInput) {
    const path = url.value;
    if (!path) return;
    const saved = await $fetch(path, { method: "POST", body: input });
    if (path === url.value)
      data.value = [...(data.value ?? []).filter((f) => f.id !== saved.id), saved];
    await refreshDashboard();
  }
  async function withdraw(id: string) {
    await $fetch(`/api/flags/${id}`, { method: "DELETE" });
    data.value = data.value?.filter((f) => f.id !== id) ?? [];
    await refreshDashboard();
  }
  return computed<LessonFeedback | undefined>(() =>
    url.value && data.value ? { flags: data.value, save, withdraw } : undefined,
  );
}
