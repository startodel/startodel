# 33. Build story pages from chapters, facts and exhibits

## Status

Accepted. Extends [ADR 0017](0017-design-system.md) and [ADR 0020](0020-shared-screen-components.md). See [ADR 0050](0050-elevation-and-mastery.md) for the current visual roles. [ADR 0051](0051-landing-learning-map.md) updates the Landing sequence and actions.

## Context

The Landing explains Startodel to a visitor who has never seen it. It is also the page the owner scrolls through in a pitch and on stream. It was rebuilt several times, and each time the sections were written one by one. Every section brought its own layout, its own heading style and its own `s-home-*` rules. The page read as a set of unrelated blocks and drifted away from the design system, because nothing in the design system described a page that tells a story.

## Decision

A story page is a run of numbered chapters, and the design system owns the frame.

- `UiChapter` is one chapter: a two-digit designator and a kicker on a trace that ends in a pad, one heading, one optional lead line and a slot. Odd chapters sit on the board ground and even ones on the surface. The copper ground is reserved for the chapter that asks for the action. A chapter that starts below the fold draws its trace in when it enters the view. `useEnter` reports that moment, and does nothing on the server or under reduced motion, so the content is never hidden.
- `UiFacts` and `UiFact` hold short facts, each under its own trace. The `signal` of the row is a shape first: a dashed trace from an open pad for what is missing, a copper trace from a filled pad for what works, a plain rule otherwise.
- `UiExhibit` shows a working part of the product: a caption with a designator, a title, one line and a status, beside a stage that holds the real component. The stage declares the `s-main` container, so the component lays itself out by the stage as it would by a page. `live` fills the pad, and `status` says the same in words.
- `UiMasteryScale` draws the five Mastery levels as a ladder and marks the level a Topic holds.
- `.s-subtitle` in `base.css` is the third size of the system voice, for the titles of facts, exhibits and cards.

`UiLanding` is the first story. Its chapters are the problem, the answer, one sample Topic from its Track Graph to its Review, the two ways in, a ready Public Track, the open source and the ask. Each file in `components/ui/landing/` except the hero and the actions is one `UiChapter` or one `UiExhibit`. `UiLanding` numbers the chapters, so the chapter about the ready Track can drop out when the catalog has none. All parts share one sample Track through `useLandingSample`, and passing its Quiz moves the Topic through the Graph, the Mastery scale and the Review intervals.

The actions follow the goals of the page in order: a star on GitHub is the primary button, then a Session, then the channel on YouTube in the closing chapter. The body links off the site only to the repository and the channel.

`apps/web/test/design-system.test.ts` checks the order of the story, that every part is a chapter or an exhibit, and that the star is the only primary action.

## Consequences

A new idea on the Landing is a new chapter or a new exhibit, with no CSS for its frame. Changing the rhythm of the page is a change to `UiChapter`, and reaches every chapter at once. Another story page, such as a page about a feature, starts from the same parts.

The hero keeps styles of its own, because it is the one place where the board is the picture and not an exhibit.

A chapter has one heading and one lead line. Copy that does not fit belongs in an exhibit or in another chapter.
