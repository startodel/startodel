<script setup lang="ts">
import type { BoardTopic, TopicState } from "../../ui-types/board";
/** One Topic on the Track board: designator, state, Mastery and title on a small plate. */
const props = defineProps<{
  topic: BoardTopic;
  /** outline: the Topic alone, as a Public Track shows it. */
  state: TopicState | "outline";
  selected?: boolean;
  compact?: boolean;
  /** Render a plain plate that cannot be pressed. */
  readonly?: boolean;
}>();
defineEmits<{ select: [id: string] }>();
const { t } = useI18n();
const { topicWord } = useStateWords();
const label = computed(() =>
  props.state === "outline"
    ? t("board.partOutline", { tag: props.topic.tag, title: props.topic.title })
    : t("board.part", {
        tag: props.topic.tag,
        title: props.topic.title,
        level: props.topic.level,
        state: topicWord(props.state),
      }),
);
</script>
<template>
  <component
    :is="readonly ? 'div' : 'button'"
    :type="readonly ? undefined : 'button'"
    class="s-part"
    :class="[
      'is-' + state,
      {
        'is-selected': selected,
        's-part--compact': compact,
      },
    ]"
    :role="readonly ? 'img' : undefined"
    :aria-pressed="readonly ? undefined : !!selected"
    :aria-label="label"
    @click="readonly || $emit('select', topic.id)"
  >
    <span class="s-part__head" aria-hidden="true">
      <span class="s-part__tag">{{ topic.tag }}</span>
      <UiIcon v-if="state === 'blocked'" name="lock" :size="15" />
      <span v-if="state === 'ready' || state === 'complete'" class="s-part__state"
        ><UiIcon :name="state === 'complete' ? 'check' : 'lesson'" :size="14" />{{
          topicWord(state)
        }}</span
      >
      <UiMasteryRing
        v-if="state !== 'outline'"
        :level="topic.level"
        :size="compact ? 'sm' : 'md'"
        class="s-part__mastery"
      />
    </span>
    <span class="s-part__title" aria-hidden="true">{{ topic.title }}</span>
  </component>
</template>
<style scoped>
.s-part {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: var(--s-2);
  width: 100%;
  height: 100%;
  padding: var(--s-3) var(--s-4);
  border: 1px solid var(--s-line);
  border-radius: var(--s-radius-md);
  background: var(--_paper, var(--s-raised));
  color: var(--s-ink);
  text-align: left;
  box-shadow: var(--s-shadow-lift);
  transition: border-color var(--s-dur-1) var(--s-ease);
}
button.s-part:hover {
  border-color: var(--s-stone);
}
.s-part.is-blocked {
  border-style: dashed;
  border-color: var(--s-line-strong);
}
.s-part.is-selected {
  outline: 2px solid var(--s-copper);
  outline-offset: -1px;
  border-color: transparent;
}
.s-part.is-selected:focus-visible {
  border: 2px solid var(--s-copper);
  padding: calc(var(--s-3) - 1px) calc(var(--s-4) - 1px);
  outline-color: var(--s-stone);
  outline-offset: 3px;
}
.s-part__head,
.s-part__state {
  display: flex;
  align-items: center;
  gap: var(--s-2);
  color: var(--s-stone);
}
.s-part__mastery {
  margin-left: auto;
}
.s-part__tag {
  font: 480 var(--s-text-xs) / 1.4 var(--s-font-mono);
  color: var(--_paper-ink, var(--s-muted));
}
.s-part__state {
  font-size: var(--s-text-sm);
  gap: var(--s-1);
}
.s-part__title {
  display: -webkit-box;
  overflow: hidden;
  overflow-wrap: anywhere;
  font: 585 var(--s-text-lg) / 1.35 var(--s-font-read);
  letter-spacing: -0.015em;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
}
.s-part--compact .s-part__title {
  font-size: var(--s-compact-topic-text, 1rem);
}
</style>
