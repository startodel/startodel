# Design system migration

Every product page now uses Signal. This record maps the completed migration steps to their routes, layouts and showcase screens.

Each page has a mock screen in the showcase under `/design/screens`. The page and its mock screen render the same shared `Ui*` components: the page passes the Owner's data and the mock screen passes sample data from `components/showcase/sample.ts`. A mock screen proves the layout and the states of a page, not the data wiring. See [ADR 0020](../adr/0020-shared-screen-components.md).

Read [the design concept](CONCEPT.md), [ADR 0017](../adr/0017-design-system.md) and [ADR 0020](../adr/0020-shared-screen-components.md) first.

## Product page rules

- Every product page renders inside `UiRoot` and uses only `Ui*` components and `--s-*` tokens.
- Pages and mock screens carry no styles of their own. Neither has a `<style>` block. The composition of a screen lives in a shared component in `components/ui/`, which the page and its mock screen both render. They may compose the layout helpers of `base.css` (`s-stack`, `s-split`, `s-cluster`, `s-columns`) and set `--s-gap` inline.
- The page keeps the requests, error handling, redirects, head tags and polling. The shared component takes data through props and reports actions through events. Its static copy comes from the message catalogs, so the mock screen supplies data only.
- A mock screen shows what the product has. A state worth reviewing, such as a failed request or an empty list, is a state of the mock screen that renders the page's components.
- Keep every user-facing string in `ru.json` and `en.json`. The Progress specimen uses localized sample content. Other screens may use English sample text. Use the Russian terms in [CONTEXT.md](../CONTEXT.md#russian-ui-terms).
- Link to app pages with `NuxtLinkLocale`. Components that take a link accept a `LinkTarget` and render it that way.
- Keep the content safety rules of [ADR 0014](../adr/0014-review-practice-and-ui-answers.md). `UiProse`, `UiCodeBlock`, `UiResourceLink` and `UiVideoEmbed` call the same `renderMarkdown`, `codeTokens`, `httpUrl` and `youtubeEmbed` utilities as the components they replace. `apps/web/test/rendering.test.ts` covers those utilities and stays as it is.

## Style rules that keep development and production identical

The development server and the production build emit the same stylesheets in a different order. Two rules of equal specificity from different files can therefore swap. This caused a real defect: text inputs in the production showcase had a second border and a white background, because a global rule in `app.vue` tied with the reset and won only in production.

Styles are ranked by specificity, never by order:

| Tier                            | Selector form                             | Specificity | Where                     |
| ------------------------------- | ----------------------------------------- | ----------- | ------------------------- |
| Element reset                   | `:where(.s-root) button`                  | (0,0,1)     | `reset.css`               |
| Shared classes                  | `:where(.s-root) .s-stack`                | (0,1,0)     | `base.css`                |
| Component rules                 | scoped `.s-card`, or `.s-root .s-control` | (0,2,0)     | components, `control.css` |
| A parent placing a child's root | `.s-shell .s-shell__tabs`                 | (0,3,0)     | the parent component      |

Follow the same form in new code. A parent that styles the root element of a child component must name its own block first, as in the last row.

`apps/web/test/cascade.mjs` finds any pair of rules that still depends on order. Run it against the development server after changes to page or component styles:

```sh
node apps/web/test/cascade.mjs http://localhost:3000 /design/components /settings
```

It needs Playwright and Chrome, which are not dependencies of the repository. Set `PLAYWRIGHT_MODULE` and `CHROME` to their paths. To exercise the product routes with seeded Track, Lesson, Grill and Review data, run `node apps/web/test/screenshots.mjs --cascade` with `DATABASE_URL_TEST` set to the local `startodel_test` database. It starts the development server, signs in through the local OAuth fixture and checks both 390px and 1440px, including the guest Landing after clearing the Session.

## Step 0. Layouts

The three layouts each render `UiRoot` once. It hosts the theme, toasts and overlay layer `#s-layer`.

| Layout  | Built from      | Mock                                                 | Data it needs                                                                                                 |
| ------- | --------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `app`   | `UiAppShell`    | `components/showcase/App.vue`                        | The User from the Session, the Track list from `/api/tracks`, the due count from `/api/dashboard`, and logout |
| `site`  | `UiSiteLayout`  | `components/showcase/Site.vue`                       | The Session, to choose between “Sign in” and “Dashboard”                                                      |
| `focus` | `UiFocusLayout` | the Sign-in, Onboarding, Connect and Consent screens | The User from the Session                                                                                     |

Each product page selects its layout with `definePageMeta({ layout: "app" })`. `UiAppShell` sets `--s-sticky-top`, which sticky elements inside a page use as their offset.

## Step 1 to 11. Pages

The order goes from pages with the least data and risk to the ones with the most. Each row names the mock screen, the shared components that the page and the mock screen both render, and the components replaced during the migration.

| #   | Route                                                                     | Layout  | Mock screen                                | Page and mock screen render                                                           | Replaces                                                                                                                                                                             |
| --- | ------------------------------------------------------------------------- | ------- | ------------------------------------------ | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | `/terms`, `/rules`                                                        | `site`  | `legal`                                    | `UiLegalDocument`                                                                     | `LegalDocument` → `UiDocument`                                                                                                                                                       |
| 2   | `/`                                                                       | `site`  | `landing`                                  | `UiLanding`                                                                           | page markup                                                                                                                                                                          |
| 3   | `/settings`                                                               | `app`   | `settings`                                 | `UiSettings` with `UiConnectedApps`, `UiSignInMethods` and `UiMcpTokens` in its slots | `McpTokens` → `UiTable`, `UiCopyField`, `UiModal`; `LanguageSwitcher` → `UiLanguageSwitcher`                                                                                         |
| 4   | `/onboarding`, `/onboarding/connect`                                      | `focus` | `onboarding`, `connect`                    | `UiQuestionnaire`; `UiConnectAgent`                                                   | `AgentConfig` → `UiTabs`, `UiCodeBlock`, `UiCopyField`; `AgentPrompt` → `UiAgentPrompt`                                                                                              |
| 5   | `/dashboard`                                                              | `app`   | `dashboard`                                | `UiDashboardOverview`                                                                 | `NextStep` → `UiNextUp`; Track rows → `UiTrackStrip`                                                                                                                                 |
| 6   | `/progress`                                                               | `app`   | `progress`                                 | `UiProgressOverview`                                                                  | page and specimen share `UiProgressOverview`, `UiProgressSummary` and `UiProgressTopics`                                                                                             |
| 7   | `/reviews`, `/reviews/[topicId]/practice`                                 | `app`   | `reviews`                                  | `UiReviewsOverview`; `UiPractice` around `UiQuiz`                                     | `QuestionChoices` → `UiQuiz`; rows → `UiReviewCard`                                                                                                                                  |
| 8   | `/lessons/[id]`                                                           | `app`   | `lesson`                                   | `UiLessonReader`, `UiLessonEnd`                                                       | `LessonContent`, `LessonMarkdown`, `LessonCode`, `LessonQuiz` → `UiLessonBlock` with `UiProse`, `UiCodeBlock`, `UiCallout`, `UiResourceLink`, `UiVideoEmbed`, `UiQuiz`, `UiExercise` |
| 9   | `/tracks/[slug]`, `/topics/[id]`                                          | `app`   | `track`                                    | `UiTrackOverview`, `UiTrackVisibility`; `UiTopicOverview`                             | `TrackGraph.client` → `UiTrackBoard`; `TopicPanel` → `UiTopicCard`, `UiLessonList`; `TrackVisibility` → `UiModal` with `UiCheckbox`                                                  |
| 10  | `/grills`, `/grills/[id]`                                                 | `app`   | `grill`                                    | `UiGrillRow`; `UiGrillBench`, `UiGrillAnswer`, `UiGrillJudgment`                      | list and specimen share `UiGrillRow` for the date, title and status. Session and specimen share `UiGrillBench`, `UiGrillAnswer`, `UiGrillJudgment` and `UiGrillSummary`              |
| 11  | `/u/[login]`, `/u/[login]/[slug]`, `/u/[login]/[slug]/lessons/[lessonId]` | `site`  | `public-profile`, `public-track`, `lesson` | `UiPublicProfile`; `UiPublicTrack`; `UiLessonReader`                                  | `ForkedFrom` → `UiForkedFrom`; page markup → `UiTrackMap` with `outline`, `UiForkButton`, `UiTrackCard`, `UiLessonList`                                                              |
| 12  | `/signin`, `/signin/link`                                                 | `focus` | `signin`                                   | `UiSignInPanel`                                                                       | The page and specimen share `UiSignInPanel` for the email and GitHub-only states. Settings uses `UiSignInMethods`.                                                                   |

Notes for single steps:

- **Step 1.** `UiLegalDocument` frames `UiDocument` and places the language switch beside it, because each language has its own text.
- **Step 2.** `UiLanding` holds all five sections and their copy. The landing mock is the signed-out page. Anonymous visitors see it at `/` or `/ru`. Signed-in visitors go to their localized Dashboard. Legacy `/login` links redirect.
- **Step 3.** `UiSettings` owns the groups, their headings and the interface controls. `UiSettingsGroup`, `UiSettingsRow` and `UiProfileSummary` carry its parts. The page fills the Connections, Sign-in Methods and MCP Token slots, because those lists come from its requests. The plaintext MCP Token is shown once, in the `UiCopyField` of `UiMcpTokens`. Keep it out of logs and out of any stored state.
- **Step 5.** `UiDashboardOverview` renders the header, the Next Step, the Track rows, the latest Activity and the review aside. `UiDueList`, `UiTrackRows`, `UiReviewSchedule` and `UiActivityTimeline` carry its parts. The page works out the Next Step and passes it as data.
- **Step 6.** Progress and its specimen both fill the app shell’s content width. The page supplies Owner data and the specimen supplies localized sample data to the same screen. Track strips use prerequisite order. The Topic table sorts the entire catalog before pagination and keeps unscheduled reviews last in either direction. Set `PROGRESS_SCREENSHOT_DIR` when running the cascade audit to capture both screens in English and Russian at 390px and 1440px. After `pnpm build`, `node apps/web/test/screenshots.mjs --progress` repeats the browser checks against the production build.
- **Step 7 and 8.** `UiQuiz` receives questions and options only. The correct option and the explanation arrive in the `result` prop after submission. `UiExercise` receives the solution only after `reveal`. Do not preload either. These bindings stay in the page files: the practice page puts its `UiQuiz` in the default slot of `UiPractice`, and the Lesson page fills the `quiz` and `exercise` slots of `UiLessonReader`. A reader without those slots renders both in their read-only form.
- **Step 7.** `UiReviewsOverview` renders the queue with `UiReviewCard`, the upcoming table and `UiReviewSchedule`. `UiPractice` frames a Practice Quiz and shows `UiPracticeOutcome` after submission. The server shuffles the questions of a Practice Quiz, so two screenshots of the practice page match only when the order happens to repeat.
- **Step 8.** `UiLessonReader` renders the header, the outline and the Blocks of the private and the public Lesson. `UiLessonEnd` holds the read button and the links to the neighbouring Lessons.
- **Step 9.** `UiTrackOverview` renders the Track header, the board, the selected Topic and the menu. `UiTrackVisibility` is the dialog that publishes or closes a Track, and the page keeps the request and the Terms Acceptance. `UiTopicOverview` is the Topic page. `UiTrackBoard` and `UiTrackMap` share `boardModel()` in `components/ui/board.ts`, so the interactive board and the server-rendered board are identical. `@vue-flow/core` and `@dagrejs/dagre` stay. The board falls back to `UiTrackList` in a narrow container.
- **Step 10.** The Grill session and specimen center the entire `UiGrillBench` within the shell. The `--s-bench-measure` token caps the column at 54rem on desktop. It fills the available width at 390px. The header, progress strip, answer form and navigation share its edges.
- **Step 11.** `UiPublicTrack` takes the viewer (`owner`, `learner` or `guest`) and the Public Forks as data and renders the actions, the Forked From line and the paged list itself. The page keeps the request, the head tags and the Fork. A Public Track has no Mastery, so `UiPublicTrack` passes `outline` to `UiTrackMap`. The public Lesson renders `UiLessonReader` without the `quiz` and `exercise` slots, so the Quiz and Exercise appear in their read-only form.

### Progress metrics

The summary counts mastered Topics using the Track completion rule and counts Grill answers across all sessions. The assessment panel counts Grill judgments and review results from the last 30 days. A Grill judgment that schedules a review contributes one assessment.

For reviews completed during those 30 days, the on-time percentage counts those completed on or before the scheduled UTC date, among completions with a known prior due date. The first result for an unscheduled Topic starts its schedule. Existing ReviewItems retain the next due date only. Migration 0010 preserves identifiable latest review results for the assessment panel. Timeliness can be measured from the next scheduled review onward.

### Where derived data comes from

A mock screen shows only what its page shows. Some elements have no field of their own in a handler's response. The page or the shared component derives them as follows.

| Screen             | Element                                                          | Current source                                                                                                               |
| ------------------ | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Dashboard          | One cell per Topic in `UiTrackStrip`                             | `/api/progress` supplies Topic Mastery, Track membership and prerequisite edges.                                             |
| Dashboard, Reviews | `UiLeitnerRack` counts per Review Box, `UiWeekStrip` due per day | `useReviewSchedule` derives both from the ReviewItems of `/api/reviews`, which carry the Review Box and the due date.        |
| Dashboard          | Recent Activity                                                  | `/api/progress` returns Activity. `/api/dashboard` does not, so the page requests both.                                      |
| Connect            | “Waiting” and “Connected” states                                 | `/api/mcp-tokens` returns when each MCP Token was last used. There is no push, so the page has to ask again.                 |
| Public Track       | Paged list of Public Forks                                       | The public Track response returns every Public Fork in one list. `UiPublicTrack` pages it on the client with `UiPagination`. |
| Settings           | Theme and language controls                                      | Both are client-side: the `startodel-theme` cookie and the locale route.                                                     |

## Step 12. Cleanup

The default layout, the global styles from `app.vue` and the superseded components in the table above have been removed. Nuxt keys pages by route path so moving between Public Tracks, Lessons or languages reloads the matching data and metadata.

The design entry point imports `reset.css` for element defaults. `UiRoot` retains `.s-root` and the overlay layer. Nuxt’s standalone error view renders outside this boundary. Every product page under `app/pages/` selects a Signal layout and participates in the colour, font and control checks. The showcase has its own roots and specimens.

## Checklist for each page

- The page and its mock screen render the same shared components and neither has a `<style>` block.
- The page matches its mock screen at 390 and 1440 pixels, in the light and the dark theme, under `/` and `/ru`.
- Loading, empty and error states use `UiSkeletonList`, `UiEmptyState` and `UiNotice`.
- Every state is carried by a shape and a word, not by colour alone.
- Keyboard: every action is reachable, the focus ring is visible, and overlays return focus.
- `pnpm check`, `pnpm test` and `pnpm build` pass.
- `apps/web/test/cascade.mjs` reports no order-dependent declarations for the page.
- The page looks the same in `pnpm dev` and in the production build.

Onboarding is two focus pages with a `UiFocusHeader` each. `UiQuestionnaire` asks the Onboarding Questionnaire as one form of three `UiQuestion` parts in plain words: goals, what the learner already knows, and the grade as a statement about experience. Notes and years stay folded. It checks the answers, lists what is missing in `UiFormErrors` and emits them; the page saves. `UiConnectAgent` offers Claude, ChatGPT or another agent, shows the MCP URL and the client's `UiSteps`, and waits for a Connection. A personal MCP Token is folded under “Another agent” for a client that cannot sign in through a browser. Once connected it shows the first prompt. `UiFocusLayout` shows the signed-in User, so the focus layout and its screens have no styles. The `onboarding` and `connect` screens render the same components with sample data.

`UiConsentPanel` asks one question with two answers, states what the app can do and where the browser returns, and warns that the name is the app's own claim.

`UiSignInPanel` owns every state of Sign-in: the email form with GitHub below it, the code step, its failures, the page a sign-in link opens, and GitHub alone when email delivery is not configured. `UiEmailChallenge` takes the code through `UiCodeInput` and submits it on the sixth digit. A wrong code is an error on the field. A rate limit or a dead Email Challenge is a notice with the next action. The `signin` screen has one state for each.

Run `node apps/web/test/screenshots.mjs --signin --cascade` for the Sign-in flow at 390px and 1440px. After `pnpm build`, run with `--signin` to exercise code and link sign-in in the browser, capture both rendered emails, and check the GitHub-only page on a production server without SMTP. Set `SCREENSHOT_DIR` for the output directory.

The focus-layout `/consent` route and `/design/screens/consent` share the consent panel. Settings and its specimen share the Connected apps list. Run `node apps/web/test/screenshots.mjs --oauth` for English and Russian screenshots and add `--cascade` for the two-width audit.
