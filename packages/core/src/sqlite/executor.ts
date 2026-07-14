export type SqliteParam = string | number | null;

export interface LocalSqliteExecutor {
  exec(sql: string): Promise<void>;
  run(sql: string, params?: readonly SqliteParam[]): Promise<{ changes: number }>;
  get<T = Record<string, unknown>>(sql: string, params?: readonly SqliteParam[]): Promise<T | null>;
  all<T = Record<string, unknown>>(sql: string, params?: readonly SqliteParam[]): Promise<T[]>;
  transaction<T>(fn: () => Promise<T>): Promise<T>;
}
