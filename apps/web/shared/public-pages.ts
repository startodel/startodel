import { basePath } from "./locale";
export function isPublicPage(path: string) {
  path = basePath(path);
  return (
    path === "/" ||
    path.startsWith("/u/") ||
    path.startsWith("/t/") ||
    /^\/(story|rules|terms|privacy|overlay)\/?$/.test(path)
  );
}

/** A workspace page that can redirect to a public Track or Lesson. */
export function cabinetResourceKind(path: string) {
  return /^\/(lessons|tracks)\/[^/]+\/?$/.exec(basePath(path))?.[1];
}
