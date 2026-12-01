import { readFile, writeFile } from "node:fs/promises";
import { LEGAL_TERMS_VERSION } from "../packages/core/src/legal.ts";

const docs = {};
for (const name of ["rules", "terms", "privacy"]) {
  docs[name] = {};
  for (const lang of ["en", "ru"]) {
    const file = `docs/legal/${name}.${lang}.md`;
    const text = await readFile(file, "utf8");
    const fields =
      /^---\ntitle: (.+)\nversion: (.+)\nupdated: (\d{4}-\d{2}-\d{2})\n---\n\n([\s\S]+)$/.exec(
        text,
      );
    if (
      !fields ||
      (name === "privacy" ? fields[2] !== fields[3] : fields[2] !== LEGAL_TERMS_VERSION)
    )
      throw new Error("Invalid legal document or version in " + file);
    const [, title, version, updated, body] = fields;
    docs[name][lang] = { title, version, updated, body };
  }
}
for (const [name, { en, ru }] of Object.entries(docs)) {
  if (en.version !== ru.version || en.updated !== ru.updated)
    throw new Error("Legal translations have different dates or versions: " + name);
}
const output = "apps/web/app/utils/legal.generated.json";
const content = JSON.stringify(docs, null, 2) + "\n";
if (process.argv.includes("--check")) {
  if (content !== (await readFile(output, "utf8")))
    throw new Error("Legal bundle is stale. Run pnpm legal:build.");
} else await writeFile(output, content);
