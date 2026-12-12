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
    title: "Surfaces",
    note: "The reading ground and raised cards share white in the light theme.",
    tokens: [
      ["bg", "Page ground and public covers"],
      ["raised", "Cards, controls and overlays"],
      ["sidebar", "Navigation rail"],
      ["surface", "Graph stage and secondary chapters"],
      ["well", "Recessed groups"],
      ["line", "Hairlines"],
      ["divider", "Section rules"],
      ["line-strong", "Control outlines"],
      ["grid", "Dots of the board grid"],
      ["scrim", "Behind an open dialog"],
    ],
  },
  {
    title: "Ink and accents",
    note: "Primary text reaches 7:1 and secondary text 5.5:1 on every reading surface.",
    tokens: [
      ["ink", "Primary text"],
      ["muted", "Secondary text and labels"],
      ["stone", "Links and keyboard focus"],
      ["deep", "Strong strokes and highlighted edges"],
      ["solid", "Filled controls and Review counts"],
      ["on-solid", "Text on filled controls"],
      ["bar", "Progress and Review intervals"],
      ["selected", "Selection and current navigation"],
      ["success", "Correct answer"],
      ["error", "Wrong answer"],
      ["warning", "Warning surface"],
      ["copper", "Brand, primary action and current position"],
      ["copper-hover", "Primary hover"],
      ["on-copper", "Text on copper"],
      ["sage", "Success"],
      ["ochre", "Caution and outcome checks"],
      ["oxide", "Error"],
    ],
  },
  {
    title: "Lesson Blocks and learning cards",
    note: "Cards cycle through blue, green, rose and yellow in order. A Block keeps its own paper, label and icon.",
    tokens: [
      ["theory", "Theory and green cards"],
      ["leaf", "Theory and Link labels"],
      ["code-bg", "Code and blue cards"],
      ["blue", "Code and Comparison labels"],
      ["quiz", "Quiz, yellow cards and outcome checks"],
      ["gold", "Quiz label"],
      ["exercise", "Exercise and rose cards"],
      ["rose", "Exercise label"],
      ["note", "Callout and hints"],
      ["amber", "Callout label"],
      ["diagram", "Diagram with stone label"],
      ["comparison", "Comparison"],
      ["video", "Video"],
      ["plum", "Video label"],
      ["link", "Link"],
    ],
  },
  {
    title: "Mastery",
    note: "Stone to bronze. The numeral and the number of heavy arcs give the level.",
    tokens: [
      ...levels.map((level): [string, string] => [`mastery-${level}`, `Level ${level} fill`]),
      ...levels.map((level): [string, string] => [`on-mastery-${level}`, `Text on level ${level}`]),
    ],
  },
  {
    title: "Code",
    note: "Each syntax colour passes WCAG AA on the code ground.",
    tokens: [
      ["code-keyword", "Keywords and objects"],
      ["code-string", "Strings"],
      ["code-constant", "Operators and numbers"],
      ["code-function", "Function names"],
    ],
  },
];

export const fontTokens = ["font-mono", "font-read"] as const;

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
  ["text-xs", "Labels and designators", "ramp__sample ramp__sample--mono"],
] as const;

export const spaceScale = [1, 2, 3, 4, 5, 6, 8, 10, 12, 16, 20, 24] as const;

export const radii = ["xs", "sm", "md", "lg", "pill"] as const;

/**
 * Widths the layout is built on. `voice` names the face a ch-based measure is resolved in: a ch
 * follows the font of the element that uses the token.
 */
export const measures = [
  {
    token: "read-measure",
    voice: "read",
    use: "Rendered Markdown at the Lesson reading size.",
  },
  {
    token: "bench-measure",
    use: "The Grill bench. UiGrillBench centres its header, pads, question and answer in this column.",
  },
  { token: "rail", use: "Icon rail and open Track programme." },
  { token: "rail-collapsed", use: "The persistent icon rail." },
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

export const shadows = ["shadow-contact", "shadow-lift", "shadow-float"] as const;
