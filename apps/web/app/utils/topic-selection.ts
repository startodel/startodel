import { computed, ref, watch } from "vue";

type QueryValue = string | number | null | undefined;
export type TopicQuery = Record<string, QueryValue | QueryValue[]>;

/** A single ?topic= value. Repeated keys are not a selection. */
export function queryTopic(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

/** The Topic a Track opens from ?topic=. An unknown or missing id uses the fallback, then the first Topic. */
export function selectedTopicId(
  topic: unknown,
  ids: readonly string[],
  fallback = ids[0],
): string | undefined {
  const named = queryTopic(topic);
  if (named && ids.includes(named)) return named;
  return fallback !== undefined && ids.includes(fallback) ? fallback : ids[0];
}

/** The query and hash to store when the learner picks a Topic.
 * Undefined when the address already shows that Topic, so opening, reloading,
 * and stepping through history do not navigate again. Other query fields stay. */
export function topicSelectionLocation(
  query: TopicQuery,
  hash: string,
  selected: string | undefined,
  ids: readonly string[],
  fallback = ids[0],
): { query: TopicQuery; hash: string } | undefined {
  if (!selected || !ids.includes(selected)) return;
  if (selected === queryTopic(query.topic)) return;
  if (selected === selectedTopicId(query.topic, ids, fallback)) return;
  return { query: { ...query, topic: selected }, hash };
}

/** Follow ?topic= into the board selection, and write a pick back through replace.
 * `route` is the live route. `replace` keeps the caller on the same history entry. */
export function bindTrackTopicSelection(
  route: { path: string; query: TopicQuery; hash: string },
  replace: (to: { path: string; query: TopicQuery; hash: string }) => unknown,
  ids: () => readonly string[],
  fallback?: () => string | undefined,
) {
  const preferred = computed(() => fallback?.() ?? ids()[0]);
  const fromRoute = computed(() => selectedTopicId(route.query.topic, ids(), preferred.value));
  const selected = ref<string>();
  watch(
    fromRoute,
    (id) => {
      selected.value = id;
    },
    { immediate: true },
  );
  watch(selected, (id) => {
    const next = topicSelectionLocation(route.query, route.hash, id, ids(), preferred.value);
    if (!next) return;
    void replace({ path: route.path, query: next.query, hash: next.hash });
  });
  return selected;
}
