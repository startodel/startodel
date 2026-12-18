<script setup lang="ts">
/**
 * The Next Step: the one thing to do now. It is the only live plate on a page. When the step
 * belongs to the agent, give the prompt and the card shows it ready to copy.
 */
defineProps<{
  title: string;
  kicker?: string;
  /** What kind of step it is, such as "Continue grill" or "Review". */
  kind?: string;
  /** Why this is the next step. */
  why?: string;
  /** A prompt for the learner's agent. */
  prompt?: string;
  /** Names the prompt when it is not the action to take now. */
  promptLabel?: string;
  /** Names the Tool the agent is expected to call. */
  tool?: string;
}>();
</script>
<template>
  <section class="s-next" :aria-label="$t('next.title')">
    <div class="s-next__main">
      <div class="s-stack" style="--s-gap: var(--s-2)">
        <p class="s-eyebrow s-next__kicker">
          <i aria-hidden="true" />{{ kicker ?? $t("next.title")
          }}<span v-if="kind"> · {{ kind }}</span>
        </p>
        <h2 class="s-next__title s-card-title s-clamp-2" :title="title">{{ title }}</h2>
        <p v-if="why" class="s-next__why">{{ why }}</p>
        <slot />
      </div>
      <div v-if="$slots.actions" class="s-next__actions"><slot name="actions" /></div>
    </div>
    <div v-if="prompt" class="s-next__prompt">
      <UiAgentPrompt :text="prompt" :label="promptLabel" :tool="tool" />
    </div>
  </section>
</template>
<style scoped>
.s-next {
  container: s-next / inline-size;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  grid-auto-columns: minmax(0, 24rem);
  border: 1px solid var(--s-line);
  box-shadow: var(--s-shadow-lift);
  border-radius: var(--s-radius-md);
  background: var(--s-raised);
  overflow: hidden;
}
.s-next__main {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-content: start;
  gap: var(--s-4);
  padding: var(--s-5);
}
.s-next__kicker {
  display: flex;
  align-items: center;
  gap: var(--s-2);
}
.s-next__kicker i {
  width: 0.5rem;
  height: 0.5rem;
  border-radius: 50%;
  background: var(--s-copper);
  animation: s-next-pulse 2.4s var(--s-ease) infinite;
}
@keyframes s-next-pulse {
  50% {
    opacity: 0.35;
  }
}
@media (prefers-reduced-motion: reduce) {
  .s-next__kicker i {
    animation: none;
  }
}
.s-next__title {
  font-size: clamp(1.375rem, 4.4cqi, var(--s-text-2xl));
}
.s-next__why {
  max-width: 36rem;
  color: var(--s-muted);
}
.s-next__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--s-3);
}
.s-next__prompt {
  padding: var(--s-4);
  border-top: 1px solid var(--s-line);
  background: var(--s-surface);
}
@container s-next (max-width: 30rem) {
  .s-next__actions {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--s-2);
  }
}
@container s-next (min-width: 50rem) {
  .s-next__main:only-child:has(.s-next__actions > :only-child) {
    grid-template-columns: minmax(0, 1fr) fit-content(40%);
    column-gap: var(--s-6);
  }
  .s-next__prompt {
    grid-column: 2;
    grid-row: 1;
    display: grid;
    align-content: center;
    border-top: 0;
    border-left: 1px solid var(--s-line);
  }
}
</style>
