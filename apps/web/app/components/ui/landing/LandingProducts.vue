<script setup lang="ts">
import { RadioGroupItem, RadioGroupRoot } from "reka-ui";
import type { LandingSample } from "../../../composables/useLandingSample";

defineProps<{ error?: boolean; sample: LandingSample }>();
const exposure = ref<"slow" | "fast">("fast");
const { t } = useI18n();
const steps = computed(() => [
  { to: "#lesson", label: t("home.lesson.kicker") },
  { to: "#practice", label: t("home.practice.kicker") },
  { to: "#reviews", label: t("home.reviews.kicker") },
]);
const exposures = computed(() => [
  { id: "slow" as const, name: t("home.products.slow"), speed: t("home.photo.left") },
  { id: "fast" as const, name: t("home.products.fast"), speed: t("home.photo.right") },
]);
</script>

<template>
  <UiChapter id="home" :index="0" ground="bg" continuation class="s-products">
    <header class="s-products__intro">
      <UiNotice v-if="error" tone="danger" :title="$t('login.error')" />
      <h1 class="s-display">{{ $t("home.title") }}</h1>
      <p class="s-read">{{ $t("home.products.lead") }}</p>
    </header>

    <div class="s-products__pair">
      <article id="learn" class="s-product" aria-labelledby="product-learning">
        <h2 id="product-learning" class="s-product__title">
          <NuxtLinkLocale to="/dashboard" :aria-label="$t('home.products.learnLink')">
            {{ $t("home.products.learning") }}<UiIcon name="arrow-right" :size="21" />
          </NuxtLinkLocale>
        </h2>
        <p class="s-product__copy">{{ $t("home.products.learnCopy") }}</p>
        <div
          class="s-product__scene s-product__lesson"
          role="group"
          :aria-label="$t('home.products.sampleLesson')"
        >
          <p class="s-eyebrow"><UiIcon :name="sample.icon" />{{ sample.label }}</p>
          <div class="s-product__exercise">
            <p class="s-product__question">{{ sample.lesson }}</p>
            <UiLandingWheel v-if="sample.id === 'photo'" />
          </div>
          <ol class="s-product__steps">
            <li v-for="(step, index) in steps" :key="step.to">
              <a :href="step.to"
                ><span aria-hidden="true">0{{ index + 1 }}</span>{{ step.label }}</a
              >
            </li>
          </ol>
        </div>
      </article>
      <article id="boards" class="s-product" aria-labelledby="product-boards">
        <h2 id="product-boards" class="s-product__title">
          <NuxtLinkLocale to="/boards" :aria-label="$t('home.products.boardLink')">
            {{ $t("home.products.boards") }}<UiIcon name="arrow-right" :size="21" />
          </NuxtLinkLocale>
        </h2>
        <p class="s-product__copy">{{ $t("home.products.boardCopy") }}</p>
        <figure
          class="s-product__scene s-product__board s-grid"
          :aria-label="$t('home.products.sampleBoard')"
        >
          <div class="s-product__map">
            <span class="s-product__source">{{ $t("home.photo.topic") }}</span>
            <span class="s-product__traces" aria-hidden="true"
              ><svg viewBox="0 0 70 100" preserveAspectRatio="none" fill="none" aria-hidden="true">
                <path
                  d="M0 50H17C36 50 32 25 52 25H70"
                  :class="{ 'is-current': exposure === 'slow' }"
                />
                <path
                  d="M0 50H17C36 50 32 75 52 75H70"
                  :class="{ 'is-current': exposure === 'fast' }"
                /></svg
            ></span>
            <RadioGroupRoot
              v-model="exposure"
              orientation="vertical"
              class="s-product__branches"
              :aria-label="$t('home.products.branchLabel')"
            >
              <RadioGroupItem
                v-for="option in exposures"
                :key="option.id"
                :value="option.id"
                @focus="exposure = option.id"
                class="s-product__branch"
              >
                <UiIcon name="check" :size="14" />{{ option.name }}
                <span>{{ option.speed }}</span>
              </RadioGroupItem>
            </RadioGroupRoot>
          </div>
          <figcaption class="s-product__detail" aria-live="polite">
            {{
              exposure === "slow" ? $t("home.products.slowDetail") : $t("home.products.fastDetail")
            }}
          </figcaption>
        </figure>
      </article>
    </div>
  </UiChapter>
</template>

