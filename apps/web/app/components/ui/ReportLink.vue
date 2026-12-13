<script setup lang="ts">
const props = defineProps<{ publicUrl: string }>();
const { t } = useI18n();
const reportHref = computed(() => {
  const page = { url: props.publicUrl };
  const subject = encodeURIComponent(t("public.reportSubject", page));
  const body = encodeURIComponent(t("public.reportBody", page).replace(/\r?\n/g, "\r\n"));
  return `${legalContactHref}?subject=${subject}&body=${body}`;
});
</script>
<template>
  <a class="report-link" :href="reportHref">{{ t("public.report") }}</a>
</template>
<style scoped>
.report-link {
  display: inline-flex;
  align-items: center;
  min-block-size: var(--s-control-lg);
  min-inline-size: var(--s-control-sm);
  width: fit-content;
  color: var(--s-muted);
  font-size: var(--s-text-sm);
  text-decoration: underline;
  text-underline-offset: 0.2em;
}
.report-link:hover {
  color: var(--s-ink);
}
</style>
