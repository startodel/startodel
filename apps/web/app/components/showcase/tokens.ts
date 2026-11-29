import source from "~/assets/design/tokens.css?raw";

const stylesheet = source.replace(/\/\*[\s\S]*?\*\//g, "");

function declarations(block: string) {
  return new Map(
    [...block.matchAll(/--s-([a-z0-9-]+):\s*([^;]+);/g)].map(([, name, value]) => [
      name!,
      value!.replace(/\s+/g, " ").trim(),
    ]),
  );
}

const coarseAt = stylesheet.indexOf("@media (pointer: coarse)");
const declared = declarations(stylesheet.slice(0, stylesheet.indexOf("\n}")));
const coarse = declarations(stylesheet.slice(coarseAt));

/** The names of every token in tokens.css, in the order the stylesheet declares them. */
export const tokenNames = [...declared.keys()];

/** A token's value as tokens.css declares it, so the showcase cannot drift from the stylesheet. */
export const tokenValue = (name: string) => declared.get(name) ?? "";

/** The value a token takes on a touch screen, when tokens.css overrides it there. */
export const touchValue = (name: string) => coarse.get(name);

/** Colour tokens read from tokens.css: every token that is one light-dark() pair. */
export const colorTokens = Object.fromEntries(
  [...declared].flatMap(([name, value]) => {
    const pair = value.match(/^light-dark\((.+)\)$/)?.[1]?.split(/,\s*(?![^(]*\))/);
    return pair?.length === 2 ? [[name, { light: pair[0]!, dark: pair[1]! }]] : [];
  }),
);

const levels = [0, 1, 2, 3, 4];

interface ColorGroup {
  title: string;
  note: string;
  tokens: [token: string, role: string][];
}

export const colorGroups: ColorGroup[] = [
  {
    title: "Board",
    note: "The layers a screen is built from, back to front.",
    tokens: [
      ["bg", "Page ground"],
      ["surface", "Cards and bars"],
      ["raised", "Controls and overlays"],
      ["sunken", "Wells and read-only fields"],
      ["line", "Hairlines"],
      ["line-strong", "Control outlines"],
      ["grid", "Dots of the board grid"],
      ["shadow-edge", "The hard edge of shadow 1 and 2"],
      ["scrim", "Behind an open dialog"],
    ],
  },
  {
    title: "Ink",
    note: "Three steps of text. All pass WCAG AA on every board layer.",
    tokens: [
      ["ink", "Primary text"],
      ["ink-2", "Secondary text"],
      ["ink-3", "Labels and metadata"],
      ["inverse", "Selected chips, the current page, tooltips, the highlighted option"],
      ["on-inverse", "Text on inverse"],
    ],
  },
  {
    title: "Copper",
    note: "The single accent. Action, progress and anything that carries signal.",
    tokens: [
      ["copper", "Text and icons"],
      ["copper-fill", "Primary fills and live traces"],
      ["copper-fill-hover", "Hover"],
      ["on-copper", "Text on a copper fill"],
      ["copper-soft", "Tinted ground"],
      ["copper-line", "Tinted outline"],
    ],
  },
  {
    title: "Patina",
    note: "Semantic colours. Each one always appears with a shape and a word.",
    tokens: [
      ["verdigris", "Strong, success"],
      ["verdigris-soft", "Ground"],
      ["verdigris-line", "Outline"],
      ["brass", "Partial, caution"],
      ["brass-soft", "Ground"],
      ["brass-line", "Outline"],
      ["oxide", "Weak, danger"],
      ["oxide-soft", "Ground"],
      ["oxide-line", "Outline"],
      ["steel", "Production, information"],
      ["steel-soft", "Ground"],
      ["steel-line", "Outline"],
      ["focus", "Focus ring"],
    ],
  },
  {
    title: "Mastery",
    note: "One hue that rises in strength from level 0 to 4. The bar count carries the level without colour.",
    tokens: [
      ...levels.map((level): [string, string] => [`mastery-${level}`, `Level ${level} fill`]),
      ...levels.map((level): [string, string] => [`on-mastery-${level}`, `Text on level ${level}`]),
    ],
  },
  {
    title: "Code",
    note: "Syntax colours come from the same metals. Each passes WCAG AA on the code ground.",
    tokens: [
      ["code-bg", "Code ground"],
      ["code-text", "Plain code"],
      ["code-comment", "Comments"],
      ["code-keyword", "Keywords"],
      ["code-string", "Strings"],
      ["code-constant", "Constants and numbers"],
      ["code-function", "Function names"],
      ["code-parameter", "Parameters"],
      ["code-punctuation", "Punctuation"],
    ],
  },
];

export const fontTokens = ["font-mono", "font-ui", "font-read"] as const;

export const typeScale = [
  ["text-5xl", "Landing display", "s-display"],
  ["text-4xl", "Lesson and Track titles", "ramp__sample ramp__sample--read"],
  ["text-3xl", "Page titles and readouts", "s-title"],
  ["text-2xl", "Section titles", "s-title"],
  ["text-xl", "Card titles and Grill Questions", "ramp__sample ramp__sample--read"],
  ["read-size", "Lesson text and written answers", "ramp__sample ramp__sample--read"],
  ["text-lg", "Lead text", "ramp__sample"],
  ["text-md", "Interface text", "ramp__sample"],
  ["text-sm", "Controls and tables", "ramp__sample"],
  ["text-xs", "Captions", "ramp__sample"],
  ["text-2xs", "LABELS AND DESIGNATORS", "ramp__sample ramp__sample--mono"],
] as const;

export const spaceScale = [1, 2, 3, 4, 5, 6, 8, 10, 12, 16, 20, 24] as const;

export const radii = ["xs", "sm", "md", "lg"] as const;

/**
 * Widths the layout is built on. `voice` names the face a ch-based measure is resolved in: a ch
 * follows the font of the element that uses the token.
 */
export const measures = [
  {
    token: "read-measure",
    use: "The Lesson column. UiLessonBlock caps its body here, in the interface face.",
  },
  {
    token: "read-measure",
    voice: "read",
    use: "Rendered Markdown. .s-prose resolves the same token in the reading face, so it comes out wider.",
  },
  {
    token: "bench-measure",
    use: "The Grill bench. UiGrillBench centres its header, pads, question and answer in this column.",
  },
  {
    token: "block-margin",
    use: "The Block margin. The designator and kind of a Lesson Block sit here, left of the column.",
  },
  { token: "rail", use: "The open rail of UiAppShell." },
  { token: "rail-collapsed", use: "The rail collapsed to icons." },
] as const;

export const controlSizes = ["sm", "md", "lg"] as const;

export const fieldTextTokens = [
  ["field-text", "Text in medium and large fields"],
  ["field-text-sm", "Text in small fields and the Exercise editor"],
] as const;

export const durations = [
  ["dur-1", "hover, press"],
  ["dur-2", "tabs, toggles"],
  ["dur-3", "dialogs, progress"],
] as const;

export const easings = [
  ["ease", "Everything that moves into place"],
  ["ease-in", "A toast leaving the screen"],
] as const;

/** Stacking layers, lowest first. */
export const layers = [
  ["z-nav", "Sticky bars: the top bar, the site header and the tab bar of the app shell"],
  ["z-overlay", "The overlay layer: menus, popovers, tooltips, select lists and dialogs"],
  ["z-toast", "Toasts, above everything else"],
] as const;

export const shadows = ["shadow-1", "shadow-2", "shadow-3", "glow"] as const;
