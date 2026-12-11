<script setup lang="ts">
import { publicBlock, shownLanguage } from "@startodel/core";
import { pageLocale, privateTrackPath } from "../../../../shared/locale";
import {
  publicLessonLanguages,
  publicReadingLocale,
  publicContentLink,
  publicTrackPath,
  trackPublicSeo,
} from "../../../../shared/public-language";
import { publicTrackTopics } from "../../../utils/public-track";
const indexTag = useIndexTag();
definePageMeta({ layout: "site" });
const localePath = useLocalePath();
const { t } = useI18n();
const displayDate = useDisplayDate();
const route = useRoute();
const urlLanguage = pageLocale(route.path);
const slug = String(route.params.slug);
const path = publicTrackPath(slug);
const { data, error } = await useFetch(`/api/public/catalog/tracks/${encodeURIComponent(slug)}`, {
  query: { locale: urlLanguage },
});
const track = data.value;
if (!track)
  throw createError({
    statusCode: error.value?.statusCode ?? 404,
    message: t("common.error"),
  });

const full = "topics" in track ? track : undefined;
const visibleLanguages = full?.visibleLanguages ?? [urlLanguage];
if (track.visibility === "invite") useSeoMeta({ robots: "noindex" });
const request = useRequestFetch();
const login = track.author.login;
const seo =
  trackPublicSeo(path, visibleLanguages, urlLanguage) ??
  (track.visibility === "invite" && trackPublicSeo(path, [urlLanguage], urlLanguage));
if (!seo) throw createError({ statusCode: 404, message: t("common.error") });
if (seo.shownLanguage !== urlLanguage)
  await navigateTo(seo.canonicalPath + route.fullPath.slice(route.path.length), {
    redirectCode: 302,
    replace: true,
  });
const profilePath = "/u/" + encodeURIComponent(track.author.login);
const description = splitTrackDescription(track.description);
const lessons = new Map(
  (full?.topics ?? []).flatMap((topic) => topic.lessons.map((lesson) => [lesson.id, lesson])),
);
const topics = publicTrackTopics(indexTag, full?.topics ?? [], full?.edges ?? [], (id) => {
  const language = publicReadingLocale(
    publicLessonLanguages(lessons.get(id)!, visibleLanguages),
    urlLanguage,
  );
  if (language) return publicContentLink(path + "/lessons/" + encodeURIComponent(id), language);
});
// The story shows how a Lesson works on the opening of the first one. Only the excerpt is kept.
const firstLesson = topics[0]?.lessons[0];
const { data: peek } = await useAsyncData("track-peek:" + slug + ":" + urlLanguage, async () => {
  if (!firstLesson) return null;
  try {
    const lesson = await request(
      `/api/public/catalog/tracks/${encodeURIComponent(slug)}/lessons/${encodeURIComponent(firstLesson.id)}`,
      { query: { locale: urlLanguage } },
    );
    return {
      id: lesson.id,
      title: lesson.title,
      lang: lesson.shownLanguage,
      blocks: lessonPeek(lesson.blocks.map(publicBlock)),
    };
  } catch {
    return null;
  }
});
const topicStatus = full?.topics.map((topic) => topic.translation) ?? [];
const original = seo.languages.find((link) => link.code === track.language);
const translation =
  topicStatus.includes("missing") || full?.translation === "missing"
    ? { status: "missing" as const }
    : topicStatus.includes("stale") || full?.translation === "stale"
      ? {
          status: "stale" as const,
          originalTo: original?.to,
          locale: original?.locale,
        }
      : undefined;
