import { once } from "node:events";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { getRequestListener } from "@hono/node-server";
import type { Hono } from "hono";

export interface ListenOptions {
  readonly host: string;
  readonly port: number;
}

export interface RunningServer {
  readonly port: number;
  /** Stops accepting connections and waits for the open ones to finish. */
  close(): Promise<void>;
}

export async function startServer(app: Hono, options: ListenOptions): Promise<RunningServer> {
  const server = createServer(getRequestListener(app.fetch));
  server.listen(options.port, options.host);
  await once(server, "listening");
  const { port } = server.address() as AddressInfo;

  return {
    port,
    close: async () => {
      server.close();
      // Idle keep-alive connections would hold close() open forever.
      server.closeIdleConnections();
      await once(server, "close");
    },
  };
}
