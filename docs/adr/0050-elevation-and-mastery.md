# 50. Use elevation for depth and segmented rings for Mastery

## Status

Accepted. Updates the typography and visual roles of [ADR 0017](0017-design-system.md) and the story surfaces of [ADR 0033](0033-story-pages.md) and [ADR 0034](0034-public-track-story.md). [ADR 0051](0051-landing-learning-map.md) updates the Landing sequence and actions.

## Context

A dense board, a long Lesson and a public introduction use the same elements at different scales. Condensed labels, repeated borders and a full-colour closing chapter gave ordinary information the prominence of an action. A learner also needs to recognise the same Mastery level in a graph, a narrow rail and the Lesson itself. Repeating hues by position suggested groups that the Track did not define. Large coloured backgrounds competed with prose and syntax highlighting. Dense rows of dark level 0 cells gave unread Topics too much weight.

## Decision

Keep one set of light and dark tokens. Literata sets the headings and reading voice. Full-width Martian Mono sets controls and short readouts. Separate the page, navigation and reading surfaces with neutral grounds, spacing and three levels of shadow. Copper identifies the mark, the primary action and a current location. Stone marks links and focus. Use white in light mode and charcoal in dark mode for the Landing and Public Track covers. Give the Track Graph and secondary chapters warm paper. Keep the outcomes list on a raised card with a header rule and copper checks. The dark ground, rail, paper, raised surface and well form one charcoal ramp. Filled controls and Review counts keep light lettering on a dark fill. Review intervals use bronze.

Use `raised` for all Topic cards, Dashboard Track cards and Lesson Blocks. Order and state leave the card surface unchanged. Keep hairlines and soft shadows on graph cards. Mark selection in copper, keyboard focus in stone and Topic state with the appropriate icon and words. Keep the same rules in the narrow list and programme.

A hairline frames each Lesson Block. Limit each kind accent to the icon and label. Theory and Link use leaf, Diagram and Code stone, Comparison blue, Quiz gold, Exercise rose, Callout amber and Video plum. Use the neutral `code-bg` well for code, including inline chips and Quiz snippets. Keep paired selection and answer colours on Quiz choices, with borders, marks and labels. Keep dark feedback surfaces on the charcoal ramp.

Set short section and metric labels in muted uppercase Martian Mono at 12px with weight 560 and 0.06em tracking. Keep prose and running readouts in sentence case. Place card labels in the flow so wrapped titles stay clear. Keep all six full destination names on phones and use two rows below 24rem.

Use one `UiMasteryRing` from level 0 through 4. The number, four arcs and localized accessible name travel together. Track strips use a neutral outlined cell at 0, sand at 1, amber at 2, copper at 3 and green at 4. Pair each fill with a numeral at 4.5:1 or better. Ring digits and earned arcs use the numeral ink for levels 0 to 2 and the fill for 3 and 4. Thin unearned arcs stay neutral. The showcase pairs the full strip with all five named rings.

The Track Graph shares routed curves, ports and arrows through `UiTrackTrace`. Curve only between ranks and keep both ends horizontal. Straight segments cross skipped ranks through the gaps reserved by the layout. The Landing can put the featured Public Track immediately after its interactive example. The closing chapter uses a pale surface in the light theme.

Separate global destinations from the active Track. The icon rail and account menu stay available when the Track list is collapsed. Inside a Track or private Lesson, show progress, search, Topics in study order, expandable Lessons with read marks and a link to Review. The Track and Lesson responses supply translated Lesson titles in one batch for the programme. Keep the outline scoped to the shell. At 52rem and below open the same panel from the header and keep the tab bar. Omit an idle desktop header and keep the Lesson trail beside its actions.

The Block index and the sticky narrow menu navigate within the Lesson. Every Block keeps its position, icon and kind above one reading column. Above 56rem, align Share to the column and Mastery to the 13rem Block index. Below that layout, wrap the breadcrumbs and place controls after the title. The Lesson footer offers the two concerns recorded as Flags. Learners can amend or withdraw a saved Flag.

Apply the touch control sizes to coarse pointers and viewports up to 26rem. In a narrow table, keep the sort controls visible and pair values with their column labels so a learner can read a complete row without horizontal scrolling.

## Consequences

The font bundle has two families. Both themes, the showcase and product pages share the same token definitions. Public outlines can still omit private learning state. New Block kinds need a labelled treatment, a specimen and contrast coverage. See [the design concept](../design/CONCEPT.md) for the roles and [the migration record](../design/MIGRATION.md) for bindings.
