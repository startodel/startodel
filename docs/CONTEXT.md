# Domain glossary

| Term                     | Definition                                                                                                                                                                                                                                  |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| User                     | A learner identified by an internal UUID who signs in with one or more Sign-in Methods.                                                                                                                                                     |
| Sign-in Method           | A verified email address or connected GitHub or Google account that a User can use to open a Session.                                                                                                                                       |
| Email Challenge          | A short-lived, single-use proof of access to an email address for opening a Session or changing a Sign-in Method.                                                                                                                           |
| Session                  | A signed-in browser's association with one User.                                                                                                                                                                                            |
| Owner                    | The User to whom a learning record belongs.                                                                                                                                                                                                 |
| Platform Owner           | A User authorized to read aggregate reports and anonymized learner study counts on one Startodel installation.                                                                                                                              |
| Runner                   | The internal service that executes untrusted code in a fresh sandbox for each run and reports output, resource usage and termination status to the app server.                                                                              |
| Activation               | A User’s first retained Lesson read, dated by the creation of its Lesson Progress record.                                                                                                                                                   |
| Learning outcomes        | Recorded evidence of learning across Users from Quiz scores, Exercise assessments, Mastery, Reviews and return activity.                                                                                                                    |
| Page Visit               | One successful server-rendered HTML landing by a browser.                                                                                                                                                                                   |
| Daily-unique Visitor     | A browser identity counted once per UTC day on one host.                                                                                                                                                                                    |
| Signup Source            | The landing path, external referrer host and campaign fields from the new User’s earliest matching Page Visit on their signup day.                                                                                                          |
| Profile                  | The Owner's learning goals, background and optional preferred UI language.                                                                                                                                                                  |
| Onboarding Questionnaire | The three required Profile answers are stack, goals and grade (junior, middle, senior or lead, stored as experience). Submission records the completion time.                                                                               |
| Topic                    | A concept or skill in one Owner's Topic Catalog.                                                                                                                                                                                            |
| Topic Catalog            | All of one Owner's Topics, shared across their Tracks.                                                                                                                                                                                      |
| Topic Slug               | A unique name within a Topic Catalog, such as `react/use-transition`. Each slash-separated segment contains lowercase letters and digits, optionally joined by hyphens. The whole name fits in 120 characters.                              |
| TopicEdge                | A directed prerequisite relationship between two distinct Topics in the same Topic Catalog. Learn the source Topic before the destination Topic.                                                                                            |
| Track                    | A selection of Topics assembled by the User's external agent around a learning goal. Each member has a position within the Track.                                                                                                           |
| Track Graph              | A Track's Topics and the TopicEdges whose two endpoints both belong to that Track.                                                                                                                                                          |
| Track Audience           | The intended learners of a Track, what they already know and what is new to them.                                                                                                                                                           |
| Topic Summary            | One short plain-text sentence stating the problem a Topic solves or its core mental model.                                                                                                                                                  |
| Topic Objectives         | An ordered list of 3–6 verifiable outcomes a learner can demonstrate after a Topic. Each plain-text item describes a distinct action without repeating the Topic Summary.                                                                   |
| Track Sources            | An optional GitHub repository and up to 20 documentation links that inform a Track.                                                                                                                                                         |
| Lesson                   | A unit of study belonging to one Topic. Lessons have a position within their Topic and are shared by every Track containing it.                                                                                                             |
| Term                     | A named concept introduced in a Lesson, with a stable id, a short definition and optional aliases for other spellings or inflected forms.                                                                                                   |
| Block                    | One element of a Lesson's ordered content, identified by a stable ID unique within that Lesson. A write that omits the ID receives a new one; an ID sent back is kept.                                                                      |
| Theory Block             | Lesson text written in Markdown.                                                                                                                                                                                                            |
| Code Block               | An example in a named language with one file or a Code Block group and an optional explanation.                                                                                                                                             |
| Runnable Code Block      | A Code Block that a learner with a Session can run and edit in memory without changing the original.                                                                                                                                        |
| Code Block group         | Two to eight ordered files in one Code Block, sharing one Block ID, one Block Hash and one entry file.                                                                                                                                      |
| Entry file               | The file the Runner starts after writing all files in a Code Block group.                                                                                                                                                                   |
| Comparison Block         | Two versions of code or text shown with before/after or bad/good labels and an optional explanation.                                                                                                                                        |
| Diagram Block            | A titled drawing of a flow, lifecycle or relationship with a caption that explains it in words.                                                                                                                                             |
| Callout Block            | Markdown highlighting a gotcha, production consideration or tip.                                                                                                                                                                            |
| Link Block               | A titled HTTP or HTTPS resource with an optional note.                                                                                                                                                                                      |
| Video Block              | A titled YouTube watch, short or shortened video link with an optional note.                                                                                                                                                                |
| Quiz                     | A Block with one to ten multiple-choice questions. Each has two to six options and one correct index.                                                                                                                                       |
| “I don’t know”           | An explicit Quiz answer signal that identifies a gap and carries no Confidence.                                                                                                                                                             |
| Confidence               | The learner’s assessment of a chosen Quiz option, reported at submit with “I'm sure” (`sure`) or “I think so” (`unsure`). An agent records only reported Confidence.                                                                        |
| Quiz Attempt             | One submission covering every question of a Quiz, scored on first responses, with separate Re-ask results, choices or “I don’t know”, any reported Confidence, its Answer Source, score and Quiz Attempt context.                           |
| Exercise                 | A Block with a Markdown prompt and solution, plus optional hints. The Owner can save an answer and assess it.                                                                                                                               |
| Exercise Attempt         | One saved answer to an Exercise, with its Block Hash and optional assessment, feedback, reported method, evidence and assessment time.                                                                                                      |
| Flag                     | A learner’s feedback on a Lesson or Block in a Track. The Track Owner can resolve it. A Flag from an enrolled learner sits on the author’s own Track and Lesson.                                                                            |
| Lesson Progress          | The Owner's record of when they read a Lesson.                                                                                                                                                                                              |
| Mastery                  | The Owner's level for a Topic, with optional evidence, kept per Topic Slug also when the Lessons come from an enrolled Track. Levels are 0 (don't know), 1 (read), 2 (apply), 3 (explain) and 4 (internals).                                |
| ReviewItem               | A Topic scheduled for the Owner to revisit, with its Review Box, due time and latest review result.                                                                                                                                         |
| Review Box               | A Leitner box numbered 0 through 4, giving the standard interval until the next review.                                                                                                                                                     |
| GrillSession             | A stored round of questions chosen by the external agent, optionally for one Track. It has a target size and can be open or finished.                                                                                                       |
| Grill Question           | An ordered prompt in a GrillSession, optionally associated with a Topic. It holds the submitted answer, Answer Source and the external agent's judgment.                                                                                    |
| Verdict                  | A strong, partial or weak assessment. The external agent judges free text. A Practice Quiz derives its Verdict from chosen options and gaps.                                                                                                |
| Answer Source            | Where the learner submitted an answer, either the UI (`ui`) or an MCP client (`mcp`).                                                                                                                                                       |
| Agent client             | The application that connects over MCP using an MCP Token or Connection. Settings and connect pages title an OAuth Connection by its redirect host product, else its self-reported name; its details line drops a recognised product.       |
| MCP Token                | A personal credential that lets an external agent act for one User until revoked.                                                                                                                                                           |
| OAuth Client             | An application registered to request access to Startodel on a learner’s behalf.                                                                                                                                                             |
| Connection               | One User’s revocable authorization for an OAuth Client to work with their learning data.                                                                                                                                                    |
| Tool                     | A named operation an external agent can call with a Connection or MCP Token to read shared guidance or work with the Owner’s data.                                                                                                          |
| Practice Quiz            | A review of a Topic’s Quiz questions, one at a time with feedback and delayed Re-asks. First responses determine the Verdict. All correct earns strong. Gaps alone or with only correct choices earn partial.                               |
| Active Track             | The Owner's most recently studied Track whose Track Graph offers an unread Lesson or has the action `awaiting_author`. Both authored Tracks and Enrollments qualify.                                                                        |
| Next Step                | The learner’s action shared by the dashboard and `get_guide` in learn mode. Onboarding, the first Track and an open GrillSession take priority. Next, review or continue the active Track. Author mode suggests work on the selected Track. |
| Activity                 | A dated observation of a Lesson read, Quiz Attempt, Grill answer or judgment, review result or Mastery assessment. Progress shows the latest 30 observations.                                                                               |
| Public Track             | A Track its Owner has published for anyone to read, including the Lessons of every member Topic.                                                                                                                                            |
| Track Slug               | A lowercase, hyphen-separated URL name unique among one Owner’s Tracks. It is also globally unique among Public and Invite Tracks. Changing the title preserves it.                                                                         |
| Author Analytics         | The Track Owner’s view of learner progress, answers and results, including the history and leave date of learners who left.                                                                                                                 |
| Learner (of a Track)     | The Owner of an Enrollment in a Track, represented once per Enrollment in Author Analytics.                                                                                                                                                 |
| Quiz Attempt context     | Whether the learner submitted the Quiz from a Lesson or Practice.                                                                                                                                                                           |
| Question Variant         | An authored alternative prompt or snippet that tests the same idea with the same options and feedback.                                                                                                                                      |
| Re-ask                   | One extra turn on a missed Practice Quiz question, using a Question Variant when available.                                                                                                                                                 |
| Question Hash            | A fingerprint of a Quiz question’s prompt, code, ordered option text and correct index. Feedback edits preserve the Question Hash.                                                                                                          |
| Enrollment               | A learner’s membership in an original Track of another Owner. It references the Track and holds no content. Author edits reach the learner at once. Progress, Attempts, Reviews, Grill results, Flags and Mastery stay with the learner.    |
| Track Visibility         | One of `private`, `invite` or `public`. A private Track remains readable by its Owner and existing enrolled learners, a public Track by everyone, and an Invite Track by its Owner and enrolled learners.                                   |
| Invite Track             | A Track with `invite` visibility. A guest sees only its story page and a field for an Invite Code, with no Lessons. It is absent from the catalog, search, Public Profile lists, the Landing and the sitemap.                               |
| Invite Code              | A personal, single-use code that grants an Enrollment in one Invite Track and binds to the first account that redeems it. The Owner issues codes in batches, sees who redeemed each and can revoke one, which keeps history.                |
| Content Audit            | An agent-side inspection of a Track’s original content that records Block Audits and Subject Audits. The server never calls an LLM. It is not a Review, which is a Leitner Review.                                                          |
| Block Audit              | The stored result of a Content Audit for one Block: a level (green, yellow or red), a category (facts, code, fluff, gaps or clarity) and a comment, tied to the Block Hash it audited. Visible to the Owner only. It is not a Verdict.      |
| Subject Audit            | The Owner-only result of a Content Audit on Track text, a Topic’s summary and objectives, a Lesson summary, one Term or the flow of a Lesson, Topic or Track. Its level, category and comment apply to the inspected Subject Hash.          |
| Track Flow Audit         | A Subject Audit of how Topic order and prerequisite TopicEdges lead the Track Audience to the stated outcomes.                                                                                                                              |
| Topic Flow Audit         | A Subject Audit of how a Topic’s ordered Lessons cover its objectives and provide practice within a Track.                                                                                                                                  |
| Lesson Flow Audit        | A Subject Audit of how a Lesson’s ordered Blocks build understanding for the Track audience.                                                                                                                                                |
| clarity                  | The audit category for correct content whose explanation, pace or prerequisites are unclear for the Track audience.                                                                                                                         |
| Subject Hash             | A fingerprint of a subject’s original content. The subject is checked while its latest Subject Audit has the current Subject Hash.                                                                                                          |
| Audit Run                | One recorded Content Audit of a Track, kept as history with its Block Audits and Subject Audits.                                                                                                                                            |
| Block Hash               | A fingerprint of a Block’s content without its ID. A Block is checked while its latest Block Audit has the current Block Hash, and unchecked after any edit.                                                                                |
| Invite Gate              | A Track needs at least one Lesson, passing publishing checks and a green Block Audit on every current Block Hash to become an Invite Track. A Public Track has no Gate.                                                                     |
| Author Zone              | The part of the Owner’s workspace on a Track they own, with Track Visibility, Content Audit status, Audit Runs and Invite Codes.                                                                                                            |
| Public Profile           | An optional page with a public handle, name, avatar and Public Tracks. Its heatmap counts public activity by default. The Owner can include private activity in daily totals and show Mastery distributions for studied Public Tracks.      |
| Terms Acceptance         | A User’s explicit agreement to a version of the Publishing rules and Terms of Use. Its history records when and how each acceptance was given.                                                                                              |
| Primary Language         | The Track's original content language. Its own title, description and audience are written in it, and it is always one of its Available Languages.                                                                                          |
| Available Languages      | The languages the Owner offers a Track in: the Primary Language plus any Translation Languages they chose.                                                                                                                                  |
| Translation Language     | A language a Track can add as an Available Language. Currently `ru` and `en`, the same as the UI locales.                                                                                                                                   |
| Original Language        | The language a Topic's or Lesson's text was written in. A Lesson normally takes the Primary Language of the Track it was written for.                                                                                                       |
| Translation              | The learner-facing text of one Track, Topic or Lesson in a language other than its original. Code and structure stay in the original; translated Blocks and Terms keep their original IDs.                                                  |
| Stale Translation        | A Translation made from an earlier revision of its original. It is still shown, with a notice that the original changed.                                                                                                                    |
| Visible Language         | An Available Language whose Track text and every Topic title are translated or original. Only Visible Languages are offered to public readers and search engines.                                                                           |
| Reading Language         | The language a reader sees a Track's content in. Missing Translations fall back to the original.                                                                                                                                            |

