import type { DatabaseSync, SQLInputValue } from "node:sqlite";
import {
  type AppearanceTheme,
  type SyncEntityType,
  type SyncFieldConflict,
  type SyncMutationInput,
  type SyncPullResponse,
  type SyncPushMutationResult,
  type SyncPushResponse,
  type SyncRecord,
  type VerifiableEntity,
  blockingAlertStateError,
} from "@spine/types";
import type { Pool, PoolClient } from "pg";
import { SERVER_SYNC_REGISTRY, getServerSyncTableSpec, rowToSyncRecord } from "./sync-registry.js";

function valuesEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a === null || a === undefined) return b === null || b === undefined;
  if (b === null || b === undefined) return false;
  if (typeof a === "object" || typeof b === "object") {
    return JSON.stringify(a) === JSON.stringify(b);
  }
  return a === b;
}

/**
 * Three-way merge of non-overlapping field changes.
 *
 * For each column: if the client did not change it since `base`, keep the
 * server value; if the server did not change it, take the client value; if
 * both changed it differently, keep the server value and report a conflict for
 * the user to review. Returns null when no base snapshot is available.
 */
export function mergeMutationFields(
  spec: ReturnType<typeof getServerSyncTableSpec>,
  basePayload: Record<string, unknown> | null | undefined,
  clientPayload: Record<string, unknown>,
  serverRow: Record<string, unknown>,
): { values: Record<string, unknown>; conflicts: SyncFieldConflict[] } | null {
  if (!spec || basePayload === null || basePayload === undefined) return null;

  const values: Record<string, unknown> = {};
  const conflicts: SyncFieldConflict[] = [];

  for (const col of spec.domainColumns) {
    const base = basePayload[col] ?? null;
    const client = clientPayload[col] ?? null;
    const server = serverRow[col] ?? null;

    if (valuesEqual(client, base)) {
      values[col] = server;
    } else if (valuesEqual(server, base) || valuesEqual(client, server)) {
      values[col] = client;
    } else {
      values[col] = server;
      conflicts.push({ field: col, local_value: client, server_value: server });
    }
  }

  return { values, conflicts };
}

export class OwnerAlreadyExistsError extends Error {
  constructor() {
    super("Single-owner server already has a registered owner");
    this.name = "OwnerAlreadyExistsError";
  }
}

export class VaultKeyBundleAlreadyExistsError extends Error {
  constructor() {
    super("A vault key bundle already exists for this user");
    this.name = "VaultKeyBundleAlreadyExistsError";
  }
}

export class VaultKeyBundleRevisionConflictError extends Error {
  constructor(
    readonly expectedRevision: number,
    readonly currentRevision: number | null,
  ) {
    super(
      `Vault key bundle revision conflict: expected ${expectedRevision}, current ${currentRevision ?? "none"}`,
    );
    this.name = "VaultKeyBundleRevisionConflictError";
  }
}

export interface DbUserRecord {
  id: string;
  email: string;
  name: string | null;
  two_factor_enabled: boolean;
  biometric_enabled: boolean;
  enabled_modules_json: string;
  appearance_theme: AppearanceTheme;
  recovery_key_hash: string;
  created_at_ms: number;
  updated_at_ms: number;
}

export interface DbAccountRecord {
  id: string;
  user_id: string;
  provider_id: string;
  account_id: string;
  password_hash: string | null;
  created_at_ms: number;
  updated_at_ms: number;
}

export interface DbSessionRecord {
  id: string;
  user_id: string;
  family_id: string;
  token_hash: string;
  refresh_token_hash: string;
  previous_refresh_token_hash: string | null;
  expires_at_ms: number;
  revoked_at_ms: number | null;
  ip_address: string | null;
  user_agent: string | null;
  created_at_ms: number;
  updated_at_ms: number;
}

export interface DbTwoFactorRecord {
  id: string;
  user_id: string;
  secret_enc_json: string;
  backup_codes_json: string;
  verified: boolean;
  last_used_totp_step?: number | null;
  created_at_ms: number;
  updated_at_ms: number;
}

export interface DbVerificationRecord {
  id: string;
  identifier: string;
  value_hash: string;
  expires_at_ms: number;
  created_at_ms: number;
}

export interface DbVaultKeyRecord {
  user_id: string;
  bundle_json: string;
  revision: number;
  created_at_ms: number;
  updated_at_ms: number;
}

export interface CreateOwnerParams {
  user: DbUserRecord;
  account: DbAccountRecord;
  twoFactor: DbTwoFactorRecord;
}

export interface ServerDbAdapter {
  countUsers(): Promise<number>;
  createOwnerUser(params: CreateOwnerParams): Promise<DbUserRecord>;
  getUserByEmail(email: string): Promise<DbUserRecord | null>;
  getUserById(userId: string): Promise<DbUserRecord | null>;
  setUserTwoFactorEnabled(userId: string, enabled: boolean, updatedAtMs: number): Promise<void>;
  updateUserSettings(params: {
    user_id: string;
    name?: string;
    biometric_enabled?: boolean;
    enabled_modules_json?: string;
    appearance_theme?: AppearanceTheme;
    updated_at_ms: number;
  }): Promise<DbUserRecord>;

  getCredentialAccount(email: string): Promise<DbAccountRecord | null>;
  updateAccountPassword(
    userId: string,
    newPasswordHash: string,
    updatedAtMs: number,
  ): Promise<void>;

  createSession(session: DbSessionRecord): Promise<void>;
  getSessionById(sessionId: string): Promise<DbSessionRecord | null>;
  getSessionByRefreshHash(
    refreshHash: string,
  ): Promise<{ session: DbSessionRecord; matchedPrevious: boolean } | null>;
  rotateSessionRefreshToken(params: {
    session_id: string;
    new_token_hash: string;
    new_refresh_token_hash: string;
    previous_refresh_token_hash: string;
    new_expires_at_ms: number;
    updated_at_ms: number;
  }): Promise<void>;
  revokeSession(sessionId: string, revokedAtMs: number): Promise<void>;
  revokeSessionFamily(familyId: string, revokedAtMs: number): Promise<void>;
  revokeAllUserSessions(userId: string, revokedAtMs: number): Promise<void>;
  listActiveSessionsByUserId(userId: string, nowMs: number): Promise<DbSessionRecord[]>;
  revokeSessionByIdForUser(
    userId: string,
    sessionId: string,
    revokedAtMs: number,
  ): Promise<boolean>;
  revokeOtherUserSessions(
    userId: string,
    keepSessionId: string,
    revokedAtMs: number,
  ): Promise<void>;

  getTwoFactorByUserId(userId: string): Promise<DbTwoFactorRecord | null>;
  upsertTwoFactor(record: DbTwoFactorRecord): Promise<void>;
  markTwoFactorVerified(userId: string, updatedAtMs: number): Promise<void>;
  updateTwoFactorBackupCodes(
    userId: string,
    backupCodesJson: string,
    updatedAtMs: number,
  ): Promise<void>;
  updateTwoFactorLastUsedStep(userId: string, step: number, updatedAtMs: number): Promise<void>;

  createVerification(record: DbVerificationRecord): Promise<void>;
  consumeVerification(
    identifier: string,
    valueHash: string,
    nowMs: number,
  ): Promise<DbVerificationRecord | null>;

  deleteUser(userId: string): Promise<void>;

  getVaultKeyBundle(userId: string): Promise<DbVaultKeyRecord | null>;
  createVaultKeyBundle(
    userId: string,
    bundleJson: string,
    nowMs: number,
  ): Promise<DbVaultKeyRecord>;
  compareAndSwapVaultKeyBundle(
    userId: string,
    bundleJson: string,
    expectedRevision: number,
    nowMs: number,
  ): Promise<DbVaultKeyRecord>;

  applySyncMutations(
    userId: string,
    mutations: SyncMutationInput[],
    nowMs: number,
  ): Promise<SyncPushResponse>;
  pullSyncChanges(userId: string, afterSeq: number, limit: number): Promise<SyncPullResponse>;
  hasLedgerDedupHash(userId: string, dedupHash: string): Promise<boolean>;
  findDefaultLedgerAccountId(userId: string): Promise<string>;
  listEntityRecordsByType(userId: string, entityType: SyncEntityType): Promise<SyncRecord[]>;

  getGmailConnection(
    userId: string,
    purpose?: GmailConnectionPurpose,
  ): Promise<DbGmailConnectionRecord | null>;
  upsertGmailConnection(record: DbGmailConnectionRecord): Promise<void>;
  updateGmailLastSynced(
    userId: string,
    lastSyncedAtMs: number,
    purpose?: GmailConnectionPurpose,
  ): Promise<void>;
  deleteGmailConnection(userId: string, purpose?: GmailConnectionPurpose): Promise<void>;
  listGmailConnections(purpose?: GmailConnectionPurpose): Promise<DbGmailConnectionRecord[]>;

  getGcalConnection(userId: string): Promise<DbGcalConnectionRecord | null>;
  upsertGcalConnection(record: DbGcalConnectionRecord): Promise<void>;
  updateGcalSyncState(
    userId: string,
    syncToken: string | null,
    lastSyncedAtMs: number,
  ): Promise<void>;
  deleteGcalConnection(userId: string): Promise<void>;

  close(): Promise<void>;
}

export interface DbGcalConnectionRecord {
  user_id: string;
  email: string | null;
  refresh_token_encrypted_json: string;
  calendar_id: string;
  sync_token: string | null;
  last_synced_at_ms: number | null;
  created_at_ms: number;
  updated_at_ms: number;
}

function mapGcalConnectionRow(row: Record<string, unknown>): DbGcalConnectionRecord {
  return {
    user_id: String(row.user_id),
    email: row.email === null || row.email === undefined ? null : String(row.email),
    refresh_token_encrypted_json: String(row.refresh_token_encrypted_json),
    calendar_id: String(row.calendar_id ?? "primary"),
    sync_token:
      row.sync_token === null || row.sync_token === undefined ? null : String(row.sync_token),
    last_synced_at_ms:
      row.last_synced_at_ms === null || row.last_synced_at_ms === undefined
        ? null
        : Number(row.last_synced_at_ms),
    created_at_ms: Number(row.created_at_ms),
    updated_at_ms: Number(row.updated_at_ms),
  };
}

