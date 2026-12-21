<script setup lang="ts">
import type { WorkspaceTrackHeader } from "../../ui-types/track";
import { PublishIssue } from "../../../shared/publish-issue";
import { LEGAL_TERMS_VERSION, type TrackVisibility, type TrackLanguage } from "@startodel/core";
import { privateTrackPath, trackExercisesPath } from "../../../shared/locale";

definePageMeta({ layout: "app" });
const route = useRoute();
const { t, locale } = useI18n();
const slug = String(route.params.slug);
const key = trackGraphKey(slug, locale.value, useUserSession().user.value?.id);
let authorTrack: WorkspaceTrackHeader | undefined;
if (route.meta.trackAuthorPage) {
  const { data: graph } = useNuxtData<{ track: WorkspaceTrackHeader; exercises: unknown[] }>(key);
  if (graph.value)
    authorTrack = { ...graph.value.track, exerciseCount: graph.value.exercises.length };
  // Direct visits only need the Track header. The board also supplies it in the graph.
  if (!authorTrack) {
    const { data, error } = await useFetch<WorkspaceTrackHeader>(
      `/api/tracks/${encodeURIComponent(slug)}`,
      {
        headers: { "x-startodel-track-view": "header" },
        pick: ["id", "slug", "visibility", "enrolled", "title", "exerciseCount"],
      },
    );
    if (error.value)
      throw createError({ statusCode: error.value.statusCode, message: t("common.error") });
    authorTrack = data.value;
  }
  if (!authorTrack || authorTrack.enrolled)
    throw createError({ statusCode: 404, message: t("common.error") });
}

const practice = computed(() => !!route.meta.trackExercises);
const request = useRequestFetch();
if (!authorTrack) await rememberReadingLanguageFromQuery(() => refresh());
const graph = authorTrack ? undefined : await useTrackGraph(slug, locale.value, key);
const data = computed(() => graph?.data.value);
const refresh = async () => {
  await graph?.refresh();
};
if (graph?.error.value?.statusCode === 404)
  throw createError({ statusCode: 404, message: t("common.error") });
if (!authorTrack)
  useHead({
    title: () =>
      practice.value
        ? t("trackProgress.exercises") + " · " + data.value?.track.title
        : data.value?.track.title,
  });
const track = computed(() => data.value?.track);
// Keep the Codes link for an Owner with previously issued codes, even on a private Track.
const visitedProgramme = computed<boolean>((visited) => !!visited || !practice.value);
const { ownerId, codes, links } = useTrackPages(track, visitedProgramme);
await codes;
// Keep the shared reads registered across author tabs, but fetch only on expansion or tab entry.
const authorId = computed(() => authorTrack?.id ?? ownerId.value);
const summaryAudit = useTrackAudit(authorId, { immediate: false });
const summaryAnalytics = useAuthorAnalytics(authorId, { immediate: false });
function loadAuthorSummary() {
  if (!ownerId.value) return;
  for (const result of [summaryAudit, summaryAnalytics])
    if (result.status.value === "idle" || result.status.value === "error") void result.execute();
}
const summary = computed(() =>
  ownerId.value
    ? {
        view: {
          links: links.value,
          codes: codes.data.value,
          audit: summaryAudit.data.value,
          learners: summaryAnalytics.data.value?.overview?.counts,
          auditLoading: summaryAudit.status.value !== "success" && !summaryAudit.error.value,
          analyticsLoading:
            summaryAnalytics.status.value !== "success" && !summaryAnalytics.error.value,
          failed: !!(summaryAudit.error.value || summaryAnalytics.error.value),
        },
        load: loadAuthorSummary,
      }
    : undefined,
);
const origin = usePublicOrigin();
const publicLink = computed(() => {
  const link = data.value?.publicLink;
  if (!link) return;
  return { ...link, url: origin.value + link.to };
});
const open = ref(route.query.visibility === "edit");
// The dialog needs a fresh audit even when opened directly on Exercises.
const publicationAudit = useFetch(() => `/api/tracks/${ownerId.value}/audit`, {
  server: false,
  immediate: false,
  watch: false,
  retry: 0,
});
const audit = computed(() =>
  publicationAudit.status.value === "success" ? publicationAudit.data.value : undefined,
);
function loadPublicationAudit() {
  if (open.value && ownerId.value) return publicationAudit.refresh({ dedupe: "defer" });
}
onMounted(loadPublicationAudit);
watch(
  [open, ownerId],
  ([active]) => {
    if (active) void loadPublicationAudit();
    else publicationAudit.clear();
  },
  { flush: "sync" },
);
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
  if (!track || track.availableLanguages.length < 2) return;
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
  // The Topic request is keyed by the graph's Reading Language.
  await refresh();
}
const trackNotice = computed(() => {
  const track = data.value?.track;
  if (!track) return;
  const query: Record<string, string> = { language: track.language };
  if (!practice.value && typeof route.query.topic === "string") query.topic = route.query.topic;
  return translationNotice(
    track.translation,
    originalReadingLink(
      track.translation,
      track.language,
      data.value?.readingLanguage,
      track.availableLanguages,
      {
        path: practice.value ? trackExercisesPath(track.slug) : privateTrackPath(track.slug),
        query,
      },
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
  if (!data.value || !open.value || saving.value) return;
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
    if (target.value === "invite") await loadPublicationAudit();
    saveError.value = true;
  } finally {
    saving.value = false;
  }
}
</script>
<template>
  <NuxtPage v-if="authorTrack" :track="authorTrack" />
  <UiTrackWorkspace
    v-else
    :practice="practice"
    :exercise-count="data?.exercises.length ?? 0"
    :track="track"
    :links="ownerId ? links : undefined"
    :load-failed="!!graph?.error.value"
    :public-link="publicLink"
    :save-language="saveLanguage"
    :reading="reading"
    :lang="data?.track.lang"
    :translation="trackNotice"
    @retry="refresh()"
    @visibility="editVisibility"
    @leave="leaving = true"
  >
    <UiTrackVisibility
      v-if="data && !data.track.enrolled"
      v-model:open="open"
      v-model:agree="agree"
      :current="data.track.visibility"
      :invite-ready="audit?.inviteReady ?? null"
      :audit-loading="!audit && publicationAudit.status.value !== 'error'"
      :audit-failed="publicationAudit.status.value === 'error'"
      v-model:target="target"
      :accepted="accepted"
      :saving="saving"
      :failed="saveError"
      :issues="(saveError ? publishIssues : (termWarnings ?? [])).map(titled)"
      @update:target="saveError = false"
      @retry-audit="loadPublicationAudit"
      @save="save"
    />
    <UiTrackLeave
      v-if="data?.track.enrolled"
      v-model:open="leaving"
      :visibility="data.track.visibility"
      :busy="leaveBusy"
      @leave="leave"
    />
    <!-- Retain selection, filters and page-specific requests only within this Track. -->
    <NuxtPage v-if="data" :keepalive="{ max: 2 }" :graph="data" :summary="summary" />
  </UiTrackWorkspace>
</template>
