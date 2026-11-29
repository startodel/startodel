<script setup lang="ts">
import { LEGAL_TERMS_VERSION, type TrackLanguage } from "@startodel/core";
const indexTag = useIndexTag();

definePageMeta({ layout: "app" });
const { t } = useI18n();
const route = useRoute();
const url = `/api/tracks/${encodeURIComponent(String(route.params.slug))}` as const;
const { data, error, refresh } = await useFetch(`${url}/graph`);
if (error.value?.statusCode === 404)
  throw createError({ statusCode: 404, message: t("common.error") });
useHead({ title: () => data.value?.track.title });
const track = computed(() => {
  const track = data.value?.track;
  if (!track) return;
  const source = track.forkedFrom?.source;
  return {
    ...track,
    forkedFrom: track.forkedFrom && {
      login: track.forkedFrom.login,
      slug: track.forkedFrom.slug,
      to: source ? "/u/" + encodeURIComponent(source.login) + "/" + source.slug : undefined,
    },
  };
});
const topics = computed(
  () =>
    data.value?.topics.map(({ id, title, level, readCount, lessonCount }, i) => ({
      id,
      title,
      level,
      hasUnreadLessons: readCount < lessonCount,
      tag: indexTag("topic", i + 1),
    })) ?? [],
);
const edges = computed(
  () => data.value?.edges.map((e) => ({ from: e.fromTopicId, to: e.toTopicId })) ?? [],
);
const next = computed(() => {
  const lesson = data.value?.nextLesson;
  if (!lesson) return;
  return {
    to: { path: "/lessons/" + lesson.id, query: { track: data.value!.track.slug } },
    started: lesson.started,
  };
});
const selected = ref<string>();
watch(
  () => topics.value.find((row) => row.id === route.query.topic)?.id ?? topics.value[0]?.id,
  (id) => {
    selected.value = id;
  },
  { immediate: true },
);
const { data: details, error: topicError, refresh: retryTopic } = await useTopicDetails(selected);
const me = useMe();
const origin = usePublicOrigin();
const localePath = useLocalePath();
const publicPath = computed(
  () => "/u/" + encodeURIComponent(me.value?.handle ?? "") + "/" + data.value?.track.slug,
);
const publicUrl = computed(() => origin.value + localePath(publicPath.value));
const open = ref(route.query.visibility === "edit");
const agree = ref(false);
const saving = ref(false);
const saveError = ref(false);
const accepted = computed(
  () =>
    data.value?.termsAcceptance?.version === LEGAL_TERMS_VERSION && data.value.termsAcceptance.at,
);
const canSave = computed(() => !!(data.value?.track.public || accepted.value || agree.value));
function editVisibility() {
  agree.value = false;
  saveError.value = false;
  open.value = true;
}
async function saveLanguage(language: TrackLanguage) {
  await $fetch(`/api/tracks/${data.value!.track.id}`, { method: "PATCH", body: { language } });
  await Promise.all([refresh(), refreshDashboard()]);
}
async function save() {
  if (!data.value || !canSave.value || saving.value) return;
  saving.value = true;
  saveError.value = false;
  try {
    await $fetch(`/api/tracks/${data.value.track.id}/visibility`, {
      method: "PATCH",
      body: {
        public: !data.value.track.public,
        ...(agree.value ? { acceptTerms: true } : {}),
      },
    });
    await Promise.all([refresh(), refreshDashboard()]);
    open.value = false;
  } catch {
    saveError.value = true;
  } finally {
    saving.value = false;
  }
}
</script>
<template>
  <UiTrackOverview
    v-model:selected="selected"
    :track="track"
    :load-failed="!!error"
    :topics="topics"
    :edges="edges"
    :details="details"
    :topic-failed="!!topicError"
    :next="next"
    :public-link="{ to: publicPath, url: publicUrl }"
    :save-language="saveLanguage"
    @retry="refresh()"
    @retry-topic="retryTopic()"
    @visibility="editVisibility"
  >
    <UiTrackVisibility
      v-if="data"
      v-model:open="open"
      v-model:agree="agree"
      :published="data.track.public"
      :accepted="accepted"
      :saving="saving"
      :failed="saveError"
      @save="save"
    />
  </UiTrackOverview>
</template>
