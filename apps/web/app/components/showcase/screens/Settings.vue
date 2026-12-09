<script setup lang="ts">
import type { PublicProfilePatch } from "@startodel/core";
import type { ProfileSettings } from "../../ui/PublicProfileSettings.vue";
import { specimenEmailActions } from "../signin";
import { specimenSettings } from "../public-profile";
import {
  sampleConnections,
  sampleMcpUrl,
  sampleProfile,
  sampleToken,
  sampleTokens,
  sampleUser,
  screenPath,
} from "../sample";
const props = defineProps<{ state?: string }>();
const connections = ref(props.state === "disconnected" ? [] : sampleConnections);
const tokens = ref(sampleTokens);
const name = ref("");
const issued = ref(
  props.state === "created" ? { id: sampleTokens[0]!.id, token: sampleToken } : undefined,
);
const revoking = ref(props.state === "revoke" ? sampleTokens[1] : undefined);
function createToken() {
  const id = "k" + (tokens.value.length + 1);
  tokens.value = [
    ...tokens.value,
    {
      id,
      name: name.value.trim(),
      prefix: sampleToken.slice(0, 8),
      createdAt: new Date().toISOString(),
      clientName: null,
      clientVersion: null,
      lastUsedAt: null,
      revokedAt: null,
    },
  ];
  issued.value = { id, token: sampleToken };
  name.value = "";
}
function revokeToken(id: string) {
  tokens.value = tokens.value.map((token) =>
    token.id === id ? { ...token, revokedAt: new Date().toISOString() } : token,
  );
  if (issued.value?.id === id) issued.value = undefined;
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
        <UiConnectedApps
          :connect-to="screenPath('connect') + '?state=settings'"
          :connections="connections"
          @disconnect="connections = []"
        />
      </template>
      <template #sign-in>
        <UiSignInMethods
          specimen
          :methods="{ email: 'learner@example.org', github: null, google: null }"
          :actions="specimenEmailActions"
        />
      </template>
      <template #tokens>
        <UiMcpTokens
          v-model:name="name"
          v-model:revoking="revoking"
          :tokens="tokens"
          :loading="state === 'loading'"
          :issued="issued"
          :endpoint="sampleMcpUrl"
          @create="createToken"
          @revoke="revokeToken"
          @dismiss="issued = undefined"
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
