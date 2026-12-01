import { expect, test } from "vite-plus/test";
import { readFile } from "node:fs/promises";
import legal from "../apps/web/app/utils/legal.generated.json";

for (const name of ["terms", "rules", "privacy"] as const) {
  test(
    name + " identifies the cloud operator and uses the same version in both languages",
    async () => {
      for (const locale of ["ru", "en"] as const) {
        const doc = legal[name][locale];
        expect(doc.version).toBe("2026-12-02");
        expect(doc.updated).toBe(doc.version);
        const source = await readFile(`docs/legal/${name}.${locale}.md`, "utf8");
        expect(source).toContain(doc.body);
        for (const detail of ["110111889708", "319112100033557", "abuse@startodel.com"])
          expect(doc.body).toContain(detail);
        expect(source).not.toMatch(/startodel\.ru|issues\/new|\u2014/);
      }
    },
  );
}
