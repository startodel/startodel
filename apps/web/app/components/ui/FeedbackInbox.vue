<script setup lang="ts">
import type { FlagStatus } from "@startodel/core";
import { formatLocalTimestamp } from "../../../shared/local-time";
import { flagKindIcon, useFlagKinds, type InboxFlag } from "../../ui-types/comments";

const props = defineProps<{ flags: InboxFlag[]; busy?: string; lessonPath?: string }>();
defineEmits<{ change: [id: string, status: FlagStatus] }>();
const filter = defineModel<FlagStatus | "all">("filter", { default: "open" });
const { t, locale } = useI18n();
const { labels } = useFlagKinds();
const options = computed(() => [
  { id: "open" as const, label: t("comments.filterOpen") },
  { id: "resolved" as const, label: t("comments.filterResolved") },
  { id: "all" as const, label: t("comments.filterAll") },
]);
const resolved = computed(() => props.flags.filter((f) => f.status === "resolved").length);
const countArgs = useCountArgs();
const panel = ref<string>();
const timeZone = ref("UTC");
onMounted(() => {
  timeZone.value = Intl.DateTimeFormat().resolvedOptions().timeZone;
});
function grouped(flags: InboxFlag[], key: "trackId" | "topicId" | "lessonId" | "blockId") {
  const groups = new Map<string | null, InboxFlag[]>();
  for (const flag of flags) {
    const group = groups.get(flag[key]);
    if (group) group.push(flag);
    else groups.set(flag[key], [flag]);
  }
  return Array.from(groups.values(), (rows) => ({ first: rows[0]!, rows }));
}
const tracks = computed(() =>
  grouped(
    props.flags.filter((f) => filter.value === "all" || f.status === filter.value),
    "trackId",
  ),
);
const destination = (f: InboxFlag, blockId: string | null = null) => ({
  path: props.lessonPath ?? "/lessons/" + f.lessonId,
  query: { track: f.trackSlug },
  hash: blockId ? "#lesson-block-" + blockId : undefined,
});
</script>
<template>
  <div class="s-inbox">
    <UiPageHeader :title="t('comments.inbox')" />
    <div v-if="flags.length" class="s-inbox__bar">
      <p class="s-inbox__counts">
        {{ t("comments.openCount", countArgs(flags.length - resolved)) }} ·
        {{ t("comments.resolvedCount", countArgs(resolved)) }}
      </p>
      <UiSegmented v-model="filter" :options="options" :label="t('comments.filter')" size="sm" />
    </div>
    <UiEmptyState
      v-if="!tracks.length"
      icon="comment"
      :title="
        !flags.length
          ? t('comments.none')
          : filter === 'resolved'
            ? t('comments.noResolved')
            : t('comments.noOpen')
      "
    />
    <section v-for="track in tracks" :key="track.first.trackId" class="s-inbox__track">
      <UiSectionHeading :title="track.first.trackTitle" />
      <section
        v-for="topic in grouped(track.rows, 'topicId')"
        :key="topic.first.topicId"
        class="s-inbox__group"
      >
        <h3 class="s-inbox__path">{{ topic.first.topicTitle }}</h3>
        <section
          v-for="lesson in grouped(topic.rows, 'lessonId')"
          :key="lesson.first.lessonId"
          class="s-inbox__group"
        >
          <header class="s-inbox__lesson">
            <h4 class="s-inbox__title">
              <NuxtLinkLocale class="s-inbox__link" :to="destination(lesson.first)">{{
                lesson.first.lessonTitle
              }}</NuxtLinkLocale>
            </h4>
          </header>
          <section
            v-for="block in grouped(lesson.rows, 'blockId')"
            :key="block.first.blockId ?? ''"
            class="s-inbox__target"
          >
            <h5 class="s-inbox__block">
              <NuxtLinkLocale class="s-link" :to="destination(block.first, block.first.blockId)">{{
                block.first.blockId
                  ? t("comments.block", { id: block.first.blockId })
                  : t("comments.wholeLesson")
              }}</NuxtLinkLocale>
            </h5>
            <p v-if="block.first.excerpt" class="s-inbox__excerpt">
              {{ block.first.excerpt }}
            </p>
            <ul class="s-inbox__rows">
              <li v-for="flag in block.rows" :key="flag.id" class="s-inbox__row">
                <div class="s-inbox__main">
                  <p class="s-inbox__marks">
                    <UiBadge :icon="flagKindIcon[flag.kind]" variant="outline">{{
                      labels[flag.kind]
                    }}</UiBadge>
                    <UiBadge :icon="flag.status === 'resolved' ? 'check' : 'comment'">{{
                      flag.status === "resolved" ? t("comments.resolved") : t("comments.open")
                    }}</UiBadge>
                  </p>
                  <p v-if="flag.comment" class="s-inbox__text">{{ flag.comment }}</p>
                  <p class="s-inbox__meta">
                    <bdi class="s-inbox__handle">@{{ flag.login }}</bdi
                    ><time :datetime="flag.createdAt">{{
                      formatLocalTimestamp(locale, flag.createdAt, timeZone)
                    }}</time>
                  </p>
                </div>
                <div class="s-inbox__actions">
                  <UiButton
                    v-if="flag.status === 'open'"
                    size="sm"
                    variant="ghost"
                    icon="terminal"
                    :aria-expanded="panel === flag.id"
                    @click="panel = panel === flag.id ? undefined : flag.id"
                    >{{ t("comments.toAgent") }}</UiButton
                  >
                  <UiButton
                    size="sm"
                    :loading="busy === flag.id"
                    :disabled="!!busy"
                    @click="$emit('change', flag.id, flag.status === 'open' ? 'resolved' : 'open')"
                    >{{
                      flag.status === "open" ? t("comments.resolve") : t("comments.reopen")
                    }}</UiButton
                  >
                </div>
                <div v-if="panel === flag.id && flag.status === 'open'" class="s-inbox__panel">
                  <UiAgentPrompt
                    :text="t('comments.prompt', { id: flag.id, track: flag.trackSlug })"
                    compact
                  />
                </div>
              </li>
            </ul>
          </section>
        </section>
      </section>
    </section>
  </div>
