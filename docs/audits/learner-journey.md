# The first learner journey

**18 December 2026 · audited main: `7ab954f3a7ade1e7b5893f5e11f08ee66e77b1db`.** Can a newcomer discover what Startodel does, get in, and finish something useful, with or without their own agent?

**Both paths work.** A new learner went from a shared public Track to its first Lesson, finished three Lessons and solved both Exercises without an agent. A second learner connected a client, created a private Track through MCP, opened its first Lesson from the dashboard, and marked it read. The biggest risks are the handoffs: which door to use before signing in, what to do when an agent connects, and what to do after finishing. Start by improving those doors, not by changing authentication, progression rules or the Lesson reader.

## Walkthrough and evidence

**Live** means signed-out, read-only navigation on startodel.com, in RU and EN, in a 1363 × 936 desktop browser. **Lab** means the production build of the revision above, Chromium, PostgreSQL 19, the repository’s bilingual contour-map fixture and fresh accounts. The no-agent completion used 1440 × 900 in Russian; the agent path and a separate shared-link signup used 390 × 900 in English and Russian respectively. The live deployment SHA was not independently identified. Observations below are not conversion measurements.

| Stage                        | What the learner actually saw or did                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Discover (live)              | The homepage explains Lessons, practice and review with an interactive sample. The RU hero offers “Начать бесплатно” and “Пример урока”; the latter jumps to the demo, not a real Lesson. The public Track and first Lesson links appear near the bottom. The public Node.js Track describes the audience, outcomes, 13 Topics and 60 Lessons; it can be read before registering.                                                                                                                                                                                         |
| Register (live → lab)        | The live contextual start led to email, GitHub or Google sign-in with the Track in the return URL. No production sign-in was submitted. In the lab, the first email-code sign-in created an account and landed directly in the first Russian Lesson with Track context. A generic sign-in instead produced the empty dashboard with two explicit choices: connect an agent or open a public Track. No questionnaire or agent was required.                                                                                                                                |
| Learn without an agent (lab) | In the first contour-map Quiz, selecting 140 m and submitting with confidence produced 1/1, visible feedback and its explanation. “Дальше” said that it would mark the Lesson read and named the next destination. Three advances returned to the Track with 3/3 Lessons read. Two Exercises were available. Each accepted a written response, showed comparison criteria and let the learner record a self-assessment. After the second solve, the Track said all Exercises were solved and showed both in history. This was self-assessment, **not** automatic grading. |
| Connect an agent (lab)       | At 390 px the empty dashboard led to a client picker. It offered Claude, ChatGPT, Grok and an “Other agent” path; a personal token was under Advanced, not required for all clients. A local MCP client used a token created in the UI. The real server answered `initialize`, `tools/list`, `get_guide` and `list_tracks`; the last returned an empty list for the fresh account. The same setup page showed “Agent connected” and the client identity.                                                                                                                  |
| Learn with an agent (lab)    | The client called `create_track`, `upsert_topics`, `attach_topics_to_track` and `create_lesson` for a one-Lesson walking-pace Track. On returning to the dashboard, “Open lesson” opened the published-to-workspace Lesson on mobile. “Next” returned to the private Track with 1/1 read. This tests the real MCP-to-workspace handoff, not the educational quality of generated content or a third-party client's consent flow.                                                                                                                                          |

## Findings, in suggested order

P1 means a primary route loses the learner’s context or gives them no usable next step. P2 means a workable path exists but the interface makes it harder to find or understand. Priorities are product judgments, not estimates of affected traffic.

### 1. P1 · The two sign-in doors on shared material have different destinations

**Reproduce (live links; lab signup):** Open a public Track or one of its public Lessons while signed out. The body’s “Start Track” preserves the Track. Use the header’s “Sign in” from the **third** public lab Lesson instead and register by email. The result is a fresh, empty dashboard, not the Lesson or its Track. The distinction is invisible before clicking. A generic sign-in from the homepage correctly lands on that dashboard; it is the loss of the shared link that hurts here.

