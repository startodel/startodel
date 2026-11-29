<script setup lang="ts">
import type { LinkTarget, NavUser } from "../../ui-types/nav";
/**
 * The Settings screen: every group in its order, with its heading. The slots take the parts that
 * read and write the Owner's data.
 */
defineProps<{
  /** The Owner. The Profile group is left out until the Owner and the Profile are known. */
  user?: NavUser | null;
  profile?: { stack: string[]; experience?: "junior" | "middle" | "senior" | "lead" | null };
  /** The Onboarding Questionnaire. */
  editTo: LinkTarget;
}>();
defineEmits<{ logout: [] }>();
const animate = useBoardMotion();
</script>
<template>
  <div class="s-settings">
    <UiPageHeader :title="$t('nav.settings')" :description="$t('settings.intro')" />
    <UiSettingsGroup
      id="connected-apps"
      :title="$t('oauth.connections')"
      :text="$t('oauth.appsHint')"
    >
      <slot name="connections" />
    </UiSettingsGroup>
    <UiSettingsGroup id="sign-in-settings" :title="$t('signin.methods')">
      <slot name="sign-in" />
    </UiSettingsGroup>
    <UiSettingsGroup :title="$t('token.title')" :text="$t('settings.tokenAccess')">
      <slot name="tokens" />
    </UiSettingsGroup>
    <UiSettingsGroup
      v-if="user && profile"
      :title="$t('onboarding.profile')"
      :text="$t('onboarding.intro')"
    >
      <UiProfileSummary
        :name="user.name"
        :login="user.login"
        :avatar-url="user.avatarUrl"
        :stack="profile.stack"
        :experience="profile.experience"
        :edit-to="editTo"
      />
    </UiSettingsGroup>
    <UiSettingsGroup
      id="public-profile-settings"
      :title="$t('publicProfile.settings')"
      :text="$t('publicProfile.settingsHint')"
    >
      <slot name="public-profile" />
    </UiSettingsGroup>
    <UiSettingsGroup :title="$t('settings.appearance')" :text="$t('settings.browser')">
      <UiSettingsRow :label="$t('ui.theme')"><UiThemeToggle /></UiSettingsRow>
      <UiSettingsRow :label="$t('nav.language')"
        ><UiLanguageSwitcher variant="inline"
      /></UiSettingsRow>
      <UiSettingsRow
        ><UiSwitch v-model="animate">{{ $t("settings.motion") }}</UiSwitch></UiSettingsRow
      >
    </UiSettingsGroup>
    <UiSettingsGroup :title="$t('settings.session')">
      <div>
        <UiButton icon="logout" @click="$emit('logout')">{{ $t("nav.logout") }}</UiButton>
      </div>
    </UiSettingsGroup>
  </div>
</template>
<style scoped>
.s-settings {
  display: grid;
  gap: var(--s-10);
  max-width: 60rem;
}
</style>
