<script setup lang="ts">
import type { TrackRow } from "../../ui-types/dashboard";
/** The Owner's Tracks in study cards, each with its Topic cells and how much of it is complete. */
const props = defineProps<{ tracks: TrackRow[] }>();
const { n } = useI18n();
const { language, options, filtered } = useTrackLanguageFilter(() => props.tracks);
</script>
<template>
  <section class="s-stack" style="--s-gap: var(--s-2)">
    <UiTrackFilterHeading
      v-model="language"
      :title="$t('dashboard.tracks')"
      :count="filtered.length"
      :options="options"
    />
    <div class="s-track-rows">
      <UiTrackStrip
        v-for="track in filtered"
        :key="track.trackId"
        :title="track.title"
        :to="track.to"
        :levels="track.levels"
        :completed="track.completed"
        :total="track.total"
        :aria-label="
          $t('dashboard.completion', { title: track.title }) +
          ' · ' +
          $t('dashboard.atLevel', { done: n(track.completed), total: n(track.total) })
        "
      >
        {{ $t("dashboard.percent", { percent: n(track.percent / 100, { style: "percent" }) }) }}
        <strong v-if="track.total && track.completed === track.total">
          · {{ $t("dashboard.completed") }}</strong
        >
      </UiTrackStrip>
    </div>
  </section>
</template>
<style scoped>
.s-track-rows {
  display: grid;
  gap: var(--s-3);
}
.s-track-rows .s-trackstrip {
  padding-inline: var(--s-4);
  background: var(--s-raised);
  border: 1px solid var(--s-line);
  box-shadow: var(--s-shadow-contact);
  border-radius: var(--s-radius-md);
}
</style>
