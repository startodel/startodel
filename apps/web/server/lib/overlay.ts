import type { PublicOverlay } from "@startodel/core";

/** One read per process per TTL, including concurrent cold callers. Never cache failures. */
export function createOverlayReader(load: () => Promise<PublicOverlay>, now = Date.now) {
  let snapshot: PublicOverlay | undefined;
  let expires = 0;
  let pending: Promise<PublicOverlay> | undefined;
  return (): Promise<PublicOverlay> => {
    if (snapshot && now() < expires) return Promise.resolve(snapshot);
    pending ??= load()
      .then((value) => {
        snapshot = value;
        expires = now() + 5000;
        return value;
      })
      .finally(() => {
        pending = undefined;
      });
    return pending;
  };
}
