<script setup lang="ts">
import type { NavUser } from "../../ui-types/nav";
defineProps<{ user: NavUser }>();
defineEmits<{ logout: [] }>();
</script>
<template>
  <UiPopover :title="$t('nav.account')" align="end">
    <template #trigger>
      <button
        class="s-account"
        type="button"
        :aria-label="$t('nav.account')"
        :title="user.name || user.login"
      >
        <UiAvatar :name="user.name || user.login" :src="user.avatarUrl" :size="30" />
      </button>
    </template>
    <div class="s-account__panel">
      <div>
        <strong v-if="user.name">{{ user.name }}</strong>
        <p class="s-label">@{{ user.login }}</p>
      </div>
      <UiThemeToggle />
      <UiButton variant="secondary" size="sm" icon="logout" @click="$emit('logout')">{{
        $t("nav.logout")
      }}</UiButton>
    </div>
  </UiPopover>
</template>
<style scoped>
.s-account {
  display: grid;
  place-items: center;
  width: 2.75rem;
  height: 2.75rem;
  border-radius: var(--s-radius-sm);
}
.s-account:is(:hover, [aria-expanded="true"]) {
  background: var(--s-selected);
}
.s-account__panel {
  display: grid;
  gap: var(--s-4);
  justify-items: start;
  overflow-wrap: anywhere;
}
</style>
