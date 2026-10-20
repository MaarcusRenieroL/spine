import { describe, expect, it } from "vitest";
import { decryptDualLayerUtf8, encryptDualLayer } from "../aead.js";
import {
  ARGON2ID_TEST_PARAMS,
  ARGON2ID_VAULT_PARAMS,
  type Argon2idParams,
  deriveKeyArgon2idAsync,
  randomBytes,
} from "../kdf.js";
import {
  createVaultKeyBundle,
  createVaultKeyBundleAsync,
  rewrapDekWithNewMasterPassword,
  rewrapDekWithNewMasterPasswordAsync,
  unwrapDekWithMasterPassword,
  unwrapDekWithMasterPasswordAsync,
  unwrapDekWithRecoveryKey,
  zeroizeBytes,
} from "../vault-keys.js";

describe("@spine/crypto vault key hierarchy", () => {
  it("uses the native-equivalent Vault Argon2id parameters by default", () => {
    const { bundle } = createVaultKeyBundle({
      masterPassword: "VaultMasterPassword#1",
    });

    expect(bundle.kdf_params).toEqual(ARGON2ID_VAULT_PARAMS);
    expect(bundle.kdf_params).toMatchObject({ m: 65536, t: 3, p: 1, dkLen: 32 });
  });

  it("uses the Vault Argon2id parameters for asynchronous bundle creation by default", async () => {
    let observedParams: Argon2idParams | null = null;
    const deriveKey = async (
      _secret: string | Uint8Array,
      _salt: Uint8Array,
      params: Argon2idParams,
    ): Promise<Uint8Array> => {
      observedParams = params;
      return randomBytes(params.dkLen);
    };

    const { bundle } = await createVaultKeyBundleAsync({
      masterPassword: "VaultMasterPassword#1",
      deriveKey,
    });

    expect(observedParams).toEqual(ARGON2ID_VAULT_PARAMS);
    expect(bundle.kdf_params).toEqual(ARGON2ID_VAULT_PARAMS);
  });

  it("wraps and unwraps DEK with Master Password and 24-word Recovery Key", () => {
    const { bundle, dek, recoveryKey } = createVaultKeyBundle({
      masterPassword: "VaultMasterPassword#1",
      kdfParams: ARGON2ID_TEST_PARAMS,
    });

    expect(dek).toHaveLength(32);
    expect(recoveryKey.split(" ")).toHaveLength(24);

    // Encrypt a sample secret with DEK
    const secret = encryptDualLayer(dek, "my-api-secret", "vault_item:1");

    // Unwrap with Master Password
    const fromMaster = unwrapDekWithMasterPassword(bundle, "VaultMasterPassword#1");
    expect(fromMaster).toEqual(dek);
    expect(decryptDualLayerUtf8(fromMaster, secret)).toBe("my-api-secret");

    // Wrong Master Password fails
    expect(() => unwrapDekWithMasterPassword(bundle, "WrongPassword#1")).toThrow();

    // A wrapped DEK cannot be moved to a different AAD context.
    const tamperedBundle = {
      ...bundle,
      wrapped_dek_master: {
        ...bundle.wrapped_dek_master,
        aad_context: "spine:vault:dek:master:tampered",
      },
    };
    expect(() => unwrapDekWithMasterPassword(tamperedBundle, "VaultMasterPassword#1")).toThrow();

    // Unwrap with 24-word Recovery Key
    const fromRecovery = unwrapDekWithRecoveryKey(bundle, recoveryKey);
    expect(fromRecovery).toEqual(dek);
    expect(decryptDualLayerUtf8(fromRecovery, secret)).toBe("my-api-secret");

    // Re-wrap with a new Master Password preserves Recovery Key & DEK
    const updatedBundle = rewrapDekWithNewMasterPassword(
      bundle,
      fromRecovery,
      "NewVaultMaster#2",
      ARGON2ID_TEST_PARAMS,
    );
    expect(() => unwrapDekWithMasterPassword(updatedBundle, "VaultMasterPassword#1")).toThrow();
    expect(unwrapDekWithMasterPassword(updatedBundle, "NewVaultMaster#2")).toEqual(dek);
    expect(unwrapDekWithRecoveryKey(updatedBundle, recoveryKey)).toEqual(dek);

    // Zeroization overwrites bytes
    zeroizeBytes(fromMaster);
    expect(fromMaster.every((b) => b === 0)).toBe(true);
  });

  it("uses an injected asynchronous KDF throughout vault key operations", async () => {
    let derivations = 0;
    const deriveKey = async (
      secret: string | Uint8Array,
      salt: Uint8Array,
      params: Argon2idParams,
    ): Promise<Uint8Array> => {
      derivations += 1;
      return deriveKeyArgon2idAsync(secret, salt, params);
    };

    const { bundle, dek } = await createVaultKeyBundleAsync({
      masterPassword: "AsyncMasterPassword#1",
      kdfParams: ARGON2ID_TEST_PARAMS,
      deriveKey,
    });

    const unwrapped = await unwrapDekWithMasterPasswordAsync(
      bundle,
      "AsyncMasterPassword#1",
      deriveKey,
    );
    expect(unwrapped).toEqual(dek);

    const rewrapped = await rewrapDekWithNewMasterPasswordAsync(
      bundle,
      unwrapped,
      "AsyncMasterPassword#2",
      ARGON2ID_TEST_PARAMS,
      deriveKey,
    );
    expect(
      await unwrapDekWithMasterPasswordAsync(rewrapped, "AsyncMasterPassword#2", deriveKey),
    ).toEqual(dek);
    expect(derivations).toBe(4);
  });
});
