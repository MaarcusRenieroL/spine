import type * as SQLite from "expo-sqlite";
import { describe, expect, it, vi } from "vitest";

vi.mock("expo-sqlite", () => ({
  deleteDatabaseAsync: vi.fn(),
  openDatabaseAsync: vi.fn(),
}));

vi.mock("expo-secure-store", () => ({
  getItemAsync: vi.fn(async () => null),
  setItemAsync: vi.fn(async () => undefined),
  deleteItemAsync: vi.fn(async () => undefined),
}));

vi.mock("@spine/core", () => ({
  LocalDatabase: class {},
  initLocalDatabase: vi.fn(),
}));

import { ExpoSqliteExecutor } from "../lib/local-db";

function createMockSqliteDb() {
  const ops: string[] = [];
  let inFlight = 0;
  let maxInFlight = 0;

  async function track<T>(label: string, fn: () => Promise<T> | T): Promise<T> {
    inFlight += 1;
    maxInFlight = Math.max(maxInFlight, inFlight);
    if (inFlight > 1) {
      throw new Error(`Concurrent native SQLite call detected (${inFlight}) during ${label}`);
    }
    ops.push(label);
    try {
      await new Promise((resolve) => setTimeout(resolve, 5));
      return await fn();
    } finally {
      inFlight -= 1;
    }
  }

  const db = {
    execAsync: vi.fn((sql: string) => track(`exec:${sql}`, () => undefined)),
    runAsync: vi.fn((sql: string) => track(`run:${sql}`, () => ({ changes: 1 }))),
    getFirstAsync: vi.fn((sql: string) => track(`get:${sql}`, () => ({ ok: 1 }))),
    getAllAsync: vi.fn((sql: string) => track(`all:${sql}`, () => [{ ok: 1 }])),
    withExclusiveTransactionAsync: vi.fn(() => {
      throw new Error("withExclusiveTransactionAsync must not be used");
    }),
  } as unknown as SQLite.SQLiteDatabase;

  return {
    db,
    ops,
    getMaxInFlight: () => maxInFlight,
  };
}

describe("ExpoSqliteExecutor", () => {
  it("serializes concurrent transactions on the single connection", async () => {
    const { db, ops, getMaxInFlight } = createMockSqliteDb();
    const executor = new ExpoSqliteExecutor(db);

    const [r1, r2] = await Promise.all([
      executor.transaction(async () => {
        await executor.run("INSERT INTO t VALUES (1)");
        await executor.get("SELECT * FROM t WHERE id = 1");
        return "tx1";
      }),
      executor.transaction(async () => {
        await executor.run("INSERT INTO t VALUES (2)");
        return "tx2";
      }),
    ]);

    expect([r1, r2]).toEqual(["tx1", "tx2"]);
    expect(getMaxInFlight()).toBe(1);
    expect(ops).toEqual([
      "exec:BEGIN IMMEDIATE;",
      "run:INSERT INTO t VALUES (1)",
      "get:SELECT * FROM t WHERE id = 1",
      "exec:COMMIT;",
      "exec:BEGIN IMMEDIATE;",
      "run:INSERT INTO t VALUES (2)",
      "exec:COMMIT;",
    ]);
  });

  it("serializes concurrent reads/writes alongside an active transaction without deadlocking", async () => {
    const { db, getMaxInFlight } = createMockSqliteDb();
    const executor = new ExpoSqliteExecutor(db);

    const txPromise = executor.transaction(async () => {
      await executor.run("UPDATE t SET v = 1");
      await executor.get("SELECT v FROM t");
      return "done";
    });
    const readPromise = executor.all("SELECT * FROM t");
    const singleGetPromise = executor.get("SELECT 1");
    const writePromise = executor.run("UPDATE t SET v = 2");

    const results = await Promise.all([txPromise, readPromise, singleGetPromise, writePromise]);

    expect(results[0]).toBe("done");
    expect(results[1]).toEqual([{ ok: 1 }]);
    expect(results[2]).toEqual({ ok: 1 });
    expect(results[3]).toEqual({ changes: 1 });
    expect(getMaxInFlight()).toBe(1);
  });

  it("rolls back a failing transaction and keeps queues healthy for subsequent work", async () => {
    const { db, ops, getMaxInFlight } = createMockSqliteDb();
    const executor = new ExpoSqliteExecutor(db);

    await expect(
      executor.transaction(async () => {
        await executor.run("INSERT INTO t VALUES (1)");
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");

    const nextResult = await executor.transaction(async () => {
      await executor.all("SELECT * FROM t");
      return "recovered";
    });

    expect(nextResult).toBe("recovered");
    expect(getMaxInFlight()).toBe(1);
    expect(ops).toEqual([
      "exec:BEGIN IMMEDIATE;",
      "run:INSERT INTO t VALUES (1)",
      "exec:ROLLBACK;",
      "exec:BEGIN IMMEDIATE;",
      "all:SELECT * FROM t",
      "exec:COMMIT;",
    ]);
  });
});