</template>
<style scoped>
.s-inbox {
  container: s-inbox / inline-size;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--s-6);
  min-width: 0;
}
.s-inbox__bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--s-2) var(--s-4);
}
.s-inbox__counts,
.s-inbox__path {
  font: 500 var(--s-text-2xs) / 1.5 var(--s-font-mono);
  font-stretch: 75%;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--s-ink-3);
}
.s-inbox__track,
.s-inbox__group,
.s-inbox__target {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--s-1);
}
.s-inbox__track {
  gap: var(--s-3);
}
.s-inbox__lesson {
  display: grid;
  gap: var(--s-1);
}
.s-inbox__path {
  display: flex;
  flex-wrap: wrap;
  gap: 0 var(--s-3);
}
.s-inbox__title {
  font-size: var(--s-text-md);
  font-weight: 600;
  line-height: 1.3;
  color: var(--s-ink);
  overflow-wrap: anywhere;
}
.s-inbox__excerpt {
  color: var(--s-ink-2);
  overflow-wrap: anywhere;
}
.s-inbox__block {
  overflow-wrap: anywhere;
}
.s-inbox__link,
.s-inbox__block a {
  display: inline-flex;
  align-items: center;
  min-block-size: var(--s-control-lg);
}
.s-inbox__link:hover {
  text-decoration: underline;
  text-decoration-color: var(--s-copper-fill);
  text-decoration-thickness: 1px;
  text-underline-offset: 0.2em;
}
.s-inbox__rows {
  list-style: none;
  border: 1px solid var(--s-line);
  border-radius: var(--s-radius-md);
  background: var(--s-surface);
}
.s-inbox__row {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--s-3);
  padding: var(--s-4);
}
.s-inbox__row + .s-inbox__row {
  border-top: 1px solid var(--s-line);
}
.s-inbox__main {
  display: grid;
  gap: var(--s-2);
  min-width: 0;
}
.s-inbox__marks {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--s-1) var(--s-3);
}
.s-inbox__block {
  font: 600 var(--s-text-xs) / 1 var(--s-font-mono);
  font-stretch: 75%;
  letter-spacing: 0.06em;
  color: var(--s-ink);
}
.s-inbox__text {
  max-width: var(--s-read-measure);
  overflow: hidden;
  font: 400 var(--s-text-md) / 1.55 var(--s-font-read);
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}
.s-inbox__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0 var(--s-2);
  font-size: var(--s-text-xs);
  color: var(--s-ink-3);
}
.s-inbox__handle {
  font: 600 var(--s-text-xs) / 1.5 var(--s-font-mono);
  font-stretch: 75%;
  color: var(--s-ink-2);
}
.s-inbox__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--s-2);
}
.s-inbox__panel {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--s-3);
}
@container s-inbox (min-width: 46rem) {
  .s-inbox__row {
    grid-template-columns: minmax(0, 1fr) auto;
    column-gap: var(--s-6);
  }
  .s-inbox__actions {
    align-self: start;
    justify-content: flex-end;
  }
  .s-inbox__panel {
    grid-column: 1 / -1;
  }
}
</style>
