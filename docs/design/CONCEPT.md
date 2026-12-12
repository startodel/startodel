# Startodel design concept

The Track Graph explains how Topics connect. The Lesson gives the learner a quiet column for reading and practice. Both show the same Mastery level, current position and next action. The visual decisions are recorded in [ADR 0050](../adr/0050-elevation-and-mastery.md). [ADR 0017](../adr/0017-design-system.md) covers component ownership, theming, CSS specificity and the showcase.

## Colour and contrast

Use the roles in `apps/web/app/assets/design/tokens.css`. Every colour has a dark counterpart. The following values describe the light theme. The swatches in `/design` show both values from the token file.

| Role                                            | Token suffix                    | Colour                                      |
| ----------------------------------------------- | ------------------------------- | ------------------------------------------- |
| Ground and raised cards                         | `bg`, `raised`                  | #FFFFFF                                     |
| Navigation rail                                 | `sidebar`                       | #FAFAF9                                     |
| Secondary and recessed surfaces                 | `surface`, `well`               | #F7F6F3, #F3F1EC                            |
| Hairline and control border                     | `line`, `line-strong`           | #DADAD6, #757773                            |
| Text and secondary text                         | `ink`, `muted`                  | #141413, #4E4A44                            |
| Links, focus and selection                      | `slate`, `deep`                 | #44586A, #293C4A                            |
| Brand mark, primary action and current position | `copper`, `copper-hover`        | #B34312, #96360E                            |
| Success, caution and error                      | `sage`, `ochre`, `oxide`        | #506151, #76520A, #8C3741                   |
| Mastery strokes from 0 to 4                     | `mastery-0` through `mastery-4` | #858C90, #6E7C82, #536D76, #405866, #293C4A |

Use sage sparingly for successful outcomes. A word and a shape carry every state. The primary ink reaches 7:1, secondary ink 5.5:1 and other text 4.5:1 against its background. Use the paired foreground on filled actions, selections and Mastery cells. The keyboard focus outline is 2px slate with 3px clearance. Inset the outline when an overflow boundary would clip it.

## Type and geometry

Literata with optical sizing sets display, titles, navigation and reading text. Lesson prose uses 18px at 1.65 line height, with a maximum measure of 66ch. Martian Mono at 100% width sets code, controls, numbers, keyboard hints and short labels, starting at 12px. Both variable families ship with Latin and Cyrillic. The wordmark is lowercase Martian Mono.

Spacing follows a 4px step. Use 6px corners for small details, 12px for inputs, 16px for cards, 24px for graph stages and a pill for primary and secondary actions. Contact, lift and float each combine two soft shadow layers. Contact grounds a control, lift separates a card from its surroundings and float lifts a stage or overlay. Avoid stacking outlines and shadows. Coarse pointers get targets at least 44px tall and 16px field text.

## Track Graph and Mastery

`boardModel()` lays out Topics and routes TopicEdges. The workspace and server-rendered maps draw the same curves, ports and arrows through `UiTrackTrace` on a dotted canvas. A solid path means the prerequisite is satisfied. A dashed one remains open. Selection outlines one Topic in copper and emphasizes its adjacent paths in slate. Its inspector shows the selected Topic. The narrow list follows study order.

`UiMasteryRing` keeps four arcs visible at every level. Count the heavier strokes or read the digit. The accessible name includes the localized level and its meaning. A Public Track outline carries no learner Mastery. Dense Track strips and analytics tables use the same ramp. A Verdict has a full, half or hollow mark and a word.

## Story pages

Use numbered `UiChapter` sections and shared `UiExhibit` examples. The white Landing hero presents one primary action and an interactive sample Track Graph. When a featured Public Track is available, a strip on the secondary surface shows its programme. Keep the remaining chapters in narrative order. On a Public Track the cover, sticky action and closing chapter share one action. The closing chapter uses the code surface.

## Navigation and Lesson reading

The open rail is 18rem wide and the collapsed rail 3.75rem. A hairline separates navigation from the white canvas. Track titles can wrap to two lines. A private Lesson supplies the rail with Topics in study order, progress and current Mastery. The mobile tab bar keeps all six destinations. Wide Lessons show the Block index beside the column. At up to 56rem of main content width, a sticky menu lists the Blocks in a Lesson with four or more.

Each Block starts with its position, icon and kind. Body text, code and practice share one left edge. The sequence follows the authored Blocks.

| Block               | Surface            | Treatment                                                                               |
| ------------------- | ------------------ | --------------------------------------------------------------------------------------- |
| Theory              | `theory` #F8F7F4   | Reading measure and inline Terms                                                        |
| Code and Comparison | `code-bg` #EFF3F7  | Toolbar, copy controls and horizontal scrolling                                         |
| Quiz                | `quiz` #EFF6F0     | A checked option has a deep slate fill. Answer feedback belongs to the selected option. |
| Exercise            | `exercise` #FFF3F0 | Task, editor where present, hints and explicit solution reveal                          |
| Callout             | `note` #FFF7DE     | One label for the variant, including Gotcha                                             |
| Diagram and Video   | `surface` #F7F6F3  | A framed drawing or media stage                                                         |
| Link                | `well` #F3F1EC     | A separate resource destination                                                         |

Functions use #275465, keywords and objects #863348, strings #3D5533, operators and numbers #6B440A. The toolbar and line numbers remain legible on the code surface. The footer keeps clarity feedback alongside the reading flow. Next is the primary action.

## Grill flow

A GrillSession is a bench test with three states, and the interface names each one.

1. **Answering.** One Grill Question at a time, in the reading voice. A strip of pads shows the whole session and the current position.
2. **Awaiting verdicts.** Answers are sent. The pads turn to dashed rings. The page shows the prompt to give the external agent and says plainly that it is waiting.
3. **Judged.** Each pad takes its Verdict shape. The summary counts strong, partial and weak answers and shows which Topics moved.

## Motion and brand

Transitions use 120, 200 or 320ms. Respect reduced motion, including the flow along a satisfied TopicEdge. The mark is an S-shaped trace between a solid pad and an open ring. Brand assets live in `apps/web/public/brand/`. The share card template is at `/design/og`.
