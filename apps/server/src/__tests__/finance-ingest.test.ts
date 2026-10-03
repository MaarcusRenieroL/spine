import { ARGON2ID_TEST_PARAMS } from "@spine/crypto";
import { SqliteServerDbAdapter, openSqliteDb, runSqliteMigrations } from "@spine/db";
import type { SyncPullResponse } from "@spine/types";
import { describe, expect, it } from "vitest";
import { loadServerConfig } from "../config.js";
import { createApp } from "../index.js";

function setupTestServer() {
  const sqlite = openSqliteDb(":memory:");
  runSqliteMigrations(sqlite);
  const db = new SqliteServerDbAdapter(sqlite);
  const config = loadServerConfig({
    argon2Params: ARGON2ID_TEST_PARAMS,
    jwtSecret: "test_jwt_secret_at_least_32_characters_long",
    passwordPepper: "test-pepper",
  });
  const app = createApp({ db, config });
  return { app };
}

describe("Finance Ingestion API (/api/v1/finance)", () => {
  it("ingests inbound bank emails, deduplicates repeats, and syncs PENDING entries", async () => {
    const { app } = setupTestServer();

    const signUpRes = await app.request("/api/v1/auth/sign-up/email", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: "Maarcus",
        email: "finance@spine.local",
        password: "AccountPassword#1",
      }),
    });
    expect(signUpRes.status).toBe(201);
    const signUp = (await signUpRes.json()) as {
      tokens: { access_token: string };
    };
    const headers = {
      "content-type": "application/json",
      authorization: `Bearer ${signUp.tokens.access_token}`,
    };

    const emailPayload = {
      subject: "HDFC Bank Alert",
      text: "Rs. 625.00 debited from A/c XX4321 to ZOMATO@okicici on 06-12-26.",
      message_id: "msg-hdfc-001",
      occurred_at_ms: 1700000000000,
    };

    const first = await app.request("/api/v1/finance/inbound-email", {
      method: "POST",
      headers,
      body: JSON.stringify(emailPayload),
    });
    expect(first.status).toBe(201);
    const firstBody = (await first.json()) as { ok: boolean; duplicate: boolean };
    expect(firstBody.ok).toBe(true);
    expect(firstBody.duplicate).toBe(false);

    // Repeat with same message_id/amount/date -> deduplicated
    const second = await app.request("/api/v1/finance/inbound-email", {
      method: "POST",
      headers,
      body: JSON.stringify(emailPayload),
    });
    expect(second.status).toBe(200);
    const secondBody = (await second.json()) as { ok: boolean; duplicate: boolean };
    expect(secondBody.duplicate).toBe(true);

    // Pull sync records to confirm PENDING ledger_entry is synced
    const pullRes = await app.request("/api/v1/sync/pull?after_seq=0&limit=50", {
      method: "GET",
      headers: { authorization: `Bearer ${signUp.tokens.access_token}` },
    });
    expect(pullRes.status).toBe(200);
    const pull = (await pullRes.json()) as SyncPullResponse;
    expect(pull.records).toHaveLength(1);
    expect(pull.records[0]?.entity_type).toBe("ledger_entry");
    expect(pull.records[0]?.payload.status).toBe("PENDING");
    expect(pull.records[0]?.payload.merchant).toBe("Zomato");
    expect(pull.records[0]?.payload.amount_paise).toBe(-62_500);
  });
});
