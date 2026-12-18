import { isUuid, TrackSlug } from "@startodel/core";

/** Longest resumed path: `/ru/t/` + Track Slug + `/lessons/` + Lesson id. */
const maxReturnTo = "/ru/t/".length + 120 + "/lessons/".length + 36;

/**
 * A same-site path sign-in may reopen.
 * A Public Track, a Public Lesson, or the Track start intent (`?start=1` on the Track only).
 * External URLs, protocol-relative paths, other queries and unknown shapes are rejected.
 */
export function trackReturnTo(value: unknown): string | undefined {
  if (typeof value !== "string" || value.length > maxReturnTo) return;
  const match = /^\/(?:ru\/)?t\/([a-z0-9-]+)(?:\/lessons\/([^/?]+))?(\?start=1)?$/.exec(value);
  const slug = match?.[1];
  const lessonId = match?.[2];
  if (!match || !slug || !TrackSlug.safeParse(slug).success) return;
  if (lessonId && (match[3] || !isUuid(lessonId))) return;
  return value;
}
