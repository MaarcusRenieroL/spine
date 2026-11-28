import {
  LocalDatabase,
  type LocalSqliteExecutor,
  type SqliteParam,
  initLocalDatabase,
} from "@spine/core";
import * as SecureStore from "expo-secure-store";
import * as SQLite from "expo-sqlite";
import { type AccountScope, createAccountScopeId } from "./account-scope";

export class ExpoSqliteExecutor implements LocalSqliteExecutor {
  private txQueue: Promise<void> = Promise.resolve();
  private opQueue: Promise<void> = Promise.resolve();
  private inTransaction = false;

  constructor(private readonly db: SQLite.SQLiteDatabase) {}

  private enqueueOp<T>(fn: () => Promise<T>): Promise<T> {
    const start = async () => {
      if (!this.inTransaction) {
        await this.txQueue;
      }
      return fn();
    };
    const run = this.opQueue.then(start, start);
    this.opQueue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  async exec(sql: string): Promise<void> {
    await this.enqueueOp(() => this.db.execAsync(sql));
  }

  async run(sql: string, params: readonly SqliteParam[] = []): Promise<{ changes: number }> {
    return this.enqueueOp(async () => {
      const res = await this.db.runAsync(sql, ...params);
      return { changes: res.changes };
    });
  }

  async get<T = Record<string, unknown>>(
    sql: string,
    params: readonly SqliteParam[] = [],
  ): Promise<T | null> {
    return this.enqueueOp(async () => {
      const row = await this.db.getFirstAsync<T>(sql, ...params);
      return row ?? null;
    });
  }

  async all<T = Record<string, unknown>>(
    sql: string,
    params: readonly SqliteParam[] = [],
  ): Promise<T[]> {
    return this.enqueueOp(() => this.db.getAllAsync<T>(sql, ...params));
  }

  private async runTransaction<T>(fn: () => Promise<T>): Promise<T> {
    this.inTransaction = true;
    try {
      await this.exec("BEGIN IMMEDIATE;");
      try {
        const result = await fn();
        await this.exec("COMMIT;");
        return result;
      } catch (err) {
        try {
          await this.exec("ROLLBACK;");
        } catch {
          // Ignore rollback failure so the original error surfaces
        }
        throw err;
      }
    } finally {
      this.inTransaction = false;
    }
  }

  async transaction<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.txQueue.then(
      () => this.runTransaction(fn),
      () => this.runTransaction(fn),
    );
    this.txQueue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }
}

interface LocalDbEntry {
  databaseName: string;
  sqlitePromise: Promise<SQLite.SQLiteDatabase>;
  databasePromise: Promise<LocalDatabase>;
}

const UNSCOPED_SCOPE_ID = "unscoped";
const LEGACY_DATABASE_NAME = "spine.db";
const QUARANTINE_KEY = "spine.localdb.quarantine.v1";
const SCOPE_ID_PATTERN = /^[a-f0-9]{64}$/;
const localDbEntries = new Map<string, LocalDbEntry>();
const purgedScopeIds = new Set<string>();
const failedPurgeScopeIds = new Set<string>();
const purgingScopeIds = new Set<string>();
let activeScopeId = UNSCOPED_SCOPE_ID;
let legacyDatabasePurge: Promise<void> | null = null;
let quarantineLoad: Promise<void> | null = null;
let quarantineWrite: Promise<void> = Promise.resolve();

/**
 * Persists failed account purges so a restart cannot reopen a database whose
 * deletion was never verified. Write failures are propagated to callers.
 */
function persistPurgeQuarantine(): Promise<void> {
  const scopeIds = [...failedPurgeScopeIds].sort();
  quarantineWrite = quarantineWrite.then(async () => {
    if (scopeIds.length === 0) {
      await SecureStore.deleteItemAsync(QUARANTINE_KEY);
    } else {
      await SecureStore.setItemAsync(QUARANTINE_KEY, JSON.stringify(scopeIds));
    }
  });
  return quarantineWrite;
}

async function loadPurgeQuarantine(): Promise<void> {
  if (!quarantineLoad) {
    quarantineLoad = (async () => {
      const raw = await SecureStore.getItemAsync(QUARANTINE_KEY);
      if (!raw) return;
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed)) {
        throw new Error("Invalid quarantine marker format");
      }
      for (const value of parsed) {
        if (typeof value === "string" && SCOPE_ID_PATTERN.test(value)) {
          failedPurgeScopeIds.add(value);
        } else {
          throw new Error(`Invalid scope ID in quarantine marker: ${value}`);
        }
      }
    })();
  }
  return quarantineLoad;
}

function databaseNameForScope(scopeId: string): string {
  return scopeId === UNSCOPED_SCOPE_ID ? "spine-unscoped.db" : `spine-${scopeId}.db`;
}

/**
 * Removes the pre-account-isolation database. It cannot be attributed safely
 * to one account and must never be reused or uploaded under another identity.
 */
export async function purgeLegacyLocalDatabase(): Promise<void> {
  if (!legacyDatabasePurge) {
    legacyDatabasePurge = SQLite.deleteDatabaseAsync(LEGACY_DATABASE_NAME).catch((error) => {
      const message = error instanceof Error ? error.message : String(error);
      if (/not\s*found|does\s*not\s*exist/i.test(message)) return;
      legacyDatabasePurge = null;
      throw error;
    });
  }
  await legacyDatabasePurge;
}

