import { localizedPath, pageLocale } from "../../shared/locale";
import { publicTrackPath } from "../../shared/public-language";

export default defineNuxtRouteMiddleware(async (to) => {
  const login = encodeURIComponent(String(to.params.login));
  const slug = String(to.params.slug);
  const lesson = to.params.lessonId
    ? "/lessons/" + encodeURIComponent(String(to.params.lessonId))
    : "";
  await $fetch(`/api/public/${login}/${encodeURIComponent(slug)}${lesson}`);
  const path = localizedPath(publicTrackPath(slug) + lesson, pageLocale(to.path));
  return navigateTo(path + to.fullPath.slice(to.path.length), { redirectCode: 301, replace: true });
});
