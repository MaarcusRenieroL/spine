import {
  ARGON2ID_TEST_PARAMS,
  createVaultKeyBundle,
  unwrapDekWithMasterPassword,
} from "@spine/crypto";
import { SqliteServerDbAdapter, openSqliteDb, runSqliteMigrations } from "@spine/db";
import type { VaultKeyBundleResponse } from "@spine/types";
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

describe("Vault Keys API (/api/v1/auth/vault-keys)", () => {
  it("requires auth and stores/retrieves opaque zero-knowledge vault key bundles", async () => {
    const { app } = setupTestServer();

    const unauth = await app.request("/api/v1/auth/vault-keys");
    expect(unauth.status).toBe(401);

    const signUpRes = await app.request("/api/v1/auth/sign-up/email", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: "Maarcus",
        email: "owner@spine.local",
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

    const initial = await app.request("/api/v1/auth/vault-keys", { headers: authHeaders });
    expect(initial.status).toBe(200);
    expect(await initial.json()).toEqual({
      configured: false,
      bundle: null,
      updated_at_ms: null,
    });

    const { bundle, dek } = createVaultKeyBundle({
      masterPassword: "VaultMasterPassword#1",
      kdfParams: ARGON2ID_TEST_PARAMS,
    });

    const saveRes = await app.request("/api/v1/auth/vault-keys", {
      method: "PUT",
      headers: authHeaders,
      body: JSON.stringify({ bundle }),
    });
    expect(saveRes.status).toBe(200);
    const saved = (await saveRes.json()) as VaultKeyBundleResponse;
    expect(saved.configured).toBe(true);
    expect(saved.bundle).toEqual(bundle);

    const fetchRes = await app.request("/api/v1/auth/vault-keys", { headers: authHeaders });
    expect(fetchRes.status).toBe(200);
    const fetched = (await fetchRes.json()) as VaultKeyBundleResponse;
    expect(fetched.configured).toBe(true);
    expect(unwrapDekWithMasterPassword(fetched.bundle!, "VaultMasterPassword#1")).toEqual(dek);
  });
});
