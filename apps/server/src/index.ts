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
import { createSettingsRoutes } from "./modules/settings/routes.js";
import { createSyncRoutes } from "./modules/sync/routes.js";
import { createVaultKeyRoutes } from "./modules/vault-keys/routes.js";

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
    const mem = process.memoryUsage();
    return c.json({
      status: "ok",
      version: SPINE_VERSION,
      db_mode: config.dbMode,
      rss_mb: Math.round(mem.rss / (1024 * 1024)),
      timestampMs: Date.now(),
    });
  });

  app.route("/api/v1/auth", createAuthRoutes(db, config));
  app.route("/api/v1/auth/vault-keys", createVaultKeyRoutes(db, config));
  app.route("/api/v1/settings", createSettingsRoutes(db, config));
  app.route("/api/v1/sync", createSyncRoutes(db, config));

  return app;
}

const isMain = process.argv[1]?.endsWith("index.ts") || process.argv[1]?.endsWith("index.js");
if (isMain) {
  const config = loadServerConfig();
  initServerDb(config)
    .then((db) => {
      const app = createApp({ db, config });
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
