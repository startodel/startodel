<script setup lang="ts">
import type { LinkTarget } from "../../../ui-types/nav";
defineProps<{ signInTo?: LinkTarget }>();
defineEmits<{ signIn: [] }>();
</script>
<template>
  <div class="cta">
    <div class="cta__inner">
      <h2 class="s-title cta__title">{{ $t("home.cta.title") }}</h2>
      <div class="s-cluster">
        <UiButton
          variant="primary"
          size="lg"
          icon-right="arrow-right"
          :to="signInTo"
          target="_self"
          @click="$emit('signIn')"
          >{{ $t("nav.signIn") }}</UiButton
        >
        <UiButton size="lg" href="https://github.com/startodel/startodel" icon-right="external">{{
          $t("login.source")
        }}</UiButton>
      </div>
    </div>
  </div>
</template>
<style scoped>
.cta {
  border-top: 1px solid var(--s-line-strong);
  padding-top: var(--s-8);
}
.cta__inner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--s-6);
}
</style>
