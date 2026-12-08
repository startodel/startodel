<script setup lang="ts">
import type { PublicAuthor } from "@startodel/core";
defineProps<{
  title: string;
  description: string | null;
  author: PublicAuthor;
  language: string;
  busy?: boolean;
  failed?: boolean;
}>();
const code = defineModel<string>({ default: "" });
defineEmits<{ start: [] }>();
</script>
<template>
  <article class="s-page s-stack">
    <h1 :lang="language">{{ title }}</h1>
    <p v-if="description" :lang="language">{{ description }}</p>
    <p>{{ $t("invite.by", { author: author.name || "@" + author.login }) }}</p>
    <form class="s-stack" @submit.prevent="$emit('start')">
      <UiField :label="$t('invite.field')" :error="failed ? $t('invite.invalid') : undefined">
        <UiInput v-model="code" autocomplete="off" :spellcheck="false" />
      </UiField>
      <UiButton variant="primary" type="submit" :loading="busy">{{
        $t("public.startTrack")
      }}</UiButton>
    </form>
  </article>
</template>
