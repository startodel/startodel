import { readFileSync } from "node:fs";
import { expect, test } from "vite-plus/test";
import { diagramThemeVariables, normalizeDiagramSvg } from "../app/utils/mermaid-image";

/** Mermaid 12.3.0 `sanitizeDirective` blanks a string theme variable that fails this. */
const mermaidThemeValue = /^[\d "#%(),.;A-Za-z]+$/;

const palette = {
  background: "rgb(250, 248, 242)",
  text: "rgb(20, 27, 25)",
  border: "rgb(165, 70, 14)",
  fontFamily: "Onest, sans-serif",
};

test("diagram theme variables keep a solid border and no shadow", () => {
  const theme = diagramThemeVariables(palette);
  expect(theme).toMatchObject({
    background: palette.background,
    primaryColor: palette.background,
    primaryTextColor: palette.text,
    primaryBorderColor: palette.border,
    lineColor: palette.border,
    textColor: palette.text,
    fontFamily: palette.fontFamily,
    useGradient: false,
    dropShadow: "none",
  });
  expect(theme.dropShadow).toMatch(mermaidThemeValue);
  expect(typeof theme.useGradient).toBe("boolean");
});

const narrow = `<svg id="lesson-diagram" width="100%" xmlns="http://www.w3.org/2000/svg" class="flowchart" style="max-width: 168px;" viewBox="4 4 168 269.1999816894531" role="graphics-document document"><g></g></svg>`;

test("a percentage-width diagram takes its pixel size from the viewBox", () => {
  const svg = normalizeDiagramSvg(narrow);
  expect(svg).toContain('width="168"');
  expect(svg).toContain('height="269.1999816894531"');
  expect(svg).not.toContain("100%");
  expect(svg).not.toContain("max-width");
  expect(svg).toContain('viewBox="4 4 168 269.1999816894531"');
  expect(svg).toContain('class="flowchart"');
  expect(svg).toContain("<g></g></svg>");
});

test("a diagram that already has a pixel size is left alone", () => {
  const sized = `<svg width="320" height="80" viewBox="0 0 320 80" style="background: white"></svg>`;
  expect(normalizeDiagramSvg(sized)).toBe(sized);
});

test("a tall diagram keeps its measured height for the image to scale", () => {
  const tall = `<svg width="100%" style="max-width: 120px;" viewBox="0 0 120 2400"></svg>`;
  const svg = normalizeDiagramSvg(tall);
  expect(svg).toContain('width="120"');
  expect(svg).toContain('height="2400"');
  expect(svg).not.toContain("max-width");
});

test("other style declarations survive the max-width removal", () => {
  const styled = `<svg width="100%" style="max-width: 40px; background-color: transparent" viewBox="0 0 40 10"></svg>`;
  expect(normalizeDiagramSvg(styled)).toContain('style="background-color: transparent"');
});

test("an svg without a viewBox is unchanged", () => {
  const plain = `<svg width="100%"></svg>`;
  expect(normalizeDiagramSvg(plain)).toBe(plain);
});

test("the lesson image renders at its natural size and only shrinks to fit", () => {
  const source = readFileSync(
    new URL("../app/components/ui/MermaidDiagram.vue", import.meta.url),
    "utf8",
  );
  const rule = source.slice(source.indexOf(".s-mermaid__image"));
  expect(rule).toContain("width: auto;");
  expect(rule).toContain("max-width: 100%;");
  expect(rule).toContain("max-height: 40rem;");
  expect(rule).toContain("margin-inline: auto;");
  expect(rule).not.toMatch(/^\s*width:\s*100%/m);
});
