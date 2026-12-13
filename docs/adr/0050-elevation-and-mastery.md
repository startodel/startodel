# 50. Use elevation for depth and segmented rings for Mastery

## Status

Accepted. Updates the typography and visual roles of [ADR 0017](0017-design-system.md) and the story surfaces of [ADR 0033](0033-story-pages.md) and [ADR 0034](0034-public-track-story.md).

## Context

A dense board, a long Lesson and a public introduction use the same elements at different scales. Condensed labels, repeated borders and a full-colour closing chapter gave ordinary information the prominence of an action. A learner also needs to recognise the same Mastery level in a graph, a narrow rail and the Lesson itself.

## Decision

Keep one set of light and dark tokens. Literata sets the headings and reading voice. Full-width Martian Mono sets controls and short readouts. Separate the page, navigation and reading surfaces with neutral grounds, spacing and three levels of shadow. Copper identifies the mark, the primary action and a current location. Stone marks links and focus. Use white in light mode and charcoal in dark mode for the Landing and Public Track covers. Give the Track Graph and secondary chapters warm paper. Keep the outcomes list on a raised card with a header rule and ochre checks. The dark ground, rail, paper, raised surface and well form one charcoal ramp. Filled controls and Review counts keep light lettering on a dark fill. Review intervals use bronze.

Give each Block a paper and a label ink. Theory is green, Code blue, Quiz yellow, Exercise rose and Callout amber. Diagram stays neutral. Comparison, Video and Link use lavender, plum and teal. Topics repeat blue, green, rose and yellow in study order across maps, lists and programmes. Dashboard Track cards use display order. This assignment works for any Track without classifying the subject. Correct, wrong and warning states use separate tokens, icons and words. Keep selection and feedback dark in the dark theme.

Set short section and metric labels in muted uppercase Martian Mono at 12px with weight 560 and 0.06em tracking. Keep prose and running readouts in sentence case. Place card labels in the flow so wrapped titles stay clear. Keep all six full destination names on phones and use two rows below 24rem.

Use one `UiMasteryRing` from level 0 through 4. The number, four arcs and localized accessible name travel together. The Track Graph shares routed curves, ports and arrows through `UiTrackTrace`. Curve only between ranks and keep both ends horizontal. Straight segments cross skipped ranks through the gaps reserved by the layout. The Landing can put the featured Public Track immediately after its interactive example. The closing chapter uses a pale surface in the light theme.

Separate global destinations from the active Track. The icon rail and account menu stay available when the Track list is collapsed. Inside a Track or private Lesson, show progress, search, Topics in study order, expandable Lessons with read marks and a link to Review. The Track and Lesson responses supply translated Lesson titles in one batch for the programme. Keep the outline scoped to the shell. At 52rem and below open the same panel from the header and keep the tab bar. Omit an idle desktop header and keep the Lesson trail beside its actions.

The Block index and the sticky narrow menu navigate within the Lesson. Every Block keeps its position, icon and kind above one reading column. Above 56rem, align Share to the column and Mastery to the 13rem Block index. Below that layout, wrap the breadcrumbs and place controls after the title. The Lesson footer offers the two concerns recorded as Flags. Learners can amend or withdraw a saved Flag.

## Consequences

The font bundle has two families. Both themes, the showcase and product pages share the same token definitions. Public outlines can still omit private learning state. New Block kinds need a labelled treatment, a specimen and contrast coverage. See [the design concept](../design/CONCEPT.md) for the roles and [the migration record](../design/MIGRATION.md) for bindings.
