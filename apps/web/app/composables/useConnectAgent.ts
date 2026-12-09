import { connectedAgents, pollsForAnotherAgent } from "../utils/connect-agents";

export function useConnectAgent(view: "onboarding" | "settings") {
  const { tokens, refresh, status, name, endpoint, issued, busy, message, createToken } =
    useMcpTokens();
  const { data: connections, refresh: refreshConnections } = useFetch("/api/connections");
  const adding = ref(false);
  const allAgents = computed(() => connectedAgents(connections.value ?? [], tokens.value ?? []));
  // Settings already lists the Owner's agents. Confirm only connections made during this visit.
  const existing = shallowRef<Set<string>>();
  const key = (agent: { via: string; id: string }) => agent.via + ":" + agent.id;
  if (view === "settings") {
    watchEffect(() => {
      if (!existing.value && connections.value && tokens.value)
        existing.value = new Set(allAgents.value.map(key));
    });
  }
  const agents = computed(() => {
    if (view === "onboarding") return allAgents.value;
    const before = existing.value;
    return before ? allAgents.value.filter((agent) => !before.has(key(agent))) : [];
  });
  async function createNamed(tokenName: string) {
    name.value = tokenName;
    await createToken();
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
  return { adding, agents, endpoint, issued, busy, message, createNamed };
}
