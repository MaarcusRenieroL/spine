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
  /** Log one line per request (method, path, status, duration, client). */
  requestLog: boolean;
  /** Google OAuth2 client ID for Gmail finance ingestion. */
  gmailClientId: string;
  /** Google OAuth2 client secret for Gmail finance ingestion. */
  gmailClientSecret: string;
  /** OAuth2 redirect URI registered in Google Cloud Console. */
  gmailRedirectUri: string;
  /** Polling interval for the Gmail background worker (ms). */
  gmailPollIntervalMs: number;
  /** Default Gmail search query for bank/UPI transaction alerts. */
  gmailDefaultQuery: string;
  /** Google OAuth2 client ID for Google Calendar two-way sync (falls back to gmailClientId). */
  gcalClientId: string;
  /** Google OAuth2 client secret for Google Calendar two-way sync (falls back to gmailClientSecret). */
  gcalClientSecret: string;
  /** OAuth2 redirect URI for Google Calendar callback. */
  gcalRedirectUri: string;
  /** IANA timezone for Google Calendar conversion (default: Asia/Kolkata). */
  gcalTimeZone: string;
  /** Extra read-only Google Calendar IDs to pull alongside primary. */
  gcalExtraCalendarIds: string[];
}

function firstNonEmptyEnv(...values: Array<string | undefined>): string | undefined {
  for (const value of values) {
    const trimmed = value?.trim();
    if (trimmed) return trimmed;
  }
  return undefined;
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

  const port = overrides.port ?? Number(process.env.PORT ?? 3000);

  return {
    host: overrides.host ?? process.env.HOST ?? "0.0.0.0",
    port,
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
    requestLog:
      overrides.requestLog ??
      (process.env.SPINE_REQUEST_LOG !== "0" && process.env.NODE_ENV !== "test"),
    gmailClientId: overrides.gmailClientId ?? firstNonEmptyEnv(process.env.GMAIL_CLIENT_ID) ?? "",
    gmailClientSecret:
      overrides.gmailClientSecret ?? firstNonEmptyEnv(process.env.GMAIL_CLIENT_SECRET) ?? "",
    gmailRedirectUri:
      overrides.gmailRedirectUri ??
      firstNonEmptyEnv(process.env.GMAIL_REDIRECT_URI, process.env.GMAIL_CALLBACK_URL) ??
      `http://localhost:${port}/api/v1/finance/gmail/callback`,
    gmailPollIntervalMs:
      overrides.gmailPollIntervalMs ?? Number(process.env.GMAIL_POLL_INTERVAL_MS ?? 180_000),
    gmailDefaultQuery:
      overrides.gmailDefaultQuery ??
      firstNonEmptyEnv(process.env.GMAIL_FINANCE_QUERY) ??
      "(debited OR credited OR spent OR UPI OR HDFC OR Canara OR SBI OR ICICI) newer_than:7d",
    gcalClientId:
      overrides.gcalClientId ??
      firstNonEmptyEnv(process.env.SPINE_GCAL_CLIENT_ID) ??
      overrides.gmailClientId ??
      firstNonEmptyEnv(process.env.GMAIL_CLIENT_ID) ??
      "",
    gcalClientSecret:
      overrides.gcalClientSecret ??
      firstNonEmptyEnv(process.env.SPINE_GCAL_CLIENT_SECRET) ??
      overrides.gmailClientSecret ??
      firstNonEmptyEnv(process.env.GMAIL_CLIENT_SECRET) ??
      "",
    gcalRedirectUri:
      overrides.gcalRedirectUri ??
      firstNonEmptyEnv(process.env.SPINE_GCAL_REDIRECT_URI) ??
      `http://localhost:${port}/api/v1/calendar/gcal/callback`,
    gcalTimeZone:
      overrides.gcalTimeZone ?? firstNonEmptyEnv(process.env.SPINE_GCAL_TIMEZONE) ?? "Asia/Kolkata",
    gcalExtraCalendarIds:
      overrides.gcalExtraCalendarIds ??
      (process.env.SPINE_GCAL_EXTRA_CALENDAR_IDS ?? "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
  };
}
