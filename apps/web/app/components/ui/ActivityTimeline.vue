<script setup lang="ts">
import type { ProgressData } from "../../utils/progress-data";
/** Activity as a timeline, newest first. */
defineProps<{
  items: ProgressData["activity"];
  /** Show the Verdict or the note recorded with each observation. */
  details?: boolean;
}>();
const { activityLabel, verdictLabel } = useLearningLabels();
const displayDate = useDisplayDate();
</script>
<template>
  <ol class="s-activity">
    <UiTimelineItem
      v-for="a in items"
      :key="a.kind + a.id"
      :kind="activityLabel(a.kind)"
      :title="a.title"
      :time="displayDate(a.at)"
      :datetime="a.at"
    >
      <template v-if="details" #default>
        <template v-if="a.detail">{{
          a.kind === "Grill verdict" || a.kind === "Review result"
            ? verdictLabel(a.detail)
            : a.detail
        }}</template>
      </template>
    </UiTimelineItem>
  </ol>
</template>
<style scoped>
.s-activity {
  list-style: none;
}
</style>
