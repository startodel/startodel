<script setup lang="ts">
import type { LinkTarget, NavUser } from "../../ui-types/nav";
const props = defineProps<{
  user: NavUser;
  topBar?: boolean;
  floating?: boolean;
  settingsTo?: LinkTarget;
  languageInMenu?: boolean;
  beforeSwitch?: () => Promise<boolean>;
}>();
const open = ref(false);
async function switchLanguage() {
  open.value = false;
  return props.beforeSwitch ? props.beforeSwitch() : true;
}
defineEmits<{ logout: [] }>();
</script>
<template>
  <UiPopover
    v-model:open="open"
    compact
    :side="topBar ? 'bottom' : 'top'"
    :align="topBar ? 'end' : 'start'"
  >
    <template #trigger>
      <button
        class="s-account"
        :class="{ 's-account--floating': floating }"
        type="button"
        :aria-label="$t('nav.account')"
        :title="user.name || user.login"
      >
        <UiAvatar
          :name="user.name || user.login"
          :src="user.avatarUrl"
          :size="floating ? 40 : 30"
          :round="floating"
        />
      </button>
    </template>
    <div class="s-account__panel">
      <div class="s-account__identity">
        <strong v-if="user.name">{{ user.name }}</strong>
        <p class="s-label">@{{ user.login }}</p>
      </div>
      <div class="s-account__theme">
        <p class="s-eyebrow">{{ $t("nav.theme") }}</p>
        <UiThemeToggle labelled />
      </div>
      <div v-if="beforeSwitch || languageInMenu" class="s-account__language">
        <p class="s-eyebrow">{{ $t("nav.language") }}</p>
        <UiLanguageSwitcher :before-switch="switchLanguage" />
      </div>
      <div class="s-account__actions">
        <UiButton
          v-if="settingsTo"
          variant="ghost"
          block
          size="sm"
          icon="settings"
          :to="settingsTo"
          @click="open = false"
          >{{ $t("nav.settings") }}</UiButton
        >
        <UiButton variant="ghost" block size="sm" icon="logout" @click="$emit('logout')">{{
          $t("nav.logout")
        }}</UiButton>
      </div>
    </div>
  </UiPopover>
</template>
<style scoped>
.s-account {
  flex: none;
  display: grid;
  place-items: center;
  width: 2.75rem;
  height: 2.75rem;
  border-radius: var(--s-radius-sm);
}
.s-account--floating {
  border-radius: var(--s-radius-pill);
}
.s-account:is(:hover, [aria-expanded="true"]) {
  background: var(--s-selected);
}
.s-account__panel {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--s-4);
  padding-top: var(--s-4);
}
.s-account__identity,
.s-account__theme {
  display: grid;
  gap: var(--s-1);
  padding-inline: var(--s-4);
}
.s-account__identity strong,
.s-account__identity .s-label:only-child {
  font-size: var(--s-text-md);
  color: var(--s-ink);
  line-height: 1.3;
}
.s-account__theme {
  gap: var(--s-2);
}
.s-account__theme :deep(.s-segmented--sm .s-segmented__option) {
  flex: 1;
  padding-inline: var(--s-1);
  overflow-wrap: normal;
}
.s-account__language {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-inline: var(--s-4);
}
.s-account__actions {
  border-top: 1px solid var(--s-line);
  padding: var(--s-1) var(--s-2);
}
.s-account__actions .s-button {
  justify-content: flex-start;
  padding-inline: var(--s-2);
  gap: var(--s-2);
  border-radius: var(--s-radius-sm);
}
</style>
