import { basePath } from "./locale";
export function isPublicPage(path: string) {
  path = basePath(path);
  return (
    path === "/" ||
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
