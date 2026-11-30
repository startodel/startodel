<script setup lang="ts">
import type { ReadingChoice } from "../../ui-types/reading";
const props = defineProps<ReadingChoice>();
const { t } = useI18n();
const selected = ref(props.language);
const saving = ref(false);
const failed = ref(false);
watch(
  () => props.language,
  (language) => {
    selected.value = language;
  },
);
function endonym(tag: string) {
  if (tag === "en") return "English";
  if (tag === "ru") return "Русский";
  const locale = tag.replace(/-([a-z]{2})$/, (_, region: string) => "-" + region.toUpperCase());
  try {
    return new Intl.DisplayNames([locale], { type: "language" }).of(locale) ?? tag;
  } catch {
    return tag;
  }
}
const options = computed(() => props.languages.map((id) => ({ id, label: endonym(id) })));
async function choose(language: string) {
  if (!language || language === props.language || saving.value) return;
  const previous = selected.value;
  selected.value = language;
  saving.value = true;
  failed.value = false;
  try {
    await props.save(language);
  } catch {
    selected.value = previous;
    failed.value = true;
  } finally {
    saving.value = false;
  }
}
</script>
<template>
  <div v-if="languages.length > 1" class="s-cluster">
    <UiSegmented
      v-model="selected"
      size="sm"
      :options="options"
      :label="t('reading.label')"
      @update:model-value="choose"
    />
    <UiNotice v-if="failed" tone="danger" :title="t('reading.saveError')" />
  </div>
</template>
