import {
  ARGON2ID_BACKUP_CODE_PARAMS,
  ARGON2ID_DEV_PARAMS,
  ARGON2ID_PROD_PARAMS,
  type Argon2idParams,
  sha256Hex,
} from "@spine/crypto";

export interface ServerConfig {
  host: string;
  port: number;
  dbMode: "sqlite" | "postgres";
  sqlitePath: string;
  databaseUrl: string;
  jwtSecret: string;
  serverMasterKey: Uint8Array;
  passwordPepper: string;
  accessTokenTtlSecs: number;
  refreshTokenTtlSecs: number;
  argon2Params: Argon2idParams;
  backupCodeParams: Argon2idParams;
  rateLimitEnabled: boolean;
  rateLimitMax?: number;
  /** Explicit allow-list for browser origins. Empty means no CORS headers. */
  corsOrigins: string[];
  /** Trust X-Forwarded-For / X-Real-IP from a reverse proxy. */
  trustProxy: boolean;
  /** Maximum accepted request body size in bytes. */
  bodyLimitBytes: number;
}

function deriveMasterKeyBytes(raw: string): Uint8Array {
  const hex = sha256Hex(`spine:server-master-key:${raw}`);
  return new Uint8Array(Buffer.from(hex, "hex"));
}

/**
 * Enforces that production secrets are explicitly set via environment variables.
 * Dev defaults are only allowed when explicitly opted into for local development.
 */
export function loadServerConfig(overrides: Partial<ServerConfig> = {}): ServerConfig {
  const isProd = process.env.NODE_ENV === "production";
  const jwtSecret =
    overrides.jwtSecret ??
    process.env.SPINE_JWT_SECRET ??
    (isProd ? "" : "dev_secret_change_in_production_32chars_min");
  const rawMasterKey =
    process.env.SPINE_SERVER_MASTER_KEY ?? (isProd ? "" : "dev_server_master_key_change_in_prod");
  const passwordPepper =
    overrides.passwordPepper ??
    process.env.SPINE_PASSWORD_PEPPER ??
    (isProd ? "" : "dev_password_pepper_change_in_prod");

  // In production, require non-empty, non-dev secrets (honoring explicit overrides).
  if (isProd) {
    if (!jwtSecret || jwtSecret.startsWith("dev_")) {
      throw new Error(
        "SPINE_JWT_SECRET must be set to a non-dev value (at least 32 characters) in production",
      );
    }
    if (!overrides.serverMasterKey && (!rawMasterKey || rawMasterKey.startsWith("dev_"))) {
      throw new Error("SPINE_SERVER_MASTER_KEY must be set to a non-dev value in production");
    }
    if (!passwordPepper || passwordPepper.startsWith("dev_")) {
      throw new Error("SPINE_PASSWORD_PEPPER must be set to a non-dev value in production");
    }
  }

  if (isProd && jwtSecret.length < 32) {
    throw new Error("SPINE_JWT_SECRET must be at least 32 characters in production");
  }

  const corsOrigins = (
    overrides.corsOrigins ??
    (process.env.SPINE_CORS_ORIGINS ?? "")
      .split(",")
      .map((origin) => origin.trim())
      .filter(Boolean)
  ).filter((origin) => origin !== "*");

  return {
    host: overrides.host ?? process.env.HOST ?? "0.0.0.0",
    port: overrides.port ?? Number(process.env.PORT ?? 3000),
    dbMode: overrides.dbMode ?? (process.env.SPINE_DB_MODE === "postgres" ? "postgres" : "sqlite"),
    sqlitePath: overrides.sqlitePath ?? process.env.SPINE_SQLITE_PATH ?? "./spine-server.db",
    databaseUrl:
      overrides.databaseUrl ??
      process.env.DATABASE_URL ??
      "postgres://spine:spine_dev_password@localhost:5432/spine",
    jwtSecret,
    serverMasterKey: overrides.serverMasterKey ?? deriveMasterKeyBytes(rawMasterKey),
    passwordPepper,
    accessTokenTtlSecs: overrides.accessTokenTtlSecs ?? 15 * 60,
    refreshTokenTtlSecs: overrides.refreshTokenTtlSecs ?? 30 * 24 * 60 * 60,
    argon2Params: overrides.argon2Params ?? (isProd ? ARGON2ID_PROD_PARAMS : ARGON2ID_DEV_PARAMS),
    backupCodeParams: overrides.backupCodeParams ?? ARGON2ID_BACKUP_CODE_PARAMS,
    rateLimitEnabled: overrides.rateLimitEnabled ?? true,
    rateLimitMax: overrides.rateLimitMax,
    corsOrigins,
    trustProxy: overrides.trustProxy ?? process.env.SPINE_TRUST_PROXY === "1",
    bodyLimitBytes: overrides.bodyLimitBytes ?? 1024 * 1024,
  };
}