The active Track has at least one Lesson read. Rank eligible Tracks by their latest Lesson read, then by creation time and ID, newest first. Skip finished Tracks. A newly unlocked Topic keeps its Track active even when it still needs its first Lesson. The dashboard offers a Continue Lesson action when the Track Graph supplies an unread Lesson.

A due Review of a member Topic takes priority within the active Track. Its Practice Quiz link carries the active Track's slug to preserve the Reading Language. Otherwise, the Next Step opens the next unread Lesson or requests a Lesson for the next unlocked, unwritten Topic in that Track. If prerequisites block every unfinished Topic, it opens the Track. Each action can carry a secondary link to due Reviews outside the Track. With no active Track and no due Reviews, the Next Step offers an eligible Lesson, requests one for an unwritten Topic, or proposes planning. [ADR 0040](adr/0040-active-track-next-step.md)

A public handle identifies a User in Public Profile URLs and author aliases for Public Tracks. The Owner can edit it in Settings. Their GitHub login follows their GitHub account independently.

## Mastery

Reading every Lesson in a Topic with at least one Lesson raises Mastery from 0 to 1. In a Topic with Quizzes, Mastery rises to 2 when the latest Quiz Attempt on every Quiz in its current Lessons passes. A Quiz Attempt passes with at least 80% of all first responses correct. The recorded score determines its pass status after edits. The Lesson shows answer detail only while every saved Question Hash matches the current question at its position in the Original Language. A gap counts as incorrect. Correct choices count at either Confidence level. For a Topic without Quizzes, Mastery rises to 2 when it has at least one Exercise and the latest Exercise Attempt for every current Exercise is assessed as Got it. Automatic rules preserve earned Mastery. The external agent assesses levels 3 and 4 with evidence. Adding a Lesson reopens reading while preserving earned Mastery and earlier Lesson Progress. [ADR 0013](adr/0013-mastery-auto-raise.md)

