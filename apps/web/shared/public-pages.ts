import { basePath } from "./locale";
// A version link is unlisted, including in traffic reports and shared caches.
export function isBoardLink(path: string) {
  return /^\/(?:api\/public\/boards|b)(?:\/|$)/i.test(basePath(path));
}

export function isPublicPage(path: string) {
  path = basePath(path);
  return (
    path === "/" ||
    /^\/b\/[^/]+\/?$/.test(path) ||
    path.startsWith("/u/") ||
    path.startsWith("/t/") ||
    /^\/(rules|terms|privacy|overlay)\/?$/.test(path)
  );
}

/** A workspace page that can redirect to a public Track or Lesson. */
export function cabinetResourceKind(path: string) {
  const base = basePath(path);
  if (/^\/tracks\/[^/]+(?:\/exercises)?\/?$/.test(base)) return "tracks";
  if (/^\/lessons\/[^/]+\/?$/.test(base)) return "lessons";
}
