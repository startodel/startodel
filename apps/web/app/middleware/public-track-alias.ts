import { localizedPath, pageLocale } from "../../shared/locale";
import {
  publicLessonLanguages,
  publicReadingLocale,
  publicTrackPath,
} from "../../shared/public-language";

export default defineNuxtRouteMiddleware(async (to) => {
  const login = encodeURIComponent(String(to.params.login));
  const slug = String(to.params.slug);
  const api = `/api/public/${login}/${encodeURIComponent(slug)}` as const;
  let path = publicTrackPath(slug);
  let languages: string[];
  if (to.params.lessonId) {
    const id = encodeURIComponent(String(to.params.lessonId));
    const lesson = await $fetch(`${api}/lessons/${id}`);
    languages = publicLessonLanguages(lesson, lesson.visibleLanguages);
    path += "/lessons/" + id;
  } else {
    const track = await $fetch(api);
    languages = track.visibleLanguages;
  }
  const locale = publicReadingLocale(languages, pageLocale(to.path));
  if (!locale) throw createError({ statusCode: 404 });
  const suffix = import.meta.server ? useRequestURL().search : to.fullPath.slice(to.path.length);
  return navigateTo(localizedPath(path, locale) + suffix, {
    external: true,
    redirectCode: 301,
    replace: true,
  });
});
