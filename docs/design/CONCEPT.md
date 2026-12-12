# Startodel design concept

The Track Graph explains how Topics connect. The Lesson gives the learner a quiet column for reading and practice. Both show the same Mastery level, current position and next action. The visual decisions are recorded in [ADR 0050](../adr/0050-elevation-and-mastery.md). [ADR 0017](../adr/0017-design-system.md) covers component ownership, theming, CSS specificity and the showcase.

## Colour and contrast

Use the roles in `apps/web/app/assets/design/tokens.css`. Every colour has a dark counterpart. The following values describe the light theme. The swatches in `/design` show both values from the token file.

| Role                                            | Token suffix                    | Colour                                      |
| ----------------------------------------------- | ------------------------------- | ------------------------------------------- |
| Ground and raised cards                         | `bg`, `raised`                  | #FFFFFF                                     |
| Navigation rail                                 | `sidebar`                       | #FAF8F4                                     |
| Secondary and recessed surfaces                 | `surface`, `well`               | #FAF6EF, #F3EFE9                            |
| Hairline and control border                     | `line`, `line-strong`           | #DED8CF, #786F65                            |
| Track Graph dots                                | `grid`                          | #CFC6BA                                     |
| Text and secondary text                         | `ink`, `muted`                  | #141413, #4E4A44                            |
| Links, focus and selection                      | `slate`, `deep`                 | #44586A, #293C4A                            |
| Brand mark, primary action and current position | `copper`, `copper-hover`        | #B34312, #96360E                            |
| Success, caution and error                      | `sage`, `ochre`, `oxide`        | #506151, #76520A, #8C3741                   |
| Mastery strokes from 0 to 4                     | `mastery-0` through `mastery-4` | #87847F, #7D7972, #656563, #49535A, #293C4A |

Use sage sparingly for successful outcomes. A word and a shape carry every state. The primary ink reaches 7:1, secondary ink 5.5:1 and other text 4.5:1 against its background. Use the paired foreground on filled actions, selections and Mastery cells. The keyboard focus outline is 2px slate with 3px clearance. Inset the outline when an overflow boundary would clip it.

## Type and geometry

Literata with optical sizing sets display, titles, navigation and reading text. Lesson prose uses 18px at 1.65 line height, with a maximum measure of 66ch. Martian Mono at 100% width sets code, controls, numbers, keyboard hints and short labels, starting at 12px. Both variable families ship with Latin and Cyrillic. The wordmark is lowercase Martian Mono.

Use `.s-eyebrow` to introduce a section, a card or a metric. Set the short label in muted uppercase Martian Mono at 12px, weight 560, line height 1.4 and 0.06em tracking. Use `.s-label` for running readouts at 12px, weight 500 and line height 1.3. Keep names, instructions and counts in their original case. Let the title do the work when a label would repeat it.

`UiIcon` reserves a square in the text line. Draw at 16 × 16 with a 1.5-unit rounded stroke. Use solid silhouettes for the star and play symbol. Provider marks retain their fills. Name an icon-only action on its button and hide decorative icons from the accessibility tree.

Spacing follows a 4px step. Use 6px corners for small details, 12px for inputs, 16px for cards, 24px for graph stages and a pill for primary and secondary actions. Contact, lift and float each combine two soft shadow layers. Contact grounds a control, lift separates a card from its surroundings and float lifts a stage or overlay. Avoid stacking outlines and shadows. Coarse pointers get targets at least 44px tall and 16px field text.

## Track Graph and Mastery

`boardModel()` lays out Topics and routes TopicEdges. The workspace and server-rendered maps draw the same curves, ports and arrows through `UiTrackTrace` on a dotted canvas. Direct connections share a centre line across columns. A TopicEdge starts at the right edge of a card and ends at the left edge of its dependent. The 2-unit stroke turns only in the gaps. A cubic curve meets each horizontal section with a horizontal tangent. The source ring touches the card and the 9 × 10 arrow ends at the target port. Order the ports by their neighbours and reserve a clear passage across skipped columns. A solid path means the prerequisite is satisfied. A dashed one remains open. Selection outlines one Topic in copper and emphasizes its adjacent paths in slate. Its inspector shows the selected Topic. The narrow list follows study order.

