<script setup lang="ts">
import type { PublicAuthor, TrackLanguage } from "@startodel/core";
defineProps<{
  title: string;
  description: string | null;
  author: PublicAuthor;
  profileTo?: string;
  language: TrackLanguage;
  busy?: boolean;
  failed?: boolean;
}>();
const code = defineModel<string>({ default: "" });
defineEmits<{ start: [] }>();
</script>
<template>
  <UiCover :title="title" :lead="description ?? undefined" :lang="language">
    <template #kicker>
      <p class="s-invite-story__owner">
        <UiAvatar :name="author.name || author.login" :src="author.avatarUrl" :size="24" />
        <NuxtLinkLocale v-if="profileTo" class="s-invite-story__author" :to="profileTo">{{
          $t("invite.by", { author: author.name || "@" + author.login })
        }}</NuxtLinkLocale>
        <span v-else>{{ $t("invite.by", { author: author.name || "@" + author.login }) }}</span>
        <UiTrackLanguageBadge :language="language" />
      </p>
    </template>
    <template #aside>
      <UiCard variant="raised" padding="lg" as="section">
        <form class="s-stack" @submit.prevent="$emit('start')">
          <UiField :label="$t('invite.field')" :error="failed ? $t('invite.invalid') : undefined">
            <UiInput v-model="code" autocomplete="off" :spellcheck="false" />
          </UiField>
          <UiButton variant="primary" type="submit" size="lg" :loading="busy">{{
            $t("public.startTrack")
          }}</UiButton>
        </form>
      </UiCard>
    </template>
  </UiCover>
</template>
<style scoped>
.s-invite-story__owner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--s-2);
  min-width: 0;
}
.s-invite-story__author {
  color: var(--s-ink);
  text-decoration: none;
}
.s-invite-story__author:hover {
  text-decoration: underline;
  text-underline-offset: 0.2em;
}
</style>
