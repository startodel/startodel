<script setup lang="ts">
const props = defineProps<{ labelled?: boolean }>();
const theme = useTheme();
const { t } = useI18n();
const options = computed(() =>
  props.labelled
    ? ([
        { id: "auto", label: t("nav.themeAuto") },
        { id: "light", label: t("nav.themeLight") },
        { id: "dark", label: t("nav.themeDark") },
      ] as const)
    : ([
        { id: "auto", label: t("ui.themeAuto"), icon: "auto" },
        { id: "light", label: t("ui.themeLight"), icon: "sun" },
        { id: "dark", label: t("ui.themeDark"), icon: "moon" },
      ] as const),
);
</script>
<template>
  <UiSegmented
    v-model="theme"
    :options="options"
    :label="labelled ? t('nav.theme') : t('ui.theme')"
    :icon-only="!labelled"
    size="sm"
  />
</template>
