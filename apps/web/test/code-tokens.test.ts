import { expect, test } from "vite-plus/test";
import { codeTokens } from "../app/utils/code-tokens";

test("highlighting distinguishes functions, objects, strings and operators", async () => {
  const [line] = await codeTokens('const task = setTimeout(() => console.log("ok"), 42)', "js");
  const roles = Object.fromEntries(line!.map(({ content, color }) => [content, color]));
  expect(roles).toMatchObject({
    const: "var(--shiki-token-keyword)",
    console: "var(--shiki-token-keyword)",
    setTimeout: "var(--shiki-token-function)",
    '"ok"': "var(--shiki-token-string-expression)",
    "=": "var(--shiki-token-constant)",
    "=>": "var(--shiki-token-constant)",
    "42": "var(--shiki-token-constant)",
  });
});
