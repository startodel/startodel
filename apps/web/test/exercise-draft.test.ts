import { afterEach, expect, test, vi } from "vite-plus/test";
import { useExerciseDraft } from "../app/composables/useExerciseDraft";
import type { VisibleTask } from "../app/ui-types/exercise";

const starter = "export const inc = (n) => n\n";
const task = {
  kind: "fix",
  files: [{ path: "main.js", role: "starter", content: starter }],
} as VisibleTask;

function draftKey(userId: string, hash: string) {
  return `startodel:exercise-v2:${userId}:lesson-1:block-1:${hash}:step-1`;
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

function open(userId: string | undefined, hash = "hash-1") {
  return useExerciseDraft(userId, "lesson-1", "block-1", hash, "step-1", task);
}

afterEach(() => {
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
