<script setup lang="ts">
const props = defineProps<{ login: string; publicUrl: string }>();
const { t } = useI18n();
const reportHref = computed(() => {
  const page = { url: props.publicUrl };
  const subject = encodeURIComponent(t("public.reportSubject", page));
  const body = encodeURIComponent(t("public.reportBody", page).replace(/\r?\n/g, "\r\n"));
  return `${legalContactHref}?subject=${subject}&body=${body}`;
});
</script>
<template>
  <aside class="s-author-notice">
    <p>{{ t("public.authorNotice", { author: "@" + login }) }}</p>
    <div class="s-cluster">
      <a class="s-link" :href="reportHref">{{ t("public.report") }}</a>
      <NuxtLinkLocale class="s-link" to="/rules">{{ t("legal.rules") }}</NuxtLinkLocale>
    </div>
  </aside>
</template>
<style scoped>
.s-author-notice {
  display: grid;
  gap: var(--s-1);
  color: var(--s-ink-2);
  font-size: var(--s-text-sm);
  line-height: 1.5;
}
</style>
