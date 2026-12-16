import { decodeJazzBank, type JazzBank } from "./jazz-bank";
import manifest from "./assets/quiet-jazz-v1.json";
import { render } from "./music";
import type { Request } from "./spec";

const scope = self as unknown as {
  addEventListener(type: "message", handler: (message: MessageEvent<Request>) => void): void;
  postMessage(data: ReturnType<typeof render> | null, transfer?: ArrayBuffer[]): void;
};
let jazzBank: Promise<JazzBank> | undefined;
function loadJazzBank() {
  const url = new URL("./assets/quiet-jazz-v1.pcm", import.meta.url);
  // A local, fingerprinted app asset, fetched only for the first jazz piece.
  return (jazzBank ??= fetch(url, { mode: "same-origin", redirect: "error" }).then(
    async (response) => {
      if (!response.ok) throw new Error("Cannot load the jazz instrument bank");
      return decodeJazzBank(await response.arrayBuffer(), manifest);
    },
  ));
}

scope.addEventListener("message", async ({ data }) => {
  try {
    const piece = render(data, data.preset === "cafe" ? await loadJazzBank() : undefined);
    scope.postMessage(piece, [piece.left.buffer, piece.right.buffer]);
  } catch {
    scope.postMessage(null);
  }
});
