<script setup lang="ts">
import { trackReturnTo } from "../../../shared/return-to";
definePageMeta({ layout: "focus", connect: true });
const route = useRoute();
const returnTo = computed(() => trackReturnTo(route.query.returnTo));
const { t, n } = useI18n();
useHead({ title: t("agent.connect") });
const prompt = useFirstTrackPrompt();
const { adding, agents, endpoint, issued, busy, message, createToken } =
  useConnectAgent("onboarding");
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
      @token="createToken"
      @dismiss="issued = undefined"
    />
  </div>
</template>
