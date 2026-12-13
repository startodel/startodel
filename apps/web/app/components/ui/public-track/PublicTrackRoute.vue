<script setup lang="ts">
import type { BoardEdge } from "../../../ui-types/board";
import type { PublicTrackTopic } from "../../../ui-types/track";

/**
 * The Track Graph as the route through the Track. Pressing a Topic names it under the board and
 * links to its place in the programme.
 */
const props = defineProps<{ index: number; topics: PublicTrackTopic[]; edges: BoardEdge[] }>();
const selected = defineModel<string | undefined>("selected");
const countArgs = useCountArgs();
const preview = computed(() => props.topics.find((topic) => topic.id === selected.value));
</script>
<template>
  <UiChapter
    id="route"
    :index="index"
    :kicker="$t('public.route.kicker')"
    :title="$t('public.route.title')"
    :lead="$t('public.route.lead', { topics: $t('count.topics', countArgs(topics.length)) })"
  >
    <UiCard padding="none" class="s-public-route__list">
      <UiTrackList :topics="topics" :edges="edges" :label="$t('track.order')" outline />
    </UiCard>
    <UiCard padding="none" as="figure" class="s-public-route__board">
      <UiTrackMap
        v-model:selected="selected"
        class="s-grid s-public-route__map"
        :topics="topics"
        :edges="edges"
        :label="$t('track.graph')"
        :scroll-hint="$t('home.readyMade.pan')"
        :flow="false"
        outline
        interactive
      />
      <template #footer>
        <figcaption class="s-public-route__caption" aria-live="polite">
          <template v-if="preview">
            <a :href="'#topic-' + preview.id" class="s-link"
              >{{ preview.tag }} · {{ preview.title }}</a
            >
            <span v-if="preview.summary">{{ preview.summary }}</span>
            <span v-if="preview.lessons.length" class="s-muted"
              >{{ $t("count.lessons", countArgs(preview.lessons.length))
              }}<template v-if="preview.effort.minutes">
                · {{ $t("lesson.minutes", { n: $n(preview.effort.minutes) }) }}</template
              ></span
            >
          </template>
          <span v-else class="s-label">{{ $t("public.inspect") }}</span>
        </figcaption>
      </template>
    </UiCard>
  </UiChapter>
</template>
<style scoped>
.s-card.s-public-route__list {
  overflow: clip;
}
.s-card.s-public-route__board {
  border-radius: var(--s-radius-lg);
  box-shadow: var(--s-shadow-float);
}
@container s-main (width > 40rem) {
  .s-card.s-public-route__list {
    display: none;
  }
}
@container s-main (max-width: 40rem) {
  .s-card.s-public-route__board {
    display: none;
  }
}
.s-card .s-public-route__map {
  border-radius: var(--s-radius-lg) var(--s-radius-lg) 0 0;
  background-color: var(--s-surface);
}
.s-public-route__caption {
  flex: 1;
  display: grid;
  padding-inline: var(--s-4);
  grid-template-columns: minmax(0, 1fr);
  gap: var(--s-1);
  min-height: 2.75rem;
  align-content: center;
  font-size: var(--s-text-sm);
  overflow-wrap: anywhere;
}
</style>
