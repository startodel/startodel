<script setup lang="ts">
import { publicTrackPath } from "../../../shared/public-language";
import { PublishIssue } from "../../../shared/publish-issue";
import {
  LEGAL_TERMS_VERSION,
  type InviteCodeBatch,
  type TrackVisibility,
  type TrackLanguage,
} from "@startodel/core";
const indexTag = useIndexTag();

definePageMeta({ layout: "app" });
const { t, locale } = useI18n();
const route = useRoute();
await rememberReadingLanguageFromQuery(() => refresh());
const request = useRequestFetch();
const url = `/api/tracks/${encodeURIComponent(String(route.params.slug))}/graph` as const;
const { data, error, refresh } = await useFetch(url, {
  headers: readingHeaders(locale.value),
  key: "track-graph:" + String(route.params.slug) + ":" + locale.value,
});
if (error.value?.statusCode === 404)
  throw createError({ statusCode: 404, message: t("common.error") });
useHead({ title: () => data.value?.track.title });
const track = computed(() => data.value?.track);
const sourceId = computed(() => {
  const track = data.value?.track;
  return track && !track.enrolled ? track.id : undefined;
});
const {
  data: audit,
  error: auditError,
  refresh: refreshAudit,
} = await useAsyncData(
  () => "content-audit:" + sourceId.value,
  () => (sourceId.value ? request(`/api/tracks/${sourceId.value}/audit`) : Promise.resolve(null)),
);
const enrollmentId = computed(() =>
  typeof route.query.learner === "string" ? route.query.learner : undefined,
);
const {
  data: analytics,
  error: analyticsError,
  refresh: refreshAnalytics,
} = await useAsyncData(
  () => `author-analytics/${sourceId.value}/${enrollmentId.value ?? ""}`,
  async () => {
    const id = sourceId.value;
    if (!id) return { overview: null, detail: null };
    if (enrollmentId.value)
      return {
        overview: null,
        detail: await request(
          `/api/tracks/${id}/analytics/${encodeURIComponent(enrollmentId.value)}`,
        ),
      };
    return { overview: await request(`/api/tracks/${id}/analytics`), detail: null };
  },
);
const {
  data: codes,
  error: codesError,
  refresh: refreshCodes,
} = await useAsyncData(
  () => "invite-codes:" + sourceId.value,
  () =>
    sourceId.value ? request(`/api/tracks/${sourceId.value}/invite-codes`) : Promise.resolve([]),
);
async function issueCodes(batch: InviteCodeBatch) {
  const issued = await request(`/api/tracks/${sourceId.value}/invite-codes`, {
    method: "POST",
    body: batch,
  });
  await refreshCodes();
  return issued.map((row) => row.code);
}
async function revokeCode(id: string) {
  await request(`/api/tracks/${sourceId.value}/invite-codes/${id}`, { method: "DELETE" });
  await Promise.all([refreshCodes(), refreshAnalytics()]);
}
function analyticsTo(learner?: string) {
  return {
    path: "/tracks/" + track.value!.slug,
    query: { ...route.query, learner },
    hash: "#author-analytics",
  };
}
const topics = computed(
  () =>
    data.value?.topics.map(({ id, title, level, readCount, lessonCount, blocked }, i) => ({
      id,
      title,
      level,
      readCount,
      lessonCount,
      blocked,
      tag: indexTag("topic", i + 1),
    })) ?? [],
);
const edges = computed(
  () => data.value?.edges.map((e) => ({ from: e.fromTopicId, to: e.toTopicId })) ?? [],
);
const selected = useTrackTopicSelection(topics, () => data.value?.nextTopicId);
const {
  data: details,
  error: topicError,
  refresh: retryTopic,
} = await useTopicDetails(
  selected,
  computed(() => data.value?.track.slug),
  computed(() => data.value?.readingLanguage),
);
const origin = usePublicOrigin();
const publicLink = computed(() => {
  const link = data.value?.publicLink;
  if (!link) return;
  return { ...link, url: origin.value + link.to };
});
const open = ref(route.query.visibility === "edit");
const target = ref<TrackVisibility>(track.value?.visibility === "public" ? "private" : "public");
const { data: termWarnings } = await useAsyncData(
  () => "publish-warnings:" + data.value?.track.id,
  async () => {
    const track = data.value?.track;
    return open.value &&
      track &&
      !track.enrolled &&
      target.value === "public" &&
      track.visibility !== "public"
      ? request(`/api/tracks/${track.id}/visibility`)
      : [];
  },
  { watch: [open, target] },
);
const agree = ref(false);
const saving = ref(false);
const saveError = ref(false);
const publishIssues = ref<PublishIssue[]>([]);
const lessonTitles = computed(
  () => new Map(audit.value?.lessons.map((lesson) => [lesson.id, lesson.title])),
);
const titled = (issue: PublishIssue) => {
  const title = lessonTitles.value.get(String(issue.params.lesson));
  return title ? { ...issue, params: { ...issue.params, lesson: title } } : issue;
};
const accepted = computed(
  () =>
    data.value?.termsAcceptance?.version === LEGAL_TERMS_VERSION && data.value.termsAcceptance.at,
);
function issueList(error: unknown) {
  if (!error || typeof error !== "object" || !("data" in error)) return [];
  const body = (error as { data?: unknown }).data;
  if (!body || typeof body !== "object") return [];
  const nested = "data" in body ? (body as { data?: { issues?: unknown } }).data : undefined;
  const issues =
    nested?.issues ?? ("issues" in body ? (body as { issues?: unknown }).issues : undefined);
  const parsed = PublishIssue.array().safeParse(issues);
  return parsed.success ? parsed.data : [];
}
function editVisibility() {
  target.value = track.value?.visibility === "public" ? "private" : "public";
  agree.value = false;
  saveError.value = false;
  publishIssues.value = [];
  open.value = true;
}
async function saveLanguage(language: TrackLanguage) {
  await request(`/api/tracks/${data.value!.track.id}`, { method: "PATCH", body: { language } });
  await Promise.all([refresh(), refreshDashboard()]);
}
const reading = computed(() => {
  const track = data.value?.track;
  if (!track || track.enrolled || track.availableLanguages.length < 2) return;
  return {
    language: data.value!.readingLanguage,
    languages: track.availableLanguages,
    save: chooseReading,
  };
});
async function chooseReading(language: string) {
  await request(`/api/tracks/${data.value!.track.id}/reading-language`, {
    method: "PATCH",
    body: { language },
  });
  await Promise.all([refresh(), retryTopic()]);
}
const trackNotice = computed(() => {
  const track = data.value?.track;
  if (!track) return;
  const query: Record<string, string> = { language: track.language };
  if (selected.value) query.topic = selected.value;
  return translationNotice(
    track.translation,
    originalReadingLink(
      track.translation,
      track.language,
      data.value?.readingLanguage,
      track.availableLanguages,
      { path: "/tracks/" + track.slug, query },
    ),
  );
});
const topicNotice = computed(() => {
  const topic = details.value?.topic;
  const track = data.value?.track;
  if (!topic || !track) return;
  return translationNotice(
    topic.translation,
    originalReadingLink(
      topic.translation,
      topic.language,
      data.value?.readingLanguage,
      track.availableLanguages,
      { path: "/tracks/" + track.slug, query: { topic: topic.id, language: topic.language } },
    ),
  );
});
const leaving = ref(false);
const leaveBusy = ref(false);
async function leave() {
  if (!track.value?.enrolled || leaveBusy.value) return;
  leaveBusy.value = true;
  try {
    await request(`/api/tracks/${track.value.id}/leave`, { method: "POST" });
    await refreshDashboard();
    await navigateTo(useLocalePath()("/dashboard"));
  } finally {
    leaveBusy.value = false;
  }
}
async function save() {
  if (!data.value || saving.value) return;
  saving.value = true;
  saveError.value = false;
  publishIssues.value = [];
  try {
    await $fetch(`/api/tracks/${data.value.track.id}/visibility`, {
      method: "PATCH",
      body: {
        visibility: target.value,
        ...(agree.value ? { acceptTerms: true } : {}),
      },
    });
    await Promise.all([refresh(), refreshDashboard()]);
    open.value = false;
  } catch (error) {
    publishIssues.value = issueList(error);
    if (target.value === "invite") await refreshAudit();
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
    :next-action="data?.nextAction"
    :public-link="publicLink"
    :save-language="saveLanguage"
    :reading="reading"
    :lang="data?.track.lang"
    :translation="trackNotice"
    :topic-translation="topicNotice"
    @retry="refresh()"
    @retry-topic="retryTopic()"
    @visibility="editVisibility"
    @leave="leaving = true"
  >
    <UiTrackVisibility
      v-if="data && !data.track.enrolled"
      v-model:open="open"
      v-model:agree="agree"
      :current="data.track.visibility"
      :invite-ready="audit?.inviteReady ?? null"
      v-model:target="target"
      :accepted="accepted"
      :saving="saving"
      :failed="saveError"
      :issues="(saveError ? publishIssues : (termWarnings ?? [])).map(titled)"
      @update:target="saveError = false"
      @save="save"
    />
    <UiTrackLeave
      v-if="data?.track.enrolled"
      v-model:open="leaving"
      :busy="leaveBusy"
      @leave="leave"
    />
    <template v-if="sourceId" #audit>
      <UiNotice v-if="auditError" :title="t('common.error')" tone="danger">
        <UiButton @click="refreshAudit()">{{ t("common.retry") }}</UiButton>
      </UiNotice>
      <UiContentAudit v-else-if="audit" :lessons="audit.lessons" :runs="audit.runs" />
    </template>
    <template v-if="sourceId" #invite-codes>
      <UiNotice v-if="codesError" :title="t('common.error')" tone="danger">
        <UiButton @click="refreshCodes()">{{ t("common.retry") }}</UiButton>
      </UiNotice>
      <UiInviteCodes :codes="codes ?? undefined" :issue="issueCodes" :revoke="revokeCode" />
    </template>
    <template v-if="sourceId" #analytics>
      <UiNotice v-if="analyticsError" :title="t('common.error')" tone="danger">
        <UiButton @click="refreshAnalytics()">{{ t("common.retry") }}</UiButton>
        <UiButton v-if="enrollmentId" :to="analyticsTo()">{{ t("analytics.cohort") }}</UiButton>
      </UiNotice>
      <UiLearnerAnalytics
        v-else-if="analytics?.detail"
        :detail="analytics.detail"
        :back-to="analyticsTo()"
      />
      <UiAuthorAnalytics
        v-else-if="analytics?.overview"
        :data="analytics.overview"
        :learner-to="analyticsTo"
      />
    </template>
  </UiTrackOverview>
</template>
