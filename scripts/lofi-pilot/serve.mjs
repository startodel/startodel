import { rm } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { stage } from "./fixture.mjs";

const { target, dependencies, vitePath } = await stage(process.argv[2], process.argv[3]);
const { createServer } = await import(pathToFileURL(vitePath).href);
const server = await createServer({
  root: target,
  server: {
    host: "127.0.0.1",
    port: 4197,
    strictPort: true,
    hmr: false,
    allowedHosts: [],
    fs: { allow: [target, dependencies] },
  },
  plugins: [
    {
      name: "startodel-private-bridge",
      configureServer(server) {
        server.middlewares.use((_req, res, next) => {
          res.setHeader(
            "Content-Security-Policy",
            [
              "default-src 'self'",
              "script-src 'self'",
              "style-src 'self' 'unsafe-inline'",
              "img-src 'self' data: blob:",
              "worker-src 'self' blob:",
              "media-src 'self' blob:",
              "connect-src 'self'",
              "font-src 'self' data:",
              "frame-ancestors http://127.0.0.1:* http://localhost:*",
            ].join("; "),
          );
          res.setHeader("Cache-Control", "no-store");
          next();
        });
      },
      transformIndexHtml: {
        order: "post",
        handler: () => [
          {
            tag: "script",
            injectTo: "head-prepend",
            attrs: { src: "/startodel-pilot-bridge.js", "data-vite-ignore": true },
          },
        ],
      },
    },
  ],
});
async function close() {
  await server.close();
  await rm(target, { recursive: true, force: true });
}
try {
  await server.listen();
} catch (error) {
  await close();
  throw error;
}
console.log("Private Lo-fi source: http://127.0.0.1:4197 (loopback only)");
process.once("SIGINT", () => void close());
process.once("SIGTERM", () => void close());
