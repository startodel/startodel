import { expect, test } from "vite-plus/test";
import { publicContentPath, sitemapLanguageEntries } from "../shared/public-language";

const path = "/t/loops";

test("public URLs follow the site language prefixes regardless of the Primary Language", () => {
  expect(publicContentPath(path, "ru")).toBe("/ru/t/loops");
  expect(publicContentPath(path, "en")).toBe("/t/loops");
  const alternates = [
    { hreflang: "en", path },
    { hreflang: "ru", path: "/ru/t/loops" },
    { hreflang: "x-default", path },
  ];
  expect(sitemapLanguageEntries(path, ["ru", "en"])).toEqual([
    { path, alternates },
    { path: "/ru/t/loops", alternates },
  ]);
  expect(sitemapLanguageEntries(path, ["pt-br"])).toEqual([]);
});