export type GmailConnectionPurpose = "finance" | "jobs";

export interface DbGmailConnectionRecord {
  user_id: string;
  purpose?: GmailConnectionPurpose;
  email: string | null;
  refresh_token_encrypted_json: string;
  query: string;
  last_synced_at_ms: number | null;
  created_at_ms: number;
  updated_at_ms: number;
}

function mapGmailConnectionRow(row: Record<string, unknown>): DbGmailConnectionRecord {
  return {
    user_id: String(row.user_id),
    purpose: row.purpose === "jobs" ? "jobs" : "finance",
    email: row.email === null || row.email === undefined ? null : String(row.email),
    refresh_token_encrypted_json: String(row.refresh_token_encrypted_json),
    query: String(row.query),
    last_synced_at_ms:
      row.last_synced_at_ms === null || row.last_synced_at_ms === undefined
        ? null
        : Number(row.last_synced_at_ms),
    created_at_ms: Number(row.created_at_ms),
    updated_at_ms: Number(row.updated_at_ms),
  };
}

function mapUserRow(row: Record<string, unknown>): DbUserRecord {
  return {
    id: String(row.id),
    email: String(row.email),
    name: row.name === null ? null : String(row.name),
    two_factor_enabled: Boolean(row.two_factor_enabled),
    biometric_enabled: Boolean(row.biometric_enabled),
    enabled_modules_json: String(row.enabled_modules_json),
    appearance_theme: String(row.appearance_theme) as AppearanceTheme,
    recovery_key_hash: String(row.recovery_key_hash),
    created_at_ms: Number(row.created_at_ms),
    updated_at_ms: Number(row.updated_at_ms),
  };
}

function mapSessionRow(row: Record<string, unknown>): DbSessionRecord {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    family_id: String(row.family_id),
    token_hash: String(row.token_hash),
    refresh_token_hash: String(row.refresh_token_hash),
    previous_refresh_token_hash:
      row.previous_refresh_token_hash === null ? null : String(row.previous_refresh_token_hash),
    expires_at_ms: Number(row.expires_at_ms),
    revoked_at_ms: row.revoked_at_ms === null ? null : Number(row.revoked_at_ms),
    ip_address: row.ip_address === null ? null : String(row.ip_address),
    user_agent: row.user_agent === null ? null : String(row.user_agent),
    created_at_ms: Number(row.created_at_ms),
    updated_at_ms: Number(row.updated_at_ms),
  };
}

function mapVaultKeyRow(row: Record<string, unknown>): DbVaultKeyRecord {
  return {
    user_id: String(row.user_id),
    bundle_json: String(row.bundle_json),
    revision: Number(row.revision ?? 0),
    created_at_ms: Number(row.created_at_ms),
    updated_at_ms: Number(row.updated_at_ms),
  };
}

export class SqliteServerDbAdapter implements ServerDbAdapter {
  constructor(private readonly db: DatabaseSync) {}

