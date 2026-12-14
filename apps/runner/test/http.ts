import { once } from "node:events";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";

export async function listen(server: Server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return "http://127.0.0.1:" + (server.address() as AddressInfo).port;
}

export function close(server: Server) {
  server.closeAllConnections();
  server.close();
}
