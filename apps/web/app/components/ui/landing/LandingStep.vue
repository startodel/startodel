<script setup lang="ts">
defineProps<{ id: string; index: number; kicker: string; title: string; lead: string }>();
</script>
<template>
  <UiChapter
    class="s-home-step"
    ground="surface"
    :id="id"
    :index="index"
    :kicker="kicker"
    :title="title"
    :lead="lead"
  >
    <div class="s-home-step__example"><slot /></div>
  </UiChapter>
</template>
<style scoped>
.s-chapter.s-home-step {
  border: 0;
  scroll-margin-top: var(--s-20);
  padding-inline: var(--s-page-gutter);
}
.s-home-step :deep(.s-chapter__inner) {
  position: relative;
  max-width: 70rem;
  --pad: clamp(var(--s-10), 5cqi, 4.5rem);
  padding: var(--pad) 0;
  gap: var(--s-6);
}
.s-home-step + .s-home-step :deep(.s-chapter__inner) {
  border-top: 1px solid var(--s-line);
}
.s-home-step :deep(.s-chapter__head) {
  align-self: start;
  gap: var(--s-4);
}
.s-home-step :deep(.s-chapter__index) {
  display: grid;
  place-items: center;
  height: var(--s-control-sm);
  aspect-ratio: 1;
  background: var(--s-surface);
  border: 1px solid var(--s-divider);
  border-radius: 50%;
}
.s-home-step :deep(.s-chapter__trace) {
  display: none;
}
.s-home-step :deep(.s-chapter__title) {
  font-size: clamp(2rem, 4cqi, 3rem);
  line-height: 1.13;
  letter-spacing: -0.04em;
  font-weight: 550;
}
.s-home-step :deep(.s-chapter__lead) {
  font-size: clamp(1rem, 1.35cqi, var(--s-read-size));
  line-height: 1.65;
}
.s-home-step__example {
  container: s-main / inline-size;
  min-width: 0;
}
@container s-main (min-width:50rem) {
  .s-home-step#lesson {
    padding-top: var(--s-6);
  }
  .s-home-step#reviews {
    padding-bottom: var(--s-6);
  }
  .s-home-step :deep(.s-chapter__inner) {
    padding-left: var(--s-16);
    grid-template-columns: minmax(0, 40fr) minmax(0, 57fr);
    gap: clamp(var(--s-10), 7cqi, 6.25rem);
  }
  .s-home-step :deep(.s-chapter__inner)::before {
    content: "";
    position: absolute;
    inset: 0 auto 0 var(--s-5);
    border-left: 1px solid var(--s-divider);
  }
  .s-home-step#lesson :deep(.s-chapter__inner)::before {
    top: var(--pad);
  }
  .s-home-step#reviews :deep(.s-chapter__inner)::before {
    bottom: auto;
    height: var(--pad);
  }
  .s-home-step :deep(.s-chapter__kicker) {
    min-height: var(--s-10);
  }
  .s-home-step :deep(.s-chapter__index) {
    position: absolute;
    left: 0;
    height: var(--s-10);
  }
}
</style>
