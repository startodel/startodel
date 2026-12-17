# 34. Tell a Public Track as a story with one action

## Status

Accepted. Extends [ADR 0033](0033-story-pages.md), [ADR 0020](0020-shared-screen-components.md) and [ADR 0015](0015-public-read-layer.md). See [ADR 0050](0050-elevation-and-mastery.md) for the current visual roles. Superseded in part by [ADR 0044](0044-enrollment-replaces-fork.md): a Fork of the learner's own, opening the Fork, Forked From and the Public Forks are replaced by Enrollment.

## Context

A Public Track is the page a learner opens from a shared link, so for most visitors it is the first page of Startodel they see. It showed a header, the Track Graph, the syllabus and the footer blocks. All of that was correct, and none of it said what the visitor would be able to do after the Track, how long it takes, what a Lesson is like or what happens after the button. The public response had no study time and no count of Quiz questions, so the page could not say them.

## Decision

The Public Track is the second story page, built from the parts of [ADR 0033](0033-story-pages.md).

- **Cover.** `UiCover` opens a story about one thing: a kicker, one heading, one line, a slot for readouts and the action, and one plate beside the copy. `UiPublicTrackCover` fills it with the Owner and the Track Slug, the title, the pitch, four `UiStat` readouts (Topics, Lessons, Quiz questions, study time) and a plate with a `UiChecklist`.
- **Lead.** The Owner’s Track header shows the full lead from `splitTrackDescription` in a plain paragraph. Public Profile cards and the invite story, including its Open Graph image, use the same lead. Only the Public Track page presents the outcomes and the remaining overview.
- **Outcomes.** The plate lists what the learner can do after the Track. An author writes that as a plain list of two to six items in the Track description, and `splitTrackDescription` moves it out of the overview. Without such a list the plate shows where the Track Graph ends: the Topics that no other Topic depends on.
- **Chapters.** `01` is the Track Graph as the route. `02` is the opening of the first Lesson and one question of its Quiz in the real `UiLessonReader`, read-only, then facts about Lessons, Quizzes, Mastery and Reviews. `03` is the programme, with the study time of every Topic and Lesson. `04` sits on the copper ground and says what starting gives: a Fork of the learner's own, progress on it and Lessons an agent can change. `UiPublicTrack` numbers the chapters, so the one about a Lesson drops out when the Track has no Lesson to show.
- **One action.** `UiPublicTrackAction` is the only primary button. It stands in the cover and in the last chapter, and `UiStickyAction` keeps it at the bottom edge while the reader is between the two. `useScrolledBetween` opens the bar. It starts closed, so the bar is absent on the server and without JavaScript, and while closed it is `inert`. The words follow the reader: start the Track, open the Fork, or open the workspace for the Owner, who gets no bar. The start path of the page is unchanged.
- **Share.** `UiShare` is a secondary button with a label beside the action in the cover. It opens a menu that copies the canonical URL of the page, opens Telegram or X with a short text and that URL, or copies the text with the URL. The text is the title and one line that says the Track is free, how many Topics and Lessons it has and how long they take. `postText` cuts the title so the post fits the limit of X. The menu always opens, on a phone too. A browser with a share sheet gets it as the last item, and a sheet that fails to open brings the menu back without that item. A toast confirms a copy, and a clipboard that refuses leaves the text in the toast to copy by hand.
- **Colophon.** The rest of the description, the author, the Track Sources, Forked From, the Visible Languages and the Public Forks follow the last chapter. Links that leave the site live there, below the action. The two links in the share menu are the exception: they open in a new tab and carry a mark that says so.
- **Effort.** `lessonEffort` in `@startodel/core` counts the study minutes, Quiz questions and Exercises of a Lesson from its Blocks. `publicReader` adds it to every public Lesson summary and to the public Lesson. Only these three numbers leave the query, so the Track response still carries no Blocks and no answers. The page sums them per Topic and for the Track, and rounds only the Track total.

`apps/web/test/design-system.test.ts` checks the order of the story, that every part below the cover is a chapter, that the sample Quiz is read-only, that the page has one primary action in three places and that the share control is not primary. `apps/web/test/public-http.ts` opens the share menu in a browser.

## Consequences

A visitor reads what the Track teaches, what it takes and what the button does on the first screen, and can try a Lesson before signing in. The Track Graph moves below the first screen.

The public Track query now reads the Blocks of every public Lesson to count the effort. The cost grows with the size of the Track. If it shows in response times, store the effort on the Lesson when it is written.

A short plain list in a Track description is read as the outcomes of the Track. A longer or nested list stays in the overview. The agent guide tells agents to write the outcomes that way.

The share sheet of a browser is one more item and never the default, so the four ways stay in reach on a phone and a broken sheet costs one item, not the button. Sharing sends nothing to Startodel and loads no script from Telegram or X: both are plain links.

The study time is an estimate from the length of the Lessons and the practice in them. The page marks the Track total with `≈`.
