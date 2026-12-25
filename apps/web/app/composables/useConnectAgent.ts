import { unref, type MaybeRef } from "vue";
import { activeConnections, pollsForAnotherAgent, readyAgent } from "../utils/connect-agents";

export function useConnectAgent(options?: { firstTrack?: MaybeRef<boolean> }) {
  const { t } = useI18n();
  const { data: tokens, refresh, status } = useFetch("/api/mcp-tokens");
  const endpoint = useMe().value?.mcpUrl;
  const issued = ref<{ token: string }>();
  const busy = ref(false);
  const message = ref("");
  const { data: connections, refresh: refreshConnections } = useFetch("/api/connections");
  const adding = ref(false);
  const allAgents = computed(() =>
    activeConnections(connections.value ?? [], tokens.value ?? []).filter((agent) =>
      readyAgent(agent, !!unref(options?.firstTrack)),
    ),
  );
  // Settings lists agents that were already connected and confirms only one made during
  // this visit. The empty-dashboard entry keeps an agent that is already active, so a
  // refresh still shows the first prompt.
  const existing = shallowRef<Set<string>>();
  const key = (agent: { via: string; id: string }) => agent.via + ":" + agent.id;
  watchEffect(() => {
    if (!existing.value && connections.value && tokens.value)
      existing.value = new Set(allAgents.value.map(key));
  });
  const agents = computed(() => {
    if (unref(options?.firstTrack)) return allAgents.value;
    const before = existing.value;
    return before ? allAgents.value.filter((agent) => !before.has(key(agent))) : [];
  });
  async function createToken(name: string) {
    if (busy.value || !name.trim()) return;
    busy.value = true;
    message.value = "";
    try {
      issued.value = await $fetch("/api/mcp-tokens", { method: "POST", body: { name } });
      await refresh();
    } catch {
      message.value = t("token.createError");
    } finally {
      busy.value = false;
    }
  }
  // Approval happens in the window the client opens, so ask again while this page waits.
  async function check() {
    if (
      !pollsForAnotherAgent({
        connected: agents.value.length > 0,
        adding: adding.value,
        busy: busy.value,
        hidden: document.visibilityState === "hidden",
      })
    )
      return;
    await refreshConnections({ dedupe: "defer" });
    if (status.value === "error" || tokens.value?.some((token) => !token.revokedAt))
      await refresh({ dedupe: "defer" });
  }
  let poll: ReturnType<typeof setInterval>;
  onMounted(() => {
    poll = setInterval(check, 5000);
    window.addEventListener("focus", check);
  });
  onBeforeUnmount(() => {
    clearInterval(poll);
    window.removeEventListener("focus", check);
  });
  return { adding, agents, endpoint, issued, busy, message, createToken };
}
