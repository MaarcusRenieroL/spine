import { ARGON2ID_TEST_PARAMS } from "@spine/crypto";
import { SqliteServerDbAdapter, openSqliteDb, runSqliteMigrations } from "@spine/db";
import type { SyncPullResponse, SyncPushResponse } from "@spine/types";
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

describe("Sync API Routes (/api/v1/sync)", () => {
  it("rejects unauthenticated requests and handles push/pull round-trip", async () => {
    const { app } = setupTestServer();

    const unauthPush = await app.request("/api/v1/sync/push", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ mutations: [] }),
    });
    expect(unauthPush.status).toBe(401);

    const signUpRes = await app.request("/api/v1/auth/sign-up/email", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: "Maarcus",
        email: "owner@spine.local",
        password: "AccountPassword#1",
      }),
    });
    expect(signUpRes.status).toBe(201);
    const signUp = (await signUpRes.json()) as {
      tokens: { access_token: string; refresh_token: string };
    };

    const authHeaders = {
      "content-type": "application/json",
      authorization: `Bearer ${signUp.tokens.access_token}`,
    };

    const pushRes = await app.request("/api/v1/sync/push", {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({
        mutations: [
          {
            mutation_id: "mut_http_1",
            entity_type: "universal_inbox_item",
            entity_id: "inbox_http_1",
            op: "UPSERT",
            payload: {
              content_type: "TEXT",
              raw_text: "Sync over HTTP works",
              status: "PENDING",
            },
            base_version: 0,
            created_at_ms: Date.now(),
          },
        ],
      }),
    });
    expect(pushRes.status).toBe(200);
    const pushData = (await pushRes.json()) as SyncPushResponse;
    expect(pushData.latest_seq).toBe(1);
    expect(pushData.results[0]?.status).toBe("APPLIED");

    const pullRes = await app.request("/api/v1/sync/pull?after_seq=0&limit=50", {
      method: "GET",
      headers: { authorization: `Bearer ${signUp.tokens.access_token}` },
    });
    expect(pullRes.status).toBe(200);
    const pullData = (await pullRes.json()) as SyncPullResponse;
    expect(pullData.records).toHaveLength(1);
    expect(pullData.records[0]?.entity_id).toBe("inbox_http_1");
    expect(pullData.records[0]?.payload.raw_text).toBe("Sync over HTTP works");
    expect(pullData.next_seq).toBe(1);
    expect(pullData.has_more).toBe(false);
  });

  it("syncs vault_item and vault_item_history as opaque ciphertext", async () => {
    const { app } = setupTestServer();
    const signUpRes = await app.request("/api/v1/auth/sign-up/email", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: "Maarcus",
        email: "vault-sync@spine.local",
        password: "AccountPassword#1",
      }),
    });
    const signUp = (await signUpRes.json()) as {
      tokens: { access_token: string };
    };

    const authHeaders = {
      "content-type": "application/json",
      authorization: `Bearer ${signUp.tokens.access_token}`,
    };

    const pushRes = await app.request("/api/v1/sync/push", {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({
        mutations: [
          {
            mutation_id: "mut_vault_1",
            entity_type: "vault_item",
            entity_id: "v_item_1",
            op: "UPSERT",
            payload: {
              item_type: "LOGIN",
              is_favorite: true,
              travel_hidden: false,
              expires_at_ms: null,
              rotation_due_at_ms: null,
              encrypted_blob_json: '{"v":1,"ciphertext_b64":"opaque"}',
            },
            base_version: 0,
            created_at_ms: Date.now(),
          },
          {
            mutation_id: "mut_vault_hist_1",
            entity_type: "vault_item_history",
            entity_id: "v_hist_1",
            op: "UPSERT",
            payload: {
              vault_item_id: "v_item_1",
              changed_at_ms: Date.now(),
              encrypted_blob_json: '{"v":1,"ciphertext_b64":"opaque_hist"}',
            },
            base_version: 0,
            created_at_ms: Date.now(),
          },
        ],
      }),
    });
    expect(pushRes.status).toBe(200);
    const pushData = (await pushRes.json()) as SyncPushResponse;
    expect(pushData.results.every((r) => r.status === "APPLIED")).toBe(true);

    const pullRes = await app.request("/api/v1/sync/pull?after_seq=0&limit=50", {
      method: "GET",
      headers: { authorization: `Bearer ${signUp.tokens.access_token}` },
    });
    expect(pullRes.status).toBe(200);
    const pullData = (await pullRes.json()) as SyncPullResponse;
    expect(pullData.records).toHaveLength(2);
    const vaultRecord = pullData.records.find((r) => r.entity_type === "vault_item");
    expect(vaultRecord?.payload.encrypted_blob_json).toBe('{"v":1,"ciphertext_b64":"opaque"}');
    const histRecord = pullData.records.find((r) => r.entity_type === "vault_item_history");
    expect(histRecord?.payload.vault_item_id).toBe("v_item_1");
  });
});
