import { isNavigationFailure, NavigationFailureType } from "vue-router";
import { bindTrackTopicSelection, queryTopic } from "../utils/topic-selection";

/** Keeps the selected Topic in ?topic= on the current history entry.
 * The path, including its locale prefix, the hash, and the other query parameters stay.
 * A missing or unknown id still opens the fallback Topic and does not rewrite the address
 * until the learner picks a different Topic. */
export function useTrackTopicSelection(
  topics: MaybeRefOrGetter<readonly { id: string }[]>,
  fallback?: MaybeRefOrGetter<string | undefined>,
) {
  const route = useRoute();
  const router = useRouter();
  const selected = bindTrackTopicSelection(
    route,
    (to) => {
      if (import.meta.server) return;
      // Same path: the page stays mounted, so the Track graph is not fetched again.
      return router.replace(to);
    },
    () => toValue(topics).map((topic) => topic.id),
    () => toValue(fallback),
  );
  if (import.meta.client) {
    // Collapsing a Topic keeps its address. Following its rail link again can be
    // a duplicate navigation, so the route watcher alone cannot reopen the row.
    const remove = router.afterEach((to, from, failure) => {
      if (selected.value || to.path !== from.path) return;
      if (failure && !isNavigationFailure(failure, NavigationFailureType.duplicated)) return;
      const id = queryTopic(to.query.topic);
      if (id && toValue(topics).some((topic) => topic.id === id)) selected.value = id;
    });
    onScopeDispose(remove);
  }
  return selected;
}