<style scoped>
.s-chapter.s-products {
  border-top: 0;
}
.s-products :deep(.s-chapter__inner) {
  max-width: 81.5rem;
  gap: clamp(var(--s-6), 3.2cqi, var(--s-12));
  padding-block: clamp(var(--s-8), 4.5cqi, var(--s-20)) var(--s-10);
}
.s-products__intro {
  display: grid;
  gap: var(--s-4);
}
.s-products__intro h1 {
  font-size: clamp(2.4rem, 5.9cqi, 5.25rem);
  letter-spacing: -0.055em;
  font-weight: 525;
  line-height: 1.07;
}
.s-products__intro .s-read {
  max-width: 63ch;
  color: var(--s-muted);
  font-size: clamp(1rem, 1.45cqi, 1.22rem);
}
.s-products__pair {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  border-block: 1px solid var(--s-divider);
}
.s-product {
  display: grid;
  grid-template-rows: auto auto 1fr;
  min-width: 0;
  padding-block: var(--s-6);
  scroll-margin-top: var(--s-24);
}
.s-product:first-child {
  padding-inline-end: clamp(var(--s-6), 3.2cqi, var(--s-12));
}
.s-product + .s-product {
  padding-inline-start: clamp(var(--s-6), 3.2cqi, var(--s-12));
  border-inline-start: 1px solid var(--s-divider);
}
.s-product__title {
  font-size: clamp(1.7rem, 3cqi, 2.55rem);
  font-weight: 520;
  letter-spacing: -0.04em;
  line-height: 1.2;
}
.s-product__title a {
  display: flex;
  min-height: 2.75rem;
  align-items: center;
  justify-content: space-between;
  gap: var(--s-2);
}
.s-product__title .s-icon {
  flex: none;
  box-sizing: content-box;
  padding: var(--s-2);
  border: 1px solid var(--s-divider);
  border-radius: 50%;
  color: var(--s-stone);
}
.s-product__title a:hover {
  color: var(--s-copper);
}
.s-product__title a:hover .s-icon {
  background: var(--s-selected);
  color: var(--s-copper);
  border-color: currentColor;
}
.s-product__copy {
  min-height: 3.1em;
  margin-block: var(--s-2) var(--s-5);
  color: var(--s-muted);
  max-width: 55ch;
  line-height: 1.52;
}
.s-product__scene {
  min-width: 0;
  border: 1px solid var(--s-line);
  border-radius: var(--s-radius-md);
}
.s-product__lesson {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: var(--s-3);
  padding: var(--s-5) var(--s-6);
  background: var(--s-raised);
}
.s-product__lesson .s-eyebrow {
  display: flex;
  align-items: center;
  gap: var(--s-2);
  color: var(--s-stone);
}
.s-product__exercise {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--s-2);
}
.s-product__exercise > svg {
  width: clamp(4.5rem, 11cqi, 9.5rem);
  flex: none;
  color: var(--s-stone);
}
.s-product__question {
  max-width: 26ch;
  font: 520 clamp(1.2rem, 2.1cqi, 1.7rem)/1.25 var(--s-font-read);
  letter-spacing: -0.025em;
}
.s-product__steps {
  display: flex;
  flex-wrap: wrap;
  column-gap: var(--s-4);
  border-top: 1px solid var(--s-line);
}
.s-product__steps a {
  display: inline-flex;
  gap: var(--s-2);
  align-items: center;
  min-height: 2.75rem;
  color: var(--s-stone);
  font: 500 var(--s-text-xs)/1.5 var(--s-font-mono);
}
.s-product__steps a:hover {
  text-decoration: underline;
}
.s-product__steps span {
  color: var(--s-copper);
}
.s-product__board {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  background-color: var(--s-surface);
  overflow: hidden;
}
.s-product__map {
  display: grid;
  grid-template-columns: auto minmax(1.5rem, 1fr) minmax(max-content, 1.5fr);
  align-items: center;
  flex: 1;
  padding: var(--s-3) var(--s-5);
}
.s-product__source,
.s-product__branch {
  background: var(--s-raised);
  border: 1px solid var(--s-line-strong);
}
.s-product__source {
  z-index: 1;
  border-radius: var(--s-radius-pill);
  padding: var(--s-2) var(--s-4);
  text-align: center;
  font-weight: 550;
}
.s-product__traces {
  align-self: stretch;
  position: relative;
}
.s-product__traces > svg {
  position: absolute;
  inset: 0;
  display: block;
  width: 100%;
  height: 100%;
  overflow: visible;
}
.s-product__traces path {
  vector-effect: non-scaling-stroke;
  stroke-width: 1.5;
  stroke: var(--s-line-strong);
}
.s-product__traces path.is-current {
  stroke: var(--s-copper);
  stroke-width: 2;
}
.s-product__branches {
  display: grid;
  grid-template-rows: 1fr 1fr;
  align-self: stretch;
  min-width: 0;
}
.s-product__branch {
  display: flex;
  align-items: center;
  align-self: center;
  justify-content: flex-start;
  gap: var(--s-2);
  min-height: 2.75rem;
  margin-block: var(--s-1);
  padding-inline: var(--s-3);
  border-radius: var(--s-radius-sm);
}
.s-product__branch[data-state="unchecked"] .s-icon {
  visibility: hidden;
}
.s-product__branch span {
  margin-inline-start: auto;
  font: 500 var(--s-text-xs)/1.5 var(--s-font-mono);
  white-space: nowrap;
}
.s-product__branch[data-state="checked"] {
  border-color: var(--s-copper);
  background: var(--s-selected);
  color: var(--s-deep);
}
.s-product__detail {
  padding: var(--s-3) var(--s-5);
  background: var(--s-raised);
  border-top: 1px solid var(--s-line);
  font-size: var(--s-text-sm);
  line-height: 1.5;
  min-height: calc(3em + 2 * var(--s-3));
}
@container s-main (max-width: 60rem) {
  .s-product__map {
    padding-inline: var(--s-3);
    grid-template-columns: auto minmax(0.75rem, 1fr) minmax(max-content, 1.85fr);
  }
  .s-product__source {
    padding-inline: var(--s-2);
  }
  .s-product__branch {
    gap: var(--s-1);
    padding-inline: var(--s-2);
  }
}
@container s-main (max-width: 46rem) {
  .s-products__pair {
    grid-template-columns: minmax(0, 1fr);
  }
  .s-product:first-child,
  .s-product + .s-product {
    padding-inline: 0;
  }
  .s-product + .s-product {
    border-inline: 0;
    border-top: 1px solid var(--s-line);
  }
  .s-product__copy {
    min-height: auto;
    margin-block: var(--s-1) var(--s-3);
  }
  .s-product__lesson {
    padding: var(--s-4) var(--s-4) 0;
    gap: var(--s-2);
  }
  .s-product__detail {
    min-height: calc(3em + 2 * var(--s-3));
  }
}
</style>