With any wrong choice, at least half the choices correct earns a partial Practice Quiz Verdict and fewer earns weak. A complete level-1 Topic with Quiz questions enters Review Box 0 immediately. Practice records a Quiz Attempt for each Quiz and applies the same Mastery rule. A perfect first-response score advances the Review Box. A partial or weak Verdict makes the next Review due in 24 hours if Mastery is still 1. A Topic first enrolled at level 2 or higher starts in Box 0 with its first Review due in 24 hours. [ADR 0036](adr/0036-review-level-one-topics.md)

The scheduler stores `dueAt` as an instant in elapsed 24-hour intervals. A Review is due when that instant falls on or before the learner's current calendar date in their time zone. The due list, 7-day strip, dashboard counts and Next Step share this definition. The open Reviews page advances the due list and 7-day strip together at local midnight or when the learner returns on a later day. The upcoming table on the Reviews page lists the Topic, its standard interval and the next review date. [ADR 0039](adr/0039-review-due-calendar-day.md).

## Verified practice progress

Verified practice progress counts Exercises whose latest Exercise Attempt is assessed as Got it. Each Topic counts the current Exercises its author selected, or all current Exercises if the author selected none. A Track sums the counts for its member Topics. A retry can reduce verified practice progress while earned Mastery stays the same. [ADR 0031](adr/0031-exercise-attempts-and-review-enrollment.md)

