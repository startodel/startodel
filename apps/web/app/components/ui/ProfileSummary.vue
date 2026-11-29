<script setup lang="ts">
import type { LinkTarget } from "../../ui-types/nav";
/** Who the Owner is and what the external agent reads about them, with the way to change it. */
defineProps<{
  name: string | null;
  login: string;
  avatarUrl?: string | null;
  stack: string[];
  experience?: "junior" | "middle" | "senior" | "lead" | null;
  /** The Onboarding Questionnaire. */
  editTo: LinkTarget;
}>();
</script>
<template>
  <div class="s-profile-summary">
    <div class="s-profile-summary__who">
      <UiAvatar :size="48" :name="name || login" :src="avatarUrl" />
      <div>
        <p class="s-profile-summary__name">{{ name || login }}</p>
        <p class="s-muted">@{{ login }}</p>
      </div>
    </div>
    <div class="s-cluster">
      <UiChip v-for="tech in stack" :key="tech">{{ tech }}</UiChip>
      <UiBadge v-if="experience">{{ $t(`grade.${experience}`) }}</UiBadge>
    </div>
    <div>
      <UiButton :to="editTo" icon="user">{{ $t("settings.edit") }}</UiButton>
    </div>
  </div>
</template>
<style scoped>
.s-profile-summary {
  display: grid;
  gap: var(--s-5);
  min-width: 0;
}
.s-profile-summary__who {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--s-4);
}
.s-profile-summary__who > div {
  flex: 1 1 12rem;
}
.s-profile-summary__name {
  font-weight: 600;
}
</style>
