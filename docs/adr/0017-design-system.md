# 17. Design system

## Status

Accepted. [ADR 0020](0020-shared-screen-components.md) makes each page and its mock screen render the same components. See [ADR 0050](0050-elevation-and-mastery.md) for the current visual roles.

## Context

Before the migration the web app had one global stylesheet in `app.vue` and each page supplied its own controls. [The design concept](../design/CONCEPT.md) defines a visual identity that needs tokens, fonts, brand files and a component library, in a dark and a light theme.

Pages adopted the system in stages so each route could retain its data and navigation while its presentation changed.

## Decision

**Components live in the web app.** They are in `apps/web/app/components/ui/` and Nuxt registers them with the `Ui` prefix. A `packages/ui` workspace package was rejected: the app is the only consumer, a package would need its own build and type setup, and the image build copies each package manifest by name. Move the components into a package when a second consumer appears.

**Tokens are CSS custom properties.** `apps/web/app/assets/design/tokens.css` is the single source. Each colour is declared once with `light-dark()`. A `data-theme` attribute sets `color-scheme`, so a theme can be applied to the page or to any subtree. The tokens are declared on the root and on every `data-theme` element, because the production build lowers `light-dark()` to variables that resolve where a token is declared. The choice is stored in the `startodel-theme` cookie so the server renders the right theme. A test reads the file and checks WCAG contrast for the documented pairs in both themes. `light-dark()` takes colours only. A token with several parts, such as a shadow, is built from colour tokens or holds `light-dark()` inside each colour position. A test checks this, because the production build lowers the invalid form into something that works and the development server does not.

**Surfaces and feedback have separate roles.** The light Landing and Public Track open on white, with a warm paper stage. The dark page, rail, cards and wells share a warm charcoal ramp. Use `solid` with `on-solid` for filled secondary controls and Review counts. Use `bar` for intervals. Every Topic card, Dashboard Track card and Lesson Block uses the same `raised` surface. A copper outline marks the selected Topic. Copper checks identify Public Track outcomes. Only the Block icon and label take the kind accent defined in [ADR 0050](0050-elevation-and-mastery.md). Quiz selection, success, error and warning each have their own surface, foreground and identifying mark. The showcase renders both themes together. Its swatch inventory, both catalogs and [the colour table](../design/CONCEPT.md) are tested against the stylesheet.

**No CSS or component framework.** Components use scoped styles and the tokens. The library is small, and a utility framework or a vendor kit would bring a second visual language and a larger dependency surface.

**Layout responds to its container.** Components use container queries, not viewport media queries. The app shell pairs an icon rail with a collapsible Track panel. At 52rem and below a tab bar and a header dialog take over. Both widths render `UiNavProgramme`. The Track and private Lesson supply a searchable outline within the enclosing `UiAppShell`. Full destination names wrap as a group into two rows below 24rem. The Lesson header and reading area share the same column definition and 56rem breakpoint. This lets the showcase present narrow and wide variants side by side.

**Fonts are self-hosted.** Martian Mono and Literata come from the `@fontsource-variable` packages and are bundled by the build. Both are under the SIL Open Font License and cover Latin and Cyrillic. No font request leaves the site. Literata uses optical sizing for display, titles and reading. Martian Mono stays at 100% width for code, controls and short readouts. Use the muted 12px uppercase `.s-eyebrow` only for short section and metric labels. Running readouts use `.s-label` in sentence case.

**Icons share a drawing grid.** `UiIcon` reserves a square and draws static paths on a 16-unit grid. Rounded strokes are 1.5 units wide. The star, play symbol and provider marks use fills. The showcase renders the complete register. Browser checks include stroke clearance and nested view boxes.

**The system is scoped to `.s-root`.** Every class and token uses the `s-` prefix. `UiRoot` renders the `.s-root` element, imports the stylesheet, applies the theme and hosts the layer that overlays render in. `reset.css` supplies the element defaults. Every product route uses the `app`, `site` or `focus` layout. [The migration record](../design/MIGRATION.md) maps each route to its layout and showcase screen.

**Styles are ranked by specificity, never by source order.** The development server and the production build emit the same stylesheets in a different order, so two rules of equal specificity from different files can swap between them. There are four tiers. Element defaults such as `:where(.s-root) button` count as one element. Shared classes in `base.css` are written as `:where(.s-root) .s-name` and count as one class. Component rules, scoped or written as `.s-root .s-name`, count as two. A parent that places the root of a child component names its own block first, as in `.s-shell .s-shell__tabs`. `apps/web/test/cascade.mjs` loads pages in a browser and reports every pair of rules that still depends on order.

**Interactive behaviour comes from Reka UI.** `reka-ui` is a headless library: it supplies focus management, keyboard interaction, dismissal, positioning and ARIA wiring, and ships no styles. It backs the dropdown menu, popover, tooltip, select, combobox, dialog, tabs, segmented control, toast, checkbox, radio group, switch, collapsible and pagination. Each `Ui*` component wraps the Reka parts and owns every style, so the library does not appear in pages. Writing this behaviour by hand was rejected: correct focus trapping, typeahead and collision-aware positioning are a large surface to maintain and test. Styled component kits were rejected for the reason given above. The version is pinned exactly and installs under the workspace's minimum release age without an exclusion.

