import type { FeaturedTrack } from "../../composables/useFeaturedTrack";

export const sampleFeaturedTrack = {
  title: "Бэкенд на Node.js: цикл событий и потоки",
  slug: "nodejs-backend-event-loop-streams",
  language: "ru",
  topics: [
    { slug: "event-loop", title: "Цикл событий" },
    { slug: "streams", title: "Потоки" },
    { slug: "backpressure", title: "Обратное давление" },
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
