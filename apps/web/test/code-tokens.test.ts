import { expect, test } from "vite-plus/test";
import { codeTokens, inlineCodeTokens } from "../app/utils/code-tokens";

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

test.each([
  ["Rust", 'fn main() {\n\tprintln!("Заметка");\n}\n'],
  ["js", '  const sample = "</code><script>alert(1)</script>";  \n\n'],
  ["ts", "type Item = { id: number };\n\nconst id: Item = { id: 42 };"],
  ["bash", 'echo "$HOME"\n'],
  ["json", '{"ready": true, "value": "🐈 & <b>"}'],
])("inline %s highlighting preserves the literal source", async (language, source) => {
  const tokens = await inlineCodeTokens(source, language);
  expect(tokens?.map((t) => t.content).join("")).toBe(source);
  expect(tokens?.some((t) => t.color?.startsWith("var(--shiki-token-"))).toBe(true);
});

test.each(["", "unknown", "constructor", "__proto__"])(
  "inline code stays plain for unsupported language %j",
  async (language) => {
    expect(await inlineCodeTokens("const x = 1", language)).toBeUndefined();
  },
);
