import { afterEach, describe, expect, test, vi } from "vite-plus/test";
import { catalog } from "../app/radio/catalog";
import { renderPiece } from "../app/radio/sampler";

afterEach(() => vi.unstubAllGlobals());

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("study music recording lanes", () => {
  test.each(["failed fetch", "caller abort"])("drains active decoding after a %s", async (mode) => {
    const caller = new AbortController();
    const next = new AbortController();
    const reason = new Error(mode);
    const nextReason = new Error("Next render reached the recording bank");
    const started = deferred<void>();
    const bodyStarted = deferred<void>();
    const heldDecode = deferred<AudioBuffer>();
    const heldBody = deferred<ArrayBuffer>();
    const heldFetch = deferred<Response>();
    let siblingAborted = false;
    const startRendering = vi.fn();
    const decodeAudioData = vi.fn(() => {
      started.resolve();
      return heldDecode.promise;
    });
    let contexts = 0;
    vi.stubGlobal(
      "OfflineAudioContext",
      class {
        decodeAudioData = decodeAudioData;
        startRendering = startRendering;
        constructor() {
          contexts++;
        }
      },
    );
    let requests = 0;
    vi.stubGlobal("fetch", (_url: string, { signal }: RequestInit) => {
      switch (++requests) {
        case 1:
          return Promise.resolve(new Response(new ArrayBuffer(16)));
        case 2:
          return Promise.resolve({
            ok: true,
            arrayBuffer: () => {
              bodyStarted.resolve();
              return heldBody.promise;
            },
          });
        case 3:
          if (mode === "failed fetch") return heldFetch.promise;
      }
      if (contexts > 1) return Promise.reject(nextReason);
      return new Promise<Response>((_, reject) => {
        signal!.addEventListener(
          "abort",
          () => {
            siblingAborted = true;
            reject(signal!.reason);
          },
          { once: true },
        );
      });
    });

    const first = renderPiece(catalog[0]!, caller.signal).catch((error: unknown) => error);
    // The station also chains every successor on the previous render settling.
    const successor = first
      .then(() => renderPiece(catalog[1]!, next.signal))
      .catch((error: unknown) => error);
    try {
      await Promise.all([started.promise, bodyStarted.promise]);
      if (mode === "failed fetch") heldFetch.reject(reason);
      else caller.abort(reason);
      await vi.waitFor(() => expect(siblingAborted).toBe(true));

      // A body that had already resolved cannot start another decode on abort.
      // Keep the first decode pending while its siblings finish leaving the pool.
      heldBody.resolve(new ArrayBuffer(16));
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      expect(decodeAudioData).toHaveBeenCalledTimes(1);
      expect(contexts).toBe(1);
      expect(requests).toBe(6);
      expect(startRendering).not.toHaveBeenCalled();

      heldDecode.reject(new Error("Old decode error must not replace the first reason"));
      expect(await first).toBe(reason);
      expect(await successor).toBe(nextReason);
      expect(contexts).toBe(2);
      expect(startRendering).not.toHaveBeenCalled();
    } finally {
      caller.abort();
      next.abort();
      heldBody.resolve(new ArrayBuffer(0));
      heldDecode.resolve({} as AudioBuffer);
    }
  });
});
