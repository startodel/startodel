import { expect, test } from "vite-plus/test";
import { trackReturnTo } from "../shared/return-to";

test("accepts only a localized Public Track start intent", () => {
  for (const path of ["/t/node-js?start=1", "/ru/t/sql-2?start=1"])
    expect(trackReturnTo(path)).toBe(path);
  for (const path of [
    undefined,
    ["/t/node?start=1"],
    "//example.test",
    "/\\example.test",
    "https://example.test",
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
  ])
    expect(trackReturnTo(path)).toBeUndefined();
});