/**
 * Selects the local database namespace for the authenticated account.
 *
 * Every account/server pair gets a separate SQLite file, including its sync
 * cursor and outbox. This prevents stale mutations from one identity being
 * pushed under another identity's credentials.
 */
export function configureLocalDbScope(scope: AccountScope | null): void {
  activeScopeId = scope ? createAccountScopeId(scope) : UNSCOPED_SCOPE_ID;
}

export function getLocalDbScopeId(): string {
  return activeScopeId;
}

export function isLocalDbScopeBlocked(scopeId: string): boolean {
  return (
    purgedScopeIds.has(scopeId) || failedPurgeScopeIds.has(scopeId) || purgingScopeIds.has(scopeId)
  );
}

export async function getLocalDb(scopeId: string = activeScopeId): Promise<LocalDatabase> {
  await loadPurgeQuarantine();
  if (
    purgedScopeIds.has(scopeId) ||
    failedPurgeScopeIds.has(scopeId) ||
    purgingScopeIds.has(scopeId)
  ) {
    throw new Error(
      `Local data for account scope ${scopeId} is quarantined because account deletion could not be verified`,
    );
  }
  let entry = localDbEntries.get(scopeId);
  if (!entry) {
    const databaseName = databaseNameForScope(scopeId);
    const sqlitePromise = (async () => {
      if (scopeId !== UNSCOPED_SCOPE_ID) {
        await purgeLegacyLocalDatabase();
      }
      return SQLite.openDatabaseAsync(databaseName);
    })();
    const databasePromise = (async () => {
      try {
        const sqliteDb = await sqlitePromise;
        const executor = new ExpoSqliteExecutor(sqliteDb);
        await initLocalDatabase(executor);
        return new LocalDatabase(executor);
      } catch (err) {
        localDbEntries.delete(scopeId);
        throw err;
      }
    })();
    entry = { databaseName, sqlitePromise, databasePromise };
    localDbEntries.set(scopeId, entry);
  }
  return entry.databasePromise;
}

/**
 * Closes and removes all local data for one account/server namespace.
 * This is used for destructive account deletion, not ordinary sign-out.
 *
 * Safe to call again after a failure: the scope stays quarantined (including
 * across restarts) until the database deletion is verified.
 */
export async function purgeLocalDbScope(scope: AccountScope): Promise<void> {
  const scopeId = createAccountScopeId(scope);

  // Block the scope immediately to prevent concurrent getLocalDb() from
  // reopening or recreating the database while we're purging it.
  if (!purgedScopeIds.has(scopeId)) {
    purgingScopeIds.add(scopeId);
  }

  await loadPurgeQuarantine();

  // If already purged, nothing to do
  if (purgedScopeIds.has(scopeId)) {
    purgingScopeIds.delete(scopeId);
    return;
  }

  const entry = localDbEntries.get(scopeId);
  const failures: unknown[] = [];
  let databaseDeleted = false;

  // Close and delete scoped database
  if (entry) {
    try {
      const sqliteDb = await entry.sqlitePromise;
      await sqliteDb.closeAsync();
    } catch {
      // A failed close does not mean the file survived. Deletion is still
      // attempted and only deletion failures keep the scope quarantined.
    }
    try {
      await SQLite.deleteDatabaseAsync(entry.databaseName);
      databaseDeleted = true;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      // Treat "not found" as success - the database was already gone
      if (!/not\s*found|does\s*not\s*exist/i.test(message)) {
        failures.push(error);
      } else {
        databaseDeleted = true;
      }
    }
    if (databaseDeleted) localDbEntries.delete(scopeId);
  } else {
    try {
      await SQLite.deleteDatabaseAsync(databaseNameForScope(scopeId));
      databaseDeleted = true;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      // Treat "not found" as success - the database was never created
      if (!/not\s*found|does\s*not\s*exist/i.test(message)) {
        failures.push(error);
      } else {
        databaseDeleted = true;
      }
    }
  }

  // Purge legacy database (idempotent, already handles "not found")
  try {
    await purgeLegacyLocalDatabase();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    // purgeLegacyLocalDatabase already normalizes "not found" to success,
    // so any error here is a real failure
    failures.push(error);
  }

  // If the scoped database deletion failed but legacy purge succeeded,
  // we still need to retry the scoped deletion. Don't mark as purged
  // unless both succeeded.
  if (databaseDeleted) {
    purgedScopeIds.add(scopeId);
    failedPurgeScopeIds.delete(scopeId);
    purgingScopeIds.delete(scopeId);
  } else {
    // Keep in purging state if we haven't verified deletion
    failedPurgeScopeIds.add(scopeId);
    // Don't remove from purgingScopeIds yet - let retry handle it
  }

  // Persist quarantine state - propagate failures instead of swallowing them
  try {
    await persistPurgeQuarantine();
  } catch (error) {
    failures.push(error);
  }

  if (activeScopeId === scopeId) {
    activeScopeId = UNSCOPED_SCOPE_ID;
  }

  if (failures.length > 0) {
    // Keep in failed state for retry
    failedPurgeScopeIds.add(scopeId);
    throw new Error(`Failed to purge local data for account scope ${scopeId}`);
  }
}
