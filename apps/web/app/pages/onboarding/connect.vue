<script setup lang="ts">
import { trackReturnTo } from "../../../shared/return-to";
import { connectedAgents, pollsForAnotherAgent } from "../../utils/connect-agents";
definePageMeta({ layout: "focus", connect: true });
const route = useRoute();
const returnTo = computed(() => trackReturnTo(route.query.returnTo));
const { t, n } = useI18n();
useHead({ title: t("agent.connect") });
const { tokens, refresh, status, name, endpoint, issued, busy, message, createToken } =
  useMcpTokens();
const { data: connections, refresh: refreshConnections } = await useFetch("/api/connections");
const prompt = useFirstTrackPrompt();
const adding = ref(false);
const agents = computed(() => connectedAgents(connections.value ?? [], tokens.value ?? []));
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
  await refreshConnections();
  if (tokens.value?.some((token) => !token.revokedAt) && status.value !== "pending")
    await refresh();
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
</script>
<template>
  <div class="s-stack" style="--s-gap: var(--s-8)">
    <UiFocusHeader
      :kicker="t('onboarding.step', { n: n(2), total: n(2) })"
      :title="t('agent.connect')"
      :lead="t('agent.access')"
    />
    <UiConnectAgent
      v-model:adding="adding"
      :endpoint="endpoint ?? ''"
      :agents="agents"
      :prompt="prompt"
      :next="returnTo ?? '/dashboard'"
      :next-label="returnTo ? t('public.startTrack') : undefined"
      :issued="issued"
      :token-busy="busy"
      :token-error="message"
      @token="createNamed"
      @dismiss="issued = undefined"
    />
  </div>
</template>
