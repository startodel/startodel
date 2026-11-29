<script setup lang="ts">
import { connectionLabel, formatConnectionLabel } from "../../../shared/connection-label";
/**
 * The decision an Owner makes when an OAuth Client asks for access: who asks, what it will be
 * able to do, where the browser returns, and two answers. The name is the app's own claim.
 * A known redirect host can prefix a friendly product name. The host stays visible either way.
 */
const props = defineProps<{ name: string | null; host: string; request?: string }>();
const { t } = useI18n();
const titleName = computed(() => formatConnectionLabel(connectionLabel(props.name, props.host), t));
</script>
<template>
  <section class="s-consent">
    <UiFocusHeader
      :title="
        titleName ? $t('oauth.wantsAccess', { name: titleName }) : $t('oauth.wantsAccessUnnamed')
      "
    />
    <dl class="s-consent__facts">
      <div class="s-consent__fact">
        <dt class="s-label">{{ $t("oauth.returnsTo") }}</dt>
        <dd class="s-consent__host s-mono"><bdi>{{ host }}</bdi></dd>
      </div>
      <div class="s-consent__fact">
        <dt class="s-label">{{ $t("oauth.permission") }}</dt>
        <dd>{{ $t("oauth.canDo") }}</dd>
      </div>
    </dl>
    <form
      class="s-consent__actions"
      action="/oauth/decision"
      method="post"
      @submit="!request && $event.preventDefault()"
    >
      <UiButton variant="primary" size="lg" type="submit" name="allow" :value="request">{{
        $t("oauth.allow")
      }}</UiButton>
      <UiButton size="lg" type="submit" name="deny" :value="request">{{
        $t("oauth.deny")
      }}</UiButton>
    </form>
    <p class="s-consent__note">
      {{ name ? $t("oauth.declared", { name }) : $t("oauth.undeclared") }}
    </p>
  </section>
</template>
<style scoped>
.s-consent {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--s-6);
  max-width: 30rem;
  margin-inline: auto;
  overflow-wrap: anywhere;
}
.s-consent__facts {
  display: grid;
  border-top: 1px solid var(--s-line);
}
.s-consent__fact {
  display: grid;
  gap: var(--s-1);
  padding-block: var(--s-4);
  border-bottom: 1px solid var(--s-line);
}
.s-consent__host {
  font-size: var(--s-text-xl);
  font-weight: 600;
  line-height: 1.3;
  color: var(--s-ink);
  overflow-wrap: anywhere;
}
.s-consent__actions {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 9rem), 1fr));
  gap: var(--s-3);
}
.s-consent__note {
  font-size: var(--s-text-sm);
  color: var(--s-ink-3);
  text-wrap: pretty;
}
</style>
