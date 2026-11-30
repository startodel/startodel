/** Loads the same private Topic for its page and the selected part on a Track board. */
export function useTopicDetails(
  id: Ref<string | undefined>,
  track?: Ref<string | undefined>,
  readingLanguage?: Ref<string | undefined>,
) {
  const request = useRequestFetch();
  const { locale } = useI18n();
  return useAsyncData(
    () =>
      "topic-details:" +
      (id.value ?? "") +
      ":" +
      (track?.value ?? "") +
      ":" +
      (readingLanguage?.value ?? "") +
      ":" +
      locale.value,
    () =>
      id.value
        ? request(`/api/topics/${id.value}`, {
            headers: readingHeaders(locale.value, track?.value),
          })
        : Promise.resolve(null),
  );
}
