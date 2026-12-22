# Startodel design concept

The Track Graph explains how Topics connect. The Lesson gives the learner a quiet column for reading and practice. Both show the same Mastery level, current position and next action. The visual decisions are recorded in [ADR 0050](../adr/0050-elevation-and-mastery.md). [ADR 0017](../adr/0017-design-system.md) covers component ownership, theming, CSS specificity and the showcase.

## Colour and contrast

Use the roles in `apps/web/app/assets/design/tokens.css`. The swatches in `/design` and `/ru/design` show the two values together. The light reading ground is white. In the dark theme the page, rail, stage, cards and wells share a warm charcoal base. Use the darker well for recesses and the lighter raised surface for controls and overlays.

| Token               | Light                | Dark              | Role                                       |
| ------------------- | -------------------- | ----------------- | ------------------------------------------ |
| `--s-bg`            | #FFFFFF              | #141413           | Page ground and public covers              |
| `--s-raised`        | #FFFFFF              | #24221F           | Cards, controls and overlays               |
| `--s-sidebar`       | #FAF8F4              | #1A1917           | Navigation rail                            |
| `--s-surface`       | #FAF6EF              | #1D1C1A           | Graph stage and secondary chapters         |
| `--s-well`          | #F3EFE9              | #11100F           | Recessed groups                            |
| `--s-line`          | #DED8CF              | #34312D           | Hairlines                                  |
| `--s-divider`       | #C6BAAC              | #4A453F           | Section rules                              |
| `--s-line-strong`   | #786F65              | #908579           | Control outlines                           |
| `--s-grid`          | #CFC6BA              | #46413B           | Dots of the board grid                     |
| `--s-scrim`         | RGB(20 20 19 / 0.45) | RGB(0 0 0 / 0.65) | Behind an open dialog                      |
| `--s-ink`           | #141413              | #F3EFEA           | Primary text                               |
| `--s-muted`         | #4E4A44              | #B3ADA4           | Secondary text and labels                  |
| `--s-stone`         | #685342              | #CBB59E           | Links, focus, Code and Diagram labels      |
| `--s-deep`          | #392F28              | #E1D3C4           | Strong strokes and highlighted edges       |
| `--s-solid`         | #382F29              | #503E31           | Filled controls and Review counts          |
| `--s-on-solid`      | #FFFFFF              | #FFEAD7           | Text on filled controls                    |
| `--s-bar`           | #664E3B              | #B78760           | Progress and Review intervals              |
| `--s-hover`         | #F3EFE9              | #302F2D           | Neutral row and control hover              |
| `--s-selected`      | #F7EBDF              | #362B22           | Selection and current navigation           |
| `--s-success`       | #EAF4E9              | #1D3024           | Correct answer                             |
| `--s-error`         | #FCE9E9              | #382022           | Wrong answer                               |
| `--s-warning`       | #FFF0CC              | #332914           | Warning surface                            |
| `--s-copper`        | #B34312              | #F5A46F           | Brand, primary action, position and checks |
| `--s-copper-hover`  | #96360E              | #FFBB8E           | Primary hover                              |
| `--s-on-copper`     | #FFFFFF              | #271305           | Text on copper                             |
| `--s-sage`          | #405E47              | #A4D5AB           | Success                                    |
| `--s-ochre`         | #76520A              | #EDC576           | Caution                                    |
| `--s-oxide`         | #8C303B              | #FFA398           | Error                                      |
| `--s-leaf`          | #315C4D              | #A4D0B9           | Theory and Link labels                     |
| `--s-code-bg`       | #F6F5F3              | #181716           | Code and inline code                       |
| `--s-blue`          | #365878              | #A8C9E6           | Comparison label                           |
| `--s-gold`          | #70540F              | #E8CA85           | Quiz label                                 |
| `--s-rose`          | #80444C              | #E9B2B6           | Track Exercise Statement label             |
| `--s-amber`         | #80451D              | #F1B884           | Callout label                              |
| `--s-plum`          | #70466E              | #DCB4DA           | Video label                                |
| `--s-mastery-0`     | #F6F4F0              | #1E1D1B           | Level 0 fill                               |
| `--s-mastery-1`     | #FCEBD3              | #392D21           | Level 1 fill                               |
| `--s-mastery-2`     | #F9C995              | #59371F           | Level 2 fill                               |
| `--s-mastery-3`     | #B44719              | #EF9960           | Level 3 fill                               |
| `--s-mastery-4`     | #30664D              | #95D6AB           | Level 4 fill                               |
| `--s-on-mastery-0`  | #696159              | #ACA69D           | Text on level 0                            |
| `--s-on-mastery-1`  | #85521D              | #E6BE89           | Text on level 1                            |
| `--s-on-mastery-2`  | #793A0F              | #FFB874           | Text on level 2                            |
| `--s-on-mastery-3`  | #FFFFFF              | #2B180C           | Text on level 3                            |
| `--s-on-mastery-4`  | #FFFFFF              | #10281C           | Text on level 4                            |
| `--s-code-keyword`  | #863348              | #FFACC0           | Keywords and objects                       |
| `--s-code-string`   | #3D5533              | #BDDBA9           | Strings                                    |
| `--s-code-constant` | #6B440A              | #F5CA87           | Operators and numbers                      |
| `--s-code-function` | #275465              | #8FD6ED           | Function names                             |

