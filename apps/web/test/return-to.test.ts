import { expect, test } from "vite-plus/test";
import { signInReturnTo, trackReturnTo } from "../shared/return-to";

const lessonId = "01234567-89ab-4def-8123-456789abcdef";

test("resumes a Public Track, a Public Lesson, or the Track start intent", () => {
  const slug = "a".repeat(120);
  for (const path of [
    "/t/node-js?start=1",
    "/ru/t/sql-2?start=1",
    "/t/node-js",
    "/ru/t/sql-2",
    `/t/${slug}`,
    `/ru/t/${slug}?start=1`,
    `/t/node-js/lessons/${lessonId}`,
    `/ru/t/sql-2/lessons/${lessonId.toUpperCase()}`,
    `/ru/t/${slug}/lessons/${lessonId}`,
  ])
    expect(signInReturnTo(path), path).toBe(path);
});

test("rejects anything other than those internal paths", () => {
  const slug = "a".repeat(120);
  for (const path of [
    undefined,
    "",
    ["/t/node?start=1"],
    "//example.test",
    "/\\example.test",
    "https://example.test",
    "https://example.test/t/node?start=1",
    "javascript:void(0)",
    "%2F%2Fexample.test",
    "/%5Cexample.test",
    "/%252Fexample.test",
    "/t/a\\b?start=1",
    "/t/../settings?start=1",
    "/t/a?start=1\n",
    " /t/a?start=1",
    "/t/a?start=1%0d",
    "/t/a?start=1&next=//example.test",
    "/t/" + "a".repeat(121) + "?start=1",
    `/t/${"a".repeat(121)}`,
    `/ru/t/${slug}x/lessons/${lessonId}`,
    "/t/node-js/",
    "/t/node-js/lessons",
    "/t/node-js/lessons/",
    `/t/node-js/lessons/${lessonId}/`,
    `/t/node-js/lessons/${lessonId}?start=1`,
    `/t/node-js/lessons/${lessonId}?next=1`,
    "/t/node-js/lessons/not-a-uuid",
    "/t/node-js?start=2",
    "/t/node-js?start=1#next",
    "/t/Node-js",
    "/t/-node",
    "/t/node-",
    "/RU/t/node",
    "/t/node/extra",
    "/dashboard",
    "/signin",
    `/t/node-js/lessons/${lessonId}&next=//example.test`,
  ])
    expect(trackReturnTo(path), String(path)).toBeUndefined();
});

test("resumes each localized product entry, including an exact Board id", () => {
  for (const prefix of ["", "/ru"]) {
    for (const path of ["/app", "/dashboard", "/boards", "/boards/" + lessonId]) {
      expect(signInReturnTo(prefix + path), prefix + path).toBe(prefix + path);
    }
    for (const path of [
      "/settings",
      "/boards/new",
      "/boards/..",
      "/boards/%2f",
      "/boards?start=1",
      "/boards/" + lessonId + "#a",
      "/app/next",
      "/app?redirect=x",
    ]) {
      expect(signInReturnTo(prefix + path), prefix + path).toBeUndefined();
    }
  }
});
