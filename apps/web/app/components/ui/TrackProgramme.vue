<script setup lang="ts">
import type { BoardTopic, TopicState } from "../../ui-types/board";

/** The expanded Topic follows the URL. The next Lesson's Topic stays marked while browsing. */
const props = defineProps<{
  topics: BoardTopic[];
  current?: string;
  states: Map<string, TopicState>;
}>();
const selected = defineModel<string>("selected");
const graph = defineModel<boolean>("graph");
const id = useId();
const countArgs = useCountArgs();
const total = computed(() => props.topics.reduce((sum, topic) => sum + topic.lessonCount, 0));
</script>
<template>
  <section class="s-stack" style="--s-gap: var(--s-3)" :aria-label="$t('nav.programme')">
    <header class="s-course-head">
      <div class="s-cluster">
        <h2 class="s-subtitle">{{ graph ? $t("track.graph") : $t("track.programme") }}</h2>
        <span class="s-label"
          >{{ $t("count.topics", countArgs(topics.length)) }} ·
          {{ $t("count.lessons", countArgs(total)) }}</span
        >
      </div>
      <UiButton
        size="sm"
        :icon="graph ? 'list' : 'track'"
        :aria-controls="id"
        @click="graph = !graph"
      >
        {{ graph ? $t("track.backToProgramme") : $t("track.graph") }}
      </UiButton>
    </header>
    <div :id="id" class="s-stack">
      <template v-if="graph">
        <slot name="graph" />
        <slot />
      </template>
      <ol v-else class="s-course" :aria-label="$t('track.order')">
        <li v-for="topic in topics" :key="topic.id" :class="{ 'is-open': selected === topic.id }">
          <h3>
            <button
              type="button"
              class="s-course__row"
              :aria-expanded="selected === topic.id"
              :aria-controls="id + '-' + topic.id"
              :aria-current="topic.id === current ? 'step' : undefined"
              @click="selected = selected === topic.id ? undefined : topic.id"
            >
              <span class="s-course__tag s-label">{{ topic.tag }}</span>
              <span class="s-course__title">{{ topic.title }}</span>
              <span class="s-course__meta">
                <span class="s-course__count s-label">{{
                  $t("count.lessons", countArgs(topic.lessonCount))
                }}</span>
                <span class="s-course__state s-label" :class="'is-' + states.get(topic.id)">
                  <template v-if="states.get(topic.id) === 'complete'"
                    ><UiIcon name="check" />{{ $t("board.mastered") }}</template
                  >
                  <template v-else-if="states.get(topic.id) === 'blocked'"
                    ><UiIcon name="lock" />{{ $t("board.locked") }}</template
                  >
                  <template v-else
                    ><UiIcon name="lesson" />{{
                      topic.id === current ? $t("track.current") : $t("board.available")
                    }}</template
                  >
                </span>
                <UiIcon
                  class="s-course__arrow"
                  :name="selected === topic.id ? 'chevron-up' : 'chevron-down'"
                />
              </span>
            </button>
          </h3>
          <div :id="id + '-' + topic.id" :hidden="selected !== topic.id" class="s-course__details">
            <slot v-if="selected === topic.id" />
          </div>
        </li>
      </ol>
    </div>
  </section>
</template>
<style scoped>
.s-course-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--s-2) var(--s-4);
}
.s-course-head > .s-cluster {
  align-items: baseline;
}
.s-course {
  list-style: none;
  border-block: 1px solid var(--s-line);
}
.s-course li + li {
  border-top: 1px solid var(--s-line);
}
.s-course .is-open {
  background: var(--s-raised);
  border-radius: var(--s-radius-md);
  outline: 1px solid var(--s-copper);
  position: relative;
}
.s-course__row {
  width: 100%;
  display: grid;
  grid-template-columns: var(--s-8) minmax(0, 1fr) var(--track-column);
  align-items: center;
  gap: var(--s-4);
  text-align: left;
  padding: var(--s-4) var(--track-inset);
  min-height: var(--s-16);
  border-radius: var(--s-radius-md);
  scroll-margin-block: var(--s-16);
}
.s-course__row:hover {
  background: var(--s-hover);
}
.s-course__title {
  font: 600 var(--s-text-lg) / 1.4 var(--s-font-read);
  overflow-wrap: anywhere;
}
.s-course__tag {
  text-align: start;
}
.s-course__meta {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 7rem var(--s-4);
  align-items: center;
  gap: var(--s-3);
}
.s-course__state {
  display: flex;
  gap: var(--s-2);
  align-items: center;
}
.s-course__state.is-complete {
  color: var(--s-sage);
}
.s-course__row[aria-current] :is(.s-course__tag, .s-course__state) {
  color: var(--s-copper);
}
.s-course__arrow {
  color: var(--s-stone);
}
.s-course__details {
  padding: 0 var(--track-inset) var(--s-6) calc(var(--track-inset) + var(--s-8) + var(--s-4));
}
@container s-main (max-width:44rem) {
  .s-course-head .s-cluster {
    display: grid;
    gap: var(--s-1);
  }
  .s-course__row {
    grid-template-columns: auto minmax(0, 1fr) auto auto;
    gap: var(--s-2) var(--s-3);
    padding: var(--s-4) var(--track-inset);
  }
  .s-course__meta {
    display: contents;
  }
  .s-course__tag {
    align-self: start;
    margin-top: var(--s-1);
  }
  .s-course__title {
    grid-column: 2/4;
    font-size: var(--s-text-md);
  }
  .s-course__count {
    grid-column: 2;
  }
  .s-course__arrow {
    grid-column: 4;
    grid-row: 1/3;
  }
  .s-course__details {
    padding: 0 var(--track-inset) var(--s-5);
  }
}
</style>
