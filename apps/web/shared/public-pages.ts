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
