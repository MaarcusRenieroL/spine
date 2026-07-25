import { createRequire } from "node:module";
import type { DatabaseSync, SQLInputValue } from "node:sqlite";
import type { LocalSqliteExecutor, SqliteParam } from "../sqlite/executor.js";

const require = createRequire(import.meta.url);
const { DatabaseSync: DatabaseSyncCtor } = require("node:sqlite") as typeof import("node:sqlite");

export class NodeSqliteExecutor implements LocalSqliteExecutor {
  readonly db: DatabaseSync;

  constructor(dbPath = ":memory:") {
    this.db = new DatabaseSyncCtor(dbPath);
  }

  async exec(sql: string): Promise<void> {
    this.db.exec(sql);
  }

  async run(sql: string, params: readonly SqliteParam[] = []): Promise<{ changes: number }> {
    const res = this.db.prepare(sql).run(...(params as SQLInputValue[]));
    return { changes: Number(res.changes ?? 0) };
  }

  async get<T = Record<string, unknown>>(
    sql: string,
    params: readonly SqliteParam[] = [],
  ): Promise<T | null> {
    const row = this.db.prepare(sql).get(...(params as SQLInputValue[]));
    return (row as T | undefined) ?? null;
  }

  async all<T = Record<string, unknown>>(
    sql: string,
    params: readonly SqliteParam[] = [],
  ): Promise<T[]> {
    return this.db.prepare(sql).all(...(params as SQLInputValue[])) as T[];
  }

  async transaction<T>(fn: () => Promise<T>): Promise<T> {
    this.db.exec("BEGIN IMMEDIATE;");
    try {
      const result = await fn();
      this.db.exec("COMMIT;");
      return result;
    } catch (err) {
      this.db.exec("ROLLBACK;");
      throw err;
    }
  }

  close(): void {
    this.db.close();
  }
}