**Overlays render in one layer.** Menus, popovers, tooltips, select lists, dialogs and toasts are teleported to `#s-layer`, an element inside `.s-root`. They therefore keep the tokens and the theme, and stack above the page without per-component `z-index` values. `useLayer()` returns the target.

**Text-entry controls share one box.** `control.css` defines `.s-control`: the border, radius, background, height and every state, which are hover, focus, invalid, read-only, disabled and autofill. `UiInput`, `UiTextarea`, `UiSelect` and `UiCombobox` put that class on their outer element and declare only layout and type. A state is therefore styled once. `UiField` gives its control an id and the id of its hint or error through `useField()`, so the label, `aria-describedby` and `aria-invalid` are wired without props. Buttons and fields share the `--s-control-*` heights. These increase together on touch devices, where fields also use 16-pixel text to prevent iOS from zooming on focus.

**The Track board has one model.** `boardModel()` in `ui-types/board.ts` lays Topics out with dagre and routes every TopicEdge. `UiTrackBoard` draws it with Vue Flow for pan, zoom and selection. `UiTrackMap` draws the same model as static markup on the server, for a Public Track, where `outline` leaves out Mastery and locks, and for small decorative boards. In a narrow container both the workspace and the Public Track use `UiTrackList` in study order with prerequisite designators. In the workspace a row selects a Topic. In the public outline it links to that Topic in the programme. `@vue-flow/minimap` is added for the overview, which appears only while part of the board is out of view.

**Depth and Mastery have shared components and roles.** The contact, lift and float shadows distinguish controls, cards and stages or overlays. Inputs use a 12px radius, cards 16px, graph stages 24px and primary and secondary actions a pill. Copper marks the brand, the primary action and the current position. Stone carries links and the 2px focus ring with a 3px offset. `UiMasteryRing` pairs a digit with four segments and a localized name. Track strips and analytics share paired fills and numerals from neutral through sand, amber and copper to green. Use the higher contrast member of each pair for the ring digit and earned arcs. `UiTrackTrace` renders the same routed curve, port and arrow in both graph views. Each path meets the card horizontally and the arrow tip sits on the target edge. The legend reuses the state icons from the cards.

**Syntax highlighting uses token colours.** Code and inline code chips share the neutral `code-bg` well. Test each syntax ink against that surface at 4.5:1 or better. Shiki runs with a CSS-variables theme, so highlighted code follows the active theme. Tokens are rendered as text nodes, as [ADR 0014](0014-review-practice-and-ui-answers.md) requires.

**A showcase documents the system.** `/design` shows the tokens and every component state, and holds sample screens built from sample data. It is served in development, or when `NUXT_PUBLIC_DESIGN_SHOWCASE=true`. Otherwise it returns 404. The authentication middleware lets these paths through only when the showcase is enabled. The showcase reads no learning data and calls no API.

**Links follow the locale.** A component that navigates takes a `LinkTarget` and renders it with `NuxtLinkLocale`, as [ADR 0016](0016-internationalisation.md) requires. `UiLanguageSwitcher` switches between the routes of the current page.

**Component text comes from the message catalogs.** A label that a component supplies itself, such as “Copy” or a Mastery name, is a message under `ui.*` or an existing key, in Russian and English, as [ADR 0016](0016-internationalisation.md) requires. Text that a page passes in is the page’s to translate. The showcase follows the same locale routing: `/design` renders this text in English and `/ru/design` in Russian. The showcase can include English sample content. `pnpm i18n:check` checks its catalog references and all shared components.

**Browser baseline.** The system relies on `light-dark()`, container queries, `:has()` and `:where()`. All have shipped in current Chrome, Firefox and Safari since mid-2024.

## Amendment (accepted 2026-12-04)

Selecting a Topic outlines its part and lights the traces entering and leaving it. Every part keeps its status styling and every other trace keeps its usual appearance. Dimming a complete or ready part would make it look blocked.

## Consequences

The layout owns the theme, overlays and page chrome. The page guardrails apply to every route outside the showcase.

A token change reaches every component and both themes at once. A new colour needs a light and a dark value and a contrast pair in the test.

The showcase is the place to review visual changes. A new component needs a specimen there, and its built-in text needs a message in both catalogs.

Two font packages, `reka-ui` and `@vue-flow/minimap` are added to the web app. The build bundles the font files, so the image grows by the size of the subsets in use. Reka UI is imported per part, so a page ships only the behaviour it uses.

A Reka UI upgrade can change the parts or the `data-state` attributes that the styles rely on. Review the showcase after each upgrade.

A rule that ties with a rule in another file is a defect even when it looks right in development. Run `apps/web/test/cascade.mjs` after a style change. It needs Playwright and Chrome, which are not dependencies, so it does not run in CI.

Browsers older than the baseline get an unstyled or partly styled interface. Startodel's audience uses current browsers.

## Amendment — Stream overlay

`/overlay` uses a fourth layout, `overlay`, with no header, footer or navigation, so the page can be captured during a stream. See [ADR 0022](0022-stream-overlay-layout.md).
