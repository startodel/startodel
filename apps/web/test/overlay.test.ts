import { expect, test, vi } from "vite-plus/test";
import { createOverlayReader } from "../server/lib/overlay";
import en from "../i18n/locales/en.json";
import ru from "../i18n/locales/ru.json";

test("the widget's live, anonymous, empty and demo states have localized copy", () => {
  expect(Object.keys(ru.overlay).sort()).toEqual(Object.keys(en.overlay).sort());
  for (const [key, value] of Object.entries(ru.overlay)) {
    expect(value.trim(), key).not.toBe("");
    expect(value, key).not.toMatch(/[—–]|(?<!\p{L})(?:мы|наш[а-я]*)(?!\p{L})/iu);
  }
  expect(ru.overlay.learner).toBe("Участник");
  expect(ru.overlay.personalTrack).toBe("Личный трек");
  expect(en.overlay.personalTrack).toBe("Personal track");
  expect(en.overlay.learner).toBe("Learner");
});

test("cold OBS clients share one refresh and errors do not poison the five-second cache", async () => {
  const snapshot = {
    generatedAt: "2026-12-01T10:00:00Z",
    metrics: { onlineNow: 0, newcomers24h: 0, completions24h: 0 },
    feed: [],
  };
  let now = 0;
  const load = vi.fn().mockResolvedValue(snapshot);
  const read = createOverlayReader(load, () => now);
  expect(await Promise.all([read(), read()])).toEqual([snapshot, snapshot]);
  now = 4999;
  expect(await read()).toBe(snapshot);
  expect(load).toHaveBeenCalledTimes(1);
  now = 5000;
  load.mockRejectedValueOnce(new Error("offline"));
  await expect(read()).rejects.toThrow("offline");
  expect(await read()).toBe(snapshot);
  expect(load).toHaveBeenCalledTimes(3);
});