**Small fix and acceptance:** Carry an explicit, validated internal return target on shared material. If the learner only chose “Sign in”, return to the same material; do not silently enroll them or mark it read. If they chose “Start Track”, keep the existing enrollment and first-Lesson behavior. Verify both controls from a later Lesson, plus a generic homepage sign-in and an invalid return target. Do not accept arbitrary redirect URLs.

[Header default](../../apps/web/app/components/ui/SiteHeader.vue#L27-L39) · [Track-specific entry and enrollment](../../apps/web/app/pages/t/%5Bslug%5D/index.vue#L126-L167) · [current return-target contract](../../apps/web/shared/return-to.ts#L3-L8).

### 2. P1 · The first successful connection ends in Settings instead of a first request

**Reproduce (lab):** From a fresh dashboard, choose “Connect agent”, connect a client, and stay on that page. It confirms the client correctly. The way back is **“Back to Settings”**; there is no first prompt or direct action to return to learning. Go to the empty dashboard separately: the very prompt the learner needed is there, with “Copy prompt” and instructions that the Track will appear when ready. The connection itself is not broken.

**Small fix and acceptance:** Distinguish “connecting my first agent to learn” from “adding another agent in Settings”. In the first case, reuse the existing prompt on successful connection and add “Return to my Tracks”. A first-time learner should reach the first request from the success state without guessing a destination; users intentionally adding another client should retain the Settings flow.

[Dashboard’s existing prompt](../../apps/web/app/pages/dashboard.vue#L133-L145) · [setup route](../../apps/web/app/pages/settings/connect.vue#L6-L18) · [conditional prompt and navigation](../../apps/web/app/components/ui/ConnectAgent.vue#L65-L104).

### 3. P1 · A valid no-agent finish looks like a dead end on the dashboard

**Reproduce (lab):** Read all three Lessons, solve both Exercises, then go to the dashboard without connecting an agent. The Track says 100% read, and the calendar shows one review tomorrow. Yet the main next step is “Нет доступных тем. Проверьте обязательные темы или выберите другой трек.” It offers a prompt to ask an agent to plan the next Track. Nothing is wrong with the prerequisites in this completed Track. The learner who just succeeded is asked to troubleshoot or use a client they never chose.

**Small fix and acceptance:** Keep the blocked/not-ready message for genuinely blocked Tracks. For a learner with no unread Lessons and nothing due today, acknowledge completion, link the next scheduled review when present, and offer an available Track or practice action that works without an agent. Show the agent prompt as an optional action, not the only concrete instruction. Test the completed, blocked and due-now cases separately.

[Next-step UI](../../apps/web/app/pages/dashboard.vue#L73-L95) · [current RU messages](../../apps/web/i18n/locales/ru.json#L892-L893) · [Track-level finished state already exists](../../packages/core/src/readiness.ts#L57-L65).

### 4. P1 on affected installations · “Open a public Track” can go to a missing author

**Reproduce (lab, not observed on startodel.com):** Install the default configuration, seed the two public contour Tracks, and register without a shared link. On the first dashboard, click “Open a public Track”. It goes to `/u/hmbanan666`; requesting that URL directly returns **404**, although `/t/lab-contours` is readable. There is no second browse choice on the empty dashboard. On the audited live site the featured Node.js Track exists; do not report the lab’s 404 as a live outage.

**Small fix and acceptance:** Keep the featured destination when valid. If unavailable, offer a verified public Track or a genuine empty state with instructions for opening an author’s shared link. Test featured present, missing featured with another public Track, and no public Tracks; none should send a learner to a missing profile.

[Featured identity](../../apps/web/nuxt.config.ts#L65) · [visibility and owner checks](../../apps/web/app/composables/useFeaturedTrack.ts#L8-L19) · [unconditional profile fallback](../../apps/web/app/pages/dashboard.vue#L16-L18).

### 5. P2 · The landing page demonstrates learning before explaining how to get a real Track

**Reproduce (live):** From the RU hero, “Пример урока” jumps to `#lesson`, a sample. The page shows the mechanics well, but the hero does not say that you can use someone else’s Track **without** an agent, or connect **your own** agent for a custom Track. On the measured desktop layout the first real Track link was roughly 2,690 px from the top of a 2,970 px page; meanwhile “Начать бесплатно” takes the learner straight to sign-in. On the EN homepage, “Read the first lesson” opened the Russian Node.js Lesson **and Russian interface** without a language label at the point of choice. A language fallback is not the same as a broken link.

**Small fix and acceptance:** Keep the interactive demo and give it an unmistakable label. Near the primary action, distinguish “Read an existing Track” from “Create one with your agent” in one line and put a real, titled Track within reach. When the featured material is in a different language, label the link with its actual language before navigation. Check the first screen in EN and RU, at desktop and mobile widths; do not imply that examples for every demo subject are available Tracks.

[Hero vs. final actions](../../apps/web/app/components/ui/Landing.vue#L23-L67) · [demo anchor and featured links](../../apps/web/app/components/ui/landing/LandingActions.vue#L31-L46) · [language selection](../../apps/web/shared/public-language.ts#L48-L52).

### 6. P2 · The agent is told to check readiness before it has attached a single Topic

**Reproduce (lab, actual MCP):** Immediately after `create_track`, the authoring hint returned `totalTopics: 0`, `emptyTopics: 0`, `next: []` and “Every Topic has Lessons. Run check_track.” The same hint returned after `upsert_topics` but before attaching the new Topic. An agent following that message could stop with nothing the learner can open. It did **not** prevent the walkthrough: following the guide, explicitly attaching the Topic and writing a Lesson produced a usable Track.

**Small fix and acceptance:** If `totalTopics === 0`, tell the client to create or reuse Topics and **attach** them. Reserve the completeness message for nonempty Tracks. Assert the next instruction at zero memberships, one attached empty Topic, and one populated Topic.

[Message selection](../../apps/web/server/mcp/register.ts#L77-L84) · [guide distinguishes upserting and attaching](../../docs/agent-guide/README.md#L24-L26).

### 7. P2 · “Track complete” means reading is complete, not that practice is finished

**Reproduce (lab):** Immediately after the last “Next”, before attempting an Exercise, the same overview said “Трек пройден”, “3 / 3”, “100%” and “Можно решить 2”. The practice area correctly distinguished solved from available and later reported both solves. The ambiguous part is the headline, not lost progress.

**Small fix and acceptance:** Say “All Lessons read” in the reading-complete state and offer the remaining optional practice with its count. When all practice is solved too, celebrate both separately. Keep mastery, reading and practice independent; do not turn optional Exercises into a new completion gate.

[Reading-based terminal state](../../packages/core/src/readiness.ts#L57-L61) · [headline and progress](../../apps/web/app/components/ui/TrackOverview.vue#L245-L255) · [practice outcomes](../../apps/web/app/components/ui/TrackPractice.vue#L25-L30).

## Scope, repeatability and next check

- Use local PostgreSQL 18+ (`DATABASE_URL` ending in `_lab`, distinct test DB), `pnpm db:migrate`, `pnpm lab:seed` and `pnpm build`. Use the built-server/mail-capture helper in `apps/web/test/screenshot-server.mjs` as in `apps/web/test/signin-screenshots.mjs`; send nothing to a real mailbox. Start with a **new account per route**, not a pre-enrolled seed user. `apps/web/test/lab/tracks.mjs` supplies the exact Lessons, Quiz, and optional written Exercises.
- No production accounts were created, no production learner records were read or changed, and no third-party OAuth consent was submitted. The local email-code flow and personal-token MCP client were exercised end-to-end. External email delivery, Google/GitHub callback, ChatGPT/Claude/Grok setup inside those clients, physical phones and assistive technology were **not** tested. The live checks were desktop; 390 px is a local Chromium viewport, not evidence from a phone. Private/invite-only Tracks and author analytics are outside this first-learner pass.
- First follow-up: give first-time readers one shared Lesson and others the bare homepage. Ask them to reach a real Lesson without instructions, then have an agent user reach a first usable Track. Note where each person stops and what they thought the button would do. This walkthrough identifies reproducible friction, not actual abandonment rates.
