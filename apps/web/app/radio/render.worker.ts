import { render } from "./music";
import type { Request } from "./spec";

const scope = self as unknown as {
  addEventListener(type: "message", handler: (message: MessageEvent<Request>) => void): void;
  postMessage(data: ReturnType<typeof render> | null, transfer?: ArrayBuffer[]): void;
};
scope.addEventListener("message", ({ data }) => {
  try {
    const piece = render(data);
    scope.postMessage(piece, [piece.left.buffer, piece.right.buffer]);
  } catch {
    scope.postMessage(null);
  }
});
