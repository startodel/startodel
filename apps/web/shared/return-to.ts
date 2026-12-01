import { TrackSlug } from "@startodel/core";

/** Only the two canonical Public Track start URLs can be resumed after sign-in. */
export function trackReturnTo(value: unknown): string | undefined {
  if (typeof value !== "string" || value.length > 140) return;
  const match = /^\/(?:ru\/)?t\/([a-z0-9-]+)\?start=1$/.exec(value);
  if (match && TrackSlug.safeParse(match[1]).success) return value;
}
