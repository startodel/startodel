import pg from "pg";

type Watcher = { wake: () => void; close: () => void };

// One dedicated session per process, only while someone is watching.
// A notification is a hint. Only the Owner-scoped query can supply a revision.
export function boardListener(url: string) {
  const watchers = new Map<string, Set<Watcher>>();
  let client: pg.Client | undefined;

  function close() {
    const old = client;
    client = undefined;
    for (const group of watchers.values()) for (const watcher of group) watcher.close();
    watchers.clear();
    return old?.end().catch(() => {});
  }

  async function listen() {
    const next = new pg.Client({
      connectionString: url,
      application_name: "startodel-board-events",
      connectionTimeoutMillis: 3000,
      query_timeout: 5000,
    });
    client = next;
    const lost = () => {
      if (client === next) void close();
    };
    next.on("error", lost);
    next.on("end", lost);
    next.on("notification", ({ payload }) => {
      if (client !== next || !payload) return;
      const [id] = payload.split(":");
      for (const watcher of watchers.get(id!) ?? []) watcher.wake();
    });
    try {
      await next.connect();
      await next.query("LISTEN board_revision");
      // Catch commits made between the authorization read and LISTEN becoming active.
      if (client === next)
        for (const group of watchers.values()) for (const watcher of group) watcher.wake();
    } catch {
      lost();
    }
  }

  return {
    close,
    subscribe(id: string, watcher: Watcher) {
      const group = watchers.get(id) ?? new Set<Watcher>();
      watchers.set(id, group);
      group.add(watcher);
      if (!client) void listen();
      else watcher.wake();
      return () => {
        group.delete(watcher);
        if (!group.size) watchers.delete(id);
        if (!watchers.size && client) void close();
      };
    },
  };
}
