<script setup lang="ts">
import {
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuItemIndicator,
  DropdownMenuSeparator,
} from "reka-ui";
import type { ReadingChoice } from "../../ui-types/reading";
const props = defineProps<ReadingChoice>();
const { t } = useI18n();
const { push: notify } = useToast();
const saving = ref(false);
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
async function choose(language: unknown) {
  if (typeof language !== "string" || !language || language === props.language || saving.value)
    return;
  saving.value = true;
  try {
    await props.save(language);
  } catch {
    notify({ tone: "danger", title: t("reading.saveError"), timeout: 0 });
  } finally {
    saving.value = false;
  }
}
</script>
<template>
  <DropdownMenuSeparator class="s-popup__separator" />
  <DropdownMenuLabel class="s-popup__label">{{ t("reading.label") }}</DropdownMenuLabel>
  <DropdownMenuRadioGroup
    :aria-label="t('reading.label')"
    :model-value="language"
    @update:model-value="choose"
  >
    <DropdownMenuRadioItem
      v-for="option in options"
      :key="option.id"
      :value="option.id"
      :lang="option.id"
      :disabled="saving"
      class="s-option"
    >
      {{ option.label }}
      <DropdownMenuItemIndicator class="s-option__mark"
        ><UiIcon name="check" :size="14"
      /></DropdownMenuItemIndicator>
    </DropdownMenuRadioItem>
  </DropdownMenuRadioGroup>
</template>