Use `--s-hover` for neutral rows, ghost actions and their open triggers. It darkens light surfaces and lightens dark ones, including raised cards. Keep `--s-well` for recessed groups and disabled controls, `--s-selected` for selection, and `--s-solid` with `--s-on-solid` for highlighted menu options.

Keep copper for the primary action, brand and current position. Use a 2px stone focus ring with 3px clearance. Inset the ring at a clipping boundary. Primary ink reaches 7:1, secondary ink 5.5:1 and other text 4.5:1 against its background. Pair solid, copper and Mastery fills with their own foregrounds. Marks that carry state reach 3:1. Selection uses stone on selected paper. Pair success with sage, error with oxide and warning with ochre. Each state includes a shape and a word.

The shadows use two layers each. The two colours per cell follow the layer order in the stylesheet.

| Shadow               | Light                | Dark                 |
| -------------------- | -------------------- | -------------------- |
| `--s-shadow-contact` | #14141314, #14141314 | #00000040, #00000047 |
| `--s-shadow-lift`    | #14141312, #14141326 | #00000042, #00000075 |
| `--s-shadow-float`   | #14141312, #14141330 | #00000052, #00000099 |

## Type and geometry

Literata with optical sizing sets display, titles, navigation and reading text. Lesson prose uses 18px at 1.65 line height, with a maximum measure of 66ch. Martian Mono at 100% width sets code, controls, numbers, keyboard hints and short labels, starting at 12px. Both variable families ship with Latin and Cyrillic. The wordmark is lowercase Martian Mono.

`UiButton` defaults to Martian Mono. Use `typography="reading"` for a text action that concludes a passage, such as Finish lesson. It uses Literata at weight 550 with normal letter spacing. The variant, size, focus ring and touch target still come from the button. Compare both styles at `/design/components#specimen-button-typography`.

Use `.s-eyebrow` to introduce a section, a card or a metric. Set the short label in muted uppercase Martian Mono at 12px, weight 560, line height 1.4 and 0.06em tracking. Use `.s-label` for running readouts at 12px, weight 500 and line height 1.3. Keep names, instructions and counts in their original case. Let the title do the work when a label would repeat it.

`UiIcon` reserves a square in the text line. Draw at 16 × 16 with a 1.5-unit rounded stroke. Use solid silhouettes for the star and play symbol. Provider marks retain their fills. Name an icon-only action on its button and hide decorative icons from the accessibility tree.

Spacing follows a 4px step. Use 6px corners for small details, 12px for inputs, 16px for cards, 24px for graph stages and a pill for primary and secondary actions. Contact, lift and float each combine two soft shadow layers. Contact grounds a control, lift separates a card from its surroundings and float lifts a stage or overlay. Avoid stacking outlines and shadows. Coarse pointers and viewports up to 26rem get targets of at least 44 × 44px and 16px field text. The Public Profile activity chart uses this target for each day and scrolls horizontally to the most recent week.

In a container up to 35rem wide, `UiTable` presents rows with three or more columns as groups of labelled values. The first cell heads the group. Column headings supply the labels, and sortable headings remain above the groups.

## Track Graph and Mastery

`boardModel()` lays out Topics and routes TopicEdges. The workspace and server-rendered maps draw the same curves, ports and arrows through `UiTrackTrace` on a dotted canvas. Direct connections share a centre line across columns. A TopicEdge starts at the right edge of a card and ends at the left edge of its dependent. The 2-unit stroke turns only in the gaps. A cubic curve meets each horizontal section with a horizontal tangent. The source ring touches the card and the 9 × 10 arrow ends at the target port. Order the ports by their neighbours and reserve a clear passage across skipped columns. A solid path means the prerequisite is satisfied. A dashed one remains open. Selection outlines one Topic in copper and emphasizes its adjacent paths in deep stone. Its inspector shows the selected Topic. The narrow list follows study order. Use `raised` for every Topic card, programme entry and Dashboard Track card regardless of order, Mastery or selection. In the sidebar, emphasize the current Topic with heavier type. A short copper rule marks the current Lesson.

`UiMasteryRing` keeps four arcs visible at every level. Count the heavier strokes or read the digit. The accessible name includes the localized level and its meaning. A Public Track outline carries no learner Mastery. Thin, unearned arcs use `line-strong` at 3:1 or better. The digit and earned arcs share an ink with at least 4.5:1 contrast on the surrounding surface. Histogram bars use that ink too.

