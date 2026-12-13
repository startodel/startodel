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
          <svg
            v-if="sample.id === 'photo'"
            viewBox="0 0 200 94"
            aria-hidden="true"
            fill="none"
            stroke="currentColor"
          >
            <path
              d="M4 85H192M31 89H110M12 41H42M30 31H50M22 51H49M5 53H16"
              stroke="var(--s-divider)"
            />
            <g transform="translate(103 47)">
              <circle r="35" stroke-width="4" />
              <circle r="31" />
              <g v-if="i === 0" stroke-width="4" opacity=".42">
                <circle
                  v-for="r in [8, 13, 18, 23, 28]"
                  :key="r"
                  :r="r"
                  stroke-dasharray="31 4 25 9"
                  style="filter: blur(1.2px)"
                />
              </g>
              <path
                v-for="n in 12"
                v-else
                :key="n"
                :transform="`rotate(${n * 15})`"
                d="M0 -31V31"
                stroke-width=".8"
              />
              <path d="M0 0L18 -43" stroke-width="5" stroke="var(--s-surface)" />
              <path d="M0 0L18 -43" stroke-width="2.5" stroke-linecap="round" />
              <circle r="5" stroke-width="2" fill="var(--s-raised)" />
              <circle r="1.5" stroke="none" fill="var(--s-copper)" />
            </g>
          </svg>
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
