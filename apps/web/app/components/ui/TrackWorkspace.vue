<script setup lang="ts">
import type { TrackLanguage } from "@startodel/core";
import { privateTrackPath, trackExercisesPath } from "../../../shared/locale";
import type { LinkTarget } from "../../ui-types/nav";
import type { MenuItem } from "./Menu.vue";
import type { ReadingChoice, TranslationNotice } from "../../ui-types/reading";
import type { TrackSummary, TrackPageLinks } from "../../ui-types/track";
const props = defineProps<{
  /** The Track. Absent while it loads. */
  track?: TrackSummary;
  links?: TrackPageLinks;
  loadFailed?: boolean;
  exerciseCount: number;
  practice: boolean;
  programmeTo?: LinkTarget;
  practiceTo?: LinkTarget;
  publicLink?: { to: LinkTarget; url: string; title?: string; locale?: "en" | "ru" };
  saveLanguage: (language: TrackLanguage) => Promise<void> | void;
  /** Available Languages and the remembered Reading Language. Hidden for one language. */
  reading?: ReadingChoice;
  /** Language of the Track title and description. */
  lang?: string;
  /** The Track text fell back or its Translation is stale. */
  translation?: TranslationNotice;
}>();
const emit = defineEmits<{ retry: []; visibility: []; leave: [] }>();
const { t } = useI18n();
const about = ref(false);
const aboutId = useId();
const { copy } = useCopy();
const { push: notify } = useToast();
const actionsButton = useTemplateRef("actionsButton");
const menuOpen = ref(false);
const languageOpen = ref(false);
const navigation = computed(() => {
  if (!props.track || !props.exerciseCount) return props.links;
  return {
    ...props.links,
    track: props.programmeTo ?? privateTrackPath(props.track.slug),
    exercises: {
      to: props.practiceTo ?? trackExercisesPath(props.track.slug),
      count: props.exerciseCount,
    },
  };
});
const actions = computed(() => {
  if (props.track?.enrolled)
    return [{ id: "leave", label: t("track.leave"), icon: "arrow-left" as const }];
  const language = props.track?.language;
  const items: MenuItem[] = [
    {
      id: "visibility",
      label: t("visibility.title"),
      icon: "globe",
    },
    {
      id: "language",
      label: t("trackLanguage.source"),
      icon: "lesson",
      hint:
        language === "ru"
          ? t("trackLanguage.russian")
          : language === "en"
            ? t("trackLanguage.english")
            : language,
    },
  ];
  if (props.publicLink) {
    items.push({
      id: "open",
      label: t("visibility.open"),
      icon: "link",
      to: props.publicLink.to,
      locale: props.publicLink.locale,
    });
    items.push({ id: "copy", label: t("visibility.copy"), icon: "copy" });
  }
  return items;
});
async function selectAction(id: string) {
  if (id === "leave") emit("leave");
  else if (id === "language") languageOpen.value = true;
  else if (id === "visibility") emit("visibility");
  else if (id === "copy" && props.publicLink) {
    const url = props.publicLink.url;
    if (await copy(url)) notify({ tone: "success", title: t("share.linkCopied"), timeout: 3000 });
    else notify({ tone: "danger", title: t("share.copyFailed"), text: url, timeout: 0 });
  }
}
</script>
<template>
  <div class="s-stack s-track-workspace">
    <UiNotice v-if="loadFailed" tone="danger" :title="$t('common.error')">
      <template #actions
        ><UiButton @click="$emit('retry')">{{ $t("common.retry") }}</UiButton></template
      >
    </UiNotice>
    <UiSkeletonList v-else-if="!track" />
    <template v-else>
      <div>
        <UiTrackNavigation
          :links="navigation"
          :page="practice && exerciseCount ? 'exercises' : 'track'"
          :track-title="track.title"
          :lang="lang"
        >
          <template #tools>
            <div class="s-track-tools">
              <UiButton
                variant="ghost"
                size="sm"
                icon="info"
                :icon-right="about ? 'chevron-up' : 'chevron-down'"
                :aria-controls="aboutId"
                :aria-expanded="about"
                @click="about = !about"
                >{{ $t("track.about") }}</UiButton
              >
              <div class="s-track-tools__actions">
                <UiShare
                  v-if="publicLink"
                  size="sm"
                  align="end"
                  :url="publicLink.url"
                  :title="publicLink.title ?? track.title"
                />
                <UiMenu
                  v-model:open="menuOpen"
                  :items="actions"
                  @select="selectAction"
                  @close-auto-focus="languageOpen && $event.preventDefault()"
                >
                  <UiButton
                    ref="actionsButton"
                    size="sm"
                    icon="more"
                    :label="$t('track.actions')"
                  />
                </UiMenu>
                <UiTrackLanguageEditor
                  v-if="!track.enrolled && actionsButton"
                  v-model:open="languageOpen"
                  :reference="actionsButton.$el"
                  :language="track.language"
                  :save="saveLanguage"
                  @back="menuOpen = true"
                />
              </div>
            </div>
          </template>
        </UiTrackNavigation>
        <div v-show="about" :id="aboutId" class="s-track-about">
          <UiTrackAccess :access="track.visibility" />
          <p v-if="track.description" :lang="lang">
            {{ splitTrackDescription(track.description).lead }}
          </p>
        </div>
      </div>
      <div v-if="reading && reading.languages.length > 1" class="s-track-reading">
        <span class="s-label">{{ $t("reading.label") }}</span>
        <UiReadingLanguage v-bind="reading" />
      </div>
      <UiTranslationBanner v-if="translation" v-bind="translation" />
      <slot />
    </template>
  </div>
</template>
<style scoped>
.s-track-workspace {
  --s-gap: var(--s-6);
}
@media (max-width: 52rem) {
  .s-track-workspace :deep(:is(a, button, input, summary)) {
    scroll-margin-block: var(--s-16) calc(var(--s-24) + env(safe-area-inset-bottom));
  }
}
.s-track-reading {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--s-2) var(--s-4);
}
.s-track-reading > .s-cluster {
  --s-gap: var(--s-2);
  min-width: 0;
}
.s-track-reading :deep(.s-segmented) {
  max-width: 100%;
  flex-wrap: wrap;
}

.s-track-tools,
.s-track-tools__actions,
.s-track-about {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--s-2);
}
.s-track-tools__actions {
  margin-inline-start: auto;
}
.s-track-about {
  gap: var(--s-3);
  padding-top: var(--s-4);
  color: var(--s-muted);
  overflow-wrap: anywhere;
}
.s-track-about p {
  max-width: var(--s-read-measure);
}
@container s-main (width > 45rem) {
  .s-track-tools:only-child {
    flex: 1;
    padding-bottom: var(--s-3);
  }
}
@container s-main (max-width:45rem) {
  .s-track-tools {
    width: 100%;
    gap: var(--s-1);
  }
  .s-track-tools > .s-button {
    padding-inline: 0 var(--s-2);
  }
}
@container s-main (max-width: 44rem) {
  .s-track-reading {
    justify-content: space-between;
  }
}
@container s-main (max-width: 20rem) {
  .s-track-tools > .s-button {
    padding-inline: 0;
  }
  .s-track-tools__actions {
    gap: var(--s-1);
  }
}
</style>
