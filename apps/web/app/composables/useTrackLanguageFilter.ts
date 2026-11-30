import type { TrackLanguage } from "@startodel/core";

/** Filter a single list. Direct links and the underlying catalog are independent of this choice. */
function listedLanguages(track: { language: string; visibleLanguages?: readonly string[] }) {
  return track.visibleLanguages?.length ? track.visibleLanguages : [track.language];
}

export function useTrackLanguageFilter<
  T extends { language: TrackLanguage; visibleLanguages?: readonly string[] },
>(tracks: () => readonly T[] | undefined, defaultToLocale = true) {
  const { locale, t } = useI18n();
  const choice = ref<string>();
  const tags = computed(() =>
    [...new Set(tracks()?.flatMap((track) => listedLanguages(track)))].sort(),
  );
  const options = computed(() => [
    { value: "*", label: t("trackLanguage.all") },
    ...tags.value.map((tag) => ({ value: tag, label: tag.toUpperCase() })),
  ]);
  const language = computed({
    get() {
      const tag = choice.value ?? (defaultToLocale ? locale.value : "*");
      return tags.value.includes(tag) ? tag : "*";
    },
    set(tag: string) {
      choice.value = tag;
    },
  });
  const filtered = computed(() => {
    const rows = tracks() ?? [];
    return language.value === "*"
      ? rows
      : rows.filter((row) => listedLanguages(row).includes(language.value));
  });
  return { language, options, filtered };
}
