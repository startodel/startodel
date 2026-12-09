<script setup lang="ts">
import type { PublicProfilePatch } from "@startodel/core";
import type { ProfileSettings } from "../../ui/PublicProfileSettings.vue";
import { specimenEmailActions } from "../signin";
import { specimenSettings } from "../public-profile";
import { activeConnections } from "../../../utils/connect-agents";
import { sampleConnections, sampleProfile, sampleTokens, sampleUser, screenPath } from "../sample";
const props = defineProps<{ state?: string }>();
const connections = ref(
  props.state === "disconnected" ? [] : activeConnections(sampleConnections, sampleTokens),
);
const revoking = ref(
  props.state === "revoke" ? connections.value.find((row) => row.via === "token") : undefined,
);
function remove(id: string) {
  connections.value = connections.value.filter((row) => row.id !== id);
}
const publicSettings = ref<ProfileSettings>(specimenSettings);
async function saveProfile({ pinnedTrackIds, ...patch }: PublicProfilePatch) {
  publicSettings.value = {
    ...publicSettings.value,
    ...patch,
    tracks: publicSettings.value.tracks.map((track) => {
      if (!pinnedTrackIds) return track;
      const i = pinnedTrackIds.indexOf(track.id);
      return { ...track, pinOrder: i === -1 ? null : i + 1 };
    }),
  };
}
const { push: notify } = useToast();
</script>
<template>
  <ShowcaseApp current="settings" :crumbs="[{ label: $t('nav.settings') }]">
    <UiSettings
      :user="sampleUser"
      :profile="{ stack: sampleProfile.stack, experience: sampleProfile.grade }"
      :edit-to="screenPath('onboarding')"
      @logout="notify({ title: $t('showcase.signedOut'), text: $t('showcase.mock') })"
    >
      <template #connections>
        <UiSkeletonList v-if="state === 'loading'" variant="table" />
        <UiConnections
          v-else
          v-model:revoking="revoking"
          :connect-to="screenPath('connect') + '?state=settings'"
          :connections="connections"
          @disconnect="remove"
          @revoke="remove"
        />
      </template>
      <template #sign-in>
        <UiSignInMethods
          specimen
          :methods="{ email: 'learner@example.org', github: null, google: null }"
          :actions="specimenEmailActions"
        />
      </template>
      <template #public-profile>
        <UiPublicProfileSettings
          :settings="publicSettings"
          :save="saveProfile"
          :profile-to="screenPath('public-profile')"
        />
      </template>
    </UiSettings>
  </ShowcaseApp>
</template>