## Topic and Track completion

A Topic is complete when it has at least one Lesson and the Owner has marked every Lesson read. Each incoming TopicEdge requires its source Topic to be complete or to have Mastery 2 or higher. These rules also apply to prerequisites outside the Track. A Track is finished when it contains Topics and every member Topic is complete. Lesson Progress determines completion independently of Quiz Attempts and Exercise Attempts. [ADR 0035](adr/0035-unlock-on-completion.md)

## Activity history

Each Quiz Attempt has its own row. Delivery retries with the same Owner and submission ID refer to the same Quiz Attempt. A Grill Question retains its answer and judgment times. Lesson Progress, ReviewItems and Mastery retain their latest observation for each Lesson or Topic. Progress uses those timestamps, so a later update replaces the earlier observation from the same row.

## Russian UI terms

| Domain term              | Russian UI                                                                    |
| ------------------------ | ----------------------------------------------------------------------------- |
| Track                    | трек                                                                          |
| Track Audience           | аудитория трека                                                               |
| Topic Summary            | краткое описание темы                                                         |
| Topic Objectives         | цели темы                                                                     |
| Active Track             | активный трек                                                                 |
| Public Track             | публичный трек                                                                |
| Topic                    | тема                                                                          |
| Term                     | термин                                                                        |
| Lesson                   | урок                                                                          |
| Comparison Block         | сравнение · до / после · плохо / хорошо                                       |
| Diagram Block            | схема                                                                         |
| “I don’t know”           | Не знаю                                                                       |
| Confidence               | Уверенность · `quiz.submitSure` / `quiz.submitUnsure`                         |
| Quiz / Practice Quiz     | тест / тренировочный тест                                                     |
| Grill / GrillSession     | разбор                                                                        |
| Review                   | повторение                                                                    |
| Mastery                  | уровень освоения                                                              |
| Mastery 0–4              | Пока не знаю · Читал · Применяю · Могу объяснить · Знаю внутреннее устройство |
| Author Analytics         | аналитика автора                                                              |
| Learner (of a Track)     | ученик трека                                                                  |
| Quiz Attempt context     | контекст попытки теста                                                        |
| Quiz Attempt             | попытка теста                                                                 |
| Question Variant         | вариант вопроса                                                               |
| Re-ask                   | повторный вопрос                                                              |
| Question Hash            | хеш вопроса                                                                   |
| Enrollment               | запись на трек · «Начать трек» · «Мои треки»                                  |
| Track Visibility         | видимость трека                                                               |
| Invite Track             | закрытый трек по коду                                                         |
| Invite Code              | код доступа                                                                   |
| Content Audit            | аудит контента                                                                |
| Block Audit              | оценка блока                                                                  |
| Subject Audit            | оценка элемента трека                                                         |
| Track Flow Audit         | оценка последовательности тем в треке                                         |
| Topic Flow Audit         | оценка последовательности уроков в теме                                       |
| Lesson Flow Audit        | оценка последовательности объяснения в уроке                                  |
| clarity                  | ясность                                                                       |
| Subject Hash             | хеш элемента трека                                                            |
| Audit Run                | запуск аудита                                                                 |
| Block Hash               | хеш блока                                                                     |
| Invite Gate              | проверка перед открытием                                                      |
| Author Zone              | раздел автора                                                                 |
| Translation              | перевод                                                                       |
| Stale Translation        | перевод устарел                                                               |
| Primary Language         | основной язык                                                                 |
| Available Languages      | доступные языки                                                               |
| Reading Language         | язык чтения                                                                   |
| Profile                  | профиль                                                                       |
| Onboarding Questionnaire | анкета при настройке профиля                                                  |
| Connection               | подключение                                                                   |
| OAuth Client             | OAuth-клиент                                                                  |
| Agent client             | клиент агента                                                                 |
| MCP Token                | MCP-токен                                                                     |
| External agent           | агент                                                                         |
