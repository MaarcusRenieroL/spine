import { serve } from "@hono/node-server";
import {
  PgServerDbAdapter,
  type ServerDbAdapter,
  SqliteServerDbAdapter,
  openPgPool,
  openSqliteDb,
  runPgMigrations,
  runSqliteMigrations,
} from "@spine/db";
import { SPINE_VERSION } from "@spine/types";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { cors } from "hono/cors";
import { secureHeaders } from "hono/secure-headers";
import { type ServerConfig, loadServerConfig } from "./config.js";
import { createAuthRoutes } from "./modules/auth/routes.js";
import { createCalendarRoutes } from "./modules/calendar/routes.js";
import { createFinanceRoutes, handleGmailOAuthCallback } from "./modules/finance/routes.js";
import { createSettingsRoutes } from "./modules/settings/routes.js";
import { createSyncRoutes } from "./modules/sync/routes.js";
import { createVaultKeyRoutes } from "./modules/vault-keys/routes.js";
import { requestLog } from "./request-log.js";
import { GmailFinanceWorker } from "./workers/gmail-finance-worker.js";
import { WorkerRegistry } from "./workers/index.js";
import { MemoryWatchdogWorker, getMemoryTelemetry } from "./workers/memory-watchdog-worker.js";

export * from "./config.js";

export interface CreateAppOptions {
  db?: ServerDbAdapter;
  config?: ServerConfig;
}

export async function initServerDb(config: ServerConfig): Promise<ServerDbAdapter> {
  if (config.dbMode === "postgres") {
    const pool = openPgPool(config.databaseUrl);
    await runPgMigrations(pool);
    return new PgServerDbAdapter(pool);
  }
  const sqlite = openSqliteDb(config.sqlitePath);
  runSqliteMigrations(sqlite);
  return new SqliteServerDbAdapter(sqlite);
}

export function createApp(options: CreateAppOptions = {}): Hono {
  const config = options.config ?? loadServerConfig();
  let db = options.db;
  if (!db) {
    const sqlite = openSqliteDb(":memory:");
    runSqliteMigrations(sqlite);
    db = new SqliteServerDbAdapter(sqlite);
  }

  const app = new Hono();
  const isProd = process.env.NODE_ENV === "production";

  if (config.requestLog) {
    app.use("*", requestLog({ trustProxy: config.trustProxy }));
  }

  app.use(
    "*",
    secureHeaders({
      strictTransportSecurity: isProd ? "max-age=31536000; includeSubDomains" : false,
      xFrameOptions: "DENY",
      xContentTypeOptions: "nosniff",
      referrerPolicy: "no-referrer",
      crossOriginResourcePolicy: "same-origin",
    }),
  );

  app.use(
    "*",
    bodyLimit({
      maxSize: config.bodyLimitBytes,
      onError: (c) =>
        c.json(
          {
            error: "Request body is too large",
            code: "PAYLOAD_TOO_LARGE",
          },
          413,
        ),
    }),
  );

  if (config.corsOrigins.length > 0) {
    app.use(
      "*",
      cors({
        origin: config.corsOrigins,
        allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allowHeaders: ["Content-Type", "Authorization"],
        maxAge: 600,
      }),
    );
  }

  app.get("/health", (c) => {
    const telemetry = getMemoryTelemetry();
    return c.json({
      status: "ok",
      version: SPINE_VERSION,
      db_mode: config.dbMode,
      ...telemetry,
      timestampMs: Date.now(),
    });
  });

  app.route("/api/v1/auth", createAuthRoutes(db, config));
  app.route("/api/v1/auth/vault-keys", createVaultKeyRoutes(db, config));
  app.route("/api/v1/settings", createSettingsRoutes(db, config));
  app.route("/api/v1/sync", createSyncRoutes(db, config));
  app.route("/api/v1/finance", createFinanceRoutes(db, config));
  app.route("/api/v1/calendar", createCalendarRoutes(db, config));
  // Legacy Life OS Google Cloud OAuth redirect URI alias
  app.get("/v1/batches/gmail/callback", (c) => handleGmailOAuthCallback(c, db, config));

  app.notFound((c) =>
    c.json(
      {
        error: `No route for ${c.req.method} ${new URL(c.req.url).pathname}`,
        code: "NOT_FOUND",
      },
      404,
    ),
  );

  app.onError((err, c) => {
    console.error(
      `[spine] unhandled error on ${c.req.method} ${new URL(c.req.url).pathname}:`,
      err instanceof Error ? (err.stack ?? err.message) : err,
    );
    return c.json({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
  });

  return app;
}

const isMain = process.argv[1]?.endsWith("index.ts") || process.argv[1]?.endsWith("index.js");
if (isMain) {
  try {
    process.loadEnvFile?.(new URL("../../../.env", import.meta.url));
  } catch {
    // No root .env file present; rely on process environment variables
  }
  const config = loadServerConfig();
  initServerDb(config)
    .then((db) => {
      const app = createApp({ db, config });
      const workers = new WorkerRegistry();
      workers.register(new GmailFinanceWorker(db, config));
      workers.register(new MemoryWatchdogWorker());
      workers.startAll();
      serve({ fetch: app.fetch, hostname: config.host, port: config.port }, (info) => {
        console.log(
          `Spine server listening on http://${config.host}:${info.port} (db=${config.dbMode})`,
        );
      });
    })
    .catch((err) => {
      console.error("Failed to initialize Spine server:", err);
      process.exit(1);
    });
}
