# Working in Startodel

- `apps/web/` contains the Nuxt app. Pages live in `app/pages/` and HTTP handlers in `server/api/`. Files in `apps/web/public/` are static assets and do not pass through `server/middleware/00.cache.ts`. Set their cache headers in `routeRules` in `apps/web/nuxt.config.ts`.
- `packages/core/` contains shared domain types. Keep it framework-free.
- Put project documentation in `docs/`. Use the exact terms in [CONTEXT.md](docs/CONTEXT.md) when naming types or describing the domain. Never replace them with synonyms.
- Record architectural decisions in numbered ADRs under `docs/adr/`. Follow [ADR 0001](docs/adr/0001-record-architecture-decisions.md).
- Keep PRs small and focused. Keep secrets out of source, configuration examples, and logs.
- Use Conventional Commits for commits and PR titles, for example `feat(core): add Lesson type` or `ci: run workspace checks`. See [CONTRIBUTING.md](CONTRIBUTING.md) for allowed types and the branch workflow.

## Per-user isolation

Access private learning data only through `forUser(db, userId)` in `@startodel/db`. In Session API handlers, use `userData(event)` to bind the Owner from the Session. Assign that Owner on insert and include it in every SQL read, update, and delete. Return 404 for both missing and foreign rows. Never import raw schema tables into the web server. See [ADR 0004](docs/adr/0004-authentication-and-per-user-isolation.md).

Use `publicReader` for Public Profiles, Public Tracks, Lessons and the sitemap. Enrollments read the author’s Track through the enrollment reader and write only the learner’s own state through `forUser`. See [ADR 0044](docs/adr/0044-enrollment-replaces-fork.md) for Enrollments, [ADR 0015](docs/adr/0015-public-read-layer.md) for the public projections and Terms Acceptance.

Reference user-owned parents with composite foreign keys from `(user_id, parent_id)` to the parent's unique `(user_id, id)`. Test foreign references with two Users. See [ADR 0011](docs/adr/0011-composite-ownership.md).

Validate Lesson Block payloads on every write through the Zod schemas in `@startodel/core`. See [ADR 0008](docs/adr/0008-lesson-blocks.md).

Treat agent-authored Lesson content as untrusted. Escape HTML in Markdown, allow only HTTP(S) resource URLs, and embed videos only through a validated 11-character YouTube ID on youtube-nocookie.com. Render highlighted code as text tokens. Render Markdown images as outbound links. Session Lesson and Practice Quiz reads expose questions and options. Return Quiz feedback on submission and Exercise solutions on explicit reveal. See [ADR 0014](docs/adr/0014-review-practice-and-ui-answers.md).

