<script setup lang="ts">
import type { PublicBlock } from "@startodel/core";
defineProps<{ applied: boolean }>();
const emit = defineEmits<{ apply: [] }>();
const { t } = useI18n();
const indexTag = useIndexTag();
const answers = ref<(number | undefined)[]>([]);
const submitted = ref(false);
const blocks = computed<PublicBlock[]>(() => [
  {
    type: "code",
    id: "stream-write",
    title: t("home.lesson.code"),
    language: "javascript",
    code: 'if (!stream.write(chunk)) {\n  await once(stream, "drain");\n}',
  },
  {
    type: "diagram",
    id: "stream-drain",
    title: t("home.lesson.diagram"),
    caption: t("home.lesson.caption"),
    source: 'flowchart LR\n  write["write(chunk)"] --> pause["false"] --> drain["drain"]',
  },
  {
    type: "quiz",
    id: "stream-quiz",
    questions: [
      {
        prompt: t("home.lesson.prompt"),
        options: [t("home.lesson.again"), t("home.lesson.wait"), t("home.lesson.close")],
      },
    ],
  },
]);
const result = computed(() =>
  submitted.value
    ? {
        perQuestion: [answers.value[0] === 1],
        feedback: [{ correctIndex: 1, explanation: t("home.lesson.feedback") }],
      }
    : undefined,
);
function submit() {
  submitted.value = true;
  if (answers.value[0] === 1) emit("apply");
}
function retry() {
  answers.value = [];
  submitted.value = false;
}
</script>
<template>
  <section id="lesson" class="s-home-lesson">
    <div class="s-page s-home-lesson__inner">
      <UiLessonReader
        lesson-id="home-streams"
        diagram-stage-height="7rem"
        :title="$t('home.lesson.title')"
        :tag="indexTag('lesson', 1)"
        :topic-title="$t('home.board.pressure')"
        :blocks="blocks"
      >
        <template #header>
          <header class="s-home-lesson__head">
            <p class="s-label">{{ $t("home.lesson.label") }}</p>
            <h2 class="s-heading">{{ $t("home.lesson.title") }}</h2>
          </header>
        </template>
        <template #quiz="{ block }">
          <UiQuiz
            v-model="answers"
            :name="block.id"
            :questions="block.questions"
            :result="result"
            @submit="submit"
            @retry="retry"
          >
            <template v-if="result?.perQuestion[0]" #result>
              <a class="s-link" href="#reviews">{{ $t("home.lesson.nextReview") }}</a>
            </template>
          </UiQuiz>
          <div class="s-home-lesson__trace" :class="{ 'is-live': applied }" role="status">
            <div>
              <strong>{{ $t("home.board.pressure") }}</strong>
              <UiMastery :level="applied ? 2 : 1" show="full" />
            </div>
            <i aria-hidden="true" />
            <div>
              <strong>{{ $t("home.board.pipeline") }}</strong>
              <span
                ><UiIcon :name="applied ? 'ready' : 'lock'" :size="14" />
                {{ applied ? $t("topicState.ready") : $t("topicState.blocked") }}
              </span>
            </div>
          </div>
        </template>
      </UiLessonReader>
    </div>
  </section>
</template>
<style scoped>
.s-home-lesson {
  scroll-margin-top: 3.5rem;
  background: var(--s-surface);
  border-block: 1px solid var(--s-line);
}
.s-home-lesson__inner {
  padding-block: clamp(var(--s-10), 5cqi, var(--s-16));
}
.s-home-lesson__head {
  display: grid;
  gap: var(--s-2);
  padding-bottom: var(--s-5);
  border-bottom: 1px solid var(--s-line-strong);
}
.s-home-lesson__trace {
  margin-top: var(--s-3);
  display: grid;
  grid-template-columns: auto minmax(var(--s-3), 1fr) auto;
  align-items: center;
  gap: var(--s-3);
  padding: var(--s-3) var(--s-4);
  border: 1px solid var(--s-line);
  border-radius: var(--s-radius-md);
  background: var(--s-bg);
}
.s-home-lesson__trace > div {
  display: grid;
  gap: var(--s-1);
}
.s-home-lesson__trace strong {
  font-size: var(--s-text-sm);
}
.s-home-lesson__trace > div > span {
  display: inline-flex;
  align-items: baseline;
  gap: var(--s-1);
  font-size: var(--s-text-xs);
}
.s-home-lesson__trace i {
  border-bottom: 2px dashed var(--s-line-strong);
}
.s-home-lesson__trace.is-live i {
  border-bottom: 2px solid var(--s-copper-fill);
}
</style>
