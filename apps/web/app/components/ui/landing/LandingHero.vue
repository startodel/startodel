<script setup lang="ts" generic="T extends string">
import { RadioGroupItem, RadioGroupRoot } from "reka-ui";
import { boardModel, type BoardTopic, type BoardEdge } from "../../../ui-types/board";
import type { IconName } from "../../../ui-types/icons";
const props = defineProps<{
  error?: boolean;
  subjects: readonly { id: T; label: string; icon: IconName }[];
  topics: BoardTopic[];
  edges: BoardEdge[];
}>();
const subject = defineModel<T>("subject", { required: true });
const selected = defineModel<string>("selected", { required: true });
const { masteryLabel } = useLearningLabels();
const active = computed(() => props.topics.find((topic) => topic.id === selected.value)!);
const board = computed(() =>
  boardModel(props.topics, props.edges, { compact: true, selected: selected.value }),
);
</script>
<template>
  <section id="home" class="s-home-hero">
    <div class="s-page s-home-hero__inner">
      <div class="s-home-hero__copy">
        <UiNotice v-if="error" tone="danger" :title="$t('login.error')" />
        <p class="s-eyebrow"><UiIcon name="track" :size="21" />{{ $t("home.hero.kicker") }}</p>
        <h1 class="s-display">{{ $t("home.hero.skill") }} <em>{{ $t("home.hero.map") }}</em></h1>
        <p class="s-read s-muted">{{ $t("home.hero.lead") }}</p>
        <slot />
      </div>
      <figure id="track" class="s-home-hero__board" :aria-label="$t('home.board.label')">
        <RadioGroupRoot v-model="subject" class="s-subjects" :aria-label="$t('home.board.subject')">
          <RadioGroupItem
            v-for="item in subjects"
            :key="item.id"
            class="s-subjects__choice"
            :value="item.id"
            @focus="subject = item.id"
          >
            <UiIcon :name="item.icon" />{{ item.label }}
          </RadioGroupItem>
        </RadioGroupRoot>
        <div
          id="graph"
          class="s-home-hero__field s-grid"
          role="group"
          :aria-label="$t('home.board.map')"
        >
          <div
            class="s-sample-map"
            :style="{
              '--w': board.size.nodeWidth / board.width,
              '--h': board.size.nodeHeight / board.height,
            }"
          >
            <svg
              :viewBox="`0 0 ${board.width} ${board.height}`"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <UiTrackTrace v-for="trace in board.traces" :key="trace.id" :trace="trace" />
            </svg>
            <UiTopicPart
              v-for="part in board.parts"
              :key="part.id"
              compact
              :topic="part.topic"
              :state="part.state"
              :selected="part.selected"
              :style="{ '--x': part.x / board.width, '--y': part.y / board.height }"
              @select="selected = $event"
            />
          </div>
        </div>
        <figcaption class="s-sample-level">
          <div aria-live="polite" aria-atomic="true">
            <p class="s-label">{{ active.title }} · {{ $t("progress.mastery") }}</p>
            <strong>{{ masteryLabel(active.level) }}</strong>
          </div>
          <ol :aria-label="$t('mastery.scale')">
            <li
              v-for="level in [0, 1, 2, 3, 4]"
              :key="level"
              :aria-current="active.level === level ? 'true' : undefined"
            >
              <UiMasteryRing :level="level" />
            </li>
          </ol>
        </figcaption>
      </figure>
    </div>
  </section>
