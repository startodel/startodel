import type { FeaturedTrack } from "../../composables/useFeaturedTrack";

export const sampleFeaturedTrack = {
  title: "Бэкенд на Node.js: цикл событий и потоки",
  slug: "nodejs-backend-event-loop-streams",
  language: "ru",
  author: "hmbanan666",
  topics: [
    { slug: "event-loop", title: "Цикл событий", summary: "Что происходит между двумя колбэками" },
    { slug: "streams", title: "Потоки", summary: "Как связать Readable, Transform и Writable" },
    { slug: "backpressure", title: "Обратное давление", summary: "Когда приостановить запись" },
  ],
  lessonCount: 9,
  edges: [
    { from: "event-loop", to: "streams" },
    { from: "streams", to: "backpressure" },
  ],
  firstLesson: {
    to: "/design/screens/lesson",
    title: "Что происходит между двумя колбэками",
    originalLanguage: "ru",
  },
} satisfies FeaturedTrack;
