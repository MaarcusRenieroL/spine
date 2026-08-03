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
import { cors } from "hono/cors";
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
  app.use("*", cors());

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
      serve({ fetch: app.fetch, port: config.port }, (info) => {
        console.log(
          `Spine server listening on http://localhost:${info.port} (db=${config.dbMode})`,
        );
      });
    })
    .catch((err) => {
      console.error("Failed to initialize Spine server:", err);
      process.exit(1);
    });
}
