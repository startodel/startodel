# 50. Use elevation for depth and segmented rings for Mastery

## Status

Accepted. Updates the typography and visual roles of [ADR 0017](0017-design-system.md) and the story surfaces of [ADR 0033](0033-story-pages.md) and [ADR 0034](0034-public-track-story.md).

## Context

A dense board, a long Lesson and a public introduction use the same elements at different scales. Condensed labels, repeated borders and a full-colour closing chapter gave ordinary information the prominence of an action. A learner also needs to recognise the same Mastery level in a graph, a narrow rail and the Lesson itself.

## Decision

Keep one set of light and dark tokens. Literata sets the headings and reading voice. Full-width Martian Mono sets controls and short readouts. Separate the page, navigation and reading surfaces with neutral grounds, spacing and three levels of shadow. Copper identifies the mark, the primary action and a current location. Slate handles ordinary interaction. Use warm paper on both public covers and stone on the navigation rail. Keep the outcomes list on a raised card with a header rule and ochre checks. The Quiz has a distinct paper tint in both themes. Reserve sage for successful outcomes.

Set short section and metric labels in muted uppercase Martian Mono at 12px with weight 560 and 0.06em tracking. Keep prose and running readouts in sentence case. Place card labels in the flow so wrapped titles stay clear. Keep all six full destination names on phones and use two rows below 24rem.

Use one `UiMasteryRing` from level 0 through 4. The number, four arcs and localized accessible name travel together. The Track Graph shares routed curves, ports and arrows through `UiTrackTrace`. Curve only between ranks and keep both ends horizontal. Straight segments cross skipped ranks through the gaps reserved by the layout. The Landing can put the featured Public Track immediately after its interactive example. The closing chapter uses a pale surface in the light theme.

The private Lesson supplies its existing Track Graph to the surrounding shell while mounted. The rail shows Topics in study order. The Block index and the sticky narrow menu navigate within the Lesson. Every Block keeps its position, icon and kind above one reading column. Above 56rem, align Share to the column and Mastery to the 13rem Block index. Below that layout, wrap the breadcrumbs and place controls after the title. The Lesson footer offers the two concerns recorded as Flags. Learners can amend or withdraw a saved Flag.

## Consequences

The font bundle has two families. Both themes, the showcase and product pages share the same token definitions. Public outlines can still omit private learning state. New Block kinds need a labelled treatment, a specimen and contrast coverage. See [the design concept](../design/CONCEPT.md) for the roles and [the migration record](../design/MIGRATION.md) for bindings.
