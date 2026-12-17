import { fork } from "node:child_process";
import { once } from "node:events";

export async function startBuiltServer(env: NodeJS.ProcessEnv) {
  const app = fork(new URL("./serve.mjs", import.meta.url), ["--built"], {
    execArgv: [],
    env: { ...process.env, ...env },
  });
  const exited = once(app, "exit");
  const [{ port }] = await Promise.race([
    once(app, "message"),
    exited.then(([code]) => {
      throw new Error(`Built server exited before listening (code ${code})`);
    }),
  ]);
  return {
    origin: "http://127.0.0.1:" + port,
    async setTime(clock: number) {
      const updated = once(app, "message");
      app.send({ clock });
      await updated;
    },
    async close() {
      if (app.connected) app.disconnect();
      await exited;
    },
  };
}
