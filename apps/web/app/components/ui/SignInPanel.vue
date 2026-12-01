<script setup lang="ts">
import type { EmailActions, EmailFailure } from "../../composables/useEmailChallenge";
const props = defineProps<{
  /** Email sign-in is offered when its actions are given. Providers remain available independently. */
  actions?: EmailActions;
  initial?: { email: string; id?: string; failure?: EmailFailure };
  /** The page a sign-in link opens: the link is being checked, or it did not work. */
  linkState?: "pending" | "error";
  message?: string;
  specimen?: boolean;
  returnTo?: string;
  providers?: { github: boolean; google: boolean };
}>();
defineEmits<{ verified: [] }>();
const { t } = useI18n();
const step = ref<"email" | "code">(props.initial?.id ? "code" : "email");
const title = computed(() =>
  props.linkState === "pending"
    ? t("signin.verifying")
    : props.linkState === "error"
      ? t("signin.linkFailed")
      : props.actions && step.value === "code"
        ? t("signin.checkEmail")
        : t("signin.title"),
);
</script>
<template>
  <section class="s-signin">
    <UiFocusHeader
      :title="title"
      :lead="actions && !linkState && step === 'email' ? t('signin.lead') : undefined"
    />
    <UiNotice v-if="message" tone="danger" :title="message" />
    <template v-if="linkState">
      <p v-if="linkState === 'pending'" class="s-signin__wait">
        <UiPending :label="t('signin.verifying')" />{{ t("signin.wait") }}
      </p>
      <UiButton v-else to="/signin" variant="primary" size="lg">{{ t("signin.newCode") }}</UiButton>
    </template>
    <UiEmailChallenge
      v-else-if="actions"
      :actions="actions"
      :initial="initial"
      @step="step = $event"
      @verified="$emit('verified')"
    >
      <div v-if="!providers || providers.github || providers.google" class="s-signin__or">
        <span>{{ t("signin.or") }}</span>
      </div>
      <UiProviderSignIn :providers="providers" :specimen="specimen" :return-to="returnTo" />
    </UiEmailChallenge>
    <UiProviderSignIn v-else :providers="providers" :specimen="specimen" :return-to="returnTo" />
    <div v-if="!linkState && step === 'email'" class="s-signin__notes">
      <p v-if="!actions">{{ t("signin.unavailable") }}</p>
      <p>{{ t("signin.newAccount") }}</p>
      <i18n-t keypath="signin.legalNotice" scope="global" tag="p">
        <template #terms
          ><NuxtLinkLocale to="/terms" class="s-link">{{
            t("legal.terms")
          }}</NuxtLinkLocale></template
        >
        <template #privacy
          ><NuxtLinkLocale to="/privacy" class="s-link">{{
            t("legal.privacy")
          }}</NuxtLinkLocale></template
        >
      </i18n-t>
    </div>
  </section>
</template>
<style scoped>
.s-signin {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--s-5);
  max-width: 24rem;
  margin-inline: auto;
}
.s-signin__or {
  display: flex;
  align-items: center;
  gap: var(--s-3);
  color: var(--s-ink-3);
  font-size: var(--s-text-sm);
}
.s-signin__or::before,
.s-signin__or::after {
  content: "";
  flex: 1;
  border-top: 1px solid var(--s-line);
}
.s-signin__wait {
  display: flex;
  align-items: center;
  gap: var(--s-3);
  color: var(--s-ink-2);
}
.s-signin__notes {
  display: grid;
  gap: var(--s-1);
  font-size: var(--s-text-sm);
  color: var(--s-ink-3);
  text-wrap: pretty;
}
</style>
