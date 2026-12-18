<script setup lang="ts">
const props = defineProps<{
  learner: string;
  track: { title: string; slug: string; id: string };
  counts: Record<string, number>;
  pending?: boolean;
}>();
defineEmits<{ approve: [] }>();
const accepted = ref(false);
const affected = computed(() => Object.entries(props.counts).filter(([, count]) => count > 0));
</script>
<template>
  <section class="s-track-reset">
    <UiFocusHeader
      :kicker="$t('resetTrack.account', { name: learner })"
      :title="$t('resetTrack.title')"
    >
      <bdi>{{ track.title }}</bdi>
    </UiFocusHeader>
    <p class="s-track-reset__id s-label"><bdi>{{ track.slug }}</bdi><br />{{ track.id }}</p>
    <div>
      <h2 class="s-eyebrow">{{ $t("resetTrack.affected") }}</h2>
      <dl class="s-track-reset__rows">
        <div v-for="[category, count] in affected" :key="category" class="s-track-reset__row">
          <dt>{{ $t(`resetTrack.counts.${category}`) }}</dt>
          <dd class="s-mono">{{ count }}</dd>
        </div>
      </dl>
    </div>
    <UiNotice tone="warning">{{ $t("resetTrack.warning") }}</UiNotice>
    <slot />
    <UiCheckbox v-model="accepted" :disabled="pending">{{
      $t("resetTrack.understand")
    }}</UiCheckbox>
    <div class="s-track-reset__actions">
      <UiButton to="/dashboard" :disabled="pending">{{ $t("resetTrack.cancel") }}</UiButton>
      <UiButton
        variant="danger"
        :disabled="!accepted"
        :loading="pending"
        @click="$emit('approve')"
        >{{ $t("resetTrack.approve") }}</UiButton
      >
    </div>
  </section>
</template>
<style scoped>
.s-track-reset {
  display: grid;
  gap: var(--s-5);
  grid-template-columns: minmax(0, 1fr);
  overflow-wrap: anywhere;
}
.s-track-reset__id {
  color: var(--s-muted);
  margin-top: calc(-1 * var(--s-3));
}
.s-track-reset__rows {
  margin-top: var(--s-2);
  border-top: 1px solid var(--s-line);
}
.s-track-reset__row {
  display: flex;
  justify-content: space-between;
  gap: var(--s-4);
  padding-block: var(--s-2);
  border-bottom: 1px solid var(--s-line);
  font-size: var(--s-text-sm);
}
.s-track-reset__actions {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 10rem), 1fr));
  gap: var(--s-3);
}
</style>
