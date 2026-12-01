import type { RouterConfig } from "nuxt/schema";

// The English interface serves both the unprefixed original and an explicit English Translation.
// Keeping the prefix as a route parameter lets localized links round-trip either path.
export default {
  routes: (routes) =>
    routes.map((route) =>
      route.path.startsWith("/u/:login()/:slug()")
        ? { ...route, path: "/:english(en)?" + route.path }
        : route,
    ),
} satisfies RouterConfig;
