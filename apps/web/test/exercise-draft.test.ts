import "./exercise-draft-dom";
import { afterEach, expect, test, vi } from "vite-plus/test";
import { createApp, createSSRApp, h, type App } from "vue";
import { renderToString } from "vue/server-renderer";
import { useExerciseDraft } from "../app/composables/useExerciseDraft";
import type { VisibleTask } from "../app/ui-types/exercise";

const starter = "export const inc = (n) => n\n";
const task = {
  kind: "fix",
  files: [{ path: "main.js", role: "starter", content: starter }],
} as VisibleTask;
const items = [
  { id: "a", text: "First" },
  { id: "b", text: "Second" },
  { id: "c", text: "Third" },
];

function draftKey(userId: string, hash: string) {
  return `startodel:exercise-v2:${userId}:track:exercise-1:${hash}:step-1`;
}

function installStorage() {
  const data: Record<string, string> = {};
  const storage = new Proxy(data, {
    get(target, prop) {
      if (prop === "getItem")
        return (key: string) => (Object.hasOwn(target, key) ? target[key]! : null);
      if (prop === "setItem")
        return (key: string, value: string) => {
          target[key] = String(value);
        };
      if (prop === "removeItem")
        return (key: string) => {
          delete target[key];
        };
      return target[prop as string];
    },
  });
  vi.stubGlobal("localStorage", storage);
  return data;
}

const mounted: App[] = [];
function open(
  userId: string | undefined,
  hash = "hash-1",
  keepInitial = false,
  step: VisibleTask = task,
) {
  let draft!: ReturnType<typeof useExerciseDraft>;
  const app = createApp({
    setup() {
      draft = useExerciseDraft(userId, "exercise-1", hash, "step-1", step, false, keepInitial);
      return () => h("span");
    },
  });
  app.mount(document.createElement("div"));
  mounted.push(app);
  return draft;
}

afterEach(() => {
  for (const app of mounted) app.unmount();
  mounted.length = 0;
  vi.unstubAllGlobals();
});

test("one learner's Exercise draft is not visible to another learner", () => {
  const stored = installStorage();
  const legacy = "startodel:exercise-v2:lesson-1:block-1:hash-1:step-1";
  stored[legacy] = JSON.stringify({ "main.js": "shared before the learner key" });
  stored[draftKey("user-b", "hash-0")] = JSON.stringify({ "main.js": "b older" });

  const a = open("user-a");
  expect(a.edits.value["main.js"]).toBe(starter);
  a.edits.value["main.js"] = "a draft";

  expect(stored[draftKey("user-a", "hash-1")]).toBe(JSON.stringify({ "main.js": "a draft" }));
  expect(stored[draftKey("user-b", "hash-0")]).toBe(JSON.stringify({ "main.js": "b older" }));
  expect(stored[legacy]).toContain("shared before the learner key");

  const b = open("user-b");
  expect(b.edits.value["main.js"]).toBe(starter);
  expect(a.edits.value["main.js"]).toBe("a draft");
  expect(stored[draftKey("user-a", "hash-1")]).toBe(JSON.stringify({ "main.js": "a draft" }));
  expect(stored[draftKey("user-b", "hash-0")]).toBeUndefined();

  b.edits.value["main.js"] = "b draft";
  expect(open("user-a").edits.value["main.js"]).toBe("a draft");
  expect(open("user-b").edits.value["main.js"]).toBe("b draft");
});

test("a visitor with no user id does not read or write an Exercise draft", () => {
  const stored = installStorage();
  stored[draftKey("user-a", "hash-1")] = JSON.stringify({ "main.js": "a draft" });
  const anon = open(undefined);
  expect(anon.edits.value["main.js"]).toBe(starter);
  anon.edits.value["main.js"] = "unsaved";
  expect(stored).toEqual({
    [draftKey("user-a", "hash-1")]: JSON.stringify({ "main.js": "a draft" }),
  });
  expect(open(undefined).edits.value["main.js"]).toBe(starter);
});

test("a saved draft is absent from the server render and applied after mount", async () => {
  const stored = installStorage();
  const order = JSON.stringify(["c", "a", "b"]);
  stored[draftKey("user-a", "hash-1")] = JSON.stringify({ answer: "because the sum grows" });
  const textTask = { kind: "explain", files: [] } as unknown as VisibleTask;
  let duringSetup = "unset";
  const server = createSSRApp({
    setup() {
      const draft = useExerciseDraft("user-a", "exercise-1", "hash-1", "step-1", textTask);
      duringSetup = draft.edits.value.answer!;
      return () => h("span", draft.edits.value.answer);
    },
  });
  const html = await renderToString(server);
  expect(duringSetup).toBe("");
  expect(html).toBe("<span></span>");
  expect(html).not.toContain("because");

  for (const kind of ["answer", "predict", "explain"] as const) {
    const draft = open("user-a", "hash-1", false, { kind, files: [] } as unknown as VisibleTask);
    expect(draft.original.answer).toBe("");
    expect(draft.edits.value.answer).toBe("because the sum grows");
  }

  stored[draftKey("user-a", "hash-1")] = JSON.stringify({ answer: order });
  const orderTask = { kind: "order", files: [], items } as unknown as VisibleTask;
  let serverOrder = "unset";
  const orderServer = createSSRApp({
    setup() {
      const draft = useExerciseDraft("user-a", "exercise-1", "hash-1", "step-1", orderTask);
      serverOrder = draft.edits.value.answer!;
      return () => h("span", draft.edits.value.answer);
    },
  });
  const orderHtml = await renderToString(orderServer);
  expect(orderHtml).toContain("&quot;a&quot;,&quot;b&quot;,&quot;c&quot;");
  expect(orderHtml).not.toContain("&quot;c&quot;,&quot;a&quot;,&quot;b&quot;");
  expect(serverOrder).toBe(JSON.stringify(["a", "b", "c"]));
  const ordered = open("user-a", "hash-1", false, orderTask);
  expect(ordered.edits.value.answer).toBe(order);
});

test("a solved Step keeps its initial text when a draft is stored", () => {
  const stored = installStorage();
  stored[draftKey("user-a", "hash-1")] = JSON.stringify({ "main.js": "a draft" });
  const draft = open("user-a", "hash-1", true);
  expect(draft.edits.value["main.js"]).toBe(starter);
  expect(stored[draftKey("user-a", "hash-1")]).toContain("a draft");
});