  private fetchVerifiableEntity(
    userId: string,
    values: Record<string, unknown>,
  ): VerifiableEntity | null {
    const entityType = values.required_entity_type;
    const entityId = values.required_entity_id;
    if (typeof entityType !== "string" || typeof entityId !== "string") return null;
    const spec = getServerSyncTableSpec(entityType as SyncEntityType);
    if (!spec) return null;
    const row = this.db
      .prepare(`SELECT * FROM ${spec.tableName} WHERE id = ? AND user_id = ?`)
      .get(entityId, userId) as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      payload: spec.rowToPayload(row),
      deleted_at_ms:
        row.deleted_at_ms === null || row.deleted_at_ms === undefined
          ? null
          : Number(row.deleted_at_ms),
    };
  }

  private withTx<T>(fn: () => T): T {
    this.db.exec("BEGIN IMMEDIATE;");
    try {
      const result = fn();
      this.db.exec("COMMIT;");
      return result;
    } catch (err) {
      this.db.exec("ROLLBACK;");
      throw err;
    }
  }

  async countUsers(): Promise<number> {
    const row = this.db.prepare("SELECT COUNT(*) as count FROM users").get() as
      | { count: number }
      | undefined;
    return Number(row?.count ?? 0);
  }

  async createOwnerUser(params: CreateOwnerParams): Promise<DbUserRecord> {
    return this.withTx(() => {
      const existing = this.db.prepare("SELECT 1 FROM users LIMIT 1").get();
      if (existing) {
        throw new OwnerAlreadyExistsError();
      }
      try {
        this.db
          .prepare(
            `INSERT INTO users (
              id, email, name, two_factor_enabled, biometric_enabled, enabled_modules_json,
              appearance_theme, recovery_key_hash, singleton_lock, created_at_ms, updated_at_ms
            ) VALUES (?, ?, ?, 0, ?, ?, ?, ?, 1, ?, ?)`,
          )
          .run(
            params.user.id,
            params.user.email,
            params.user.name,
            params.user.biometric_enabled ? 1 : 0,
            params.user.enabled_modules_json,
            params.user.appearance_theme,
            params.user.recovery_key_hash,
            params.user.created_at_ms,
            params.user.updated_at_ms,
          );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes("UNIQUE") || msg.includes("singleton_lock")) {
          throw new OwnerAlreadyExistsError();
        }
        throw err;
      }

      this.db
        .prepare(
          `INSERT INTO accounts (id, user_id, provider_id, account_id, password_hash, created_at_ms, updated_at_ms)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          params.account.id,
          params.account.user_id,
          params.account.provider_id,
          params.account.account_id,
          params.account.password_hash,
          params.account.created_at_ms,
          params.account.updated_at_ms,
        );

      this.db
        .prepare(
          `INSERT INTO two_factors (id, user_id, secret_enc_json, backup_codes_json, verified, created_at_ms, updated_at_ms)
           VALUES (?, ?, ?, ?, 0, ?, ?)`,
        )
        .run(
          params.twoFactor.id,
          params.twoFactor.user_id,
          params.twoFactor.secret_enc_json,
          params.twoFactor.backup_codes_json,
          params.twoFactor.created_at_ms,
          params.twoFactor.updated_at_ms,
        );

      return params.user;
    });
  }

  async getUserByEmail(email: string): Promise<DbUserRecord | null> {
    const row = this.db.prepare("SELECT * FROM users WHERE email = ?").get(email) as
      | Record<string, unknown>
      | undefined;
    return row ? mapUserRow(row) : null;
  }

  async getUserById(userId: string): Promise<DbUserRecord | null> {
    const row = this.db.prepare("SELECT * FROM users WHERE id = ?").get(userId) as
      | Record<string, unknown>
      | undefined;
    return row ? mapUserRow(row) : null;
  }

  async setUserTwoFactorEnabled(
    userId: string,
    enabled: boolean,
    updatedAtMs: number,
  ): Promise<void> {
    this.db
      .prepare("UPDATE users SET two_factor_enabled = ?, updated_at_ms = ? WHERE id = ?")
      .run(enabled ? 1 : 0, updatedAtMs, userId);
  }

  async updateUserSettings(params: {
    user_id: string;
    name?: string;
    biometric_enabled?: boolean;
    enabled_modules_json?: string;
    appearance_theme?: AppearanceTheme;
    updated_at_ms: number;
  }): Promise<DbUserRecord> {
    const current = await this.getUserById(params.user_id);
    if (!current) throw new Error("User not found");

    const nextName = params.name !== undefined ? params.name : current.name;
    const nextBio =
      params.biometric_enabled !== undefined ? params.biometric_enabled : current.biometric_enabled;
    const nextModules =
      params.enabled_modules_json !== undefined
        ? params.enabled_modules_json
        : current.enabled_modules_json;
    const nextTheme =
      params.appearance_theme !== undefined ? params.appearance_theme : current.appearance_theme;

    this.db
      .prepare(
        `UPDATE users SET name = ?, biometric_enabled = ?, enabled_modules_json = ?, appearance_theme = ?, updated_at_ms = ? WHERE id = ?`,
      )
      .run(nextName, nextBio ? 1 : 0, nextModules, nextTheme, params.updated_at_ms, params.user_id);

    const updated = await this.getUserById(params.user_id);
    if (!updated) throw new Error("User not found after update");
    return updated;
  }

  async getCredentialAccount(email: string): Promise<DbAccountRecord | null> {
    const row = this.db
      .prepare("SELECT * FROM accounts WHERE provider_id = 'credential' AND account_id = ?")
      .get(email) as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      id: String(row.id),
      user_id: String(row.user_id),
      provider_id: String(row.provider_id),
      account_id: String(row.account_id),
      password_hash: row.password_hash === null ? null : String(row.password_hash),
      created_at_ms: Number(row.created_at_ms),
      updated_at_ms: Number(row.updated_at_ms),
    };
  }

  async updateAccountPassword(
    userId: string,
    newPasswordHash: string,
    updatedAtMs: number,
  ): Promise<void> {
    this.db
      .prepare(
        "UPDATE accounts SET password_hash = ?, updated_at_ms = ? WHERE user_id = ? AND provider_id = 'credential'",
      )
      .run(newPasswordHash, updatedAtMs, userId);
  }

  async createSession(session: DbSessionRecord): Promise<void> {
    this.db
      .prepare(
        `INSERT INTO sessions (
          id, user_id, family_id, token_hash, refresh_token_hash, previous_refresh_token_hash,
          expires_at_ms, revoked_at_ms, ip_address, user_agent, created_at_ms, updated_at_ms
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        session.id,
        session.user_id,
        session.family_id,
        session.token_hash,
        session.refresh_token_hash,
        session.previous_refresh_token_hash,
        session.expires_at_ms,
        session.revoked_at_ms,
        session.ip_address,
        session.user_agent,
        session.created_at_ms,
        session.updated_at_ms,
      );
  }

  async getSessionById(sessionId: string): Promise<DbSessionRecord | null> {
    const row = this.db.prepare("SELECT * FROM sessions WHERE id = ?").get(sessionId) as
      | Record<string, unknown>
      | undefined;
    return row ? mapSessionRow(row) : null;
  }

  async getSessionByRefreshHash(
    refreshHash: string,
  ): Promise<{ session: DbSessionRecord; matchedPrevious: boolean } | null> {
    const current = this.db
      .prepare("SELECT * FROM sessions WHERE refresh_token_hash = ?")
      .get(refreshHash) as Record<string, unknown> | undefined;
    if (current) {
      return { session: mapSessionRow(current), matchedPrevious: false };
    }
    const prev = this.db
      .prepare("SELECT * FROM sessions WHERE previous_refresh_token_hash = ?")
      .get(refreshHash) as Record<string, unknown> | undefined;
    if (prev) {
      return { session: mapSessionRow(prev), matchedPrevious: true };
    }
    return null;
  }

  async rotateSessionRefreshToken(params: {
    session_id: string;
    new_token_hash: string;
    new_refresh_token_hash: string;
    previous_refresh_token_hash: string;
    new_expires_at_ms: number;
    updated_at_ms: number;
  }): Promise<void> {
    this.db
      .prepare(
        `UPDATE sessions SET
          token_hash = ?,
          refresh_token_hash = ?,
          previous_refresh_token_hash = ?,
          expires_at_ms = ?,
          updated_at_ms = ?
         WHERE id = ?`,
      )
      .run(
        params.new_token_hash,
        params.new_refresh_token_hash,
        params.previous_refresh_token_hash,
        params.new_expires_at_ms,
        params.updated_at_ms,
        params.session_id,
      );
  }

  async revokeSession(sessionId: string, revokedAtMs: number): Promise<void> {
    this.db
      .prepare("UPDATE sessions SET revoked_at_ms = ?, updated_at_ms = ? WHERE id = ?")
      .run(revokedAtMs, revokedAtMs, sessionId);
  }

  async revokeSessionFamily(familyId: string, revokedAtMs: number): Promise<void> {
    this.db
      .prepare(
        "UPDATE sessions SET revoked_at_ms = ?, updated_at_ms = ? WHERE family_id = ? AND revoked_at_ms IS NULL",
      )
      .run(revokedAtMs, revokedAtMs, familyId);
  }

  async revokeAllUserSessions(userId: string, revokedAtMs: number): Promise<void> {
    this.db
      .prepare(
        "UPDATE sessions SET revoked_at_ms = ?, updated_at_ms = ? WHERE user_id = ? AND revoked_at_ms IS NULL",
      )
      .run(revokedAtMs, revokedAtMs, userId);
  }

  async listActiveSessionsByUserId(userId: string, nowMs: number): Promise<DbSessionRecord[]> {
    const rows = this.db
      .prepare(
        "SELECT * FROM sessions WHERE user_id = ? AND revoked_at_ms IS NULL AND expires_at_ms > ? ORDER BY created_at_ms DESC",
      )
      .all(userId, nowMs) as Record<string, unknown>[];
    return rows.map(mapSessionRow);
  }

  async revokeSessionByIdForUser(
    userId: string,
    sessionId: string,
    revokedAtMs: number,
  ): Promise<boolean> {
    const res = this.db
      .prepare(
        "UPDATE sessions SET revoked_at_ms = ?, updated_at_ms = ? WHERE id = ? AND user_id = ? AND revoked_at_ms IS NULL",
      )
      .run(revokedAtMs, revokedAtMs, sessionId, userId);
    return Number(res.changes) > 0;
  }

  async revokeOtherUserSessions(
    userId: string,
    keepSessionId: string,
    revokedAtMs: number,
  ): Promise<void> {
    this.db
      .prepare(
        "UPDATE sessions SET revoked_at_ms = ?, updated_at_ms = ? WHERE user_id = ? AND id != ? AND revoked_at_ms IS NULL",
      )
      .run(revokedAtMs, revokedAtMs, userId, keepSessionId);
  }

  async getTwoFactorByUserId(userId: string): Promise<DbTwoFactorRecord | null> {
    const row = this.db.prepare("SELECT * FROM two_factors WHERE user_id = ?").get(userId) as
      | Record<string, unknown>
      | undefined;
    if (!row) return null;
    return {
      id: String(row.id),
      user_id: String(row.user_id),
      secret_enc_json: String(row.secret_enc_json),
      backup_codes_json: String(row.backup_codes_json),
      verified: Boolean(row.verified),
      last_used_totp_step:
        row.last_used_totp_step === null || row.last_used_totp_step === undefined
          ? null
          : Number(row.last_used_totp_step),
      created_at_ms: Number(row.created_at_ms),
      updated_at_ms: Number(row.updated_at_ms),
    };
  }

  async upsertTwoFactor(record: DbTwoFactorRecord): Promise<void> {
    this.db
      .prepare(
        `INSERT INTO two_factors (id, user_id, secret_enc_json, backup_codes_json, verified, created_at_ms, updated_at_ms)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(user_id) DO UPDATE SET
           secret_enc_json = excluded.secret_enc_json,
           backup_codes_json = excluded.backup_codes_json,
           verified = excluded.verified,
           updated_at_ms = excluded.updated_at_ms`,
      )
      .run(
        record.id,
        record.user_id,
        record.secret_enc_json,
        record.backup_codes_json,
        record.verified ? 1 : 0,
        record.created_at_ms,
        record.updated_at_ms,
      );
  }

  async markTwoFactorVerified(userId: string, updatedAtMs: number): Promise<void> {
    this.db
      .prepare("UPDATE two_factors SET verified = 1, updated_at_ms = ? WHERE user_id = ?")
      .run(updatedAtMs, userId);
  }

  async updateTwoFactorBackupCodes(
    userId: string,
    backupCodesJson: string,
    updatedAtMs: number,
  ): Promise<void> {
    this.db
      .prepare("UPDATE two_factors SET backup_codes_json = ?, updated_at_ms = ? WHERE user_id = ?")
      .run(backupCodesJson, updatedAtMs, userId);
  }

  async updateTwoFactorLastUsedStep(
    userId: string,
    step: number,
    updatedAtMs: number,
  ): Promise<void> {
    this.db
      .prepare(
        "UPDATE two_factors SET last_used_totp_step = ?, updated_at_ms = ? WHERE user_id = ?",
      )
      .run(step, updatedAtMs, userId);
  }

  async createVerification(record: DbVerificationRecord): Promise<void> {
    this.db
      .prepare(
        "INSERT INTO verifications (id, identifier, value_hash, expires_at_ms, created_at_ms) VALUES (?, ?, ?, ?, ?)",
      )
      .run(
        record.id,
        record.identifier,
        record.value_hash,
        record.expires_at_ms,
        record.created_at_ms,
      );
  }

  async consumeVerification(
    identifier: string,
    valueHash: string,
    nowMs: number,
  ): Promise<DbVerificationRecord | null> {
    return this.withTx(() => {
      const row = this.db
        .prepare(
          "SELECT * FROM verifications WHERE identifier = ? AND value_hash = ? AND expires_at_ms > ?",
        )
        .get(identifier, valueHash, nowMs) as Record<string, unknown> | undefined;
      if (!row) return null;
      this.db.prepare("DELETE FROM verifications WHERE id = ?").run(String(row.id));
      return {
        id: String(row.id),
        identifier: String(row.identifier),
        value_hash: String(row.value_hash),
        expires_at_ms: Number(row.expires_at_ms),
        created_at_ms: Number(row.created_at_ms),
      };
    });
  }

  async deleteUser(userId: string): Promise<void> {
    this.withTx(() => {
      this.db
        .prepare("DELETE FROM verifications WHERE identifier = ? OR identifier = ?")
        .run(`2fa:${userId}`, `pw_reset:${userId}`);
      this.db.prepare("DELETE FROM users WHERE id = ?").run(userId);
    });
  }

  private nextSeqSqlite(userId: string): number {
    this.db
      .prepare(
        `INSERT INTO sync_sequences (user_id, last_seq) VALUES (?, 1)
         ON CONFLICT(user_id) DO UPDATE SET last_seq = sync_sequences.last_seq + 1`,
      )
      .run(userId);
    const row = this.db
      .prepare("SELECT last_seq FROM sync_sequences WHERE user_id = ?")
      .get(userId) as { last_seq: number } | undefined;
    return Number(row?.last_seq ?? 1);
  }

  private currentSeqSqlite(userId: string): number {
    const row = this.db
      .prepare("SELECT last_seq FROM sync_sequences WHERE user_id = ?")
      .get(userId) as { last_seq: number } | undefined;
    return Number(row?.last_seq ?? 0);
  }

  async applySyncMutations(
    userId: string,
    mutations: SyncMutationInput[],
    nowMs: number,
  ): Promise<SyncPushResponse> {
    return this.withTx(() => {
      const results: SyncPushMutationResult[] = [];
      for (const mutation of mutations) {
        const prev = this.db
          .prepare(
            "SELECT result_status, server_version, server_seq FROM processed_mutations WHERE user_id = ? AND mutation_id = ?",
          )
          .get(userId, mutation.mutation_id) as
          | { result_status: string; server_version: number | null; server_seq: number | null }
          | undefined;

        if (prev) {
          results.push({
            mutation_id: mutation.mutation_id,
            entity_type: mutation.entity_type,
            entity_id: mutation.entity_id,
            status: "DUPLICATE",
            server_version: prev.server_version ?? undefined,
            server_seq: prev.server_seq ?? undefined,
          });
          continue;
        }

        const spec = getServerSyncTableSpec(mutation.entity_type);
        if (!spec) {
          results.push({
            mutation_id: mutation.mutation_id,
            entity_type: mutation.entity_type,
            entity_id: mutation.entity_id,
            status: "REJECTED",
            error: `Unsupported entity_type: ${mutation.entity_type}`,
          });
          continue;
        }

        const existing = this.db
          .prepare(`SELECT * FROM ${spec.tableName} WHERE id = ? AND user_id = ?`)
          .get(mutation.entity_id, userId) as Record<string, unknown> | undefined;

        if (mutation.op === "UPSERT") {
          const validated = spec.validatePayload(mutation.payload);
          if (!validated.ok) {
            results.push({
              mutation_id: mutation.mutation_id,
              entity_type: mutation.entity_type,
              entity_id: mutation.entity_id,
              status: "REJECTED",
              error: validated.error,
            });
            continue;
          }

          if (mutation.entity_type === "blocking_alert") {
            const alertError = blockingAlertStateError(
              validated.values,
              this.fetchVerifiableEntity(userId, validated.values),
            );
            if (alertError) {
              results.push({
                mutation_id: mutation.mutation_id,
                entity_type: mutation.entity_type,
                entity_id: mutation.entity_id,
                status: "REJECTED",
                error: alertError,
              });
              continue;
            }
          }
          if (!existing) {
            if (mutation.base_version !== 0) {
              results.push({
                mutation_id: mutation.mutation_id,
                entity_type: mutation.entity_type,
                entity_id: mutation.entity_id,
                status: "CONFLICT",
                error: "Entity does not exist on server",
              });
              continue;
            }
            const nextSeq = this.nextSeqSqlite(userId);
            const nextVersion = 1;
            const cols = [
              "id",
              "user_id",
              ...spec.domainColumns,
              "created_at_ms",
              "updated_at_ms",
              "deleted_at_ms",
              "version",
              "server_seq",
            ];
            const placeholders = cols.map(() => "?").join(", ");
            const values: SQLInputValue[] = [
              mutation.entity_id,
              userId,
              ...spec.domainColumns.map((col) => validated.values[col] ?? null),
              mutation.created_at_ms,
              nowMs,
              null,
              nextVersion,
              nextSeq,
            ];
            this.db
              .prepare(
                `INSERT INTO ${spec.tableName} (${cols.join(", ")}) VALUES (${placeholders})`,
              )
              .run(...values);
            this.db
              .prepare(
                `INSERT INTO processed_mutations (user_id, mutation_id, entity_type, entity_id, result_status, server_version, server_seq, processed_at_ms)
                 VALUES (?, ?, ?, ?, 'APPLIED', ?, ?, ?)`,
              )
              .run(
                userId,
                mutation.mutation_id,
                mutation.entity_type,
                mutation.entity_id,
                nextVersion,
                nextSeq,
                nowMs,
              );
            results.push({
              mutation_id: mutation.mutation_id,
              entity_type: mutation.entity_type,
              entity_id: mutation.entity_id,
              status: "APPLIED",
              server_version: nextVersion,
              server_seq: nextSeq,
            });
            continue;
          }

          const currentVersion = Number(existing.version);
          let didMerge = false;
          let writeValues: Record<string, unknown> = validated.values;
          let fieldConflicts: SyncFieldConflict[] | undefined;

          if (mutation.base_version !== currentVersion) {
            const merged = mergeMutationFields(
              spec,
              mutation.base_payload,
              mutation.payload,
              existing,
            );
            if (!merged) {
              results.push({
                mutation_id: mutation.mutation_id,
                entity_type: mutation.entity_type,
                entity_id: mutation.entity_id,
                status: "CONFLICT",
                server_version: currentVersion,
                server_seq: Number(existing.server_seq),
                server_record: rowToSyncRecord(spec, existing),
              });
              continue;
            }
            didMerge = true;
            writeValues = merged.values;
            if (merged.conflicts.length > 0) {
              fieldConflicts = merged.conflicts;
            }
          }

          if (didMerge && mutation.entity_type === "blocking_alert") {
            const alertError = blockingAlertStateError(
              writeValues,
              this.fetchVerifiableEntity(userId, writeValues),
            );
            if (alertError) {
              results.push({
                mutation_id: mutation.mutation_id,
                entity_type: mutation.entity_type,
                entity_id: mutation.entity_id,
                status: "REJECTED",
                error: alertError,
              });
              continue;
            }
          }

          const nextSeq = this.nextSeqSqlite(userId);
          const nextVersion = currentVersion + 1;
          const setClauses = [
            ...spec.domainColumns.map((col) => `${col} = ?`),
            "updated_at_ms = ?",
            "deleted_at_ms = NULL",
            "version = ?",
            "server_seq = ?",
          ].join(", ");
          const values: SQLInputValue[] = [
            ...spec.domainColumns.map((col) => (writeValues[col] ?? null) as SQLInputValue),
            nowMs,
            nextVersion,
            nextSeq,
            mutation.entity_id,
            userId,
          ];
          this.db
            .prepare(`UPDATE ${spec.tableName} SET ${setClauses} WHERE id = ? AND user_id = ?`)
            .run(...values);
          this.db
            .prepare(
              `INSERT INTO processed_mutations (user_id, mutation_id, entity_type, entity_id, result_status, server_version, server_seq, processed_at_ms)
               VALUES (?, ?, ?, ?, 'APPLIED', ?, ?, ?)`,
            )
            .run(
              userId,
              mutation.mutation_id,
              mutation.entity_type,
              mutation.entity_id,
              nextVersion,
              nextSeq,
              nowMs,
            );
          let mergedRecord: SyncRecord | undefined;
          if (didMerge) {
            const updated = this.db
              .prepare(`SELECT * FROM ${spec.tableName} WHERE id = ? AND user_id = ?`)
              .get(mutation.entity_id, userId) as Record<string, unknown> | undefined;
            if (updated) mergedRecord = rowToSyncRecord(spec, updated);
          }
          results.push({
            mutation_id: mutation.mutation_id,
            entity_type: mutation.entity_type,
            entity_id: mutation.entity_id,
            status: "APPLIED",
            server_version: nextVersion,
            server_seq: nextSeq,
            server_record: mergedRecord,
            field_conflicts: fieldConflicts,
          });
          continue;
        }

        // DELETE
        if (!existing) {
          // Deleting something already gone is idempotently successful. A
          // client that never knew the entity (base_version 0) is rejected so
          // it can drop its local phantom rather than retry forever.
          if (mutation.base_version > 0) {
            results.push({
              mutation_id: mutation.mutation_id,
              entity_type: mutation.entity_type,
              entity_id: mutation.entity_id,
              status: "APPLIED",
            });
          } else {
            results.push({
              mutation_id: mutation.mutation_id,
              entity_type: mutation.entity_type,
              entity_id: mutation.entity_id,
              status: "REJECTED",
              error: "Entity does not exist on server",
            });
          }
          continue;
        }

        const currentVersion = Number(existing.version);
        if (mutation.base_version !== currentVersion) {
          results.push({
            mutation_id: mutation.mutation_id,
            entity_type: mutation.entity_type,
            entity_id: mutation.entity_id,
            status: "CONFLICT",
            server_version: currentVersion,
            server_seq: Number(existing.server_seq),
            server_record: rowToSyncRecord(spec, existing),
          });
          continue;
        }

        const nextSeq = this.nextSeqSqlite(userId);
        const nextVersion = currentVersion + 1;
        this.db
          .prepare(
            `UPDATE ${spec.tableName} SET deleted_at_ms = ?, updated_at_ms = ?, version = ?, server_seq = ? WHERE id = ? AND user_id = ?`,
          )
          .run(nowMs, nowMs, nextVersion, nextSeq, mutation.entity_id, userId);
        this.db
          .prepare(
            `INSERT INTO processed_mutations (user_id, mutation_id, entity_type, entity_id, result_status, server_version, server_seq, processed_at_ms)
             VALUES (?, ?, ?, ?, 'APPLIED', ?, ?, ?)`,
          )
          .run(
            userId,
            mutation.mutation_id,
            mutation.entity_type,
            mutation.entity_id,
            nextVersion,
            nextSeq,
            nowMs,
          );
        results.push({
          mutation_id: mutation.mutation_id,
          entity_type: mutation.entity_type,
          entity_id: mutation.entity_id,
          status: "APPLIED",
          server_version: nextVersion,
          server_seq: nextSeq,
        });
      }

      return {
        results,
        latest_seq: this.currentSeqSqlite(userId),
      };
    });
  }

  async pullSyncChanges(
    userId: string,
    afterSeq: number,
    limit: number,
  ): Promise<SyncPullResponse> {
    const fetchLimit = limit + 1;
    const allRecords: SyncRecord[] = [];
    for (const spec of SERVER_SYNC_REGISTRY.values()) {
      const rows = this.db
        .prepare(
          `SELECT * FROM ${spec.tableName} WHERE user_id = ? AND server_seq > ? ORDER BY server_seq ASC LIMIT ?`,
        )
        .all(userId, afterSeq, fetchLimit) as Record<string, unknown>[];
      for (const row of rows) {
        allRecords.push(rowToSyncRecord(spec, row));
      }
    }
    allRecords.sort((a, b) => a.server_seq - b.server_seq);
    const hasMore = allRecords.length > limit;
    const records = allRecords.slice(0, limit);
    const nextSeq = records.length > 0 ? records[records.length - 1]!.server_seq : afterSeq;
    return { records, next_seq: nextSeq, has_more: hasMore };
  }

  async hasLedgerDedupHash(userId: string, dedupHash: string): Promise<boolean> {
    const row = this.db
      .prepare(
        "SELECT 1 FROM ledger_entries WHERE user_id = ? AND deleted_at_ms IS NULL AND deduplication_hash = ? LIMIT 1",
      )
      .get(userId, dedupHash);
    return row !== undefined;
  }

  async findDefaultLedgerAccountId(userId: string): Promise<string> {
    const row = this.db
      .prepare(
        "SELECT id FROM ledger_accounts WHERE user_id = ? AND deleted_at_ms IS NULL AND is_hidden = 0 ORDER BY created_at_ms ASC LIMIT 1",
      )
      .get(userId) as { id?: string } | undefined;
    return row?.id ? String(row.id) : "pending_unassigned";
  }

  async listEntityRecordsByType(userId: string, entityType: SyncEntityType): Promise<SyncRecord[]> {
    const spec = getServerSyncTableSpec(entityType);
    if (!spec) throw new Error(`Unknown entity type: ${entityType}`);
    const rows = this.db
      .prepare(`SELECT * FROM ${spec.tableName} WHERE user_id = ? ORDER BY server_seq ASC`)
      .all(userId) as Record<string, unknown>[];
    return rows.map((row) => rowToSyncRecord(spec, row));
  }

  async getVaultKeyBundle(userId: string): Promise<DbVaultKeyRecord | null> {
    const row = this.db.prepare("SELECT * FROM vault_keys WHERE user_id = ?").get(userId) as
      | Record<string, unknown>
      | undefined;
    if (!row) return null;
    return mapVaultKeyRow(row);
  }

  async createVaultKeyBundle(
    userId: string,
    bundleJson: string,
    nowMs: number,
  ): Promise<DbVaultKeyRecord> {
    const row = this.db
      .prepare(
        `INSERT INTO vault_keys (user_id, bundle_json, revision, created_at_ms, updated_at_ms)
         VALUES (?, ?, 1, ?, ?)
         ON CONFLICT(user_id) DO NOTHING
         RETURNING *`,
      )
      .get(userId, bundleJson, nowMs, nowMs) as Record<string, unknown> | undefined;
    if (!row) {
      throw new VaultKeyBundleAlreadyExistsError();
    }
    return mapVaultKeyRow(row);
  }

  async compareAndSwapVaultKeyBundle(
    userId: string,
    bundleJson: string,
    expectedRevision: number,
    nowMs: number,
  ): Promise<DbVaultKeyRecord> {
    const row = this.db
      .prepare(
        `UPDATE vault_keys
         SET bundle_json = ?, revision = revision + 1, updated_at_ms = ?
         WHERE user_id = ? AND revision = ?
         RETURNING *`,
      )
      .get(bundleJson, nowMs, userId, expectedRevision) as Record<string, unknown> | undefined;
    if (!row) {
      const current = await this.getVaultKeyBundle(userId);
      throw new VaultKeyBundleRevisionConflictError(expectedRevision, current?.revision ?? null);
    }
    return mapVaultKeyRow(row);
  }

  async getGmailConnection(
    userId: string,
    purpose: GmailConnectionPurpose = "finance",
  ): Promise<DbGmailConnectionRecord | null> {
    const row = this.db
      .prepare("SELECT * FROM gmail_connections WHERE user_id = ? AND purpose = ?")
      .get(userId, purpose) as Record<string, unknown> | undefined;
    return row ? mapGmailConnectionRow(row) : null;
  }

  async upsertGmailConnection(record: DbGmailConnectionRecord): Promise<void> {
    const purpose = record.purpose ?? "finance";
    this.db
      .prepare(
        `INSERT INTO gmail_connections (
          user_id, purpose, email, refresh_token_encrypted_json, query,
          last_synced_at_ms, created_at_ms, updated_at_ms
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(user_id, purpose) DO UPDATE SET
          email = excluded.email,
          refresh_token_encrypted_json = excluded.refresh_token_encrypted_json,
          query = excluded.query,
          last_synced_at_ms = excluded.last_synced_at_ms,
          updated_at_ms = excluded.updated_at_ms`,
      )
      .run(
        record.user_id,
        purpose,
        record.email,
        record.refresh_token_encrypted_json,
        record.query,
        record.last_synced_at_ms,
        record.created_at_ms,
        record.updated_at_ms,
      );
  }

  async updateGmailLastSynced(
    userId: string,
    lastSyncedAtMs: number,
    purpose: GmailConnectionPurpose = "finance",
  ): Promise<void> {
    this.db
      .prepare(
        "UPDATE gmail_connections SET last_synced_at_ms = ?, updated_at_ms = ? WHERE user_id = ? AND purpose = ?",
      )
      .run(lastSyncedAtMs, lastSyncedAtMs, userId, purpose);
  }

  async deleteGmailConnection(
    userId: string,
    purpose: GmailConnectionPurpose = "finance",
  ): Promise<void> {
    this.db
      .prepare("DELETE FROM gmail_connections WHERE user_id = ? AND purpose = ?")
      .run(userId, purpose);
  }

  async listGmailConnections(purpose?: GmailConnectionPurpose): Promise<DbGmailConnectionRecord[]> {
    const rows = (
      purpose
        ? this.db.prepare("SELECT * FROM gmail_connections WHERE purpose = ?").all(purpose)
        : this.db.prepare("SELECT * FROM gmail_connections").all()
    ) as Record<string, unknown>[];
    return rows.map(mapGmailConnectionRow);
  }

  async getGcalConnection(userId: string): Promise<DbGcalConnectionRecord | null> {
    const row = this.db.prepare("SELECT * FROM gcal_connections WHERE user_id = ?").get(userId) as
      | Record<string, unknown>
      | undefined;
    return row ? mapGcalConnectionRow(row) : null;
  }

  async upsertGcalConnection(record: DbGcalConnectionRecord): Promise<void> {
    this.db
      .prepare(
        `INSERT INTO gcal_connections (
          user_id, email, refresh_token_encrypted_json, calendar_id, sync_token,
          last_synced_at_ms, created_at_ms, updated_at_ms
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(user_id) DO UPDATE SET
          email = excluded.email,
          refresh_token_encrypted_json = excluded.refresh_token_encrypted_json,
          calendar_id = excluded.calendar_id,
          sync_token = excluded.sync_token,
          last_synced_at_ms = excluded.last_synced_at_ms,
          updated_at_ms = excluded.updated_at_ms`,
      )
      .run(
        record.user_id,
        record.email,
        record.refresh_token_encrypted_json,
        record.calendar_id,
        record.sync_token,
        record.last_synced_at_ms,
        record.created_at_ms,
        record.updated_at_ms,
      );
  }

  async updateGcalSyncState(
    userId: string,
    syncToken: string | null,
    lastSyncedAtMs: number,
  ): Promise<void> {
    this.db
      .prepare(
        "UPDATE gcal_connections SET sync_token = ?, last_synced_at_ms = ?, updated_at_ms = ? WHERE user_id = ?",
      )
      .run(syncToken, lastSyncedAtMs, lastSyncedAtMs, userId);
  }

  async deleteGcalConnection(userId: string): Promise<void> {
    this.db.prepare("DELETE FROM gcal_connections WHERE user_id = ?").run(userId);
  }

  async close(): Promise<void> {
    this.db.close();
  }
}

export class PgServerDbAdapter implements ServerDbAdapter {
  constructor(private readonly pool: Pool) {}

  private async fetchVerifiableEntity(
    userId: string,
    values: Record<string, unknown>,
  ): Promise<VerifiableEntity | null> {
    const entityType = values.required_entity_type;
    const entityId = values.required_entity_id;
    if (typeof entityType !== "string" || typeof entityId !== "string") return null;
    const spec = getServerSyncTableSpec(entityType as SyncEntityType);
    if (!spec) return null;
    const result = await this.pool.query(
      `SELECT * FROM ${spec.tableName} WHERE id = $1 AND user_id = $2`,
      [entityId, userId],
    );
    const row = result.rows[0] as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      payload: spec.rowToPayload(row),
      deleted_at_ms:
        row.deleted_at_ms === null || row.deleted_at_ms === undefined
          ? null
          : Number(row.deleted_at_ms),
    };
  }

  async countUsers(): Promise<number> {
    const res = await this.pool.query("SELECT COUNT(*)::int as count FROM users");
    return Number((res.rows[0] as { count?: number } | undefined)?.count ?? 0);
  }

  async createOwnerUser(params: CreateOwnerParams): Promise<DbUserRecord> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const existing = await client.query("SELECT 1 FROM users LIMIT 1");
      if ((existing.rowCount ?? 0) > 0) {
        throw new OwnerAlreadyExistsError();
      }
      try {
        await client.query(
          `INSERT INTO users (
            id, email, name, two_factor_enabled, biometric_enabled, enabled_modules_json,
            appearance_theme, recovery_key_hash, singleton_lock, created_at_ms, updated_at_ms
          ) VALUES ($1, $2, $3, FALSE, $4, $5, $6, $7, 1, $8, $9)`,
          [
            params.user.id,
            params.user.email,
            params.user.name,
            params.user.biometric_enabled,
            params.user.enabled_modules_json,
            params.user.appearance_theme,
            params.user.recovery_key_hash,
            params.user.created_at_ms,
            params.user.updated_at_ms,
          ],
        );
      } catch (err: unknown) {
        const pgErr = err as { code?: string };
        if (pgErr.code === "23505") {
          throw new OwnerAlreadyExistsError();
        }
        throw err;
      }

      await client.query(
        `INSERT INTO accounts (id, user_id, provider_id, account_id, password_hash, created_at_ms, updated_at_ms)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          params.account.id,
          params.account.user_id,
          params.account.provider_id,
          params.account.account_id,
          params.account.password_hash,
          params.account.created_at_ms,
          params.account.updated_at_ms,
        ],
      );

      await client.query(
        `INSERT INTO two_factors (id, user_id, secret_enc_json, backup_codes_json, verified, created_at_ms, updated_at_ms)
         VALUES ($1, $2, $3, $4, FALSE, $5, $6)`,
        [
          params.twoFactor.id,
          params.twoFactor.user_id,
          params.twoFactor.secret_enc_json,
          params.twoFactor.backup_codes_json,
          params.twoFactor.created_at_ms,
          params.twoFactor.updated_at_ms,
        ],
      );

      await client.query("COMMIT");
      return params.user;
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  }

  async getUserByEmail(email: string): Promise<DbUserRecord | null> {
    const res = await this.pool.query("SELECT * FROM users WHERE email = $1", [email]);
    return res.rows[0] ? mapUserRow(res.rows[0]) : null;
  }

  async getUserById(userId: string): Promise<DbUserRecord | null> {
    const res = await this.pool.query("SELECT * FROM users WHERE id = $1", [userId]);
    return res.rows[0] ? mapUserRow(res.rows[0]) : null;
  }

  async setUserTwoFactorEnabled(
    userId: string,
    enabled: boolean,
    updatedAtMs: number,
  ): Promise<void> {
    await this.pool.query(
      "UPDATE users SET two_factor_enabled = $1, updated_at_ms = $2 WHERE id = $3",
      [enabled, updatedAtMs, userId],
    );
  }

  async updateUserSettings(params: {
    user_id: string;
    name?: string;
    biometric_enabled?: boolean;
    enabled_modules_json?: string;
    appearance_theme?: AppearanceTheme;
    updated_at_ms: number;
  }): Promise<DbUserRecord> {
    const current = await this.getUserById(params.user_id);
    if (!current) throw new Error("User not found");

    const nextName = params.name !== undefined ? params.name : current.name;
    const nextBio =
      params.biometric_enabled !== undefined ? params.biometric_enabled : current.biometric_enabled;
    const nextModules =
      params.enabled_modules_json !== undefined
        ? params.enabled_modules_json
        : current.enabled_modules_json;
    const nextTheme =
      params.appearance_theme !== undefined ? params.appearance_theme : current.appearance_theme;

    await this.pool.query(
      `UPDATE users SET name = $1, biometric_enabled = $2, enabled_modules_json = $3, appearance_theme = $4, updated_at_ms = $5 WHERE id = $6`,
      [nextName, nextBio, nextModules, nextTheme, params.updated_at_ms, params.user_id],
    );

    const updated = await this.getUserById(params.user_id);
    if (!updated) throw new Error("User not found after update");
    return updated;
  }

  async getCredentialAccount(email: string): Promise<DbAccountRecord | null> {
    const res = await this.pool.query(
      "SELECT * FROM accounts WHERE provider_id = 'credential' AND account_id = $1",
      [email],
    );
    const row = res.rows[0];
    if (!row) return null;
    return {
      id: String(row.id),
      user_id: String(row.user_id),
      provider_id: String(row.provider_id),
      account_id: String(row.account_id),
      password_hash: row.password_hash === null ? null : String(row.password_hash),
      created_at_ms: Number(row.created_at_ms),
      updated_at_ms: Number(row.updated_at_ms),
    };
  }

  async updateAccountPassword(
    userId: string,
    newPasswordHash: string,
    updatedAtMs: number,
  ): Promise<void> {
    await this.pool.query(
      "UPDATE accounts SET password_hash = $1, updated_at_ms = $2 WHERE user_id = $3 AND provider_id = 'credential'",
      [newPasswordHash, updatedAtMs, userId],
    );
  }

  async createSession(session: DbSessionRecord): Promise<void> {
    await this.pool.query(
      `INSERT INTO sessions (
        id, user_id, family_id, token_hash, refresh_token_hash, previous_refresh_token_hash,
        expires_at_ms, revoked_at_ms, ip_address, user_agent, created_at_ms, updated_at_ms
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
      [
        session.id,
        session.user_id,
        session.family_id,
        session.token_hash,
        session.refresh_token_hash,
        session.previous_refresh_token_hash,
        session.expires_at_ms,
        session.revoked_at_ms,
        session.ip_address,
        session.user_agent,
        session.created_at_ms,
        session.updated_at_ms,
      ],
    );
  }

  async getSessionById(sessionId: string): Promise<DbSessionRecord | null> {
    const res = await this.pool.query("SELECT * FROM sessions WHERE id = $1", [sessionId]);
    return res.rows[0] ? mapSessionRow(res.rows[0]) : null;
  }

  async getSessionByRefreshHash(
    refreshHash: string,
  ): Promise<{ session: DbSessionRecord; matchedPrevious: boolean } | null> {
    const current = await this.pool.query("SELECT * FROM sessions WHERE refresh_token_hash = $1", [
      refreshHash,
    ]);
    if (current.rows[0]) {
      return { session: mapSessionRow(current.rows[0]), matchedPrevious: false };
    }
    const prev = await this.pool.query(
      "SELECT * FROM sessions WHERE previous_refresh_token_hash = $1",
      [refreshHash],
    );
    if (prev.rows[0]) {
      return { session: mapSessionRow(prev.rows[0]), matchedPrevious: true };
    }
    return null;
  }

  async rotateSessionRefreshToken(params: {
    session_id: string;
    new_token_hash: string;
    new_refresh_token_hash: string;
    previous_refresh_token_hash: string;
    new_expires_at_ms: number;
    updated_at_ms: number;
  }): Promise<void> {
    await this.pool.query(
      `UPDATE sessions SET
        token_hash = $1,
        refresh_token_hash = $2,
        previous_refresh_token_hash = $3,
        expires_at_ms = $4,
        updated_at_ms = $5
       WHERE id = $6`,
      [
        params.new_token_hash,
        params.new_refresh_token_hash,
        params.previous_refresh_token_hash,
        params.new_expires_at_ms,
        params.updated_at_ms,
        params.session_id,
      ],
    );
  }

  async revokeSession(sessionId: string, revokedAtMs: number): Promise<void> {
    await this.pool.query(
      "UPDATE sessions SET revoked_at_ms = $1, updated_at_ms = $1 WHERE id = $2",
      [revokedAtMs, sessionId],
    );
  }

  async revokeSessionFamily(familyId: string, revokedAtMs: number): Promise<void> {
    await this.pool.query(
      "UPDATE sessions SET revoked_at_ms = $1, updated_at_ms = $1 WHERE family_id = $2 AND revoked_at_ms IS NULL",
      [revokedAtMs, familyId],
    );
  }

  async revokeAllUserSessions(userId: string, revokedAtMs: number): Promise<void> {
    await this.pool.query(
      "UPDATE sessions SET revoked_at_ms = $1, updated_at_ms = $1 WHERE user_id = $2 AND revoked_at_ms IS NULL",
      [revokedAtMs, userId],
    );
  }

  async listActiveSessionsByUserId(userId: string, nowMs: number): Promise<DbSessionRecord[]> {
    const res = await this.pool.query(
      "SELECT * FROM sessions WHERE user_id = $1 AND revoked_at_ms IS NULL AND expires_at_ms > $2 ORDER BY created_at_ms DESC",
      [userId, nowMs],
    );
    return (res.rows as Record<string, unknown>[]).map(mapSessionRow);
  }

  async revokeSessionByIdForUser(
    userId: string,
    sessionId: string,
    revokedAtMs: number,
  ): Promise<boolean> {
    const res = await this.pool.query(
      "UPDATE sessions SET revoked_at_ms = $1, updated_at_ms = $2 WHERE id = $3 AND user_id = $4 AND revoked_at_ms IS NULL",
      [revokedAtMs, revokedAtMs, sessionId, userId],
    );
    return (res.rowCount ?? 0) > 0;
  }

  async revokeOtherUserSessions(
    userId: string,
    keepSessionId: string,
    revokedAtMs: number,
  ): Promise<void> {
    await this.pool.query(
      "UPDATE sessions SET revoked_at_ms = $1, updated_at_ms = $2 WHERE user_id = $3 AND id != $4 AND revoked_at_ms IS NULL",
      [revokedAtMs, revokedAtMs, userId, keepSessionId],
    );
  }

  async getTwoFactorByUserId(userId: string): Promise<DbTwoFactorRecord | null> {
    const res = await this.pool.query("SELECT * FROM two_factors WHERE user_id = $1", [userId]);
    const row = res.rows[0];
    if (!row) return null;
    return {
      id: String(row.id),
      user_id: String(row.user_id),
      secret_enc_json: String(row.secret_enc_json),
      backup_codes_json: String(row.backup_codes_json),
      verified: Boolean(row.verified),
      last_used_totp_step:
        row.last_used_totp_step === null || row.last_used_totp_step === undefined
          ? null
          : Number(row.last_used_totp_step),
      created_at_ms: Number(row.created_at_ms),
      updated_at_ms: Number(row.updated_at_ms),
    };
  }

  async upsertTwoFactor(record: DbTwoFactorRecord): Promise<void> {
    await this.pool.query(
      `INSERT INTO two_factors (id, user_id, secret_enc_json, backup_codes_json, verified, created_at_ms, updated_at_ms)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT(user_id) DO UPDATE SET
         secret_enc_json = EXCLUDED.secret_enc_json,
         backup_codes_json = EXCLUDED.backup_codes_json,
         verified = EXCLUDED.verified,
         updated_at_ms = EXCLUDED.updated_at_ms`,
      [
        record.id,
        record.user_id,
        record.secret_enc_json,
        record.backup_codes_json,
        record.verified,
        record.created_at_ms,
        record.updated_at_ms,
      ],
    );
  }

  async markTwoFactorVerified(userId: string, updatedAtMs: number): Promise<void> {
    await this.pool.query(
      "UPDATE two_factors SET verified = TRUE, updated_at_ms = $1 WHERE user_id = $2",
      [updatedAtMs, userId],
    );
  }

  async updateTwoFactorBackupCodes(
    userId: string,
    backupCodesJson: string,
    updatedAtMs: number,
  ): Promise<void> {
    await this.pool.query(
      "UPDATE two_factors SET backup_codes_json = $1, updated_at_ms = $2 WHERE user_id = $3",
      [backupCodesJson, updatedAtMs, userId],
    );
  }

  async updateTwoFactorLastUsedStep(
    userId: string,
    step: number,
    updatedAtMs: number,
  ): Promise<void> {
    await this.pool.query(
      "UPDATE two_factors SET last_used_totp_step = $1, updated_at_ms = $2 WHERE user_id = $3",
      [step, updatedAtMs, userId],
    );
  }

  async createVerification(record: DbVerificationRecord): Promise<void> {
    await this.pool.query(
      "INSERT INTO verifications (id, identifier, value_hash, expires_at_ms, created_at_ms) VALUES ($1, $2, $3, $4, $5)",
      [record.id, record.identifier, record.value_hash, record.expires_at_ms, record.created_at_ms],
    );
  }

  async consumeVerification(
    identifier: string,
    valueHash: string,
    nowMs: number,
  ): Promise<DbVerificationRecord | null> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const res = await client.query(
        "SELECT * FROM verifications WHERE identifier = $1 AND value_hash = $2 AND expires_at_ms > $3 FOR UPDATE",
        [identifier, valueHash, nowMs],
      );
      const row = res.rows[0];
      if (!row) {
        await client.query("COMMIT");
        return null;
      }
      await client.query("DELETE FROM verifications WHERE id = $1", [row.id]);
      await client.query("COMMIT");
      return {
        id: String(row.id),
        identifier: String(row.identifier),
        value_hash: String(row.value_hash),
        expires_at_ms: Number(row.expires_at_ms),
        created_at_ms: Number(row.created_at_ms),
      };
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  }

  async deleteUser(userId: string): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("DELETE FROM verifications WHERE identifier = $1 OR identifier = $2", [
        `2fa:${userId}`,
        `pw_reset:${userId}`,
      ]);
      await client.query("DELETE FROM users WHERE id = $1", [userId]);
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  }

  private async nextSeqPg(client: PoolClient, userId: string): Promise<number> {
    const res = await client.query(
      `INSERT INTO sync_sequences (user_id, last_seq) VALUES ($1, 1)
       ON CONFLICT(user_id) DO UPDATE SET last_seq = sync_sequences.last_seq + 1
       RETURNING last_seq`,
      [userId],
    );
    return Number((res.rows[0] as { last_seq: string | number }).last_seq);
  }

  private async currentSeqPg(client: PoolClient, userId: string): Promise<number> {
    const res = await client.query("SELECT last_seq FROM sync_sequences WHERE user_id = $1", [
      userId,
    ]);
    const row = res.rows[0] as { last_seq: string | number } | undefined;
    return row ? Number(row.last_seq) : 0;
  }

  async applySyncMutations(
    userId: string,
    mutations: SyncMutationInput[],
    nowMs: number,
  ): Promise<SyncPushResponse> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const results: SyncPushMutationResult[] = [];

      for (const mutation of mutations) {
        const prevRes = await client.query(
          "SELECT result_status, server_version, server_seq FROM processed_mutations WHERE user_id = $1 AND mutation_id = $2",
          [userId, mutation.mutation_id],
        );
        const prev = prevRes.rows[0] as
          | { server_version: number | null; server_seq: string | number | null }
          | undefined;

        if (prev) {
          results.push({
            mutation_id: mutation.mutation_id,
            entity_type: mutation.entity_type,
            entity_id: mutation.entity_id,
            status: "DUPLICATE",
            server_version: prev.server_version ?? undefined,
            server_seq: prev.server_seq === null ? undefined : Number(prev.server_seq),
          });
          continue;
        }

        const spec = getServerSyncTableSpec(mutation.entity_type);
        if (!spec) {
          results.push({
            mutation_id: mutation.mutation_id,
            entity_type: mutation.entity_type,
            entity_id: mutation.entity_id,
            status: "REJECTED",
            error: `Unsupported entity_type: ${mutation.entity_type}`,
          });
          continue;
        }

        const existingRes = await client.query(
          `SELECT * FROM ${spec.tableName} WHERE id = $1 AND user_id = $2 FOR UPDATE`,
          [mutation.entity_id, userId],
        );
        const existing = existingRes.rows[0] as Record<string, unknown> | undefined;

        if (mutation.op === "UPSERT") {
          const validated = spec.validatePayload(mutation.payload);
          if (!validated.ok) {
            results.push({
              mutation_id: mutation.mutation_id,
              entity_type: mutation.entity_type,
              entity_id: mutation.entity_id,
              status: "REJECTED",
              error: validated.error,
            });
            continue;
          }

          if (mutation.entity_type === "blocking_alert") {
            const alertError = blockingAlertStateError(
              validated.values,
              await this.fetchVerifiableEntity(userId, validated.values),
            );
            if (alertError) {
              results.push({
                mutation_id: mutation.mutation_id,
                entity_type: mutation.entity_type,
                entity_id: mutation.entity_id,
                status: "REJECTED",
                error: alertError,
              });
              continue;
            }
          }
          if (!existing) {
            if (mutation.base_version !== 0) {
              results.push({
                mutation_id: mutation.mutation_id,
                entity_type: mutation.entity_type,
                entity_id: mutation.entity_id,
                status: "CONFLICT",
                error: "Entity does not exist on server",
              });
              continue;
            }
            const nextSeq = await this.nextSeqPg(client, userId);
            const nextVersion = 1;
            const cols = [
              "id",
              "user_id",
              ...spec.domainColumns,
              "created_at_ms",
              "updated_at_ms",
              "deleted_at_ms",
              "version",
              "server_seq",
            ];
            const placeholders = cols.map((_, idx) => `$${idx + 1}`).join(", ");
            const values = [
              mutation.entity_id,
              userId,
              ...spec.domainColumns.map((col) => validated.values[col] ?? null),
              mutation.created_at_ms,
              nowMs,
              null,
              nextVersion,
              nextSeq,
            ];
            await client.query(
              `INSERT INTO ${spec.tableName} (${cols.join(", ")}) VALUES (${placeholders})`,
              values,
            );
            await client.query(
              `INSERT INTO processed_mutations (user_id, mutation_id, entity_type, entity_id, result_status, server_version, server_seq, processed_at_ms)
               VALUES ($1, $2, $3, $4, 'APPLIED', $5, $6, $7)`,
              [
                userId,
                mutation.mutation_id,
                mutation.entity_type,
                mutation.entity_id,
                nextVersion,
                nextSeq,
                nowMs,
              ],
            );
            results.push({
              mutation_id: mutation.mutation_id,
              entity_type: mutation.entity_type,
              entity_id: mutation.entity_id,
              status: "APPLIED",
              server_version: nextVersion,
              server_seq: nextSeq,
            });
            continue;
          }

          const currentVersion = Number(existing.version);
          let didMerge = false;
          let writeValues: Record<string, unknown> = validated.values;
          let fieldConflicts: SyncFieldConflict[] | undefined;

          if (mutation.base_version !== currentVersion) {
            const merged = mergeMutationFields(
              spec,
              mutation.base_payload,
              mutation.payload,
              existing,
            );
            if (!merged) {
              results.push({
                mutation_id: mutation.mutation_id,
                entity_type: mutation.entity_type,
                entity_id: mutation.entity_id,
                status: "CONFLICT",
                server_version: currentVersion,
                server_seq: Number(existing.server_seq),
                server_record: rowToSyncRecord(spec, existing),
              });
              continue;
            }
            didMerge = true;
            writeValues = merged.values;
            if (merged.conflicts.length > 0) {
              fieldConflicts = merged.conflicts;
            }
          }

          if (didMerge && mutation.entity_type === "blocking_alert") {
            const alertError = blockingAlertStateError(
              writeValues,
              await this.fetchVerifiableEntity(userId, writeValues),
            );
            if (alertError) {
              results.push({
                mutation_id: mutation.mutation_id,
                entity_type: mutation.entity_type,
                entity_id: mutation.entity_id,
                status: "REJECTED",
                error: alertError,
              });
              continue;
            }
          }

          const nextSeq = await this.nextSeqPg(client, userId);
          const nextVersion = currentVersion + 1;
          const setClauses = [
            ...spec.domainColumns.map((col, idx) => `${col} = $${idx + 1}`),
            `updated_at_ms = $${spec.domainColumns.length + 1}`,
            "deleted_at_ms = NULL",
            `version = $${spec.domainColumns.length + 2}`,
            `server_seq = $${spec.domainColumns.length + 3}`,
          ].join(", ");
          const idParam = `$${spec.domainColumns.length + 4}`;
          const userParam = `$${spec.domainColumns.length + 5}`;
          const values = [
            ...spec.domainColumns.map((col) => writeValues[col] ?? null),
            nowMs,
            nextVersion,
            nextSeq,
            mutation.entity_id,
            userId,
          ];
          await client.query(
            `UPDATE ${spec.tableName} SET ${setClauses} WHERE id = ${idParam} AND user_id = ${userParam}`,
            values,
          );
          await client.query(
            `INSERT INTO processed_mutations (user_id, mutation_id, entity_type, entity_id, result_status, server_version, server_seq, processed_at_ms)
             VALUES ($1, $2, $3, $4, 'APPLIED', $5, $6, $7)`,
            [
              userId,
              mutation.mutation_id,
              mutation.entity_type,
              mutation.entity_id,
              nextVersion,
              nextSeq,
              nowMs,
            ],
          );
          let mergedRecord: SyncRecord | undefined;
          if (didMerge) {
            const updatedRes = await client.query(
              `SELECT * FROM ${spec.tableName} WHERE id = $1 AND user_id = $2`,
              [mutation.entity_id, userId],
            );
            const updated = updatedRes.rows[0] as Record<string, unknown> | undefined;
            if (updated) mergedRecord = rowToSyncRecord(spec, updated);
          }
          results.push({
            mutation_id: mutation.mutation_id,
            entity_type: mutation.entity_type,
            entity_id: mutation.entity_id,
            status: "APPLIED",
            server_version: nextVersion,
            server_seq: nextSeq,
            server_record: mergedRecord,
            field_conflicts: fieldConflicts,
          });
          continue;
        }

        // DELETE
        if (!existing) {
          if (mutation.base_version > 0) {
            results.push({
              mutation_id: mutation.mutation_id,
              entity_type: mutation.entity_type,
              entity_id: mutation.entity_id,
              status: "APPLIED",
            });
          } else {
            results.push({
              mutation_id: mutation.mutation_id,
              entity_type: mutation.entity_type,
              entity_id: mutation.entity_id,
              status: "REJECTED",
              error: "Entity does not exist on server",
            });
          }
          continue;
        }

        const currentVersion = Number(existing.version);
        if (mutation.base_version !== currentVersion) {
          results.push({
            mutation_id: mutation.mutation_id,
            entity_type: mutation.entity_type,
            entity_id: mutation.entity_id,
            status: "CONFLICT",
            server_version: currentVersion,
            server_seq: Number(existing.server_seq),
            server_record: rowToSyncRecord(spec, existing),
          });
          continue;
        }

        const nextSeq = await this.nextSeqPg(client, userId);
        const nextVersion = currentVersion + 1;
        await client.query(
          `UPDATE ${spec.tableName} SET deleted_at_ms = $1, updated_at_ms = $2, version = $3, server_seq = $4 WHERE id = $5 AND user_id = $6`,
          [nowMs, nowMs, nextVersion, nextSeq, mutation.entity_id, userId],
        );
        await client.query(
          `INSERT INTO processed_mutations (user_id, mutation_id, entity_type, entity_id, result_status, server_version, server_seq, processed_at_ms)
           VALUES ($1, $2, $3, $4, 'APPLIED', $5, $6, $7)`,
          [
            userId,
            mutation.mutation_id,
            mutation.entity_type,
            mutation.entity_id,
            nextVersion,
            nextSeq,
            nowMs,
          ],
        );
        results.push({
          mutation_id: mutation.mutation_id,
          entity_type: mutation.entity_type,
          entity_id: mutation.entity_id,
          status: "APPLIED",
          server_version: nextVersion,
          server_seq: nextSeq,
        });
      }

      const latestSeq = await this.currentSeqPg(client, userId);
      await client.query("COMMIT");
      return { results, latest_seq: latestSeq };
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  }

  async pullSyncChanges(
    userId: string,
    afterSeq: number,
    limit: number,
  ): Promise<SyncPullResponse> {
    const fetchLimit = limit + 1;
    const allRecords: SyncRecord[] = [];
    for (const spec of SERVER_SYNC_REGISTRY.values()) {
      const res = await this.pool.query(
        `SELECT * FROM ${spec.tableName} WHERE user_id = $1 AND server_seq > $2 ORDER BY server_seq ASC LIMIT $3`,
        [userId, afterSeq, fetchLimit],
      );
      for (const row of res.rows as Record<string, unknown>[]) {
        allRecords.push(rowToSyncRecord(spec, row));
      }
    }
    allRecords.sort((a, b) => a.server_seq - b.server_seq);
    const hasMore = allRecords.length > limit;
    const records = allRecords.slice(0, limit);
    const nextSeq = records.length > 0 ? records[records.length - 1]!.server_seq : afterSeq;
    return { records, next_seq: nextSeq, has_more: hasMore };
  }

  async hasLedgerDedupHash(userId: string, dedupHash: string): Promise<boolean> {
    const res = await this.pool.query(
      "SELECT 1 FROM ledger_entries WHERE user_id = $1 AND deleted_at_ms IS NULL AND deduplication_hash = $2 LIMIT 1",
      [userId, dedupHash],
    );
    return (res.rowCount ?? 0) > 0;
  }

  async findDefaultLedgerAccountId(userId: string): Promise<string> {
    const res = await this.pool.query(
      "SELECT id FROM ledger_accounts WHERE user_id = $1 AND deleted_at_ms IS NULL AND is_hidden = 0 ORDER BY created_at_ms ASC LIMIT 1",
      [userId],
    );
    const row = res.rows[0] as { id?: string } | undefined;
    return row?.id ? String(row.id) : "pending_unassigned";
  }

  async listEntityRecordsByType(userId: string, entityType: SyncEntityType): Promise<SyncRecord[]> {
    const spec = getServerSyncTableSpec(entityType);
    if (!spec) throw new Error(`Unknown entity type: ${entityType}`);
    const res = await this.pool.query(
      `SELECT * FROM ${spec.tableName} WHERE user_id = $1 ORDER BY server_seq ASC`,
      [userId],
    );
    return (res.rows as Record<string, unknown>[]).map((row) => rowToSyncRecord(spec, row));
  }

  async getVaultKeyBundle(userId: string): Promise<DbVaultKeyRecord | null> {
    const res = await this.pool.query("SELECT * FROM vault_keys WHERE user_id = $1", [userId]);
    const row = res.rows[0] as Record<string, unknown> | undefined;
    if (!row) return null;
    return mapVaultKeyRow(row);
  }

  async createVaultKeyBundle(
    userId: string,
    bundleJson: string,
    nowMs: number,
  ): Promise<DbVaultKeyRecord> {
    const res = await this.pool.query(
      `INSERT INTO vault_keys (user_id, bundle_json, revision, created_at_ms, updated_at_ms)
       VALUES ($1, $2, 1, $3, $4)
       ON CONFLICT (user_id) DO NOTHING
       RETURNING *`,
      [userId, bundleJson, nowMs, nowMs],
    );
    if ((res.rowCount ?? 0) === 0) {
      throw new VaultKeyBundleAlreadyExistsError();
    }
    return mapVaultKeyRow(res.rows[0] as Record<string, unknown>);
  }

  async compareAndSwapVaultKeyBundle(
    userId: string,
    bundleJson: string,
    expectedRevision: number,
    nowMs: number,
  ): Promise<DbVaultKeyRecord> {
    const res = await this.pool.query(
      `UPDATE vault_keys
       SET bundle_json = $1, revision = revision + 1, updated_at_ms = $2
       WHERE user_id = $3 AND revision = $4
       RETURNING *`,
      [bundleJson, nowMs, userId, expectedRevision],
    );
    if ((res.rowCount ?? 0) === 0) {
      const current = await this.getVaultKeyBundle(userId);
      throw new VaultKeyBundleRevisionConflictError(expectedRevision, current?.revision ?? null);
    }
    return mapVaultKeyRow(res.rows[0] as Record<string, unknown>);
  }

  async getGmailConnection(
    userId: string,
    purpose: GmailConnectionPurpose = "finance",
  ): Promise<DbGmailConnectionRecord | null> {
    const res = await this.pool.query(
      "SELECT * FROM gmail_connections WHERE user_id = $1 AND purpose = $2",
      [userId, purpose],
    );
    const row = res.rows[0] as Record<string, unknown> | undefined;
    return row ? mapGmailConnectionRow(row) : null;
  }

  async upsertGmailConnection(record: DbGmailConnectionRecord): Promise<void> {
    const purpose = record.purpose ?? "finance";
    await this.pool.query(
      `INSERT INTO gmail_connections (
        user_id, purpose, email, refresh_token_encrypted_json, query,
        last_synced_at_ms, created_at_ms, updated_at_ms
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      ON CONFLICT(user_id, purpose) DO UPDATE SET
        email = excluded.email,
        refresh_token_encrypted_json = excluded.refresh_token_encrypted_json,
        query = excluded.query,
        last_synced_at_ms = excluded.last_synced_at_ms,
        updated_at_ms = excluded.updated_at_ms`,
      [
        record.user_id,
        purpose,
        record.email,
        record.refresh_token_encrypted_json,
        record.query,
        record.last_synced_at_ms,
        record.created_at_ms,
        record.updated_at_ms,
      ],
    );
  }

  async updateGmailLastSynced(
    userId: string,
    lastSyncedAtMs: number,
    purpose: GmailConnectionPurpose = "finance",
  ): Promise<void> {
    await this.pool.query(
      "UPDATE gmail_connections SET last_synced_at_ms = $1, updated_at_ms = $2 WHERE user_id = $3 AND purpose = $4",
      [lastSyncedAtMs, lastSyncedAtMs, userId, purpose],
    );
  }

  async deleteGmailConnection(
    userId: string,
    purpose: GmailConnectionPurpose = "finance",
  ): Promise<void> {
    await this.pool.query("DELETE FROM gmail_connections WHERE user_id = $1 AND purpose = $2", [
      userId,
      purpose,
    ]);
  }

  async listGmailConnections(purpose?: GmailConnectionPurpose): Promise<DbGmailConnectionRecord[]> {
    const res = purpose
      ? await this.pool.query("SELECT * FROM gmail_connections WHERE purpose = $1", [purpose])
      : await this.pool.query("SELECT * FROM gmail_connections");
    return (res.rows as Record<string, unknown>[]).map(mapGmailConnectionRow);
  }

  async getGcalConnection(userId: string): Promise<DbGcalConnectionRecord | null> {
    const res = await this.pool.query("SELECT * FROM gcal_connections WHERE user_id = $1", [
      userId,
    ]);
    const row = res.rows[0] as Record<string, unknown> | undefined;
    return row ? mapGcalConnectionRow(row) : null;
  }

  async upsertGcalConnection(record: DbGcalConnectionRecord): Promise<void> {
    await this.pool.query(
      `INSERT INTO gcal_connections (
        user_id, email, refresh_token_encrypted_json, calendar_id, sync_token,
        last_synced_at_ms, created_at_ms, updated_at_ms
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      ON CONFLICT(user_id) DO UPDATE SET
        email = excluded.email,
        refresh_token_encrypted_json = excluded.refresh_token_encrypted_json,
        calendar_id = excluded.calendar_id,
        sync_token = excluded.sync_token,
        last_synced_at_ms = excluded.last_synced_at_ms,
        updated_at_ms = excluded.updated_at_ms`,
      [
        record.user_id,
        record.email,
        record.refresh_token_encrypted_json,
        record.calendar_id,
        record.sync_token,
        record.last_synced_at_ms,
        record.created_at_ms,
        record.updated_at_ms,
      ],
    );
  }

  async updateGcalSyncState(
    userId: string,
    syncToken: string | null,
    lastSyncedAtMs: number,
  ): Promise<void> {
    await this.pool.query(
      "UPDATE gcal_connections SET sync_token = $1, last_synced_at_ms = $2, updated_at_ms = $3 WHERE user_id = $4",
      [syncToken, lastSyncedAtMs, lastSyncedAtMs, userId],
    );
  }

  async deleteGcalConnection(userId: string): Promise<void> {
    await this.pool.query("DELETE FROM gcal_connections WHERE user_id = $1", [userId]);
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}
