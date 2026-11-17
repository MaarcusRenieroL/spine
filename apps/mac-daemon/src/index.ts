/**
 * Daemon entry point.
 *
 * Run with `pnpm --filter @spine/mac-daemon dev` for watch mode.
 *
 * Bind host defaults to loopback. To expose it to your phone, bind to the
 * Tailscale IP explicitly — and understand that this daemon has no auth, so
 * anything on the tailnet gets command execution on this machine:
 *
 *   MAC_DAEMON_BIND=100.64.1.5 pnpm --filter @spine/mac-daemon start
 */

import { homedir } from "node:os";
import { join } from "node:path";
import { startDaemon } from "./bootstrap.js";
import { loadDaemonConfig } from "./core/config.js";

async function main(): Promise<void> {
  const defaultDbPath = join(homedir(), ".spine-mac-daemon", "state.db");
  const config = loadDaemonConfig(process.env.MAC_DAEMON_DB_PATH ? {} : { dbPath: defaultDbPath });
  const daemon = await startDaemon(config);

  const addr = daemon.server.address();
  const shown =
    typeof addr === "object" && addr !== null ? `${addr.address}:${addr.port}` : String(addr);

  console.log(`[mac-daemon] listening on ${shown}`);
  console.log(`[mac-daemon] websocket at ws://${shown}/api/v1/ws`);
  if (config.bindHost === "127.0.0.1") {
    console.log(
      "[mac-daemon] bound to loopback. To reach this from your phone, set MAC_DAEMON_BIND to your Tailscale IP.",
    );
  }

  const shutdown = () => {
    void daemon.close().then(() => process.exit(0));
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

void main();