`UiTrackStrip` and the analytics distribution pair `mastery-N` with `on-mastery-N`. The neutral level 0 cell has a muted digit and a `line` border in the strip. Sand and amber distinguish levels 1 and 2. Level 3 uses copper and level 4 uses green. For levels 0 to 2 the ring takes the cell's numeral colour. For 3 and 4 it takes the stronger cell fill. Both `/design#scales` and `/ru/design#scales` show the compact strip above all five named rings. The Activity heatmap has its own neutral intensity scale from `line` to `deep`.

A Verdict has a full, half or hollow mark and a word.

## Story pages

Use numbered `UiChapter` sections and shared `UiExhibit` examples. Both the Landing and Public Track open on `bg`. Warm `surface` separates the Track Graph stage and secondary chapters from the white cover in light mode and charcoal cover in dark mode. The Landing pairs a primary action with an interactive sample Track Graph. A subject switcher updates the map, sample Lesson, Quiz and Review together. The closing chapter links to a featured Public Track when available. The Public Track cover pairs the audience label and key facts with a raised outcomes card. A hairline separates its heading from the list. Copper checks sit directly on the card. Keep the remaining chapters in narrative order. On a Public Track the cover, sticky action and closing chapter share one action. The closing chapter returns to warm paper.

## Navigation and Lesson reading

The 4rem icon rail holds the main destinations, counts and account menu. The menu includes theme choice and sign out. The adjacent 17rem panel collapses independently. It lists Tracks with a language filter and progress. In a Track or a private Lesson the panel shows the Track title, percentage of Topics read and full programme. Each Topic keeps its study-order number when filtered and links to its inspector. The chevron opens its Lessons with read marks. Search opens the field on demand. A matching Topic keeps all its Lessons in the results. A matching Lesson keeps its Topic. All Tracks returns to the list. Review stays in the global navigation.

The header shows breadcrumbs and actions where needed. A private Lesson keeps its own trail with the reading controls. At 52rem and below the header opens the same programme in a dialog. Six named tabs have targets of at least 44 × 44px. They fit in one row at 390px and two rows of three below 24rem. On very narrow shells the home mark keeps the link back to the Dashboard. Public Track author names and slugs can wrap separately.

The Lesson header and Blocks share `.s-lesson-grid`. Above 56rem of main content width, Share aligns with the right edge of the reading column. A 24px gap separates the column from the 13rem rail. Mastery starts above the Block index. On phones the breadcrumbs wrap, the title takes a full row and the reading time, Mastery and Share follow. At 22rem or less, time and Mastery stack beside Share. At up to 56rem of main content width, a sticky menu lists the Blocks in a Lesson with four or more.

Each Block starts with its position, icon and kind. Body text, code and practice share one left edge. The sequence follows the authored Blocks.

Every Lesson Block sits on `raised` with a `line` hairline. Colour only the icon and kind together. The position stays muted. Use `code-bg` inside the Code figure, for inline code chips, Markdown fences, Quiz snippets and the Exercise editor. Keep the surrounding explanation on the reading surface.

| Block                     | Label and icon |
| ------------------------- | -------------- |
| Theory and Link           | `leaf`         |
| Diagram and Code          | `stone`        |
| Quiz                      | `gold`         |
| Track Exercise Statement  | `rose`         |
| Callout, including Nuance | `amber`        |
| Comparison                | `blue`         |
| Video                     | `plum`         |

Lesson and Practice Quiz choices use the neutral `hover` surface with an unframed letter. Hover adds a little `ink` to the surface. Selection uses `selected` with a copper edge and check. Keyboard focus adds a separate `stone` ring. Correct and wrong answers use `success` and `error` with a mark and a word. Wrong choices also have a dashed border and struck text. Disabled alternatives keep readable muted text. Read-only choices remain a plain list.

Radio cards and choice chips use a hairline around the group of text and marker. The marker keeps its strong outline.

The toolbar and line numbers remain legible on the code surface. Next question advances the Quiz. Next in the Lesson footer leads to the destination shown beside it. The footer offers two Lesson Flags, Unclear and Too hard. A saved Flag can be edited or withdrawn.

## Grill flow

A GrillSession is a bench test with three states, and the interface names each one.

1. **Answering.** One Grill Question at a time, in the reading voice. A strip of pads shows the whole session and the current position.
2. **Awaiting verdicts.** Answers are sent. The pads turn to dashed rings. The page shows the prompt to give the external agent and says plainly that it is waiting.
3. **Judged.** Each pad takes its Verdict shape. The summary counts strong, partial and weak answers and shows which Topics moved.

## Motion and brand

Transitions use 120, 200 or 320ms. Respect reduced motion, including the flow along a satisfied TopicEdge. The mark is an S-shaped trace between a solid pad and an open ring. Brand assets live in `apps/web/public/brand/`. The share card template is at `/design/og`.

The [YouTube, Boosty and OBS media kit](MEDIA.md) pairs this logo and the light theme’s ink and copper with the [light board and motion rules](YOUTUBE.md). It includes ready PNGs, templates and phone previews.