</template>
<style scoped>
.s-home-hero {
  background: var(--s-bg);
  scroll-margin-top: var(--s-24);
}
.s-home-hero__inner {
  display: grid;
  grid-template-columns: minmax(0, 39fr) minmax(0, 61fr);
  align-items: center;
  gap: clamp(var(--s-6), 3cqi, var(--s-10));
  max-width: 81.5rem;
  padding-block: clamp(var(--s-12), 5.3cqi, var(--s-20)) clamp(var(--s-16), 6.4cqi, var(--s-24));
}
.s-home-hero__copy {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  justify-items: start;
  gap: var(--s-8);
}
.s-home-hero__copy .s-notice {
  justify-self: stretch;
}
.s-home-hero__copy .s-eyebrow {
  display: flex;
  align-items: center;
  gap: var(--s-3);
}
.s-home-hero__copy .s-icon {
  color: var(--s-copper);
}
.s-home-hero__copy .s-display {
  font-size: clamp(3rem, 4.8cqi, 4.18rem);
  letter-spacing: -0.04em;
  line-height: 1.13;
  font-weight: 555;
}
.s-home-hero__copy em {
  display: block;
  font-weight: 440;
  color: var(--s-stone);
}
.s-home-hero__copy em:lang(en) {
  font-size: 0.94em;
}
.s-home-hero__copy .s-read {
  max-width: 27rem;
  font-size: clamp(var(--s-text-lg), 1.35cqi, 1.1875rem);
}
.s-home-hero__board {
  container: preview / inline-size;
  scroll-margin-top: var(--s-24);
  min-width: 0;
  border: 1px solid var(--s-line);
  border-radius: var(--s-radius-lg);
  background: var(--s-raised);
  box-shadow: var(--s-shadow-float);
}
.s-subjects {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--s-3) var(--s-5);
  gap: var(--s-1);
}
.s-subjects__choice {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--s-2);
  padding-inline: var(--s-4);
  min-height: max(var(--s-control-md), 2.75rem);
  border-radius: var(--s-radius-pill);
  color: var(--s-muted);
  font: 500 var(--s-text-sm)/1.4 var(--s-font-mono);
}
.s-subjects__choice:hover {
  background: var(--s-surface);
}
.s-subjects__choice[data-state="checked"] {
  background: var(--s-selected);
  box-shadow: inset 0 0 0 1px var(--s-divider);
  color: var(--s-deep);
  font-weight: 620;
}
.s-home-hero__field {
  border-block: 1px solid var(--s-line);
  background-color: var(--s-surface);
  padding-block: var(--s-5);
}
.s-sample-map {
  position: relative;
  height: clamp(20rem, 48cqi, 23rem);
}
.s-sample-map > svg {
  position: absolute;
  width: 100%;
  height: 100%;
}
.s-sample-map .s-part {
  --pad: var(--s-3);
  position: absolute;
  left: calc(var(--x)*100%);
  top: calc(var(--y)*100%);
  width: calc(var(--w)*100%);
  height: calc(var(--h)*100%);
  padding: var(--pad);
  --s-compact-topic-text: var(--s-text-lg);
}
.s-sample-map .s-part.is-selected:focus-visible {
  padding: calc(var(--pad) - 1px);
}
.s-sample-level {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--s-3);
  padding: var(--s-4) var(--s-6);
  min-height: var(--s-24);
}
.s-sample-level strong {
  display: block;
  font-size: var(--s-read-size);
  font-weight: 555;
  margin-top: var(--s-1);
  letter-spacing: -0.02em;
}
.s-sample-level strong::first-letter {
  text-transform: uppercase;
}
.s-sample-level ol {
  display: flex;
  position: relative;
  align-items: center;
  gap: var(--s-3);
}
.s-sample-level ol::before {
  content: "";
  position: absolute;
  inset-inline: var(--s-3);
  height: 1px;
  background: var(--s-line);
}
.s-sample-level li {
  position: relative;
  display: grid;
  place-items: center;
  min-width: 2.75rem;
  height: 2.75rem;
  border-radius: 50%;
  background: var(--s-raised);
}
.s-sample-level [aria-current] {
  background: var(--s-selected);
  box-shadow: 0 0 0 2px var(--s-selected);
}
@container preview (max-width:44rem) {
  .s-subjects {
    padding: var(--s-3);
  }
  .s-subjects__choice {
    font-size: var(--s-text-xs);
    padding-inline: var(--s-2);
  }
  .s-sample-map .s-part {
    --pad: var(--s-2);
    --s-compact-topic-text: var(--s-text-md);
  }
  .s-sample-map :deep(.s-part__state) {
    font-size: 0;
  }
  .s-sample-level ol {
    gap: var(--s-1);
  }
  .s-sample-level {
    padding-inline: var(--s-4);
  }
}
@container preview (max-width:36rem) {
  .s-subjects {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    padding: var(--s-2);
  }
  .s-subjects__choice {
    padding: 0;
    gap: var(--s-1);
  }
  .s-home-hero__field {
    padding-block: var(--s-3);
  }
  /* Transpose the shared board geometry while keeping the Topic labels upright. */
  .s-sample-map {
    --height: 20rem;
    height: var(--height);
  }
  .s-sample-map > svg {
    width: var(--height);
    height: 100cqi;
    max-width: none;
    transform-origin: 0 0;
    transform: matrix(0, 1, 1, 0, 0, 0);
  }
  .s-sample-map .s-part {
    left: calc(var(--y)*100% - 3%);
    top: calc(var(--x)*100%);
    width: calc(var(--h)*100% + 6%);
    height: calc(var(--w)*100%);
    text-align: center;
    --pad: var(--s-1);
    gap: var(--s-1);
    border-radius: var(--s-radius-sm);
    --s-compact-topic-text: var(--s-text-sm);
  }
  .s-sample-map .s-part:is(:first-of-type, :last-of-type) {
    left: 24%;
    width: 52%;
  }
  .s-sample-map :deep(.s-part__head) {
    gap: var(--s-1);
  }
  .s-sample-map .s-part:is(:first-of-type, :last-of-type) :deep(.s-part__state) {
    font-size: var(--s-text-xs);
  }
  .s-sample-level {
    flex-direction: column;
    text-align: center;
    padding: var(--s-4) var(--s-2);
  }
}
@container preview (max-width:20rem) {
  .s-sample-map .s-part:not(:first-of-type, :last-of-type) :deep(.s-part__tag) {
    display: none;
  }
  .s-sample-map .s-part {
    --s-compact-topic-text: var(--s-text-xs);
  }
  .s-sample-map .s-part:is(:first-of-type, :last-of-type) {
    left: 20%;
    width: 60%;
  }
  .s-subjects__choice .s-icon {
    display: none;
  }
}
@container s-main (max-width:66rem) {
  .s-home-hero__inner {
    grid-template-columns: minmax(0, 1fr);
    max-width: 49rem;
    padding-block: var(--s-12);
    gap: var(--s-10);
  }
  .s-home-hero__copy {
    justify-items: center;
    text-align: center;
    gap: var(--s-6);
  }
  .s-home-hero__copy .s-display {
    font-size: var(--s-text-5xl);
  }
  .s-home-hero__copy .s-read {
    max-width: 34rem;
  }
}
@container s-main (max-width:48rem) {
  .s-home-hero__inner {
    padding-top: var(--s-10);
    gap: var(--s-8);
  }
  .s-home-hero__copy {
    justify-items: start;
    text-align: left;
    gap: var(--s-5);
  }
  .s-home-hero__copy .s-display {
    font-size: clamp(2.15rem, 11.5cqi, 3.5rem);
  }
  .s-home-hero__copy .s-read {
    font-size: 1rem;
  }
}
</style>
