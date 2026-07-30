import {
  LocalDatabase,
  type LocalSqliteExecutor,
  type SqliteParam,
  initLocalDatabase,
} from "@spine/core";
import * as SQLite from "expo-sqlite";

class ExpoSqliteExecutor implements LocalSqliteExecutor {
  private activeDb: SQLite.SQLiteDatabase | null = null;

  constructor(private readonly db: SQLite.SQLiteDatabase) {}

  private target(): SQLite.SQLiteDatabase {
    return this.activeDb ?? this.db;
  }

  async exec(sql: string): Promise<void> {
    await this.target().execAsync(sql);
  }

  async run(sql: string, params: readonly SqliteParam[] = []): Promise<{ changes: number }> {
    const res = await this.target().runAsync(sql, ...params);
    return { changes: res.changes };
  }

  async get<T = Record<string, unknown>>(
    sql: string,
    params: readonly SqliteParam[] = [],
  ): Promise<T | null> {
    const row = await this.target().getFirstAsync<T>(sql, ...params);
    return row ?? null;
  }

  async all<T = Record<string, unknown>>(
    sql: string,
    params: readonly SqliteParam[] = [],
  ): Promise<T[]> {
    return this.target().getAllAsync<T>(sql, ...params);
  }

  async transaction<T>(fn: () => Promise<T>): Promise<T> {
    let result!: T;
    await this.db.withExclusiveTransactionAsync(async (txn) => {
      const prev = this.activeDb;
      this.activeDb = txn;
      try {
        result = await fn();
      } finally {
        this.activeDb = prev;
      }
    });
    return result;
  }
}

let localDbPromise: Promise<LocalDatabase> | null = null;

export function getLocalDb(): Promise<LocalDatabase> {
  if (!localDbPromise) {
    localDbPromise = (async () => {
      const sqliteDb = await SQLite.openDatabaseAsync("spine.db");
      const executor = new ExpoSqliteExecutor(sqliteDb);
      await initLocalDatabase(executor);
      return new LocalDatabase(executor);
    })();
  }
  return localDbPromise;
}
