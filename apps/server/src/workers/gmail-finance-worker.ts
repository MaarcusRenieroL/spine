import type { ServerDbAdapter } from "@spine/db";
import type { ServerConfig } from "../config.js";
import { isGmailConfigured, syncGmailForUser } from "../modules/finance/gmail-service.js";
import type { InProcessWorker } from "./index.js";

export class GmailFinanceWorker implements InProcessWorker {
  readonly name = "gmail-finance-worker";
  readonly intervalMs: number;
  private timer: ReturnType<typeof setInterval> | null = null;
  private running = false;

  constructor(
    private readonly db: ServerDbAdapter,
    private readonly config: ServerConfig,
  ) {
    this.intervalMs = config.gmailPollIntervalMs;
  }

  start(): void {
    if (this.timer || !isGmailConfigured(this.config)) return;
    this.timer = setInterval(() => {
      void this.tick();
    }, this.intervalMs);
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async tick(): Promise<void> {
    if (this.running || !isGmailConfigured(this.config)) return;
    this.running = true;
    try {
      const connections = await this.db.listGmailConnections("finance");
      for (const conn of connections) {
        try {
          await syncGmailForUser(this.db, this.config, conn.user_id, fetch, "finance");
        } catch (err) {
          console.error(`[${this.name}] Failed syncing user ${conn.user_id}:`, err);
        }
      }
    } finally {
      this.running = false;
    }
  }
}