usePublicHead(
  track.visibility === "invite" ? track.title : t("public.trackTitle", { title: track.title }),
  description.lead ||
    (track.visibility === "invite"
      ? t("invite.by", { author: "@" + login })
      : t("public.by", { author: "@" + login })),
  path,
  "website",
  (pageUrl) => ({
    "@type": "Course",
    name: track.title,
    description: description.lead || undefined,
    inLanguage: full?.shownLanguage ?? track.language,
    author: {
      "@type": "Person",
      name: track.author.name || track.author.login,
      url: track.author.profileEnabled ? pageUrl(profilePath) : undefined,
    },
    syllabusSections: topics.map((topic) => ({
      "@type": "Syllabus",
      name: topic.title,
      description: topic.summary || undefined,
      hasPart: topic.lessons.map((lesson) => {
        const source = lessons.get(lesson.id);
        const shown = source
          ? shownLanguage(source.originalLanguage, full!.readingLanguage, source.translation)
          : full!.shownLanguage;
        return {
          "@type": "LearningResource",
          name: lesson.title,
          inLanguage: shown,
          url: lesson.to && pageUrl(lesson.to),
        };
      }),
    })),
  }),
  seo,
);
const { loggedIn } = useUserSession();
const signedIn = import.meta.server ? useRequestEvent()!.context.publicSignedIn : loggedIn.value;
const { data: viewer, error: viewerError } = await useAsyncData("track-viewer:" + slug, () =>
  signedIn ? request(`/api/tracks/${encodeURIComponent(slug)}/viewer`) : Promise.resolve(null),
);
if (viewerError.value) throw viewerError.value;
const publicUrl = usePublicOrigin().value + seo.canonicalPath;
const returnTo = seo.canonicalPath + "?start=1";
const signInTo = { path: "/signin", query: { returnTo } };
const onboardingTo = { path: "/onboarding", query: { returnTo } };
const code = ref("");
const pendingCodeKey = "invite-code:" + slug;
const busy = ref(false);
const startFailed = ref(false);
function studyPath(workspace: { slug: string; lessonId?: string }) {
  return workspace.lessonId
    ? { path: "/lessons/" + workspace.lessonId, query: { track: workspace.slug } }
    : privateTrackPath(workspace.slug);
}
const existingTo = computed(() =>
  viewer.value?.workspace
    ? viewer.value.onboarded
      ? studyPath(viewer.value.workspace)
      : onboardingTo
    : undefined,
);
function beforeStart() {
  if (!viewer.value) return signInTo;
  if (viewer.value.role === "owner") return privateTrackPath(slug);
  if (!viewer.value.onboarded) return onboardingTo;
  return existingTo.value;
}
async function start() {
  if (busy.value) return;
  const target = beforeStart();
  if (target) {
    if (!full && code.value.trim()) sessionStorage.setItem(pendingCodeKey, code.value.trim());
    return navigateTo(localePath(target), { replace: true });
  }
  busy.value = true;
  startFailed.value = false;
  try {
    const workspace = await $fetch("/api/tracks/enroll", {
      method: "POST",
      body: { login, slug, code: code.value.trim() || undefined },
    });
    await refreshDashboard();
    await navigateTo(localePath(studyPath(workspace)), { replace: true });
  } catch {
    startFailed.value = true;
  } finally {
    busy.value = false;
  }
}
if (import.meta.server && route.fullPath === returnTo) {
  const target = beforeStart();
  if (target) await navigateTo(localePath(target), { replace: true });
}
onMounted(() => {
  if (!full && route.fullPath === returnTo) {
    code.value = sessionStorage.getItem(pendingCodeKey) ?? "";
    sessionStorage.removeItem(pendingCodeKey);
  }
  watch(
    () => route.fullPath,
    (current) => {
      if (current === returnTo) void start();
    },
    { immediate: true },
  );
});
</script>
<template>
  <UiInviteStory
    v-if="!full"
    v-model="code"
    :title="track.title"
    :description="description.lead || null"
    :author="track.author"
    :profile-to="track.author.profileEnabled ? profilePath : undefined"
    :language="track.language"
    :busy="busy"
    :failed="startFailed"
    @start="start"
  />
  <UiPublicTrack
    v-else
    :title="track.title"
    :slug="slug"
    :audience="track.audience"
    :description="description"
    :author="track.author"
    :profile-to="track.author.profileEnabled ? profilePath : undefined"
    :public-url="publicUrl"
    :visibility="full.visibility"
    :topics="topics"
    :edges="full.edges"
    :sources="full.sources"
    :peek="
      peek && {
        ...peek,
        minutes: firstLesson?.minutes,
        to: firstLesson?.to,
        locale: firstLesson?.locale,
      }
    "
    :progress="viewer?.progress"
    :viewer="viewer?.role ?? 'guest'"
    :started="existingTo"
    :sign-in-to="viewer ? undefined : signInTo"
    :content-language="full.shownLanguage"
    :starting="busy"
    :start-failed="startFailed"
    :languages="seo.languages"
    :reading-language="full.readingLanguage"
    :translation="translation"
    :workspace-to="privateTrackPath(slug)"
    :visibility-to="{ path: privateTrackPath(slug), query: { visibility: 'edit' } }"
    @start="start"
  />
</template>
