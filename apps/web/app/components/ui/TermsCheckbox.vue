<script setup lang="ts">
const agree = defineModel<boolean>({ required: true });
</script>
<template>
  <UiCheckbox v-model="agree" required>
    <i18n-t keypath="visibility.agree" scope="global">
      <template #rules
        ><NuxtLinkLocale to="/rules" target="_blank" rel="noopener noreferrer" class="s-link">{{
          $t("visibility.rules")
        }}</NuxtLinkLocale></template
      >
      <template #terms
        ><NuxtLinkLocale to="/terms" target="_blank" rel="noopener noreferrer" class="s-link">{{
          $t("visibility.terms")
        }}</NuxtLinkLocale></template
      >
    </i18n-t>
  </UiCheckbox>
</template>
