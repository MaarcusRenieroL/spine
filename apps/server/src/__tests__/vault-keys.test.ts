import {
  ARGON2ID_TEST_PARAMS,
  createVaultKeyBundle,
  rewrapDekWithNewMasterPassword,
  unwrapDekWithMasterPassword,
} from "@spine/crypto";
import { SqliteServerDbAdapter, openSqliteDb, runSqliteMigrations } from "@spine/db";
import type { VaultKeyBundleErrorResponse, VaultKeyBundleResponse } from "@spine/types";
import { describe, expect, it } from "vitest";
import { loadServerConfig } from "../config.js";
import { createApp } from "../index.js";

async function setupAuthenticatedServer() {
  const sqlite = openSqliteDb(":memory:");
  runSqliteMigrations(sqlite);
  const db = new SqliteServerDbAdapter(sqlite);
  const config = loadServerConfig({
    argon2Params: ARGON2ID_TEST_PARAMS,
    jwtSecret: "test_jwt_secret_at_least_32_characters_long",
    passwordPepper: "test-pepper",
  });
  const app = createApp({ db, config });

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

  return { app, authHeaders, db, sqlite };
}

describe("Vault Keys API (/api/v1/auth/vault-keys)", () => {
  it("requires auth and creates, retrieves, and compare-and-swaps opaque bundles", async () => {
    const { app, authHeaders } = await setupAuthenticatedServer();

    const unauth = await app.request("/api/v1/auth/vault-keys");
    expect(unauth.status).toBe(401);

    const initial = await app.request("/api/v1/auth/vault-keys", { headers: authHeaders });
    expect(initial.status).toBe(200);
    expect(await initial.json()).toEqual({
      configured: false,
      bundle: null,
      revision: null,
      dek_id: null,
      updated_at_ms: null,
    });

    const { bundle, dek } = createVaultKeyBundle({
      masterPassword: "VaultMasterPassword#1",
      kdfParams: ARGON2ID_TEST_PARAMS,
    });

    const createRes = await app.request("/api/v1/auth/vault-keys", {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({ bundle }),
    });
    expect(createRes.status).toBe(200);
    const created = (await createRes.json()) as VaultKeyBundleResponse;
    expect(created.configured).toBe(true);
    expect(created.revision).toBe(1);
    expect(created.dek_id).not.toBe("legacy");
    expect(created.dek_id).toBeTruthy();
    expect(created.bundle?.revision).toBe(1);
    expect(created.bundle?.dek_id).toBe(created.dek_id);

    const duplicateRes = await app.request("/api/v1/auth/vault-keys", {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({ bundle: { ...bundle, master_salt_b64: "duplicate" } }),
    });
    expect(duplicateRes.status).toBe(409);
    const duplicateError = (await duplicateRes.json()) as VaultKeyBundleErrorResponse;
    expect(duplicateError.code).toBe("VAULT_KEY_BUNDLE_ALREADY_EXISTS");
    expect(duplicateError.current_revision).toBe(1);

    const afterDuplicate = await app.request("/api/v1/auth/vault-keys", {
      headers: authHeaders,
    });
    const afterDuplicateBody = (await afterDuplicate.json()) as VaultKeyBundleResponse;
    expect(afterDuplicateBody.bundle).toEqual(created.bundle);
    expect(afterDuplicateBody.revision).toBe(1);

    const rewrapped = rewrapDekWithNewMasterPassword(bundle, dek, "VaultMasterPassword#2");
    const staleRes = await app.request("/api/v1/auth/vault-keys", {
      method: "PUT",
      headers: authHeaders,
      body: JSON.stringify({ bundle: rewrapped, expected_revision: 0 }),
    });
    expect(staleRes.status).toBe(409);
    const staleError = (await staleRes.json()) as VaultKeyBundleErrorResponse;
    expect(staleError.code).toBe("VAULT_KEY_REVISION_CONFLICT");
    expect(staleError.expected_revision).toBe(0);
    expect(staleError.current_revision).toBe(1);

    const afterStale = await app.request("/api/v1/auth/vault-keys", {
      headers: authHeaders,
    });
    const afterStaleBody = (await afterStale.json()) as VaultKeyBundleResponse;
    expect(afterStaleBody.bundle).toEqual(created.bundle);
    expect(afterStaleBody.revision).toBe(1);

    const updateRes = await app.request("/api/v1/auth/vault-keys", {
      method: "PUT",
      headers: authHeaders,
      body: JSON.stringify({ bundle: rewrapped, expected_revision: 1 }),
    });
    expect(updateRes.status).toBe(200);
    const updated = (await updateRes.json()) as VaultKeyBundleResponse;
    expect(updated.revision).toBe(2);
    expect(updated.bundle?.revision).toBe(2);
    expect(unwrapDekWithMasterPassword(updated.bundle!, "VaultMasterPassword#2")).toEqual(dek);

    const concurrentBundleA = rewrapDekWithNewMasterPassword(
      updated.bundle!,
      dek,
      "VaultMasterPassword#3",
    );
    const concurrentBundleB = rewrapDekWithNewMasterPassword(
      updated.bundle!,
      dek,
      "VaultMasterPassword#4",
    );
    const concurrent = await Promise.all([
      app.request("/api/v1/auth/vault-keys", {
        method: "PUT",
        headers: authHeaders,
        body: JSON.stringify({ bundle: concurrentBundleA, expected_revision: 2 }),
      }),
      app.request("/api/v1/auth/vault-keys", {
        method: "PUT",
        headers: authHeaders,
        body: JSON.stringify({ bundle: concurrentBundleB, expected_revision: 2 }),
      }),
    ]);
    expect(concurrent.map((response) => response.status).sort()).toEqual([200, 409]);

    const successful = concurrent.find((response) => response.status === 200)!;
    const successfulBody = (await successful.json()) as VaultKeyBundleResponse;
    const finalRes = await app.request("/api/v1/auth/vault-keys", { headers: authHeaders });
    const finalBody = (await finalRes.json()) as VaultKeyBundleResponse;
    expect(finalBody.revision).toBe(3);
    expect(finalBody.bundle).toEqual(successfulBody.bundle);
  });

  it("treats legacy v1 bundles without revision or DEK identifier as revision zero", async () => {
    const { app, authHeaders, db, sqlite } = await setupAuthenticatedServer();
    const user = await db.getUserByEmail("owner@spine.local");
    expect(user).not.toBeNull();

    const { bundle, dek } = createVaultKeyBundle({
      masterPassword: "LegacyMasterPassword#1",
      kdfParams: ARGON2ID_TEST_PARAMS,
    });
    const legacyBundle = {
      v: bundle.v,
      kdf_alg: bundle.kdf_alg,
      kdf_params: bundle.kdf_params,
      master_salt_b64: bundle.master_salt_b64,
      recovery_salt_b64: bundle.recovery_salt_b64,
      wrapped_dek_master: bundle.wrapped_dek_master,
      wrapped_dek_recovery: bundle.wrapped_dek_recovery,
    };
    sqlite
      .prepare(
        `INSERT INTO vault_keys (user_id, bundle_json, created_at_ms, updated_at_ms)
         VALUES (?, ?, ?, ?)`,
      )
      .run(user!.id, JSON.stringify(legacyBundle), Date.now(), Date.now());

    const legacyRes = await app.request("/api/v1/auth/vault-keys", { headers: authHeaders });
    const legacy = (await legacyRes.json()) as VaultKeyBundleResponse;
    expect(legacy.revision).toBe(0);
    expect(legacy.dek_id).toBe("legacy");
    expect(legacy.bundle?.revision).toBe(0);
    expect(legacy.bundle?.dek_id).toBe("legacy");

    const rewrapped = rewrapDekWithNewMasterPassword(legacyBundle, dek, "LegacyMasterPassword#2");
    const updateRes = await app.request("/api/v1/auth/vault-keys", {
      method: "PUT",
      headers: authHeaders,
      body: JSON.stringify({ bundle: rewrapped, expected_revision: 0 }),
    });
    expect(updateRes.status).toBe(200);
    const updated = (await updateRes.json()) as VaultKeyBundleResponse;
    expect(updated.revision).toBe(1);
    expect(updated.dek_id).not.toBe("legacy");
    expect(unwrapDekWithMasterPassword(updated.bundle!, "LegacyMasterPassword#2")).toEqual(dek);
  });
});
