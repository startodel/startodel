import { readdirSync, readFileSync } from "node:fs";
import ts from "typescript";
import { colorGroups } from "../app/components/showcase/colour-groups";
import { expect, test } from "vite-plus/test";
import { designShowcaseEnabled, isDesignShowcasePath } from "../app/utils/design-showcase";

const css = readFileSync(new URL("../app/assets/design/tokens.css", import.meta.url), "utf8");
const tokens = new Map(
  [
    ...css.matchAll(
      /--s-([a-z0-9-]+):\s*light-dark\(\s*(#[0-9a-f]{6}|rgb\([^)]+\)),\s*(#[0-9a-f]{6}|rgb\([^)]+\))\s*\)/g,
    ),
  ].map(([, name, light, dark]) => [name!, { light: light!, dark: dark! }]),
);

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const channel = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrast(a: string, b: string) {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high! + 0.05) / (low! + 0.05);
}

test("dark surfaces and controls use warm charcoal with light type", () => {
  for (const name of ["bg", "sidebar", "surface", "raised", "well", "hover", "solid"]) {
    const hex = tokens.get(name)!.dark;
    const [red, green, blue] = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
    expect(red, name).toBeGreaterThanOrEqual(green!);
    expect(green, name).toBeGreaterThanOrEqual(blue!);
    expect(luminance(hex), name).toBeLessThan(0.08);
  }
  expect(luminance(tokens.get("on-solid")!.dark)).toBeGreaterThan(0.5);
});

test("neutral hover lifts dark surfaces and shades light surfaces", () => {
  const hover = tokens.get("hover")!;
  for (const name of ["bg", "sidebar", "surface", "raised", "code-bg"]) {
    const rest = tokens.get(name)!;
    expect(luminance(hover.dark), name).toBeGreaterThan(luminance(rest.dark));
    expect(luminance(hover.light), name).toBeLessThan(luminance(rest.light));
  }
});

const tones = ["copper", "stone", "deep", "sage", "ochre", "oxide"];
const grounds = [
  "bg",
  "sidebar",
  "surface",
  "raised",
  "well",
  "hover",
  "selected",
  "success",
  "error",
  "warning",
  "code-bg",
];
const pairs: [foreground: string, background: string, minimum: number][] = [
  ...["ink", "muted", ...tones, "leaf", "blue", "gold", "rose", "amber", "plum"].flatMap((ink) =>
    grounds.map((ground): [string, string, number] => [
      ink,
      ground,
      ink === "ink" ? 7 : ink === "muted" ? 5.5 : 4.5,
    ]),
  ),
  ["on-copper", "copper", 4.5],
  ["on-copper", "copper-hover", 4.5],
  ["on-solid", "solid", 4.5],
  ["bar", "line", 3],
  ["sage", "line", 3],
  ["muted", "line", 3],
  ...["success", "error", "raised", "well"].flatMap((surface) =>
    ["code-function", "code-string", "code-keyword", "code-constant"].map(
      (token): [string, string, number] => [token, surface, 4.5],
    ),
  ),
  ...[0, 1, 2, 3, 4].map((n): [string, string, number] => [`on-mastery-${n}`, `mastery-${n}`, 4.5]),
  ...[
    "ink",
    "muted",
    "code-keyword",
    "code-string",
    "code-constant",
    "code-function",
    "stone",
    "deep",
  ].map((token): [string, string, number] => [token, "code-bg", 4.5]),
  // Rings use the same colour for their numeral and active arcs.
  ...grounds.flatMap((ground): [string, string, number][] => [
    ["on-mastery-0", ground, 4.5],
    ["on-mastery-1", ground, 4.5],
    ["on-mastery-2", ground, 4.5],
    ["mastery-3", ground, 4.5],
    ["mastery-4", ground, 4.5],
  ]),
  // Non-text parts need 3:1 against the ground they sit on (WCAG 1.4.11).
  ...grounds.flatMap((ground): [string, string, number][] => [
    ["line-strong", ground, 3],
    ["bar", ground, 3],
  ]),
];

test("light-dark() holds colours only, so a token works without the production build", () => {
  // A browser accepts nothing but colours here. The production build lowers the function to plain
  // variables and so hides the mistake: the token then works when deployed and not in development.
  const colour = /^(#[0-9a-f]{3,8}|rgb\([^()]*\)|transparent)$/;
  const declarations = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const wrong = [...declarations.matchAll(/light-dark\(((?:[^()]|\([^()]*\))*)\)/g)]
    .map(([, body]) => body!)
    .filter((body) => {
      const parts = body.split(/,(?![^(]*\))/).map((part) => part.trim());
      return parts.length !== 2 || !parts.every((part) => colour.test(part));
    });
  expect(wrong).toEqual([]);
});

test("design tokens define a light and a dark value for every colour pair in use", () => {
  const missing = pairs.flatMap(([a, b]) => [a, b]).filter((name) => !tokens.has(name));
  expect([...new Set(missing)]).toEqual([]);
});

test.each(["light", "dark"] as const)(
  "design tokens meet WCAG contrast in the %s theme",
  (theme) => {
    const failures = pairs.flatMap(([foreground, background, minimum]) => {
      const ratio = contrast(tokens.get(foreground)![theme], tokens.get(background)![theme]);
      return ratio >= minimum
        ? []
        : [`${foreground} on ${background}: ${ratio.toFixed(2)} < ${minimum}`];
    });
    expect(failures).toEqual([]);
  },
);

test("the showcase and colour reference cover every themed swatch", () => {
  const names = [...tokens.keys()].sort();
  expect(colorGroups.flatMap((group) => group.tokens).sort()).toEqual(names);
  const reference = readFileSync(
    new URL("../../../docs/design/CONCEPT.md", import.meta.url),
    "utf8",
  );
  for (const [name, { light, dark }] of tokens) {
    const row = reference.split("\n").find((line) => line.includes("`--s-" + name + "`"));
    expect(row, name).toContain(light.toUpperCase());
    expect(row, name).toContain(dark.toUpperCase());
  }
  for (const locale of ["ru", "en"]) {
    const labels = JSON.parse(
      readFileSync(new URL("../i18n/locales/" + locale + ".json", import.meta.url), "utf8"),
    ).showcase.palette;
    expect(Object.keys(labels).sort()).toEqual(names);
  }
});

test.each(["light", "dark"] as const)(
  "Mastery starts close to the card and gains contrast through level 4 in %s",
  (theme) => {
    const card = tokens.get("raised")![theme];
    const fills = [0, 1, 2, 3, 4].map((n) => tokens.get(`mastery-${n}`)![theme]);
    expect(contrast(fills[0]!, card)).toBeLessThan(1.2);
    const ground = tokens.get("bg")![theme];
    const steps = fills.map((fill) => contrast(fill, ground));
    for (const [i, step] of steps.slice(1).entries()) expect(step).toBeGreaterThan(steps[i]!);
    expect(contrast(fills[3]!, card)).toBeGreaterThan(4.5);
    expect(contrast(fills[4]!, card)).toBeGreaterThan(4.5);
  },
);

test("tokens are declared on every theme scope so a nested theme survives the production build", () => {
  expect(css).toMatch(/:root,\s*\[data-theme\]\s*\{\s*\/\*[^*]*\*\/\s*--s-bg:/);
});

test("the design showcase is served only in development or behind its flag", () => {
  expect(designShowcaseEnabled(true, false)).toBe(true);
  expect(designShowcaseEnabled(false, true)).toBe(true);
  expect(designShowcaseEnabled(false, "true")).toBe(true);
  expect(designShowcaseEnabled(false, false)).toBe(false);
  expect(designShowcaseEnabled(false, "false")).toBe(false);
  expect(designShowcaseEnabled(false, undefined)).toBe(false);
});

test("only showcase paths skip the Session check", () => {
  expect(
    ["/design", "/design/", "/design/components", "/Design/screens/lesson", "/ru/design"].map(
      isDesignShowcasePath,
    ),
  ).toEqual([true, true, true, true, true]);
  expect(
    ["/", "/designs", "/settings/design", "/api/design", "/designer", "/ru/designs", "/ru"].map(
      isDesignShowcasePath,
    ),
  ).toEqual([false, false, false, false, false, false, false]);
});

const appDir = new URL("../app/", import.meta.url);

test("UI helper modules live outside the component directory", () => {
  const files = readdirSync(new URL("components/ui/", appDir), {
    recursive: true,
    encoding: "utf8",
  });
  expect(files.filter((file) => file.endsWith(".ts"))).toEqual([]);
});

function vueFiles(dir: string) {
  return readdirSync(new URL(dir, appDir), { recursive: true, encoding: "utf8" })
    .filter((name) => name.endsWith(".vue"))
    .map((name) => dir + name);
}

function sourceOf(file: string) {
  return readFileSync(new URL(file, appDir), "utf8");
}

test("every declared design token has a consumer outside the showcase", () => {
  const sources = readdirSync(appDir, { recursive: true, encoding: "utf8" })
    .filter(
      (file) =>
        /\.(css|ts|vue)$/.test(file) && !/^(?:components\/showcase|pages\/design)\//.test(file),
    )
    .map(sourceOf)
    .join("\n");
  const declarations = new Set(Array.from(css.matchAll(/(--s-[a-z0-9-]+):/g), (m) => m[1]));
  const uses = new Set(Array.from(sources.matchAll(/var\((--s-[a-z0-9-]+)[,)]/g), (m) => m[1]));
  expect([...declarations].filter((name) => !uses.has(name))).toEqual([]);
});

test("headings use optically sized Literata with natural word spacing", () => {
  const base = sourceOf("assets/design/base.css");
  expect(base).toContain("font-optical-sizing: auto");
  const headings = base.match(
    /\.s-display,\s*:where\(\.s-root\) \.s-title,\s*:where\(\.s-root\) \.s-subtitle\s*\{([^}]*)\}/,
  )?.[1];
  expect(headings).toContain("font-family: var(--s-font-read)");
  expect(base).not.toContain("word-spacing:");
  expect(base).not.toMatch(/font-stretch:\s*(75|87\.5)%/);
});

test("the top bar hides only an empty action slot with at most one crumb on wide shells", () => {
  const bar = sourceOf("components/ui/TopBar.vue");
  expect(bar).toMatch(
    /<slot>\s*<span v-if="\(crumbs\?\.length \?\? 0\) <= 1" class="s-topbar__idle" hidden \/>\s*<\/slot>/,
  );
  expect(bar).toMatch(
    /@container s-shell \(width > 52rem\)\s*\{\s*\.s-topbar:has\(\.s-topbar__idle\)\s*\{\s*display: none/,
  );
  expect(bar).toMatch(
    /@container s-shell \(width > 52rem\)\s*\{[\s\S]*\.s-topbar__lang\s*\{\s*display: none/,
  );
});

test("notice actions align with the title and use the button's own ink", () => {
  const notice = sourceOf("components/ui/Notice.vue");
  const actions = notice.match(/\.s-notice__actions\s*\{([^}]*)\}/)?.[1];
  expect(actions).toContain("--_ink: initial");
  expect(actions).not.toMatch(/align-self:\s*center/);
});

test("Lesson readers and the feedback showcase offer the same Lesson clarity prompt", () => {
  const end = sourceOf("components/ui/LessonReader.vue").split("#end>").at(-1)!;
  expect(end).toContain('<UiLessonClarity v-if="feedback"');
  expect(sourceOf("components/showcase/sections/Feedback.vue")).toContain("<UiLessonClarity");
});

// Nuxt's Lazy prefix changes how the component is loaded, not which component is rendered.
function componentTags(source: string) {
  return [...source.matchAll(/<(?:Lazy)?((?:Ui|Showcase)\w+)\b/g)].map(([, tag]) => tag!);
}

test("every UI component is rendered by a showcase specimen", () => {
  const components = new Map(
    vueFiles("components/ui/").map((file) => ["Ui" + file.split("/").at(-1)!.split(".")[0], file]),
  );
  // A specimen also exercises its nested parts, e.g. the rail and tab bar in UiAppShell.
  const pending = [...vueFiles("pages/design/"), ...vueFiles("components/showcase/")];
  const visited = new Set<string>();
  while (pending.length) {
    const file = pending.pop()!;
    if (visited.has(file)) continue;
    visited.add(file);
    for (const tag of componentTags(sourceOf(file))) {
      const component = components.get(tag);
      if (component) pending.push(component);
    }
  }
  expect([...components.values()].filter((file) => !visited.has(file))).toEqual([]);
});

test("every UI component has its own specimen, a mock screen or a host that shows it", () => {
  const components = new Map(
    vueFiles("components/ui/").map((file) => ["Ui" + file.split("/").at(-1)!.split(".")[0], file]),
  );
  // Only sections mounted by the specimen pages count here.
  const page = sourceOf("pages/design/components.vue");
  const sections = [...page.matchAll(/<ShowcaseSections(\w+)\b/g)].map(
    ([, name]) => `components/showcase/sections/${name}.vue`,
  );
  const pages = [
    ...readdirSync(new URL("pages/design/", appDir), { encoding: "utf8" })
      .filter((name) => name.endsWith(".vue"))
      .map((name) => "pages/design/" + name),
    ...vueFiles("components/showcase/planned/"),
    ...sections,
  ];
  const direct = new Set(pages.flatMap((page) => componentTags(sourceOf(page))));

  // Whole screens. A specimen would repeat the mock screen at full size, so the section of the
  // components page lists the component with a link to that screen instead.
  const screens: Record<string, string> = {
    UiBoardList: "board-list",
    UiBoardWorkspace: "board-workspace",
    UiTrackReset: "track-reset",
    UiAuthorAnalytics: "analytics",
    UiLearnerAnalytics: "analytics",
    UiDashboardOverview: "dashboard",
    UiFeedbackInbox: "flags",
    UiLanding: "landing",
    UiLegalDocument: "legal",
    UiLessonReader: "lesson",
    UiPractice: "reviews",
    UiPracticeQuiz: "reviews",
    UiProgressOverview: "progress",
    UiPublicProfile: "public-profile",
    UiPublicProfileSettings: "settings",
    UiPublicTrack: "public-track",
    UiReviewsOverview: "reviews",
    UiSettings: "settings",
    UiTopicOverview: "track",
    UiTrackOverview: "track",
    UiTrackWorkspace: "track",
    UiTrackPractice: "track",
    UiTrackExercise: "track",
    UiTrackAuthorSummary: "track",
  };
  // Parts that only their host mounts, so every specimen of the host shows them.
  const parts: Record<string, string> = {
    // Each homepage part is visible in the landing screen.
    ...Object.fromEntries(
      vueFiles("components/ui/landing/").map((file) => [
        "Ui" + file.split("/").at(-1)!.split(".")[0],
        "UiLanding",
      ]),
    ),
    UiLandingWheel: "UiLandingLesson",
    // The rail of a wide shell and the tabs of a narrow one.
    UiNavRail: "UiAppShell",
    UiDashboardAgenda: "UiDashboardOverview",
    UiDashboardWeek: "UiDashboardOverview",
    UiReviewEntry: "UiReviewsOverview",
    UiNavProgramme: "UiAppShell",
    UiNavAccount: "UiNavRail",
    UiTabBar: "UiAppShell",
    // The client-only canvas behind the board view.
    UiTrackCanvas: "UiTrackBoard",
    UiTrackProgramme: "UiTrackOverview",
    UiTrackPracticeRows: "UiTrackPractice",
    UiTrackTrace: "UiTrackMap",
    UiBoardInspector: "UiBoardWorkspace",
    UiBoardVisual: "UiBoardDetails",
    UiBoardDiagram: "UiBoardVisual",
    UiBoardScale: "UiBoardVisual",
    UiBoardCardEditor: "UiBoardWorkspace",
    UiBoardPublications: "UiBoardWorkspace",
    UiBoardNode: "UiBoardCanvas",
    UiBoardEdge: "UiBoardCanvas",
    // The column of Blocks with the parts list beside it.
    UiLessonLayout: "UiLessonReader",
    UiCodeBar: "UiCodeViewer",
    UiCodeProse: "UiTrackExercise",
    UiExerciseStep: "UiTrackExercise",
    UiExerciseStatement: "UiTrackExercise",
    UiTermsCheckbox: "UiTrackVisibility",
    // The cover, the chapters and the colophon of a Public Track are visible in its screen.
    ...Object.fromEntries(
      vueFiles("components/ui/public-track/").map((file) => [
        "Ui" + file.split("/").at(-1)!.split(".")[0],
        "UiPublicTrack",
      ]),
    ),
    UiReportLink: "UiPublicTrackColophon",
    UiTopicObjectives: "UiTopicDetails",
    UiPublicTopicRow: "UiPublicTrackProgramme",
    UiLessonDiff: "UiLessonComparison",
    UiLessonExpand: "UiLessonComparison",
    UiPanZoom: "UiLessonDiagram",
    UiZoomControls: "UiPanZoom",
    UiTranslationBanner: "UiLessonReader",
    UiReadingLanguage: "UiTrackWorkspace",
    // The root every showcase page renders inside, and the toasts it mounts once.
    UiRoot: "ShowcaseRoot",
    UiToaster: "UiRoot",
  };

  const problems: string[] = [];
  for (const name of components.keys())
    if (!direct.has(name) && !(name in screens) && !(name in parts))
      problems.push(`${name} has no specimen and is in neither map`);
  for (const name of [...Object.keys(screens), ...Object.keys(parts)]) {
    if (!components.has(name)) problems.push(`${name} is not a UI component`);
    if (direct.has(name)) problems.push(`${name} has a specimen now, drop it from the map`);
  }

  const registry = sourceOf("components/showcase/screens.ts");
  for (const [name, id] of Object.entries(screens)) {
    if (!registry.includes(`id: "${id}"`)) {
      problems.push(`${name}: there is no screen "${id}"`);
      continue;
    }
    const mock = id.replace(/(?:^|-)(\w)/g, (_, letter: string) => letter.toUpperCase());
    if (!componentTags(sourceOf(`components/showcase/screens/${mock}.vue`)).includes(name))
      problems.push(`${name}: the mock screen "${id}" does not render it`);
  }
  for (const [name, host] of Object.entries(parts)) {
    const file = components.get(host) ?? host.replace("Showcase", "components/showcase/") + ".vue";
    if (!componentTags(sourceOf(file)).includes(name))
      problems.push(`${name}: ${host} does not render it`);
    if (!direct.has(host) && !(host in parts) && !(host in screens))
      problems.push(`${name}: ${host} has no specimen`);
  }
  expect(problems).toEqual([]);

  // The components page links each screen-sized component to its screen.
  const listed = [
    ...sections
      .map(sourceOf)
      .join("\n")
      .matchAll(/screen:\s*"([\w-]+)",\s*component:\s*"(Ui\w+)"/g),
  ].map(([, id, name]) => [name!, id!]);
  expect(Object.fromEntries(listed)).toEqual(screens);
});

function usesDesignLayout(source: string) {
  const script = [...source.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)]
    .map(([, block]) => block)
    .join("\n");
  if (!script.includes("definePageMeta")) return false;
  const { statements } = ts.createSourceFile(
    "page.ts",
    script,
    ts.ScriptTarget.Latest,
    false,
    ts.ScriptKind.TS,
  );
  for (const statement of statements) {
    if (!ts.isExpressionStatement(statement) || !ts.isCallExpression(statement.expression))
      continue;
    const {
      expression,
      arguments: [meta],
    } = statement.expression;
    if (
      !ts.isIdentifier(expression) ||
      expression.text !== "definePageMeta" ||
      !meta ||
      !ts.isObjectLiteralExpression(meta)
    )
      continue;
    return meta.properties.some(
      (prop) =>
        ts.isPropertyAssignment(prop) &&
        (ts.isIdentifier(prop.name) || ts.isStringLiteral(prop.name)) &&
        prop.name.text === "layout" &&
        ts.isStringLiteral(prop.initializer) &&
        ["app", "site", "focus", "overlay", "workspace"].includes(prop.initializer.text),
    );
  }
  return false;
}

const productPages = vueFiles("pages/").filter((file) => !file.startsWith("pages/design/"));

test("every product page explicitly selects a design layout", () => {
  expect(productPages.filter((file) => !usesDesignLayout(sourceOf(file)))).toEqual([]);
});

test("a layout must be declared directly in page metadata", () => {
  const page = (meta: string) => `<script setup>definePageMeta(${meta})</script>`;
  expect(usesDesignLayout("<template><input /></template>")).toBe(false);
  expect(usesDesignLayout(page('{ layout: "default" }'))).toBe(false);
  expect(usesDesignLayout(page('{ custom: { layout: "app" } }'))).toBe(false);
  for (const layout of ["app", "site", "focus", "overlay", "workspace"])
    expect(usesDesignLayout(page(`{ custom: {}, layout: "${layout}" }`))).toBe(true);
});

test("every product page uses tokens and UI controls", () => {
  for (const file of productPages) {
    const source = sourceOf(file);
    for (const [, style] of source.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/g)) {
      expect(style, file).not.toMatch(/#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?)\(|\bfont-family\s*:/i);
    }
    const template = source.match(/<template\b[^>]*>([\s\S]*)<\/template>/)?.[1];
    expect(template, file).toBeDefined();
    expect(template, file).not.toMatch(/<(?:input|select|textarea|button)(?=[\s/>])/i);
  }
});

test.each([
  ["u/[login]/index", "site"],
  ["u/[login]/[slug]/index", "site"],
  ["u/[login]/[slug]/lessons/[lessonId]", "site"],
  ["settings/index", "workspace"],
  ["settings/connect", "workspace"],
  ["index", "site"],
  ["boards/index", "workspace"],
  ["boards/[id]", "focus"],
  ["b/[version]", "focus"],
  ["dashboard", "app"],
  ["flags", "app"],
  ["progress", "app"],
  ["reviews/index", "app"],
  ["reviews/[topicId]/practice", "app"],
  ["lessons/[id]", "app"],
  ["exercises/[id]", "app"],
  ["tracks/[slug]", "app"],
  ["tracks/[slug]/index", "app"],
  ["tracks/[slug]/exercises", "app"],
  ["tracks/[slug]/audit", "app"],
  ["tracks/[slug]/analytics", "app"],
  ["tracks/[slug]/codes", "app"],
  ["topics/[id]", "app"],
  ["grills/index", "app"],
  ["grills/[id]", "app"],
  ["overlay", "overlay"],
])("%s selects the %s layout", (page, layout) => {
  const file = "pages/" + page + ".vue";
  expect(productPages).toContain(file);
  expect(sourceOf(file)).toContain('layout: "' + layout + '"');
});

test("the Lesson page binds projected Blocks and supplies feedback only from submission or reveal", () => {
  const page = sourceOf("pages/lessons/[id].vue");
  expect(page).toContain("blocks: lesson.blocks.map(publicBlock)");
  const quiz = page.match(/<UiLessonQuizResult\b[^>]+>/)?.[0];
  expect(quiz).toContain(':questions="b.questions"');
  expect(quiz).toContain(':result="results.get(b.id)!"');
  expect(quiz).toContain(':answers="answers[b.id]"');
  const result = sourceOf("components/ui/LessonQuizResult.vue");
  expect(result).toMatch(/<UiQuiz\b[^>]+:model-value=[^>]+:result=/);
  expect(result).not.toMatch(/<dl\b|<UiBadge\b/);
  const session = page.match(/<UiQuizSession\b[^>]+[\s\S]*?\/>/)?.[0];
  expect(session).toContain('mode="lesson"');
  expect(session).toContain("check(b.id, index, response)");
  expect(session).toContain('@finish="(_, index) => submit(b.id, index)"');
  expect(page).not.toContain("<UiExercise");
  expect(quiz).not.toMatch(/v-bind=|correctIndex|explanation|b\.solution/);
});

test("both Track board views use the shared layout and the narrow view uses the Topic list", () => {
  for (const view of ["TrackBoard", "TrackMap"]) {
    expect(sourceOf("components/ui/" + view + ".vue")).toContain(
      "boardModel(props.topics, props.edges",
    );
  }
  expect(sourceOf("components/ui/TrackBoard.vue")).toContain("<UiTrackList");
});

test("the Grill session and its specimen use one bench for progress, summary and navigation", () => {
  for (const file of ["pages/grills/[id].vue", "components/showcase/screens/Grill.vue"]) {
    const view = sourceOf(file);
    expect(view, file).toContain("<UiGrillBench");
    expect(view, file).not.toMatch(/<UiGrillStrip|<UiVerdictTally|bench__nav/);
  }
  const bench = sourceOf("components/ui/GrillBench.vue");
  expect(css).toMatch(/--s-bench-measure:\s*54rem;/);
  const column = bench.match(/\.s-bench\s*\{([^}]+)\}/)?.[1];
  expect(column).toContain("max-width: var(--s-bench-measure)");
  expect(column).toContain("margin-inline: auto");
  for (const tag of ["UiGrillStrip", "UiGrillSummary", "UiGrillQuestion"]) {
    expect(bench).toContain("<" + tag);
  }
});

test("the Grill list and sessions specimen share a linked row with its date and status", () => {
  for (const file of ["pages/grills/index.vue", "components/showcase/screens/Grill.vue"]) {
    const view = sourceOf(file);
    expect(view, file).toContain("<UiGrillRow");
    expect(view, file).not.toMatch(/sessions__|grill\.stats/);
  }
  const row = sourceOf("components/ui/GrillRow.vue");
  for (const tag of ["NuxtLinkLocale", "time", "h2", "UiBadge"]) expect(row).toContain("<" + tag);
});

test("Progress and its specimen render the same screen with sortable Topic headers", () => {
  for (const file of ["pages/progress.vue", "components/showcase/screens/Progress.vue"]) {
    const view = sourceOf(file);
    expect(view, file).toContain("<UiProgressOverview");
    expect(view, file).not.toMatch(/<UiSelect|<UiTable|<style/);
  }
  expect(sourceOf("components/ui/ProgressTopics.vue")).toContain("<UiTable");
});

test("the email steps, link result and Sign-in settings share their showcase components", () => {
  for (const file of [
    "pages/signin/index.vue",
    "pages/signin/link.vue",
    "components/showcase/screens/Signin.vue",
  ])
    expect(sourceOf(file)).toContain("<UiSignInPanel");
  for (const file of ["pages/settings/index.vue", "components/showcase/screens/Settings.vue"])
    expect(sourceOf(file)).toContain("<UiSignInMethods");
  expect(sourceOf("components/ui/EmailChallenge.vue")).toContain("<UiCodeInput");
  // One real input takes the code, so a browser can fill it from the message.
  const code = sourceOf("components/ui/CodeInput.vue");
  expect(code.match(/<input\b/g)).toHaveLength(1);
  expect(code).toContain('autocomplete="one-time-code"');
  expect(code).toContain('inputmode="numeric"');
});

test("connect and the home start share the app shell, and focus pages keep a language switcher", () => {
  for (const file of ["pages/settings/connect.vue", "components/showcase/screens/Connect.vue"]) {
    const view = sourceOf(file);
    expect(view, file).toContain("<UiConnectAgent");
    expect(view, file).not.toContain("<style");
  }
  expect(sourceOf("pages/dashboard.vue")).toContain("browseTo");
  expect(sourceOf("components/ui/FirstTrack.vue")).toContain("homeStart.browse");
  expect(sourceOf("components/ui/FocusLayout.vue")).toContain("<UiLanguageSwitcher");
  expect(sourceOf("components/ui/NavRail.vue")).toContain("<UiLanguageSwitcher");
  expect(sourceOf("components/ui/TopBar.vue")).toContain("<UiLanguageSwitcher");
  expect(sourceOf("layouts/focus.vue")).not.toContain("<style");
  const connect = sourceOf("components/ui/ConnectAgent.vue");
  for (const client of ["chatgpt", "claude", "grok", "other"])
    expect(connect).toContain(`"${client}"`);
  expect(connect).toContain('t("agent.another")');
  expect(connect).toContain("t('agent.advanced')");
  expect(connect).toContain("<UiAgentIdentity");
  expect(sourceOf("components/showcase/screens/Connect.vue")).toContain('v-model:adding="adding"');
  expect(connect.match(/<UiCopyField\b[^>]*:value="endpoint"/g)).toHaveLength(1);
  expect(connect).toMatch(/<UiCollapsible[^>]*:title="t\('agent\.advanced'\)"[\s\S]*token\.create/);
  expect(connect).not.toMatch(/UiCollapsible[^>]*client === 'other'/);
});

test("consent and connections use the same controls in the product and the showcase", () => {
  for (const file of ["pages/reset-track.vue", "components/showcase/screens/TrackReset.vue"])
    expect(sourceOf(file)).toContain("<UiTrackReset");
  for (const file of ["pages/consent.vue", "components/showcase/screens/Consent.vue"])
    expect(sourceOf(file)).toContain("<UiConsentPanel");
  for (const file of ["pages/settings/index.vue", "components/showcase/screens/Settings.vue"])
    expect(sourceOf(file)).toContain("<UiConnections");
  for (const file of ["pages/settings/connect.vue", "components/showcase/screens/Connect.vue"])
    expect(sourceOf(file)).toContain("<UiConnectAgent");
});

test("Settings and its specimen render the same groups and connection controls", () => {
  for (const file of ["pages/settings/index.vue", "components/showcase/screens/Settings.vue"]) {
    const view = sourceOf(file);
    expect(view, file).toMatch(/<UiSettings\b/);
    for (const tag of ["UiConnections", "UiPublicProfileSettings"])
      expect(view, file).toContain("<" + tag);
    expect(view, file).not.toMatch(/<UiSettingsGroup|<UiTable|<UiModal|<style/);
  }
  const screen = sourceOf("components/ui/Settings.vue");
  for (const tag of ["UiPageHeader", "UiSettingsGroup", "UiSettingsRow", "UiLanguageSwitcher"])
    expect(screen).toContain("<" + tag);
  const list = sourceOf("components/ui/Connections.vue");
  for (const tag of ["UiAgentIdentity", "UiModal"]) expect(list).toContain("<" + tag);
  expect(sourceOf("components/showcase/sections/Account.vue")).toContain("<UiAgentIdentity");
  const planned = sourceOf("components/showcase/planned/Agent.vue");
  expect(planned).not.toContain("<UiAgentIdentity");
  expect(planned).toContain("<UiAgentFit");
});

test("the Dashboard and its specimen render the same overview and keep the Next Step in the page", () => {
  for (const file of ["pages/dashboard.vue", "components/showcase/screens/Dashboard.vue"]) {
    const view = sourceOf(file);
    expect(view, file).toContain("<UiDashboardOverview");
    expect(view, file).not.toMatch(/<UiNextUp|<UiTrackStrip|<UiTimelineItem|<UiWeekStrip|<style/);
  }
  expect(sourceOf("pages/dashboard.vue")).toContain("const hero = computed");
  const overview = sourceOf("components/ui/DashboardOverview.vue");
  for (const tag of [
    "UiFirstTrack",
    "UiDashboardAgenda",
    "UiTrackRows",
    "UiActivityTimeline",
    "UiDashboardWeek",
    "UiLeitnerRack",
  ])
    expect(overview).toContain("<" + tag);
  const agenda = sourceOf("components/ui/DashboardAgenda.vue");
  for (const tag of ["UiNextUp", "UiTrackStrip", "UiProgress"]) expect(agenda).toContain("<" + tag);
  expect(overview).not.toContain("<UiDueList");
});

test("homepage copy uses short punctuation in both languages", () => {
  for (const locale of ["ru", "en"]) {
    const { home } = JSON.parse(
      readFileSync(new URL(`../i18n/locales/${locale}.json`, import.meta.url), "utf8"),
    );
    expect(home, locale).toBeDefined();
    const copy = JSON.stringify(home);
    expect(copy, locale).not.toMatch(/[–—]|\b(?:AI|LLMs?|models?)\b|neural net|Node\.js/i);
    if (locale === "ru")
      expect(copy).not.toMatch(/(?<!\p{L})(?:мы|наш[аеи]?|ии)(?!\p{L})|нейросет|модел|T\d{2}/iu);
  }
});

test("the hub is a shared neutral screen with independent product destinations", () => {
  const page = sourceOf("pages/app.vue");
  const component = sourceOf("components/ui/ProductHub.vue");
  const specimen = sourceOf("components/showcase/sections/Account.vue");
  expect(page).toContain("<UiProductHub");
  expect(specimen).toContain("<UiProductHub");
  expect(component).toContain('learningTo: "/dashboard"');
  expect(component).toContain('boardsTo: "/boards"');
  expect(page).not.toContain("useDashboard(");
  expect(page).not.toContain('"/api/dashboard"');
  expect(page).toContain('"/api/dashboard/onboarding"');
  expect(page).toContain('"/api/boards"');
  expect(page).toContain('content: "noindex"');
  expect(page).not.toContain("<style");
});

test("the Landing and its specimen render one screen whose copy comes from the catalogs", () => {
  for (const file of ["pages/index.vue", "components/showcase/screens/Landing.vue"]) {
    const view = sourceOf(file);
    expect(view, file).toContain("<UiLanding");
    expect(view, file).not.toMatch(/<section|<UiTrackMap|<UiButton|<style/);
  }
  const specimen = sourceOf("components/showcase/screens/Landing.vue");
  expect(specimen).not.toMatch(/useFeaturedTrack|useFetch/);
  const preview = sourceOf("components/ui/landing/LandingLesson.vue");
  expect(preview).toContain("<UiLessonBlock");
  expect(preview).not.toMatch(/s-diagram__|s-block__body/);
  const page = sourceOf("pages/index.vue");
  expect(page).toContain('usePublicHead(t("home.title"), t("home.description"), "/")');
  expect(page).toContain('@sign-in="rememberLanguage"');
});

test("the public Landing offers both product destinations before the learning walkthrough", () => {
  const home = sourceOf("components/ui/Landing.vue");
  expect(home.indexOf("<UiLandingProducts")).toBeGreaterThanOrEqual(0);
  expect(home.indexOf("<UiLandingProducts")).toBeLessThan(home.indexOf("<UiLandingHero"));
  const products = sourceOf("components/ui/landing/LandingProducts.vue");
  for (const to of ["/dashboard", "/boards"]) expect(products).toContain(`to="${to}"`);
  expect(products).not.toMatch(/useFetch|useUserSession/);
});

test("the Landing is one story of numbered chapters built from shared parts", () => {
  const landing = sourceOf("components/ui/Landing.vue");
  const story = [
    "<UiLandingHero",
    "<UiLandingLesson",
    "<UiLandingPractice",
    "<UiLandingReviews",
    'id="start"',
  ];
  const found = story.map((tag) => landing.indexOf(tag));
  expect(found).not.toContain(-1);
  expect(found).toEqual([...found].sort((a, b) => a - b));
  expect(landing).not.toMatch(/<section|<h[1-6]|<style/);
  const step = sourceOf("components/ui/landing/LandingStep.vue");
  expect(step).toMatch(/<template>\s*<UiChapter\b/);
  const chapters = [...landing.matchAll(/<UiLandingStep\b[^>]*>([\s\S]*?)<\/UiLandingStep>/g)];
  expect(chapters).toHaveLength(3);
  for (const [index, chapter] of chapters.entries()) {
    expect(chapter[1]).toContain(story[index + 1]);
  }
  expect(landing).toMatch(/<UiChapter\b[^>]+id="start"/);
  const hero = sourceOf("components/ui/landing/LandingHero.vue");
  for (const part of ["boardModel(", "<UiTrackTrace", "<UiTopicPart", "<UiMasteryRing"])
    expect(hero).toContain(part);
  const actions = sourceOf("components/ui/landing/LandingActions.vue");
  expect(actions).toMatch(
    /<UiButton\b[^>]*variant="primary"[^>]*:to="final \? signInTo : '\/dashboard'"/,
  );
  expect(actions).toContain('href="#lesson"');
  expect(actions).toContain('href="https://github.com/startodel/startodel"');
});

test("the Landing shows the read Topic in Review Box 0 before its Lesson Quiz is answered", () => {
  const review = sourceOf("components/ui/landing/LandingReviews.vue");
  expect(review).toMatch(/<UiReviewCard\b[^>]*:box="0"/);
  expect(review).toContain("REVIEW_INTERVAL_DAYS");
});

test("Reviews, the Practice Quiz and their specimen render the same queue, frame and outcome", () => {
  const specimen = sourceOf("components/showcase/screens/Reviews.vue");
  const list = sourceOf("pages/reviews/index.vue");
  const practice = sourceOf("pages/reviews/[topicId]/practice.vue");
  for (const view of [list, specimen]) expect(view).toContain("<UiReviewsOverview");
  for (const view of [practice, specimen]) {
    expect(view).toContain("<UiPractice");
    expect(view).toContain("<UiPracticeQuiz");
  }
  for (const view of [list, practice, specimen])
    expect(view).not.toMatch(
      /<UiReviewCard|<UiReviewEntry|<UiTable|<UiPageHeader|<UiLeitnerRack|outcome__|<style/,
    );
  const frame = sourceOf("components/ui/Practice.vue");
  expect(frame).toContain("<UiPracticeOutcome");
  expect(frame).toContain("<slot />");
  expect(frame).not.toContain("<UiQuiz");
  const overview = sourceOf("components/ui/ReviewsOverview.vue");
  for (const tag of ["UiReviewEntry", "UiSegmented", "UiTable", "UiReviewSchedule"])
    expect(overview).toContain("<" + tag);
});

test("the Track, the Topic and their specimen render the same overviews and visibility dialog", () => {
  const specimen = sourceOf("components/showcase/screens/Track.vue");
  const track = sourceOf("pages/tracks/[slug].vue");
  const programme = sourceOf("pages/tracks/[slug]/index.vue");
  const practice = sourceOf("pages/tracks/[slug]/exercises.vue");
  const topic = sourceOf("pages/topics/[id].vue");
  for (const view of [programme, specimen]) {
    expect(view).toContain("<UiTrackOverview");
    expect(view).toContain("<UiTrackAuthorSummary");
  }
  for (const view of [practice, specimen]) expect(view).toContain("<UiTrackPractice");
  expect(practice).toContain("<UiEmptyState");
  for (const view of [track, specimen]) {
    expect(view).toContain("<UiTrackWorkspace");
    expect(view).toContain("<UiTrackVisibility");
  }
  for (const view of [topic, specimen]) expect(view).toContain("<UiTopicOverview");
  for (const view of [track, programme, practice, topic, specimen])
    expect(view).not.toMatch(/<UiPageHeader|<UiTrackBoard|<UiTopicDetails|<UiModal|<style/);
  expect(track).toContain("acceptTerms: true");
  const overview = sourceOf("components/ui/TrackOverview.vue");
  expect(overview).toContain('"track.readOf"');
  expect(overview).not.toContain('"track.mastered"');
  const workspace = sourceOf("components/ui/TrackWorkspace.vue");
  expect(workspace).toContain('t("visibility.copy")');
  expect(workspace).toContain('t("visibility.open")');
  expect(workspace).not.toMatch(/publicLink\.url\s*\}\}/);
  expect(workspace).toContain("<UiTrackNavigation");
  expect(overview + programme).not.toMatch(/<UiTrackPractice|#exercises|100dvh/);
  for (const tag of [
    "UiTrackProgramme",
    "UiProgress",
    "UiTrackBoard",
    "UiTopicDetails",
    "UiTrackSources",
  ])
    expect(overview).toContain("<" + tag);
  expect(sourceOf("components/ui/TrackProgramme.vue")).toContain("<UiMasteryRing");
  expect(sourceOf("components/ui/TrackProgress.vue")).not.toContain("<UiTable");
  for (const kind of ["lesson", "finished", "awaiting_author"])
    expect(overview).toContain("nextAction?.kind === '" + kind + "'");
  expect(sourceOf("components/ui/TopicOverview.vue")).toContain("<UiTopicDetails");
  const dialog = sourceOf("components/ui/TrackVisibility.vue");
  expect(dialog).toContain("<UiModal");
  expect(dialog).toContain("<UiTermsCheckbox");
  expect(track).toContain("<UiTrackLeave");
  expect(track).toContain(':visibility="data.track.visibility"');
  const leave = sourceOf("components/ui/TrackLeave.vue");
  expect(leave).toContain("<UiModal");
  expect(leave).toContain(
    "visibility === 'private' ? $t('track.leavePrivate') : $t('track.leaveText')",
  );
  const codes = sourceOf("components/ui/InviteCodes.vue");
  expect(codes).toContain("selected?.status === 'redeemed'");
  expect(codes).toContain("$t('invite.confirm'");
  expect(codes).toContain("$t('invite.confirmUnused'");
});

test.each([
  ["audit", "Track", "UiContentAudit"],
  ["codes", "Track", "UiInviteCodes"],
  ["analytics", "Analytics", "UiAuthorAnalytics"],
  ["analytics", "Analytics", "UiLearnerAnalytics"],
])(
  "the %s subpage and its %s specimen render %s with Track navigation",
  (page, screen, content) => {
    for (const file of [
      `pages/tracks/[slug]/${page}.vue`,
      `components/showcase/screens/${screen}.vue`,
    ]) {
      const source = sourceOf(file);
      expect(source).toContain("<UiTrackNavigation");
      expect(source).toContain("<" + content);
    }
  },
);

test("both Lesson pages and the specimen render one reader with the same Blocks", () => {
  const specimen = sourceOf("components/showcase/screens/Lesson.vue");
  const own = sourceOf("pages/lessons/[id].vue");
  const shared = sourceOf("pages/t/[slug]/lessons/[lessonId].vue");
  for (const view of [own, shared, specimen]) {
    expect(view).toContain("<UiLessonReader");
    expect(view).toContain(":terms=");
    expect(view).not.toMatch(/<UiLessonBlock|<UiLessonLayout|<UiLessonIndex|<UiProse|<style/);
  }
  for (const view of [own, specimen]) expect(view).toContain("<UiLessonEnd");
  for (const view of [own, specimen]) expect(view).toMatch(/<UiLessonEnd[^>]+@advance=/);
  const end = sourceOf("components/ui/LessonEnd.vue");
  expect(end.match(/class="lesson-end__next"/g)).toHaveLength(1);
  expect(end).toMatch(/<UiButton\s+class="lesson-end__next"[^>]+:to="action.to"/);
  expect(end).toContain('<UiIcon name="arrow-right" />');
  expect(end).toMatch(/<UiButton[^>]+class="lesson-end__review"[^>]+variant="ghost"/);
  expect(end).toContain(":aria-describedby=");
  expect(end).toContain("data-mark-read");
  expect(end).toContain('role="status"');
  expect(end).toContain('tone="danger"');
  expect(end).not.toMatch(/tone="success"|UiBadge|:to="previous/);
  const moment = sourceOf("components/ui/LessonCompletion.vue");
  expect(moment).toContain("showModal()");
  expect(moment).toContain("@cancel.prevent");
  expect(moment).toContain("prefers-reduced-motion");
  expect(own).toContain("saved.firstRead");
  expect(shared).not.toMatch(/<UiQuiz|<UiExercise/);
  const reader = sourceOf("components/ui/LessonReader.vue");
  const examples = sourceOf("components/showcase/sections/LessonBlocks.vue");
  for (const component of ["UiLessonBlock", "UiLessonComparison", "UiMermaidDiagram"]) {
    expect(reader).toContain("<" + component);
    expect(examples).toContain("<" + component);
  }
  // The missing Quiz slot must never expose an answer.
  const quiz = reader.match(/<UiQuiz\b[^>]+>/)?.[0];
  expect(quiz).toContain("read-only");
  expect(quiz).not.toMatch(/:result=|v-bind=/);
  expect(reader).not.toContain("<UiExercise");
  expect(reader).toContain('<slot v-else-if="b.type === \'quiz\'" name="quiz" :block="b">');
  expect(sourceOf("assets/design/base.css")).not.toContain(".lesson");
});

test("the dedicated Track Exercise page shares its editor with the showcase, not the Lesson", () => {
  for (const file of [
    "pages/lessons/[id].vue",
    "components/showcase/screens/Lesson.vue",
    "components/showcase/sections/Lesson.vue",
  ])
    expect(sourceOf(file)).not.toMatch(/<UiExercise(?:Announcement)?\b|#exercise/);
  for (const file of ["pages/exercises/[id].vue", "components/showcase/screens/Track.vue"])
    expect(sourceOf(file)).toContain("<UiTrackExercise");
  const practice = sourceOf("components/ui/TrackExercise.vue");
  expect(practice).toContain("<UiExerciseStep");
  expect(practice).toContain("<UiExerciseStatement");
  expect(practice).not.toContain("$fetch");
  const step = sourceOf("components/ui/ExerciseStep.vue");
  expect(step).toContain("<UiExerciseEditor");
  expect(step).toContain("<UiTestRunner");
  expect(step).not.toContain("$fetch");
});

test("the Public Track and its specimen pass data to one screen and fill no slots", () => {
  for (const file of ["pages/t/[slug]/index.vue", "components/showcase/screens/PublicTrack.vue"]) {
    const view = sourceOf(file);
    expect(view, file).toContain("<UiPublicTrack");
    expect(view, file).toContain(':viewer="');
    expect(view, file).toContain(':peek="');
    expect(view, file).not.toMatch(
      /<template #|<UiStartTrackButton|<UiTrackCard|<UiPagination|<UiModal|<style/,
    );
  }
});

test("the Public Track is one story: a cover, numbered chapters and a colophon", () => {
  const screen = sourceOf("components/ui/PublicTrack.vue");
  const part = (name: string) => sourceOf(`components/ui/public-track/PublicTrack${name}.vue`);
  // What the Track is, its route, a Lesson of it, everything in it, the ask, then the credits.
  const story = ["Cover", "Route", "Lesson", "Programme", "Start", "Colophon"];
  const found = story.map((name) => screen.indexOf("<UiPublicTrack" + name));
  expect(found).not.toContain(-1);
  expect(found).toEqual([...found].sort((a, b) => a - b));
  expect(screen).not.toMatch(/<section|<h[1-6]|<slot|<style/);
  expect(part("Cover")).toMatch(/<template>\s*<UiCover\b/);
  for (const name of ["Route", "Lesson", "Programme", "Start"]) {
    expect(part(name), name).toMatch(/<template>\s*<UiChapter\b/);
    expect(part(name), name).not.toMatch(/<h[12]\b/);
  }
  expect(part("Start")).toContain('ground="action"');
  // The Track Graph stays, and a Topic pressed on it leads to its place in the programme.
  expect(part("Route")).toMatch(/<UiTrackMap\b[^>]+\binteractive\b/);
  expect(part("Route")).toMatch(/<UiTrackList\b[^>]+\boutline\b/);
  expect(part("Route")).toContain(":href=\"'#topic-' + preview.id\"");
  expect(part("Programme")).toContain(":id=\"'topic-' + topic.id\"");
  // The Lesson is a sample. Its Quiz stays read-only, so it shows no answers.
  const quiz = part("Lesson").match(/<UiQuiz\b[^>]+>/)?.[0];
  expect(quiz).toContain("read-only");
  expect(quiz).not.toMatch(/:result=|v-bind=/);
  for (const tag of ["UiTrackSources", "UiReportLink"])
    expect(part("Colophon")).toContain("<" + tag);
});

test("the Public Track has one action, in its cover, at the bottom edge and in its last chapter", () => {
  const screen = sourceOf("components/ui/PublicTrack.vue");
  expect(screen.match(/<UiPublicTrackAction\b/g)).toHaveLength(3);
  expect(screen).toMatch(/<UiStickyAction\b[^>]+:open="between"/);
  // Everything else on the page is a quiet link, so nothing competes with the action.
  const parts = vueFiles("components/ui/public-track/").map(sourceOf).join("\n");
  expect([...(screen + parts).matchAll(/variant="primary"/g)]).toHaveLength(1);
  const action = sourceOf("components/ui/public-track/PublicTrackAction.vue");
  expect(action).toContain("<UiStartTrackButton");
  expect(action).toContain("viewer.role === 'owner'");
  // The cover keeps its facts in readouts and text, and shares the page from a secondary button.
  const cover = sourceOf("components/ui/public-track/PublicTrackCover.vue");
  expect(cover).toContain("<UiStat");
  expect(cover).toContain("<UiChecklist");
  expect(cover).not.toMatch(/<UiBadge|<UiTrackLanguageBadge|public\.created/);
  expect(cover).toMatch(/<UiShare\b[^>]+:url="publicUrl"/);
  // The last chapter shares the same URL beside its action. The sticky bar stays action-only.
  expect(screen).toMatch(/<UiPublicTrackStart[\s\S]*?<UiShare\b[^>]+:url="publicUrl"/);
  expect(screen).not.toMatch(/<UiStickyAction[\s\S]*<UiShare/);
  // The share control is a menu behind a labelled button that never takes the primary variant.
  const share = sourceOf("components/ui/Share.vue");
  expect(share).toContain("<UiMenu");
  expect(share).toMatch(/<UiButton\b[^>]*>\{\{\s*\$t\("share\.label"\)/);
  expect(share).not.toMatch(/variant=|<style/);
});

test("the Public Lesson end and Public Profile share the page with a secondary control", () => {
  const end = sourceOf("components/ui/PublicLessonEnd.vue");
  expect(end).toMatch(/<UiShare\b[^>]+:url="shareUrl"/);
  expect([...end.matchAll(/variant="primary"/g)]).toHaveLength(1);
  const profile = sourceOf("components/ui/PublicProfile.vue");
  expect(profile).toMatch(/<UiShare\b[^>]+:url="publicUrl"/);
  expect(profile).not.toMatch(/variant="primary"/);
  const lesson = sourceOf("pages/t/[slug]/lessons/[lessonId].vue");
  const specimen = sourceOf("components/showcase/screens/Lesson.vue");
  for (const view of [lesson, specimen]) {
    expect(view).toContain("<UiPublicLessonEnd");
    expect(view).toMatch(/:share-url="publicUrl"/);
  }
  expect(lesson).not.toMatch(/<template #meta>[\s\S]*<UiShare/);
});

test("the legal pages and their specimen render the same framed document", () => {
  for (const file of [
    "pages/terms.vue",
    "pages/privacy.vue",
    "pages/rules.vue",
    "components/showcase/screens/Legal.vue",
  ]) {
    const view = sourceOf(file);
    expect(view, file).toContain("<UiLegalDocument");
    expect(view, file).not.toMatch(/<UiDocument|<UiLanguageSwitcher|class="|<style/);
  }
  const frame = sourceOf("components/ui/LegalDocument.vue");
  expect(frame).toContain("<UiDocument");
  expect(frame).toContain('<UiLanguageSwitcher variant="inline" />');
});

test("the stream overlay and its specimen render one vertical dark widget with no site chrome", () => {
  for (const file of [
    "pages/overlay.vue",
    "components/showcase/screens/Overlay.vue",
    "components/showcase/sections/Public.vue",
  ])
    expect(sourceOf(file), file).toContain("<UiStreamOverlay");
  for (const file of ["pages/overlay.vue", "components/showcase/screens/Overlay.vue"])
    expect(sourceOf(file), file).not.toMatch(/<style|class="/);
  const plate = sourceOf("components/ui/StreamOverlay.vue");
  expect(plate).toContain('data-theme="dark"');
  expect(plate).toContain("<TransitionGroup");
  expect(plate).toContain("height: 100dvh");
  expect(plate).toContain("max-width: 24rem");
  const layout = sourceOf("layouts/overlay.vue");
  expect(layout).toContain("s-overlay-canvas");
  expect(layout).toContain("<UiRoot");
  expect(layout).not.toMatch(/UiSiteLayout|UiAppShell|UiFocusLayout|<header|<footer|<nav/);
});

test("pages, mock screens and layouts leave their styles to shared components", () => {
  const views = [
    ...productPages,
    ...vueFiles("components/showcase/screens/"),
    ...vueFiles("layouts/"),
    "components/showcase/App.vue",
    "components/showcase/Site.vue",
  ];
  expect(views).toEqual(
    expect.arrayContaining([
      "pages/index.vue",
      "pages/settings/connect.vue",
      "components/showcase/screens/Landing.vue",
      "layouts/app.vue",
      "layouts/site.vue",
      "layouts/focus.vue",
    ]),
  );
  expect(views.filter((file) => /<style\b/.test(sourceOf(file)))).toEqual([]);
  // Each layout and the wrapper that stands in for it in the showcase render one frame.
  for (const [layout, wrapper, frame] of [
    ["layouts/site.vue", "components/showcase/Site.vue", "UiSiteLayout"],
    ["layouts/app.vue", "components/showcase/App.vue", "UiAppShell"],
  ] as const) {
    expect(sourceOf(layout), layout).toContain("<" + frame);
    expect(sourceOf(wrapper), wrapper).toContain("<" + frame);
  }
});

test("Code uses a neutral well with no blue tint in either theme", () => {
  for (const theme of ["light", "dark"] as const) {
    const hex = tokens.get("code-bg")![theme];
    const [red, green, blue] = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
    expect(blue, theme).toBeLessThanOrEqual(Math.min(red!, green!));
    expect(Math.max(red!, green!) - blue!, theme).toBeLessThanOrEqual(4);
    expect(luminance(hex), theme).toBeLessThan(luminance(tokens.get("raised")![theme]));
  }
});

test("Quiz feedback and selection stay distinct and dark surfaces never invert", () => {
  for (const theme of ["light", "dark"] as const) {
    const states = ["raised", "selected", "error", "success", "warning"];
    expect(new Set(states.map((token) => tokens.get(token)?.[theme])).size).toBe(states.length);
  }
  for (const name of grounds) expect(luminance(tokens.get(name)!.dark), name).toBeLessThan(0.06);
});

test("Russian interface copy avoids long dashes and first-person plural pronouns", () => {
  const catalog = readFileSync(new URL("../i18n/locales/ru.json", import.meta.url), "utf8");
  expect(
    catalog.match(
      /[–—]|(?<!\p{L})(?:мы|нас|нам|нами|наш(?:а|и|е|его|ему|им|их|ей|ем|у|ими)?)(?!\p{L})/giu,
    ) ?? [],
  ).toEqual([]);
});
