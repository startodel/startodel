import frameDocument from "./mermaid-frame.html?raw";

/**
 * Colours read from the diagram frame. Mermaid paints from these, so the drawing follows the
 * active theme without a second palette.
 */
export interface DiagramPalette {
  background: string;
  text: string;
  border: string;
  fontFamily: string;
}

/**
 * Theme variables for Mermaid 12.3.0's `base` theme. Flowchart, sequence and state diagrams use
 * `look: "neo"`, which strokes a node with a gradient and a grey drop-shadow unless told otherwise.
 * `useGradient: false` keeps the border on `nodeBorder`, the copper token. `dropShadow: "none"` is
 * a CSS filter those stylesheets accept; Mermaid keeps a string theme variable when it matches
 * `/^[\d "#%(),.;A-Za-z]+$/`.
 */
export function diagramThemeVariables(palette: DiagramPalette) {
  return {
    background: palette.background,
    primaryColor: palette.background,
    primaryTextColor: palette.text,
    primaryBorderColor: palette.border,
    lineColor: palette.border,
    edgeLabelBackground: palette.background,
    textColor: palette.text,
    fontFamily: palette.fontFamily,
    useGradient: false,
    dropShadow: "none",
  };
}

const ABSOLUTE_LENGTH = /^[0-9]*\.?[0-9]+(?:px)?$/i;

function quotedAttribute(attrs: string, name: string) {
  const match = new RegExp(String.raw`\b${name}\s*=\s*(?:"([^"]*)"|'([^']*)')`, "i").exec(attrs);
  return match?.[1] ?? match?.[2];
}

function absoluteLength(value: string | undefined) {
  return value !== undefined && ABSOLUTE_LENGTH.test(value) && Number.parseFloat(value) > 0;
}

function setAttribute(attrs: string, name: string, value: string) {
  const pattern = new RegExp(String.raw`\b${name}\s*=\s*(?:"[^"]*"|'[^']*')`, "i");
  if (pattern.test(attrs)) return attrs.replace(pattern, `${name}="${value}"`);
  return `${attrs} ${name}="${value}"`;
}

/** Drop one declaration, such as Mermaid's `max-width`, and the style attribute when it is empty. */
function withoutStyleDeclaration(attrs: string, property: string) {
  return attrs.replace(/\sstyle\s*=\s*("([^"]*)"|'([^']*)')/i, (_full, _quoted, double, single) => {
    const style = (double ?? single ?? "") as string;
    const kept = style
      .split(";")
      .map((part) => part.trim())
      .filter((part) => part && !part.toLowerCase().startsWith(`${property.toLowerCase()}:`));
    return kept.length ? ` style="${kept.join("; ")}"` : "";
  });
}

/**
 * Give the root SVG a pixel width and height so an `<img>` can use its natural size.
 * With `useMaxWidth`, Mermaid 12 writes `width="100%"` and parks the measured size in
 * `style="max-width: …px"`. A percentage width has no intrinsic size, so the image stretches
 * to the block. The viewBox width and height are that measured size.
 */
export function normalizeDiagramSvg(svg: string) {
  return svg.replace(/<svg\b([^>]*)>/i, (full, attrs: string) => {
    const box =
      quotedAttribute(attrs, "viewBox")
        ?.trim()
        .split(/[\s,]+/) ?? [];
    if (box.length !== 4) return full;
    const width = Number(box[2]);
    const height = Number(box[3]);
    if (!(width > 0) || !(height > 0)) return full;
    let next = attrs;
    if (!absoluteLength(quotedAttribute(next, "width")))
      next = setAttribute(next, "width", box[2]!);
    if (!absoluteLength(quotedAttribute(next, "height")))
      next = setAttribute(next, "height", box[3]!);
    next = withoutStyleDeclaration(next, "max-width");
    return `<svg${next}>`;
  });
}

/** Keep Mermaid's temporary measurement DOM and any authored styles out of the reader. */
export async function mermaidImage(source: string, host: HTMLElement, signal: AbortSignal) {
  const { default: bundle } = await import("mermaid/dist/mermaid.min.js?url");
  signal.throwIfAborted();
  const frame = document.createElement("iframe");
  frame.setAttribute("sandbox", "allow-scripts");
  frame.setAttribute("aria-hidden", "true");
  frame.tabIndex = -1;
  // Mermaid needs a layout box to measure its text.
  frame.style.cssText = "position:fixed;left:-10000px;width:800px;height:600px;visibility:hidden";
  const nonce = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
  frame.srcdoc = frameDocument
    .replaceAll("NONCE", nonce)
    .replace("MERMAID_URL", new URL(bundle, location.href).href);
  const { port1, port2 } = new MessageChannel();
  const lifetime = AbortSignal.any([signal, AbortSignal.timeout(30_000)]);
  try {
    const svg = await new Promise<string>((resolve, reject) => {
      lifetime.addEventListener("abort", () => reject(lifetime.reason), { once: true });
      port1.onmessage = ({ data }) =>
        typeof data === "string" ? resolve(data) : reject(new Error("Diagram rendering failed"));
      frame.onload = () => {
        const style = getComputedStyle(frame);
        const colors = diagramThemeVariables({
          background: style.backgroundColor,
          text: style.color,
          border: style.borderTopColor,
          fontFamily: style.fontFamily,
        });
        frame.contentWindow?.postMessage({ source, colors }, "*", [port2]);
      };
      host.append(frame);
    });
    return URL.createObjectURL(new Blob([normalizeDiagramSvg(svg)], { type: "image/svg+xml" }));
  } finally {
    frame.remove();
    port1.close();
    port2.close();
  }
}
