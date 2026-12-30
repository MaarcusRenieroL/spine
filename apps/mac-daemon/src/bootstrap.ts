/**
 * Boot: real wiring, HTTP server, WebSocket endpoint, signal handling.
 *
 * Separate from `server.ts` because `runtime.ts` imports `server.ts`, so the
 * server module cannot import the runtime back without a cycle. Keeping boot in
 * its own module also means `createDaemonApp` stays constructible with fake deps
 * in tests.
 */

import type { Server } from "node:http";
import { serve } from "@hono/node-server";
import type { WebSocketServer } from "ws";
import { createRuntime } from "./runtime.js";
import { attachWebSocket, createDaemonApp } from "./server.js";

export interface StartedDaemon {
  server: Server;
  wss: WebSocketServer;
  close: () => Promise<void>;
}

export async function startDaemon(overrides = {}): Promise<StartedDaemon> {
  const runtime = createRuntime(overrides);
  const app = createDaemonApp(runtime.deps);

  const server = serve({
    fetch: app.fetch,
    port: runtime.config.port,
    hostname: runtime.config.bindHost,
  }) as Server;

  const wss = attachWebSocket(server, runtime.hub, runtime.config.authToken);

  return {
    server,
    wss,
    close: () =>
      new Promise<void>((resolve) => {
        for (const client of wss.clients) {
          try {
            client.close();
          } catch {
            // ignore
          }
        }
        wss.close();
        runtime.hub.closeAll();
        runtime.store.close();
        server.close(() => resolve());
      }),
  };
}
