import frameDocument from "./mermaid-frame.html?raw";

/** Keep Mermaid's temporary measurement DOM and any authored styles out of the reader. */
export async function mermaidImage(source: string, palette: HTMLElement, signal: AbortSignal) {
  const { default: bundle } = await import("mermaid/dist/mermaid.min.js?url");
  signal.throwIfAborted();
  const style = getComputedStyle(palette);
  const colors = {
    background: style.backgroundColor,
    primaryColor: style.backgroundColor,
    primaryTextColor: style.color,
    primaryBorderColor: style.borderTopColor,
    lineColor: style.borderTopColor,
    edgeLabelBackground: style.backgroundColor,
    textColor: style.color,
    fontFamily: style.fontFamily,
  };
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
      frame.onload = () => frame.contentWindow?.postMessage({ source, colors }, "*", [port2]);
      document.body.append(frame);
    });
    return URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  } finally {
    frame.remove();
    port1.close();
    port2.close();
  }
}
