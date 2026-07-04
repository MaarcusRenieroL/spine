import type { DatabaseSync } from "node:sqlite";
import type { AppearanceTheme } from "@spine/types";
import type { Pool } from "pg";

export class OwnerAlreadyExistsError extends Error {
  constructor() {
    super("Single-owner server already has a registered owner");
    this.name = "OwnerAlreadyExistsError";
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

  createVerification(record: DbVerificationRecord): Promise<void>;
  consumeVerification(
    identifier: string,
    valueHash: string,
    nowMs: number,
  ): Promise<DbVerificationRecord | null>;

  deleteUser(userId: string): Promise<void>;

  close(): Promise<void>;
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

export class SqliteServerDbAdapter implements ServerDbAdapter {
  constructor(private readonly db: DatabaseSync) {}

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

  async close(): Promise<void> {
    this.db.close();
  }
}

export class PgServerDbAdapter implements ServerDbAdapter {
  constructor(private readonly pool: Pool) {}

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

  async close(): Promise<void> {
    await this.pool.end();
  }
}
