# Contributing

Follow the [quick start](README.md#quick-start) to install Node.js, pnpm, and the workspace dependencies. Run commands from the repository root.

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

## Browser screenshots

Set `DATABASE_URL_TEST` to a dedicated PostgreSQL test database. Its name must end in `_test`, or match `SCREENSHOT_DB_NAME` exactly. From the workspace root, prepare the database, browser and app:

```sh
DATABASE_URL="$DATABASE_URL_TEST" pnpm db:migrate
pnpm --filter @startodel/web exec playwright install chromium
pnpm build
pnpm shots --signin
```

Run `pnpm shots` from the root or `apps/web`. Pass one of `--signin`, `--onboarding`, `--oauth`, `--progress`, `--lesson-blocks` or `--overlay` for a single flow. Omit the selector for the full product walkthrough. The overlay flow captures `/overlay` at 1920×1080. The harness starts its own server on a free loopback port. Add `--cascade` to audit the development build alongside `pnpm dev` using a separate Nuxt build directory.

Pictures go to `.screenshots/` in the workspace root. Set `SCREENSHOT_DIR` to compare two builds in separate directories. Add `--deterministic` to fix displayed URLs, fixture identities and Practice Quiz order, or set `SCREENSHOT_SEED` to choose a different repeatable order. Use `CHROME` to select an installed Chromium executable.