Learning Tools use the request’s `forUser(db, userId)`, bound to the User authenticated by the Connection or MCP Token. Platform Owner Tools use the aggregate reader and registration rules in [ADR 0046](docs/adr/0046-platform-owner-tools.md). Never accept a `userId`, `ownerId`, or equivalent Tool argument. Add two-User HTTP isolation tests for every new Tool. Describe learning Tools in the [agent guide](docs/agent-guide/README.md) and Platform Owner Tools in the [deployment guide](docs/deploy.md#platform-owner-reports). To change agent guidance, edit `docs/agent-guide`, then run `pnpm guide:build && pnpm skills:build`. See [ADR 0005](docs/adr/0005-mcp-transport-and-token-model.md).

Add UI strings to both Russian and English message catalogs. Follow the [contributor instructions](CONTRIBUTING.md#interface-languages) and run `pnpm i18n:check`.

## Design system

For components and product pages, follow [.cursor/rules/design-system.mdc](.cursor/rules/design-system.mdc). The automated checks in [design-system.test.ts](apps/web/test/design-system.test.ts) cover showcase specimens, the layout and markup of every product page, and the components each page shares with its showcase screen.

Build new interface from the `Ui*` components in `apps/web/app/components/ui/` and the `--s-*` tokens in `apps/web/app/assets/design/tokens.css`. Render it inside `.s-root`. Give every new component a specimen in the showcase at `/design`, which is served in development or with `NUXT_PUBLIC_DESIGN_SHOWCASE=true`. Carry each state with a shape and a word, never with colour alone. Take the text a component supplies itself from the message catalogs. Never let two style rules from different files tie: rank them by specificity as ADR 0017 describes, because production emits stylesheets in a different order than development. Each product page and its showcase screen render the same shared `Ui*` components, and neither carries styles of its own: put the composition, including its responsive behaviour, in a shared component, and keep the requests and the Quiz and Exercise bindings in the page. Keep raw colours, raw font families and bare form controls out of pages. Every product page selects the `app`, `site` or `focus` layout. [The migration record](docs/design/MIGRATION.md) maps routes to their layouts and showcase screens. See [the design concept](docs/design/CONCEPT.md), [ADR 0017](docs/adr/0017-design-system.md) and [ADR 0020](docs/adr/0020-shared-screen-components.md).

The Landing is a story of numbered chapters. Add an idea to it as a `UiChapter` or a `UiExhibit`, never as a free section with styles of its own. See [ADR 0033](docs/adr/0033-story-pages.md).

Interface for roadmap features is built ahead of them and shown at `/design/planned`. Build such a feature from those components. [The planned components](docs/design/PLANNED.md) lists them by issue.

Start with the [media kit](docs/design/MEDIA.md) for YouTube, Boosty and OBS. Follow the [production workflow](docs/design/MEDIA.md#from-stream-to-cuts) from an authorised recording to selected cuts, then [review the schedule and handoff](docs/design/MEDIA.md#schedule-and-handoff). Render with `packages/youtube-brand` and inspect native and 360px outputs. Never publish or reschedule without authorisation. Keep personal portraits and their composites outside the repository. Follow [YouTube content](docs/design/YOUTUBE.md) for the existing captions and end cards.

## Commands

Run from the workspace root:

- `bash scripts/agent-setup.sh` installs Node.js 26.15.0, pnpm, and PostgreSQL 19, creates the local databases, exports `DATABASE_URL` and `DATABASE_URL_TEST`, and applies migrations. `.cursor/environment.json` runs it for a cloud development machine. `bash scripts/agent-setup.sh --services` only starts PostgreSQL on a later boot. The variables live in `/etc/profile.d/startodel.sh`.

For manual setup without sudo and Chromium selection, follow [Development machine](CONTRIBUTING.md#development-machine). Use separate databases for the lab (`DATABASE_URL`) and test fixtures (`DATABASE_URL_TEST`).

Screenshots are local review artifacts. Write them under the gitignored `.screenshots/` directory and never commit them or add them with `git add -f`.

- `pnpm install` installs the workspace dependencies.
- `pnpm db:generate` generates a migration after a schema change.
- `pnpm db:migrate` applies pending migrations to `DATABASE_URL` by running `packages/db/migrate.mjs`. A failure prints the database error message, code and detail, and does not print the connection string.
- `pnpm db:studio` opens Drizzle Studio for `DATABASE_URL`.
- `pnpm lab:seed` creates repeatable Russian and English Public Tracks, an author and a learner with a partially completed Enrollment in `DATABASE_URL`. It prints the routes.
- `pnpm shot /ru/t/lab-gorizontali --width 390 --as learner` captures one lab route under `.screenshots/shot/`. Add `--dev` for current source or `--cascade` for a CSS tie audit. See [Capture one route](CONTRIBUTING.md#capture-one-route).
- `pnpm dev` starts the web app against the lab (`DATABASE_URL`).
- `pnpm check` validates formatting, lint rules, and types.
- `pnpm test` runs unit tests and, with `DATABASE_URL_TEST` set, builds the app and runs the database and HTTP suites. `pnpm shots` also uses `DATABASE_URL_TEST` and needs a production build.
- `pnpm exec vp test run apps/runner apps/web/test/runner.test.ts` runs the Runner and server client tests. The sandbox suites skip unless you set `RUNNER_TEST_ENGINE` on a dedicated test host. See [Runner deployment and tests](docs/deploy.md#runner).
- `pnpm exec youtube-brand --help` lists the caption, end card and video join commands.
- `pnpm media --help` lists the thumbnail, video opener and post templates.
- `pnpm build` builds the web app for production.
- `docker build -t startodel:local .` builds the production image.

Run `pnpm check` and `pnpm test` before submitting changes.
