<script setup lang="ts">
import type { LandingSample } from "../../../composables/useLandingSample";
defineProps<{ sample: LandingSample }>();
</script>
<template>
  <div class="s-home-lesson">
    <p class="s-label">
      <UiIcon :name="sample.icon" />{{ sample.label }}<UiIcon name="chevron-right" :size="12" />{{
        sample.topic
      }}
    </p>
    <h3 class="s-subtitle">{{ sample.lesson }}</h3>
    <UiLessonBlock :index="1" :block="{ type: 'theory' }">
      <p class="s-home-lesson__text">{{ sample.theory }}</p>
      <div class="s-home-lesson__examples">
        <figure v-for="(label, i) in sample.examples" :key="i">
          <UiLandingWheel v-if="sample.id === 'photo'" :blurred="i === 0" />
          <code v-else-if="sample.id === 'typescript'">{{ i ? "string" : "string | number" }}</code>
          <span v-else-if="sample.id === 'english'" lang="en">{{
            i ? $t("home.english.past") : $t("home.english.present")
          }}</span>
          <UiIcon v-else :name="i ? 'x' : 'check'" :size="24" />
          <figcaption class="s-label">{{ label }}</figcaption>
        </figure>
      </div>
    </UiLessonBlock>
  </div>
</template>
<style scoped>
.s-home-lesson {
  display: grid;
  gap: var(--s-4);
}
.s-home-lesson > .s-label {
  display: flex;
  align-items: center;
  gap: var(--s-2);
  min-height: var(--s-control-sm);
}
.s-home-lesson .s-subtitle {
  font-size: clamp(var(--s-text-xl), 5cqi, 1.6875rem);
  letter-spacing: -0.025em;
  font-weight: 560;
}
.s-home-lesson__text {
  font-size: clamp(1rem, 3.2cqi, var(--s-text-lg));
  line-height: 1.65;
}
.s-home-lesson__examples {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--s-2);
}
.s-home-lesson__examples figure {
  display: grid;
  place-items: center;
  gap: var(--s-2);
  padding: var(--s-3) var(--s-2);
  text-align: center;
  background: var(--s-surface);
  border-radius: var(--s-radius-sm);
  color: var(--s-stone);
}
.s-home-lesson__examples svg:not(.s-icon) {
  width: 100%;
}
.s-home-lesson__examples span {
  font-size: var(--s-text-lg);
  font-weight: 550;
}
</style>
