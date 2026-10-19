import type { VaultKeyBundle } from "@spine/types";
import { describe, expect, it } from "vitest";
import { SpineApiClient } from "../index.js";
import { createSpineSessionStore } from "../state/index.js";

const testBundle: VaultKeyBundle = {
  v: 1,
  kdf_alg: "argon2id",
  kdf_params: { m: 1, t: 1, p: 1, dkLen: 32 },
  master_salt_b64: "master-salt",
  recovery_salt_b64: "recovery-salt",
  wrapped_dek_master: {
    v: 1,
    alg: "AES-256-GCM+XChaCha20-Poly1305",
    aad_context: "master",
    salt_b64: "salt",
    iv_aes_b64: "iv",
    nonce_xchacha_b64: "nonce",
    ciphertext_b64: "ciphertext",
  },
  wrapped_dek_recovery: {
    v: 1,
    alg: "AES-256-GCM+XChaCha20-Poly1305",
    aad_context: "recovery",
    salt_b64: "salt",
    iv_aes_b64: "iv",
    nonce_xchacha_b64: "nonce",
    ciphertext_b64: "ciphertext",
  },
};

describe("@spine/api-client", () => {
  it("initializes API client and shared session store", () => {
    const client = new SpineApiClient("http://localhost:3000");
    expect(client).toBeDefined();

    const store = createSpineSessionStore();
    store.getState().setVaultUnlocked(true);
    expect(store.getState().isVaultUnlocked).toBe(true);
  });

  it("uses explicit create and revision-guarded update vault key methods", async () => {
    const requests: Array<{ method: string; body: unknown }> = [];
    const client = new SpineApiClient({
      baseUrl: "http://localhost:3000",
      fetchImpl: async (_input, init) => {
        requests.push({
          method: init?.method ?? "GET",
          body: init?.body ? JSON.parse(String(init.body)) : undefined,
        });
        return new Response(
          JSON.stringify({
            configured: true,
            bundle: testBundle,
            revision: 1,
            dek_id: "dek_test",
            updated_at_ms: 1,
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      },
    });

    const created = await client.createVaultKeys({ bundle: testBundle });
    expect(created.ok).toBe(true);
    expect(requests[0]).toEqual({
      method: "POST",
      body: { bundle: testBundle },
    });

    const updated = await client.updateVaultKeys({
      bundle: testBundle,
      expected_revision: 1,
    });
    expect(updated.ok).toBe(true);
    expect(requests[1]).toEqual({
      method: "PUT",
      body: { bundle: testBundle, expected_revision: 1 },
    });
  });
});
