# Contributing

Follow the [quick start](README.md#local-development) to install Node.js, pnpm, and the workspace dependencies. Run commands from the repository root.

1. Fetch the latest `main` and create a short-lived branch from `origin/main`.
2. Keep the change focused and commit it using Conventional Commits.
3. Run `pnpm check`, `pnpm test`, and `pnpm build` before opening a PR. To fix formatting, run `pnpm exec vp fmt`.
4. Push your branch and open a draft PR against `main`. Describe what prompted the change and how you verified it.

Use `type(optional-scope): subject` for commit messages and PR titles. Allowed types are `feat`, `fix`, `chore`, `docs`, `refactor`, `test`, `ci`, `build`, and `perf`.

- `feat(core): add TopicEdge type`
- `docs: define Track in the glossary`

## Interface languages

Add each UI message under the same key in `apps/web/i18n/locales/ru.json` and `en.json`. Translate complete phrases with named parameters. Use the Russian UI terms in [the glossary](docs/CONTEXT.md#russian-ui-terms). Pass the count to the translator for plurals and use the active locale for dates and numbers. Link to app pages with `NuxtLinkLocale`.

Run `pnpm i18n:check` for catalog parity, empty, missing and unused messages, and literal template text. Reference keys literally in `t()`, `$t()` or `i18n-t`. Enumerate dynamic domain values in `scripts/i18n.mjs`.

Write a literal at sign as `{'@'}`, for example `name{'@'}example.com`. While staging new translations on a work-in-progress branch, run `pnpm i18n:check --allow-unused`. The flag skips only the unused-key check. `pnpm check` and CI require every key to be used.

## Development machine

`bash scripts/agent-setup.sh` prepares an Ubuntu machine. It installs Node.js 26.15.0 from nodejs.org. That tarball does not include Corepack, so the script installs Corepack 0.36.0, the same version as the Docker image, and activates the pnpm version in `package.json`. It installs PostgreSQL 19 from the PGDG apt repository. It starts the cluster with `pg_ctlcluster`, which still works when `policy-rc.d` refuses service starts. It reads the port of `19/main` and verifies the server major version before provisioning. It creates the `startodel_lab` and `startodel_test` databases, writes `DATABASE_URL` and `DATABASE_URL_TEST` to `/etc/profile.d/startodel.sh`, installs dependencies and Playwright Chromium with its system libraries, and migrates both databases. Run `bash scripts/agent-setup.sh --services` on a later boot to start PostgreSQL only. `.cursor/environment.json` uses the full script for install and `--services` for start. Login shells load that file. The script also sources it from `~/.bashrc` so a version manager does not leave an older Node first on `PATH`.

On a machine without sudo, do not run `scripts/agent-setup.sh`. Use Node.js 26.15.0 from `.nvmrc` and pnpm via Corepack. Use PostgreSQL 18 or newer. Set `DATABASE_URL` to a scratch development database and `DATABASE_URL_TEST` to a separate test database. Run `pnpm db:migrate` for the lab. Install Chromium with `pnpm --filter @startodel/web exec playwright install chromium` and ask the machine owner for any missing system libraries. To use an existing installation, set `CHROME` to the absolute path of its executable.

The Runner bootstrap tests in `pnpm test` use `python3` (CPython 3.10 or newer on Linux) for fixed fixtures. The Runner image itself needs only Node.js. The Python sandbox uses a separate pinned image.

`pnpm db:migrate` runs `packages/db/migrate.mjs`. On failure it prints the database error message, code and detail. It does not print the connection string.

## Development lab

`pnpm dev`, `pnpm db:migrate` and `pnpm lab:seed` use `DATABASE_URL`. For the seed, use a local scratch database named `startodel_lab`, another name ending in `_lab`, or the existing development name `startodel`. Give the test database a different name. Both `pnpm test` (including its app build and HTTP suite) and `pnpm shots` use `DATABASE_URL_TEST`.

After `pnpm db:migrate`, run `pnpm lab:seed`. It prints the paths of the Russian and English Public Tracks, the author's Public Profile and the learner's Enrollment. Each Track follows three Topics from contour intervals to total ascent. The learner has read the first Russian Lesson and answered its Quiz. Rerunning the seed preserves the Enrollment and its progress.

### Capture one route

`pnpm shot <path> [--width N] [--theme light|dark] [--as guest|learner|owner]` ensures the lab seed exists in `DATABASE_URL`, captures the route and prints the PNG path under `.screenshots/shot/`. The defaults are 1440px, light, and guest. For example:

```sh
pnpm shot /ru/t/lab-gorizontali --width 390 --theme dark --as learner
pnpm shot /t/lab-contours --as owner
pnpm shot /ru/tracks/lab-gorizontali --as learner --cascade
```

The helper starts a temporary server using the existing production build. With no build, or with `--dev`, it renders the current source in development mode. Use `--dev` after a UI edit or rebuild with `pnpm build` to check the production rendering. `--cascade` uses the development stylesheets and reports equal-specificity ties across files at the requested width. Authenticated captures use the lab accounts and a local test sign-in provider.

## Browser screenshots

Set `DATABASE_URL_TEST` to a dedicated PostgreSQL test database. Its name must end in `_test`, or match `SCREENSHOT_DB_NAME` exactly. From the workspace root, prepare the database, browser and app:

```sh
DATABASE_URL="$DATABASE_URL_TEST" pnpm db:migrate
pnpm --filter @startodel/web exec playwright install chromium
pnpm build
pnpm shots --signin
```

Run `pnpm shots` from the root or `apps/web`. Use `pnpm shots --google-signin --deterministic` for the Google sign-in, Settings and Privacy Policy screens in `.screenshots/google-signin/`. Pass one of `--story`, `--home-refresh`, `--google-signin`, `--signin`, `--onboarding`, `--oauth`, `--progress`, `--dashboard`, `--lesson-blocks`, `--code-run` or `--overlay` for a single flow. Use `pnpm shots --track-exercise --deterministic` for the Track list and the Exercise page in both languages at 1440px and 390px. The `--dashboard` flow captures the Russian dashboard and its Review showcase at 1440, 1024 and 390 pixels in both themes. The `--home-refresh` flow checks the Landing at 1440px and 390px in both languages and themes. It switches subjects, answers each Quiz, checks the Track Graph and saves screenshots under `.screenshots/home-redesign/`. Omit the selector for the full product walkthrough. The overlay flow captures `/overlay` at 1920×1080. The harness starts its own server on a free loopback port. Add `--cascade` to audit the development build alongside `pnpm dev` using a separate Nuxt build directory.

Use `pnpm shots --editor --deterministic` to capture a TypeScript hover, completion list and diagnostic in both themes at 1440px and 390px.

Use `pnpm shots --exercise-check --deterministic` to capture the Solve panel, revealed hints and failing and passing Checks at 390px and 1440px in both themes. The app talks to the loopback Runner fixture.

Use `pnpm shots --code-run --deterministic` to capture a single runnable Code Block and a group in the showcase, plus annotated single-file and group specimens and a group in the Lesson reader, at 1440px and 390px in both themes. Both this flow and the full walkthrough capture the Russian and English Code Block preview, the open panel before Run and the result with Code Notes at both widths. At 1440px they also capture the open `run-only` and `edit-code` panels in both languages. They check that Run and toggling Code Notes keep the next Block in place in all three modes. The showcase supplies sample output. The Lesson sends both files to the loopback fixture in `apps/web/test/fake-runner.ts`, which returns sample output without executing the code.

Use `pnpm shots --topic-header` to capture the Public Track syllabus and the opened Topic with its Mastery popover closed and open, in Russian and English at 1280px and 390px.

The `--story` flow captures the product case in Russian at 390px and 1440px in both themes, and in English at 1440px in light mode, under `.screenshots/story/`.

The development server is not a reliable screenshot target. A development render of `/overlay` was 1104px tall in a 1080px frame, so the production fit check fails there. The fast loop is one `pnpm build`, then `pnpm shots` with a single flow. `pnpm shots` reuses `apps/web/.output` and does not rebuild. Run `pnpm build` again only after a change to the app. `pnpm shots --overlay` is the shortest flow. `pnpm shots --deterministic` is the full walk. Run that before a pull request. The provider-only sign-in page is part of `pnpm shots --signin` after the production build, because development always captures mail.

Pictures go to `.screenshots/` in the workspace root. Set `SCREENSHOT_DIR` to compare two builds in separate directories. Add `--deterministic` to fix displayed URLs, fixture identities and Practice Quiz order, or set `SCREENSHOT_SEED` to choose a different repeatable order. Use `CHROME` to select an installed Chromium executable.

## Static files

Files in `apps/web/public/` do not pass through `apps/web/server/middleware/00.cache.ts`. Set cache headers for them in `routeRules` in `apps/web/nuxt.config.ts`.
