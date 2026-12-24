import { defineHandler } from "nuxt/server";
import { boardEvents } from "../../../lib/database";
import { found, rowId } from "../../../utils/input";

export default defineHandler(async (event) => {
  const board = found(await boardEvents(event, rowId(event).toLowerCase()));
  const encoder = new TextEncoder();
  let dispose: () => void;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      let checking = false;
      let again = false;
      let sent = -1;
      function send(text: string) {
        if (closed) return;
        if ((controller.desiredSize ?? 0) <= 0) return close();
        controller.enqueue(encoder.encode(text));
      }
      async function wake() {
        if (checking) {
          again = true;
          return;
        }
        checking = true;
        try {
          do {
            again = false;
            const head = await board.revision();
            if (!head) return close();
            // Always send the current head on reconnect, even if the previous
            // event arrived but its subsequent document request was lost.
            if (head.revision > sent) {
              sent = head.revision;
              send(`id: ${sent}\ndata: ${sent}\n\n`);
            }
          } while (!closed && again);
        } catch {
          close();
        } finally {
          checking = false;
        }
      }
      function close() {
        if (closed) return;
        dispose();
        controller.close();
      }
      const unsubscribe = board.subscribe(wake, close);
      const heartbeat = setInterval(() => send("event: ping\ndata: 1\n\n"), 20000);
      const reconcile = setInterval(wake, 60000);
      // Bound the lifetime of a Session check, even behind a buffering proxy.
      const expiry = setTimeout(close, 300000);
      dispose = () => {
        if (closed) return;
        closed = true;
        clearInterval(heartbeat);
        clearInterval(reconcile);
        clearTimeout(expiry);
        unsubscribe();
        event.req.signal.removeEventListener("abort", close);
      };
      event.req.signal.addEventListener("abort", close, { once: true });
      if (event.req.signal.aborted) close();
    },
    cancel() {
      dispose();
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "private, no-store, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
});
