import { fileURLToPath } from "node:url";

import { addTemplate } from "nuxt/kit";
import { editorTypes } from "./build-editor-types.mjs";
import { emailTemplate } from "./build-email.mjs";
import { writeErrorAssets } from "./build-error-assets.mjs";
import { ogAssets } from "./build-og-assets.mjs";
import { brandIconCacheControl } from "./shared/server-icons";

export default defineNuxtConfig({
  $env: {
    screenshots: { buildDir: ".nuxt-shots", vite: { cacheDir: ".nuxt-shots/vite" } },
  },
  compatibilityDate: "2026-11-25",
  app: {
    head: {
      link: [
        { rel: "icon", href: "/favicon.ico", sizes: "any" },
        { rel: "icon", type: "image/svg+xml", href: "/brand/favicon.svg" },
        { rel: "apple-touch-icon", href: "/brand/apple-touch-icon.png" },
        { rel: "manifest", href: "/site.webmanifest" },
      ],
    },
  },
  components: [{ path: "~/components", extensions: ["vue"] }],
  typescript: { strict: true },
  // Render providers and their slots with the same Vue instance during SSR.
  build: { transpile: ["reka-ui"] },
  modules: [
    "nuxt-auth-utils",
    "@nuxtjs/i18n",
    () => {
      addTemplate({
        filename: "editor-types.json",
        write: true,
        getContents: () => JSON.stringify(editorTypes()),
      });
    },
  ],
  vite: {
    worker: {
      format: "es",
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              { name: "typescript", test: /typescript\/lib\/typescript\.js/ },
              { name: "editor-types", test: /editor-types\.json/ },
            ],
          },
        },
      },
    },
  },
  i18n: {
    strategy: "prefix_except_default",
    defaultLocale: "en",
    detectBrowserLanguage: false,
    locales: [
      { code: "ru", language: "ru", file: "ru.json" },
      { code: "en", language: "en", file: "en.json" },
    ],
  },
  appConfig: {
    featuredTrack: { slug: "nodejs-backend-event-loop-streams", handle: "hmbanan666" },
  },
  // Resolve the deployment's secret when the server starts, including after a build.
  runtimeConfig: {
    appSecret: "",
    runnerUrl: "",
    runnerSecret: "",
    runnerConcurrency: 2,
    runnerPerMinute: 10,
    runnerAuthorPerMinute: 60,
    platformOwnerIds: "",
    oauth: { github: { apiURL: "https://api.github.com" } },
    // NUXT_PUBLIC_DESIGN_SHOWCASE=true serves /design outside development.
    public: { designShowcase: false, learningRadio: false },
  },
  serverHandlers: [
    "oauth-authorization-server",
    "oauth-protected-resource",
    "oauth-protected-resource/mcp",
  ].map((name) => ({
    route: "/.well-known/" + name,
    handler: fileURLToPath(new URL("./server/lib/oauth-metadata.ts", import.meta.url)),
  })),
  hooks: {
    async "nitro:build:public-assets"(nitro) {
      await writeErrorAssets(nitro.options.output.publicDir);
    },
    async "nitro:config"(config) {
      if (config.dev) {
        config.publicAssets ??= [];
        config.publicAssets.push({
          dir: await writeErrorAssets(config.buildDir),
          baseURL: "/error-assets",
          maxAge: 0,
        });
      }
      const defaults = config.errorHandler ?? [];
      config.errorHandler = [
        fileURLToPath(new URL("./server/public-not-found.ts", import.meta.url)),
        ...[defaults].flat(),
      ];
    },
  },
  // Files in public/ do not pass through server middleware. Cache headers for them belong in routeRules.
  routeRules: {
    "/error-assets/**": { headers: { "cache-control": "public, max-age=3600" } },
    "/favicon.ico": { headers: { "cache-control": brandIconCacheControl } },
    "/site.webmanifest": { headers: { "cache-control": brandIconCacheControl } },
    "/radio/**": { headers: { "cache-control": "public, max-age=31536000, immutable" } },
    "/brand/**": { headers: { "cache-control": brandIconCacheControl } },
  },
  nitro: {
    rollupConfig: { plugins: [ogAssets, emailTemplate] },
    externals: {
      external: ["@resvg/resvg-js"],
      traceInclude: [
        fileURLToPath(new URL("../../packages/db/migrate.mjs", import.meta.url)),
        fileURLToPath(new URL("../../packages/db/migration-error.mjs", import.meta.url)),
      ],
    },
  },
});
