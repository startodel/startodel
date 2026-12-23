import type { boardScene } from "../ui-types/board-workspace";

// Only the newest head matters. A reconnect can skip any number of missed hints.
export function useBoardSync(
  path: `/api/boards/${string}`,
  revision: () => number | undefined,
  busy: () => boolean,
  accept: (snapshot: Parameters<typeof boardScene>[0]) => void,
) {
  const visible = ref(false);
  function pause() {
    visible.value = false;
  }
  function resume() {
    visible.value = document.visibilityState === "visible" && navigator.onLine;
  }
  onMounted(() => {
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("pagehide", pause);
    window.addEventListener("pageshow", resume);
    window.addEventListener("offline", pause);
    window.addEventListener("online", resume);
    resume();
  });
  onBeforeUnmount(() => {
    document.removeEventListener("visibilitychange", resume);
    window.removeEventListener("pagehide", pause);
    window.removeEventListener("pageshow", resume);
    window.removeEventListener("offline", pause);
    window.removeEventListener("online", resume);
  });

  watch(
    () => visible.value && revision() !== undefined,
    (active, _, cleanup) => {
      if (!active) return;
      const lifetime = new AbortController();
      const { signal } = lifetime;
      let wanted = -1;
      let reading = false;
      let retry: number | undefined;
      let reconnect: number | undefined;
      let watchdog: number | undefined;
      let stream: EventSource | undefined;
      let backoff = 1000;
      let readDelay = 1000;
      // ofetch skips its timeout when given a signal. Bound each read separately
      // so a timeout can retry without cancelling this subscription.
      async function read<T>(ms: number, get: (signal: AbortSignal) => Promise<T>) {
        const request = new AbortController();
        const abort = () => request.abort();
        signal.addEventListener("abort", abort, { once: true });
        const timer = window.setTimeout(abort, ms);
        try {
          return await get(request.signal);
        } finally {
          clearTimeout(timer);
          signal.removeEventListener("abort", abort);
        }
      }
      function unavailable(error: unknown) {
        const status = (error as { status?: number }).status;
        if (status === 401 || status === 404) stop();
      }
      async function sync() {
        if (
          signal.aborted ||
          reading ||
          retry !== undefined ||
          busy() ||
          wanted <= (revision() ?? -1)
        )
          return;
        reading = true;
        try {
          const next = await read(15000, (signal) => $fetch(path, { signal, retry: 0 }));
          readDelay = 1000;
          // A local save can finish while this GET is in flight.
          if (!signal.aborted && !busy() && next.revision > (revision() ?? -1)) accept(next);
        } catch (error) {
          unavailable(error);
          if (!signal.aborted) {
            retry = window.setTimeout(() => {
              retry = undefined;
              void sync();
            }, readDelay);
            readDelay = Math.min(15000, readDelay * 2);
          }
        } finally {
          reading = false;
        }
        // Another commit can arrive while this document is in flight.
        if (wanted > (revision() ?? -1)) void sync();
      }
      const unwatch = watch(busy, sync);
      function hint(head: number) {
        wanted = Math.max(wanted, head);
        void sync();
      }
      function heartbeat() {
        clearTimeout(watchdog);
        watchdog = window.setTimeout(fallback, 45000);
      }
      async function fallback() {
        clearTimeout(watchdog);
        stream?.close();
        stream = undefined;
        if (signal.aborted) return;
        try {
          const head = await read(5000, (signal) =>
            $fetch(`${path}/revision`, { signal, retry: 0 }),
          );
          hint(head.revision);
        } catch (error) {
          unavailable(error);
        }
        if (signal.aborted) return;
        reconnect = window.setTimeout(connect, backoff);
        backoff = Math.min(15000, backoff * 2);
      }
      function connect() {
        if (!window.EventSource) return void fallback();
        stream = new EventSource(`${path}/events`);
        heartbeat();
        stream.addEventListener("ping", heartbeat);
        stream.onmessage = (event) => {
          heartbeat();
          backoff = 1000;
          hint(Number(event.data));
        };
        stream.onerror = fallback;
      }
      function stop() {
        lifetime.abort();
        unwatch();
        stream?.close();
        clearTimeout(watchdog);
        clearTimeout(reconnect);
        clearTimeout(retry);
      }
      cleanup(stop);
      connect();
    },
  );
}
