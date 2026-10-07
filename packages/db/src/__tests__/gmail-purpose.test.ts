import { describe, expect, it } from "vitest";
import { SqliteServerDbAdapter, openSqliteDb, runSqliteMigrations } from "../index.js";

describe("gmail_connections multi-account purpose", () => {
  it("stores independent finance and jobs Gmail connections for the same user", async () => {
    const db = openSqliteDb(":memory:");
    runSqliteMigrations(db);
    const adapter = new SqliteServerDbAdapter(db);
    const now = Date.now();

    db.prepare(
      "INSERT INTO users (id, email, name, two_factor_enabled, biometric_enabled, enabled_modules_json, appearance_theme, recovery_key_hash, created_at_ms, updated_at_ms) VALUES (?, ?, ?, 0, 1, '[]', 'light', 'hash', ?, ?)",
    ).run("user-1", "owner@spine.local", "Owner", now, now);
    const user = { id: "user-1" };

    await adapter.upsertGmailConnection({
      user_id: user.id,
      purpose: "finance",
      email: "finance@gmail.com",
      refresh_token_encrypted_json: '{"v":1}',
      query: "from:alerts@hdfcbank.net",
      last_synced_at_ms: null,
      created_at_ms: now,
      updated_at_ms: now,
    });

    await adapter.upsertGmailConnection({
      user_id: user.id,
      purpose: "jobs",
      email: "careers@gmail.com",
      refresh_token_encrypted_json: '{"v":2}',
      query: "interview OR offer",
      last_synced_at_ms: null,
      created_at_ms: now,
      updated_at_ms: now,
    });

    const finConn = await adapter.getGmailConnection(user.id, "finance");
    const jobConn = await adapter.getGmailConnection(user.id, "jobs");
    expect(finConn?.email).toBe("finance@gmail.com");
    expect(jobConn?.email).toBe("careers@gmail.com");

    const financeList = await adapter.listGmailConnections("finance");
    expect(financeList).toHaveLength(1);
    expect(financeList[0]?.purpose).toBe("finance");

    await adapter.deleteGmailConnection(user.id, "finance");
    expect(await adapter.getGmailConnection(user.id, "finance")).toBeNull();
    expect((await adapter.getGmailConnection(user.id, "jobs"))?.email).toBe("careers@gmail.com");

    await adapter.close();
  });
});
