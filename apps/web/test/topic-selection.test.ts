import { readFileSync } from "node:fs";
import { createApp, nextTick, reactive, type Ref } from "vue";
import { expect, test } from "vite-plus/test";
import {
  bindTrackTopicSelection,
  selectedTopicId,
  topicSelectionLocation,
  type TopicQuery,
} from "../app/utils/topic-selection";

const ids = ["topic-a", "topic-b"] as const;

test("an unknown or missing Topic id opens the first Topic when the graph has no next Topic", () => {
  expect(selectedTopicId(undefined, ids)).toBe("topic-a");
  expect(selectedTopicId("", ids)).toBe("topic-a");
  expect(selectedTopicId("missing", ids)).toBe("topic-a");
  expect(selectedTopicId(["topic-b", "topic-a"], ids)).toBe("topic-a");
  expect(selectedTopicId("topic-b", ids)).toBe("topic-b");
  expect(topicSelectionLocation({ extra: "kept" }, "#notes", "topic-a", ids)).toBeUndefined();
  expect(
    topicSelectionLocation({ topic: "missing", extra: "kept" }, "#notes", "topic-a", ids),
  ).toBeUndefined();
  expect(topicSelectionLocation({ topic: "topic-b" }, "", undefined, ids)).toBeUndefined();
});

/** The same binding the Track page uses, on a stand-in for the address bar. */
function openTrack(query: TopicQuery, hash = "", fallback?: string) {
  const route = reactive({ path: "/ru/tracks/signals", query: { ...query }, hash });
  const history: { query: TopicQuery; hash: string }[] = [{ query: { ...query }, hash }];
  let index = 0;
  const app = createApp({ render: () => null });
  let selected!: Ref<string | undefined>;
  app.runWithContext(() => {
    selected = bindTrackTopicSelection(
      route,
      (to) => {
        route.path = to.path;
        route.hash = to.hash;
        route.query = { ...to.query };
        history[index] = { query: { ...to.query }, hash: to.hash };
      },
      () => ids,
      fallback === undefined ? undefined : () => fallback,
    );
  });
  return {
    route,
    history,
    get index() {
      return index;
    },
    get selected() {
      return selected.value;
    },
    pick(id: string | undefined) {
      selected.value = selected.value === id ? undefined : id;
    },
    visit(next: TopicQuery, nextHash = hash) {
      history.splice(index + 1);
      history.push({ query: { ...next }, hash: nextHash });
      index += 1;
      route.query = { ...next };
      route.hash = nextHash;
    },
    back() {
      index -= 1;
      route.query = { ...history[index]!.query };
      route.hash = history[index]!.hash;
    },
    forward() {
      index += 1;
      route.query = { ...history[index]!.query };
      route.hash = history[index]!.hash;
    },
    reload() {
      return openTrack({ ...route.query }, route.hash, fallback).selected;
    },
  };
}

test.each([{}, { topic: "missing" }])(
  "the Track opens its next Topic without rewriting the address (%j)",
  async (query) => {
    const page = openTrack({ ...query, extra: "kept" }, "#notes", "topic-b");
    await nextTick();
    expect(page.selected).toBe("topic-b");
    expect(page.route.query).toEqual({ ...query, extra: "kept" });

    page.pick("topic-a");
    await nextTick();
    expect(page.history).toEqual([{ query: { topic: "topic-a", extra: "kept" }, hash: "#notes" }]);
    expect(page.reload()).toBe("topic-a");
  },
);

test("selecting Topic B keeps that Topic selected after a reload", async () => {
  const page = openTrack({ extra: "kept" }, "#notes");
  expect(page.selected).toBe("topic-a");
  expect(page.route.path).toBe("/ru/tracks/signals");
  expect(page.route.query).toEqual({ extra: "kept" });
  expect(page.history).toHaveLength(1);

  page.pick("topic-b");
  await nextTick();
  expect(page.route.query).toEqual({ extra: "kept", topic: "topic-b" });
  expect(page.route.hash).toBe("#notes");
  expect(page.route.path).toBe("/ru/tracks/signals");
  expect(page.history).toHaveLength(1);
  expect(page.selected).toBe("topic-b");
  expect(page.reload()).toBe("topic-b");

  page.visit({ extra: "kept", topic: "topic-a" });
  await nextTick();
  expect(page.selected).toBe("topic-a");
  page.back();
  await nextTick();
  expect(page.selected).toBe("topic-b");
  expect(page.route.query.extra).toBe("kept");
  page.forward();
  await nextTick();
  expect(page.selected).toBe("topic-a");

  page.pick("topic-a");
  await nextTick();
  expect(page.selected).toBeUndefined();
  expect(page.route.query.topic).toBe("topic-a");
  page.visit({ topic: "missing", extra: "kept" });
  await nextTick();
  // That address still resolves to Topic A, so clearing the selection stays cleared.
  expect(page.selected).toBeUndefined();
  expect(page.route.query.topic).toBe("missing");
  expect(openTrack({ topic: "missing", extra: "kept" }).selected).toBe("topic-a");
  expect(openTrack({ topic: "topic-b", extra: "kept" }, "#notes").selected).toBe("topic-b");
});

test("the Track page writes the selection with replace on the current path", () => {
  const page = readFileSync(
    new URL("../app/pages/tracks/[slug]/index.vue", import.meta.url),
    "utf8",
  );
  const screen = readFileSync(
    new URL("../app/components/showcase/screens/Track.vue", import.meta.url),
    "utf8",
  );
  const composable = readFileSync(
    new URL("../app/composables/useTrackTopicSelection.ts", import.meta.url),
    "utf8",
  );
  const binding = readFileSync(new URL("../app/utils/topic-selection.ts", import.meta.url), "utf8");
  expect(page).toContain("useTrackTopicSelection(topics, () => data.value?.nextTopicId)");
  expect(page).not.toContain("route.query.topic");
  expect(screen).toContain('useTrackTopicSelection(topics, "t04")');
  expect(composable).toContain("router.replace");
  expect(composable).not.toContain("router.push");
  expect(binding).toContain("path: route.path");
  expect(binding).toContain("hash: next.hash");
});
