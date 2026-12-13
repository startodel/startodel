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

For the browser and test database setup, see [Browser screenshots](../../CONTRIBUTING.md#browser-screenshots). Run `pnpm shots --cascade` to exercise the product routes with seeded Track, Lesson, Grill and Review data. It starts a separate development server, signs in through the local OAuth fixture and checks both 390px and 1440px, including the guest Landing after clearing the Session.

## Step 0. Layouts

The layouts each render `UiRoot` once. It hosts the theme, toasts and overlay layer `#s-layer`. `overlay` is the capture plate and has no chrome. See [ADR 0022](../adr/0022-stream-overlay-layout.md).

| Layout    | Built from      | Mock                                                 | Data it needs                                                                                                 |
| --------- | --------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `app`     | `UiAppShell`    | `components/showcase/App.vue`                        | The User from the Session, the Track list from `/api/tracks`, the due count from `/api/dashboard`, and logout |
| `site`    | `UiSiteLayout`  | `components/showcase/Site.vue`                       | The Session, to choose between “Sign in” and “Dashboard”                                                      |
| `focus`   | `UiFocusLayout` | the Sign-in, Onboarding, Connect and Consent screens | The User from the Session                                                                                     |
| `overlay` | `UiRoot` only   | `components/showcase/screens/Overlay.vue`            | None. The pitch, goal and roadmap come from the `overlay` catalog                                             |

Each product page selects its layout with `definePageMeta({ layout: "app" })`. `UiAppShell` sets `--s-sticky-top`, which sticky elements inside a page use as their offset.

## Migrated routes

### `/flags`

The `app` layout and the `flags` showcase screen share `UiFeedbackInbox`. The Lesson reader uses `UiBlockComments` for the reader’s own flags at Lesson and Block level.

### `/terms`

- Step 1 · `site` layout · `legal` screen
- Shared components — `UiLegalDocument`
- Migration — `LegalDocument` → `UiDocument`

### `/privacy`

- Step 1 · `site` layout · `legal` screen
- Shared components — `UiLegalDocument`
- Migration — `LegalDocument` → `UiDocument`

### `/rules`

- Step 1 · `site` layout · `legal` screen
- Shared components — `UiLegalDocument`
- Migration — `LegalDocument` → `UiDocument`

### `/`

- Step 2 · `site` layout · `landing` screen
- Shared components — `UiLanding`, built from `UiChapter`, `UiFacts`, `UiExhibit` and `UiMasteryScale`
- Migration — page markup

### `/story` and `/ru/story`

- `site` layout · `story` screen · `UiStory`
- Seven numbered chapters cover the launch, the user’s task, Nick’s role, the learning workflow, early users, the proposed team pilot and contact. The development and usage figures are dated snapshots. The usage figures exclude the Platform Owner. Their definitions are available in a disclosure in chapter 05.
- Chapter 02 opens with the developer and team cards. Chapter 03 follows with Nick’s role, the audit field rename from PR #289 and the development snapshot. The field diff opens on request. Exhibits 02.1 and 02.2 then resume chapter 02 with the public MCP endpoint, a copyable prompt and six sample stacks. Chapter 04 shows a sample Topic at Mastery level 1 in Review Box 0 and the Block Audit finding that keeps invite access closed.
- `pnpm shots --story --deterministic` captures the public routes under `.screenshots/story/` and checks both languages and themes at 320, 375, 390, 430, 768 and 1440px. The same run exports the expanded chapter text to `.screenshots/story-copy.txt` and the five Russian light-theme exhibit crops to `.screenshots/story-exhibits/`.

### `/settings`

- Step 3 · `app` layout · `settings` screen
- Shared components — `UiSettings` with `UiConnections`, `UiSignInMethods` and `UiPublicProfileSettings` in its slots
- `UiConnections` lists OAuth apps and active personal MCP Tokens together by creation date, newest first. Each row uses `UiAgentIdentity`. Token revocation requires confirmation.
- Migration — `LanguageSwitcher` → `UiLanguageSwitcher`

### `/settings/connect`

- `app` layout · `connect` screen, “From Settings”, “Personal token created” and “New connection from Settings” states
- Both the empty and populated Connections list link here. `UiConnectAgent` opens at the client picker, keeps Advanced available and confirms newly connected agents. The return action leads to Settings.

### `/onboarding`

- Step 4 · `focus` layout · `onboarding` screen
- Shared components — `UiQuestionnaire`
- Migration — Questionnaire controls

### `/onboarding/connect`

- Step 4 · `focus` layout · `connect` screen
- Shared components — `UiConnectAgent`
- Migration — `AgentConfig` → `UiTabs`, `UiCodeBlock`, `UiCopyField`. `AgentPrompt` → `UiAgentPrompt`.

### `/dashboard`

- Step 5 · `app` layout · `dashboard` screen
- Shared components — `UiDashboardOverview`
- Migration — `NextStep` → `UiNextUp`; Track rows → `UiTrackStrip`

### `/progress`

- Step 6 · `app` layout · `progress` screen
- Shared components — `UiProgressOverview`
- Migration — page and specimen share `UiProgressOverview`, `UiProgressSummary` and `UiProgressTopics`

### `/reviews`

- Step 7 · `app` layout · `reviews` screen
- Shared components — `UiReviewsOverview`
- Migration — Review rows → `UiReviewCard`.

### `/reviews/[topicId]/practice`

- Step 7 · `app` layout · `reviews` screen
- Shared components — `UiPractice` around `UiQuiz`
- Migration — `QuestionChoices` → `UiQuiz`.

### `/lessons/[id]`

- Step 8 · `app` layout · `lesson` screen
- Shared components — `UiLessonReader`, `UiLessonQuizResult`, `UiLessonEnd`
- Migration — `LessonContent`, `LessonMarkdown`, `LessonCode`, `LessonQuiz` → `UiLessonBlock` with `UiProse`, `UiCodeBlock`, `UiCallout`, `UiResourceLink`, `UiVideoEmbed`, `UiQuiz`, `UiExercise`

### `/tracks/[slug]`

- Step 9 · `app` layout · `track` screen
- Shared components — `UiTrackOverview`, `UiTrackVisibility`, `UiTrackNavigation` and `UiTrackAuthorSummary`. The Owner sees the navigation below the heading and the summary cards after the board, selected Topic and Sources.
- Migration — `TrackGraph.client` → `UiTrackBoard`. `TrackVisibility` → `UiModal` with `UiCheckbox`.

### Owner’s Track subpages

| Route                      | Layout | Showcase screen and state         | Content                                   |
| -------------------------- | ------ | --------------------------------- | ----------------------------------------- |
| `/tracks/[slug]/audit`     | `app`  | `track` · audit                   | `UiContentAudit`                          |
| `/tracks/[slug]/analytics` | `app`  | `analytics` · overview or learner | `UiAuthorAnalytics`, `UiLearnerAnalytics` |
| `/tracks/[slug]/codes`     | `app`  | `track` · codes                   | `UiInviteCodes`                           |

Each subpage uses `UiTrackNavigation` with the Track title linked back to the board. The Analytics page opens a learner’s detail with `?learner=<enrollmentId>`.

### `/topics/[id]`

- Step 9 · `app` layout · `track` screen
- Shared components — `UiTopicOverview`
- Migration — `TopicPanel` → `UiTopicCard` and `UiLessonList`.

### `/grills`

- Step 10 · `app` layout · `grill` screen
- Shared components — `UiGrillRow`
- Migration — The list shares the date, title and status in `UiGrillRow`.

### `/grills/[id]`

- Step 10 · `app` layout · `grill` screen
- Shared components — `UiGrillBench`, `UiGrillAnswer`, `UiGrillJudgment`
- Migration — The session shares the bench, answer, judgment and summary.

### `/u/[handle]`

- Step 11 · `site` layout · `public-profile` screen
- Shared components — `UiPublicProfile`
- Migration — Profile markup → `UiPublicProfile` and `UiTrackCard`.

### `/t/[slug]`

- Step 11 · `site` layout · `public-track` screen
- Shared components — `UiPublicTrack`, built from `UiCover`, `UiChapter`, `UiFacts`, `UiExhibit`, `UiChecklist`, `UiShare` and `UiStickyAction`
- Migration — The outline uses `UiTrackMap`, with `UiEnrollButton` and `UiLessonList`.

### `/t/[slug]/lessons/[lessonId]`

- Step 11 · `site` layout · `lesson` screen
- Shared components — `UiLessonReader`
- Migration — Lesson markup → `UiLessonReader`.

### `/overlay`

- Step 13 · `overlay` layout · `overlay` screen
- Shared components — `UiStreamOverlay`
- The page is public and has no header, footer or navigation, so it can be captured at 1920×1080. Copy is in the `overlay` catalog. `pnpm shots --overlay --deterministic` writes `.screenshots/overlay-ru-1920.png` and `.screenshots/overlay-en-1920.png`.

### `/signin`

- Step 12 · `focus` layout · `signin` screen
- Shared components — `UiSignInPanel`
- Migration — The page and specimen share `UiSignInPanel` for the email and provider-only states. Settings uses `UiSignInMethods`.

### `/signin/link`

- Step 12 · `focus` layout · `signin` screen
- Shared components — `UiSignInPanel`
- Migration — The page and specimen share `UiSignInPanel` for the email and provider-only states. Settings uses `UiSignInMethods`.

### Migration notes

- **Step 1.** `UiLegalDocument` frames `UiDocument` and places the language switch beside it, because each language has its own text.
- **Step 2.** `UiLanding` is one story in numbered chapters, built from `UiChapter`, `UiFacts` and `UiExhibit` ([ADR 0033](../adr/0033-story-pages.md)). Its sample Topic goes from the example Track Graph through a local Lesson and Quiz to its Mastery and its Review. A correct answer raises the sample Topic’s Mastery in every exhibit. The ready Track is read through the public catalog. The landing mock is the signed-out page. Anonymous visitors see it at `/` or `/ru`. Signed-in visitors go to their localized Dashboard. Legacy `/login` links redirect.
- **Step 3.** `UiSettings` owns the groups, their headings and the interface controls. `UiSettingsGroup`, `UiSettingsRow` and `UiProfileSummary` carry its parts. The page fills the Connections, Sign-in Methods and Public Profile slots from its requests. After token creation, Advanced in `UiConnectAgent` shows the plaintext once in a `UiCopyField`. Keep it out of logs and out of any stored state.
- **Step 5.** `UiDashboardOverview` renders the header, the Next Step, the Track rows, the latest Activity and the review aside. `UiDueList`, `UiTrackRows`, `UiReviewSchedule` and `UiActivityTimeline` carry its parts. The page works out the Next Step and passes it as data.
- **Step 6.** Progress and its specimen both fill the app shell’s content width. The page supplies Owner data and the specimen supplies localized sample data to the same screen. Track strips use prerequisite order. The Topic table sorts the entire catalog before pagination and keeps unscheduled reviews last in either direction. Set `PROGRESS_SCREENSHOT_DIR` when running the cascade audit to capture both screens in English and Russian at 390px and 1440px. After `pnpm build`, `node apps/web/test/screenshots.mjs --progress` repeats the browser checks against the production build.
- **Steps 7 and 8, original migration.** `UiQuiz` initially received only questions and options. Its `result` prop supplied the correct options and explanations after the learner submitted the whole Quiz.
- **Steps 7 and 8, current bindings.** Lesson and Practice Quizzes start with prompts, optional code and options. `UiQuizSession` checks one answer at a time and `UiQuiz` shows the correct option and any explanation for that turn. A turn check saves no Quiz Attempt. When the final Lesson question’s check succeeds, `UiQuizSession` emits `finish` automatically. The Lesson page submits all responses together with one submission ID for the Block’s Quiz Attempt. Retry after a delivery failure reuses that ID. Starting over from the result card uses a fresh ID. `UiLessonQuizResult` places the result label above a single card divided into read-only `UiQuiz` rows, with Confidence and a Markdown explanation in a small secondary note below the options. The result label and Lesson end footer use the recorded score. On reload, a missing snapshot or any Question Hash mismatch in the Original Language reduces the card to its label, collapsed current prompts and retry button. A failed Quiz Attempt opens the missed and unknown answers. A passing Quiz Attempt starts with every row collapsed. A secondary retry button follows the card. [ADR 0014](../adr/0014-review-practice-and-ui-answers.md) · [ADR 0042](../adr/0042-quiz-answer-signals.md)
- The Practice page renders `UiPracticeQuiz` inside `UiPractice`. The Lesson page fills the `quiz` and `exercise` slots of `UiLessonReader` and fetches the Exercise solution on `reveal`. A reader without those slots renders both in their read-only form.
- **Step 7.** `UiReviewsOverview` renders the queue with `UiReviewCard`, the upcoming table and `UiReviewSchedule`. The strip and overdue markers use the day and time zone of the displayed queue. `UiPractice` frames a Practice Quiz and shows `UiPracticeOutcome` after submission. Use `--deterministic` to repeat the Practice Quiz question order across screenshot runs.
- **Step 8.** `UiLessonReader` renders the header, the outline, Blocks and glossary of the private and the public Lesson. Above 56rem of main content width, the desktop index sits beside the reading column. At up to 56rem, Lessons with four or more Blocks offer a sticky menu of Block titles. Escape restores the trigger and selecting a Block moves focus to it. The first occurrence of each Term opens a shared `UiPopover`. The SSR definition list precedes the end actions. [ADR 0038](../adr/0038-lesson-terms.md) `UiLessonEnd` keeps a quiet link back to the Topic. Next continues reading. Its destination is shown on a separate line and a due Review has a secondary control. Both actions mark an unread Lesson read. The hint aligns with Next below the action row. On narrow screens it sits directly below Next, followed by the due Review and the link back to the Topic. A read Lesson shows its status and any Quiz or Topic detail. [ADR 0040](../adr/0040-active-track-next-step.md)
- **Step 9.** `UiTrackOverview` renders the Track header, the board, the selected Topic and the menu. The header shows the description’s lead in full in the Track’s displayed language. `UiTrackVisibility` is the dialog that publishes or closes a Track, and the page keeps the request and the Terms Acceptance. `UiTopicOverview` is the Topic page. `UiTrackBoard` and `UiTrackMap` share `boardModel()` in `ui-types/board.ts`, so the interactive board and the server-rendered board are identical. `@vue-flow/core` and `@dagrejs/dagre` stay. The board falls back to `UiTrackList` in a narrow container.
- **Step 10.** The Grill session and specimen center the entire `UiGrillBench` within the shell. The `--s-bench-measure` token caps the column at 54rem on desktop. It fills the available width at 390px. The header, progress strip, answer form and navigation share its edges.
- **Step 11.** `UiPublicTrack` takes the viewer (`owner`, `learner` or `guest`) as data and renders the actions itself. The page keeps the request, the head tags and the Enrollment. A Public Track has no Mastery. Its route uses `UiTrackMap` above 40rem and `UiTrackList` with direct programme links at narrower widths. Both receive `outline`. The screen is a story ([ADR 0034](../adr/0034-public-track-story.md)): a cover, the chapters in `components/ui/public-track/` and a colophon, with one action in the cover, at the bottom edge and in the last chapter. The public Lesson renders `UiLessonReader` without the `quiz` and `exercise` slots, so the Quiz and Exercise appear in their read-only form.

### Progress metrics

The summary counts mastered Topics using the Track completion rule and counts Grill answers across all sessions. The assessment panel counts Grill judgments and review results from the last 30 days. A Grill judgment that schedules a review contributes one assessment.

For reviews completed during those 30 days, the on-time percentage counts those completed on or before the scheduled UTC date, among completions with a known prior due date. The first result for an unscheduled Topic starts its schedule. Existing ReviewItems retain the next due date only. Migration 0010 preserves identifiable latest review results for the assessment panel. Timeliness can be measured from the next scheduled review onward.

### Where derived data comes from

A mock screen shows only what its page shows. Some elements have no field of their own in a handler's response. The page or the shared component derives them as follows.

| Screen             | Element                                                          | Current source                                                                                                        |
| ------------------ | ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Dashboard          | One cell per Topic in `UiTrackStrip`                             | `/api/progress` supplies Topic Mastery, Track membership and prerequisite edges.                                      |
| Dashboard, Reviews | `UiLeitnerRack` counts per Review Box, `UiWeekStrip` due per day | `useReviewSchedule` derives both from the ReviewItems of `/api/reviews`, which carry the Review Box and the due date. |
| Dashboard          | Recent Activity                                                  | `/api/progress` returns Activity. `/api/dashboard` does not, so the page requests both.                               |
| Connect            | “Waiting” and “Connected” states                                 | `/api/mcp-tokens` returns when each MCP Token was last used. There is no push, so the page has to ask again.          |
| Settings           | Theme and language controls                                      | Both are client-side: the `startodel-theme` cookie and the locale route.                                              |

## Step 12. Cleanup

The default layout, the global styles from `app.vue` and the superseded components in the route list above have been removed. Nuxt keys pages by route path so moving between Public Tracks, Lessons or languages reloads the matching data and metadata.

The design entry point imports `reset.css` for element defaults. `UiRoot` retains `.s-root` and the overlay layer. The standalone error view also renders inside `UiRoot`. Public 404s keep their payload-free HTML. The build supplies the same base styles and reading face under `/error-assets/`. Every product page under `app/pages/` selects a Signal layout and participates in the colour, font and control checks. The showcase has its own roots and specimens.

## Elevation and Mastery

[ADR 0050](../adr/0050-elevation-and-mastery.md) updates every layout through the shared tokens. The Landing uses the same board model, `UiTrackTrace` and Topic components as the workspace. Its selected Topic drives the inspector. A featured Public Track supplies the first three Topics for the syllabus strip and the complete prerequisite map. The map opens by default for longer programmes. Public outlines show the programme without private Mastery.

The Lesson header, Track Graph and rail use `UiMasteryRing`. `UiAppShell` pairs `UiNavRail` with `UiNavProgramme`. `UiNavAccount` holds theme and account controls. The desktop rail keeps its icons when the panel collapses. On phones `UiTopBar` opens the same programme in a dialog. `UiTrackOverview` and `UiLessonReader` bind their outline while mounted. The programme searches translated Topics and Lessons, shows progress, opens the selected Topic and links to Review. The Track list remains available with its language filter. The Lesson and Track showcase screens use the same binding with sample data. The reading column keeps Block labels above their content at every width. `UiLessonHeader` and `UiLessonLayout` share the reading and index columns. Share ends at the Block edge and Mastery starts at the index. The mobile trail wraps by level. `UiLessonClarity` shows the two supported Lesson Flags before Next. The saved concern and comment survive reload until withdrawal.

Both covers use `bg`. The graph and secondary chapters use `surface`. Topic and Dashboard Track cards use `raised` throughout. Study and display order affect placement only. The outcomes card uses the header of `UiCard` and the copper checks of `UiChecklist`. Each `UiLessonBlock` uses `raised` with its accent confined to the label and icon. The inner Code well uses `code-bg`. See [the colour reference](CONCEPT.md) for all nine kinds and Quiz states.

`UiTrackStrip` and `UiMasteryStats` share the five cell pairs. `UiMasteryRing` and `UiMasteryHistogram` share the contrasting marks. Compare the strip with the rings at [the scales](CONCEPT.md#track-graph-and-mastery) in both showcase languages.

Both graphs share horizontal ports, and the legend uses the Topic icons. The app shell shows full tab labels at 320px and 390px. Dashboard and Review use inline card labels. Progress aligns metric labels, values and hints across each row. Empty values have a localized description. Settings groups place each heading beside its fields when space permits.

## Checklist for each page

- The page and its mock screen render the same shared components and neither has a `<style>` block.
- The page matches its mock screen at 390 and 1440 pixels, in the light and the dark theme, under `/` and `/ru`.
- Loading, empty and error states use `UiSkeletonList`, `UiEmptyState` and `UiNotice`.
- Every state is carried by a shape and a word, not by colour alone.
- Keyboard: every action is reachable, the focus ring is visible, and overlays return focus.
- `pnpm check`, `pnpm test` and `pnpm build` pass.
- `apps/web/test/cascade.mjs` reports no order-dependent declarations for the page.
- The page looks the same in `pnpm dev` and in the production build.

Onboarding is two focus pages with a `UiFocusHeader` each. `UiQuestionnaire` asks the Onboarding Questionnaire as one form of three `UiQuestion` parts in plain words: goals, what the learner already knows, and the grade as a statement about experience. Notes and years stay folded. It checks the answers, lists what is missing in `UiFormErrors` and emits them; the page saves. `UiConnectAgent` offers ChatGPT, Claude, Grok Bot or another agent, shows the MCP URL and the client's `UiSteps`, and waits for a Connection. A personal MCP Token for a CLI or automation is folded under Advanced. Once connected it lists each Connection and offers another, then shows the first prompt. `UiFocusLayout` shows the signed-in User, so the focus layout and its screens have no styles. The `onboarding` and `connect` screens render the same components with sample data.

`UiConsentPanel` asks one question with two answers, states what the app can do and where the browser returns, and warns that the name is the app's own claim.

`UiSignInPanel` owns every state of Sign-in: the email form with the configured providers below it, the code step, its failures, the page a sign-in link opens, and provider buttons when email delivery is unavailable. `UiEmailChallenge` takes the code through `UiCodeInput` and submits it on the sixth digit. A wrong code is an error on the field. A rate limit or a dead Email Challenge is a notice with the next action. The `signin` screen has one state for each.

Run `node apps/web/test/screenshots.mjs --signin --cascade` for the Sign-in flow at 390px and 1440px. After `pnpm build`, run with `--signin` to exercise code and link sign-in in the browser, capture both rendered emails, and check the provider-only page on a production server without SMTP. Set `SCREENSHOT_DIR` for the output directory.

The focus-layout `/consent` route and `/design/screens/consent` share the consent panel. Settings and its specimen share the Connections list. Run `node apps/web/test/screenshots.mjs --oauth` for English and Russian screenshots and add `--cascade` for the two-width audit.

The Owner’s Track board summarizes Content Audit readiness, learner activity and Invite Codes. Audit opens the per-Lesson results, answers at risk and Audit Run history. Analytics opens the cohort and learner details. Codes appears for an Invite Track or a Track with existing codes and opens the issue form and batches. Revocation asks for confirmation. Enrolled learners see only the learning workspace. On an Invite Track, visitors without access see the title, description, author and code field in `UiInviteStory`. Both code components have specimens at `/design/components`.