`UiMasteryRing` keeps four arcs visible at every level. Count the heavier strokes or read the digit. The accessible name includes the localized level and its meaning. A Public Track outline carries no learner Mastery. The strokes move from warm stone to slate and reach at least 3:1 against their surfaces. Dense Track strips and analytics tables use the same ramp with paired text colours. A Verdict has a full, half or hollow mark and a word.

## Story pages

Use numbered `UiChapter` sections and shared `UiExhibit` examples. The Landing and Public Track covers use the same warm `surface`. The Landing pairs a primary action with an interactive sample Track Graph. A featured Public Track shows its programme on `raised`. The Public Track cover pairs the audience label and key facts with a raised outcomes card. A hairline separates its heading from the list. Ochre checks sit on `quiz` paper. Keep the remaining chapters in narrative order. On a Public Track the cover, sticky action and closing chapter share one action. The closing chapter uses the code surface.

## Navigation and Lesson reading

The open rail is 18rem wide and the collapsed rail 3.75rem. A hairline separates navigation from the white canvas. Track titles can wrap to two lines. A private Lesson supplies the rail with Topics in study order, progress and current Mastery. The mobile tab bar keeps six full names and targets of at least 44 × 44px. It uses one row at 390px and two rows of three below 24rem.

On very narrow shells with a page action, the home mark keeps the link back to the Dashboard. Public Track author names and slugs can wrap separately.

The Lesson header and Blocks share `.s-lesson-grid`. Above 56rem of main content width, Share aligns with the right edge of the reading column. A 24px gap separates the column from the 13rem rail. Mastery starts above the Block index. On phones the breadcrumbs wrap, the title takes a full row and the reading time, Mastery and Share follow. At 22rem or less, time and Mastery stack beside Share. At up to 56rem of main content width, a sticky menu lists the Blocks in a Lesson with four or more.

Each Block starts with its position, icon and kind. Body text, code and practice share one left edge. The sequence follows the authored Blocks.

| Block               | Surface            | Treatment                                                                               |
| ------------------- | ------------------ | --------------------------------------------------------------------------------------- |
| Theory              | `theory` #F8F7F4   | Reading measure and inline Terms                                                        |
| Code and Comparison | `code-bg` #EFF3F7  | Toolbar, copy controls and horizontal scrolling                                         |
| Quiz                | `quiz` #F5EDDF     | A checked option has a deep slate fill. Answer feedback belongs to the selected option. |
| Exercise            | `exercise` #FFF3F0 | Task, editor where present, hints and explicit solution reveal                          |
| Callout             | `note` #FFF7DE     | One label for the variant, including Gotcha                                             |
| Diagram and Video   | `surface` #FAF6EF  | A framed drawing or media stage                                                         |
| Link                | `well` #F3EFE9     | A separate resource destination                                                         |

Functions use #275465, keywords and objects #863348, strings #3D5533, operators and numbers #6B440A. The toolbar and line numbers remain legible on the code surface. Next question advances the Quiz. Next in the Lesson footer leads to the destination shown beside it. The footer offers two Lesson Flags, Unclear and Too hard. A saved Flag can be edited or withdrawn.

## Grill flow

A GrillSession is a bench test with three states, and the interface names each one.

1. **Answering.** One Grill Question at a time, in the reading voice. A strip of pads shows the whole session and the current position.
2. **Awaiting verdicts.** Answers are sent. The pads turn to dashed rings. The page shows the prompt to give the external agent and says plainly that it is waiting.
3. **Judged.** Each pad takes its Verdict shape. The summary counts strong, partial and weak answers and shows which Topics moved.

## Motion and brand

Transitions use 120, 200 or 320ms. Respect reduced motion, including the flow along a satisfied TopicEdge. The mark is an S-shaped trace between a solid pad and an open ring. Brand assets live in `apps/web/public/brand/`. The share card template is at `/design/og`.
