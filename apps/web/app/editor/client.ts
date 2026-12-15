import type { Query, Request, Result } from "./language.worker";

let worker: Worker | undefined;
let failed = false;
let sequence = 0;
const pending = new Map<number, (result?: Result<Query>) => void>();

function disable() {
  failed = true;
  worker?.terminate();
  worker = undefined;
  for (const resolve of pending.values()) resolve();
  pending.clear();
}

function send(message: Request) {
  try {
    if (!worker) {
      worker = new Worker(new URL("./language.worker.ts", import.meta.url), { type: "module" });
      worker.onerror = (event) => {
        event.preventDefault();
        disable();
      };
      worker.onmessage = ({ data }: MessageEvent<{ id: number; result: Result<Query> }>) => {
        pending.get(data.id)?.(data.result);
        pending.delete(data.id);
      };
    }
    worker.postMessage(message);
  } catch {
    disable();
  }
}

export function openProject(path: string, files: Record<string, string>) {
  const project = ++sequence;
  if (!failed) send({ project, action: "open", files });
  return {
    async query<K extends Query>(action: K, text: string, position = 0) {
      if (failed) return;
      const id = ++sequence;
      const response = new Promise<Result<Query>>((resolve) => pending.set(id, resolve));
      send({ project, id, action, path, text, position });
      return response as Promise<Result<K>>;
    },
    destroy() {
      if (!failed) send({ project, action: "close" });
    },
  };
}
