<script setup lang="ts">
import type { LandingSample } from "../../../composables/useLandingSample";
const props = defineProps<{ sample: LandingSample; answer?: number; level: number }>();
const emit = defineEmits<{ respond: [choice?: number] }>();
const prompt = useId();
const options = useTemplateRef("options");
const feedback = useTemplateRef("feedback");
async function choose(choice: number) {
  if (props.answer !== undefined) return;
  emit("respond", choice);
  await nextTick();
  feedback.value?.scrollIntoView({ block: "nearest" });
}
async function retry() {
  emit("respond");
  await nextTick();
  options.value?.querySelector("button")?.focus();
}
</script>
<template>
  <UiLessonBlock :index="2" :block="{ type: 'quiz' }">
    <h3 :id="prompt" class="s-check__question">{{ sample.prompt }}</h3>
    <div ref="options" class="s-check" role="group" :aria-labelledby="prompt">
      <UiButton
        v-for="(option, i) in sample.options"
        :key="i"
        block
        :aria-disabled="answer !== undefined || undefined"
        :class="{
          'is-right': answer === i && level === 2,
          'is-wrong': answer === i && level === 1,
        }"
        @click="choose(i)"
      >
        <span aria-hidden="true" class="s-check__marker">
          <UiIcon v-if="answer === i" :name="level === 2 ? 'check' : 'x'" />
          <template v-else>{{ $n(i + 1) }}</template>
        </span>
        <span :lang="sample.id === 'english' ? 'en' : undefined">{{ option }}</span>
      </UiButton>
    </div>
    <div ref="feedback" role="status" aria-atomic="true" class="s-check__status">
      <div v-if="answer !== undefined" class="s-check__result">
        <strong :class="level === 2 ? 'is-right' : 'is-wrong'">
          <UiIcon :name="level === 2 ? 'check' : 'x'" />
          {{ level === 2 ? $t("quiz.right") : $t("quiz.wrong") }}
        </strong>
        <p>{{ sample.explanation }}</p>
        <div v-if="level === 2" class="s-cluster s-check__gain">
          <UiMasteryRing :level="level" />
          <span>{{ $t("home.practice.raised") }}</span>
          <a href="#track" class="s-link">{{ $t("home.practice.map") }}</a>
        </div>
      </div>
    </div>
    <UiButton v-if="answer !== undefined" variant="ghost" size="lg" icon="review" @click="retry">{{
      $t("quiz.retry")
    }}</UiButton>
  </UiLessonBlock>
</template>
<style scoped>
.s-check__question {
  font-size: var(--s-text-lg);
  line-height: 1.5;
  font-weight: 600;
}
.s-check {
  display: grid;
  gap: var(--s-2);
}
.s-check .s-button {
  justify-content: start;
  text-align: left;
  min-height: var(--s-control-lg);
  padding: var(--s-2) var(--s-3);
  border-radius: var(--s-radius-sm);
  border-color: var(--s-line-strong);
  font: 450 1rem/1.5 var(--s-font-read);
}
.s-check :deep(.s-button__text) {
  display: flex;
  align-items: center;
  gap: var(--s-3);
}
.s-check__marker {
  display: grid;
  place-items: center;
  flex: none;
  width: var(--s-6);
  height: var(--s-6);
  border-radius: var(--s-radius-xs);
  border: 1px solid var(--s-divider);
  font: 520 var(--s-text-xs)/1 var(--s-font-mono);
}
.s-check .s-button[aria-disabled] {
  cursor: default;
}
.s-check .s-button.is-right {
  background: var(--s-success);
  border-color: var(--s-sage);
}
.s-check .s-button.is-wrong {
  background: var(--s-error);
  border-color: var(--s-oxide);
}
.is-right {
  color: var(--s-sage);
}
.is-wrong {
  color: var(--s-oxide);
}
.s-check__status {
  scroll-margin-block: var(--s-24) var(--s-4);
}
.s-check__status:empty {
  position: absolute;
}
.s-check__result {
  display: grid;
  gap: var(--s-2);
  font-size: 1rem;
  line-height: 1.6;
}
.s-check__result strong {
  display: flex;
  align-items: center;
  gap: var(--s-2);
}
.s-check__gain {
  border-top: 1px solid var(--s-line);
  padding-top: var(--s-3);
  gap: var(--s-2);
  font-size: var(--s-text-md);
}
.s-check__gain a {
  display: inline-flex;
  align-items: center;
  margin-left: auto;
  min-height: var(--s-control-lg);
}
</style>
