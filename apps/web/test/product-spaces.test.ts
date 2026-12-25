import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vite-plus/test";
import { settingsOrigin, settingsDestination, spaceHome } from "../app/ui-types/product-space";

describe("shared account settings retain only a bounded product intent", () => {
  test.each(["boards", "learning"] as const)("%s returns to its own space", (space) => {
    expect(settingsOrigin(space)).toBe(space);
    expect(settingsDestination("/settings/connect", space)).toEqual({
      path: "/settings/connect",
      query: { from: space },
    });
    expect(settingsDestination("/settings", space)).toEqual({
      path: "/settings",
      query: { from: space },
    });
  });
  test.each([
    undefined,
    null,
    "/boards",
    "/app",
    "https://example.org",
    "//example.org",
    ["boards"],
    "learning?x=1",
    "BOARDS",
  ])("invalid settings origin %j falls back to the product hub", (value) => {
    expect(settingsOrigin(value)).toBeUndefined();
    expect(spaceHome(settingsOrigin(value))).toBe("/app");
    expect(settingsDestination("/settings", settingsOrigin(value))).toEqual({ path: "/settings" });
  });
  test("destinations are the existing product routes", () => {
    expect(spaceHome("boards")).toBe("/boards");
    expect(spaceHome("learning")).toBe("/dashboard");
  });
});

const source = (path: string) => readFileSync(new URL("../app/" + path, import.meta.url), "utf8");

test("the Board list and common account settings never mount the Learning layout", () => {
  for (const page of ["boards/index", "settings/index", "settings/connect"])
    expect(source("pages/" + page + ".vue")).toContain('layout: "workspace"');
  expect(source("layouts/workspace.vue")).not.toMatch(/useDashboard|UiAppShell/);
  expect(source("layouts/app.vue")).not.toContain('id: "boards"');
});

test("signed-in exits from focused or public pages lead to the product hub", () => {
  expect(source("layouts/focus.vue")).toContain(":home=\"user ? '/app' : '/'\"");
  const header = source("components/ui/SiteHeader.vue");
  expect(header).toContain('cabinet: "/app"');
  expect(header).toContain(':to="cabinet"');
  expect(header).toContain('$t("nav.productHub")');
  expect(source("components/ui/SiteLayout.vue")).toContain(':cabinet="cabinet"');
});

test.each([
  ["", "#141413", "801ce013c6964662f883adebf8efdb8328238f9e669edcc10837f1d4dd1c94c6"],
  ["-dark", "#f3efea", "e48e45840ede917d69edd306a3adc68eeb812ad6fbb186b2f4673ac84a9bc6f6"],
])("wordmark%s.svg contains only the original outlined lettering", (theme, fill, hash) => {
  const svg = (name: string) =>
    readFileSync(new URL(`../public/brand/${name}${theme}.svg`, import.meta.url), "utf8");
  const logo = svg("logo");
  expect(createHash("sha256").update(logo).digest("hex")).toBe(hash);
  const path = logo.match(/<path transform="[^"]+" fill="[^"]+" d="[^"]+"\/>/)![0];
  expect(path).toContain(`transform="translate(40 23.5) scale(0.29 0.25)" fill="${fill}"`);
  expect(svg("wordmark").trim()).toBe(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="40 0 149 32" width="149" height="32">${path}</svg>`,
  );
});

test("products share one official brand link and no separate product switcher", () => {
  const component = (name: string) => source("components/ui/" + name + ".vue");
  const brand = component("BrandLink");
  for (const path of ["/brand/wordmark.svg", "/brand/wordmark-dark.svg"])
    expect(brand).toContain(`src="${path}"`);
  expect(brand).toContain('<UiLogo variant="tile" :size="30"');
  for (const host of [
    "SiteHeader",
    "FocusLayout",
    "TopBar",
    "NavRail",
    "WorkspaceShell",
    "BoardWorkspace",
  ]) {
    expect(component(host), host).toContain("<UiBrandLink");
    expect(component(host), host).not.toContain("UiProductSwitcher");
  }
  expect(source("layouts/app.vue")).toContain('home="/app"');
  expect(component("BoardWorkspace")).toContain("user ? (samplePath ?? '/boards') : '/'");
  expect(component("BoardWorkspace")).not.toContain("s-work__links");
  expect(component("ProductHub")).not.toMatch(/s-hub__shared|s-hub__account-links/);
});
