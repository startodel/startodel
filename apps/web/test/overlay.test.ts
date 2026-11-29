import { readFileSync } from "node:fs";
import { expect, test } from "vite-plus/test";
import en from "../i18n/locales/en.json";
import ru from "../i18n/locales/ru.json";

const plate = [
  new URL("../app/components/ui/StreamOverlay.vue", import.meta.url),
  new URL("../app/pages/overlay.vue", import.meta.url),
]
  .map((file) => readFileSync(file, "utf8"))
  .join("\n");

test("the stream overlay takes every line from the catalogs", () => {
  const keys = Object.keys(en.overlay);
  expect(Object.keys(ru.overlay).sort()).toEqual([...keys].sort());
  expect(keys.length).toBeGreaterThan(0);
  for (const key of keys) {
    const english = en.overlay[key as keyof typeof en.overlay];
    const russian = ru.overlay[key as keyof typeof ru.overlay];
    expect(english.trim().length, key).toBeGreaterThan(0);
    expect(russian.trim().length, key).toBeGreaterThan(0);
    expect(plate, key).toContain("overlay." + key);
    expect(plate, key).not.toContain(english);
  }
});
