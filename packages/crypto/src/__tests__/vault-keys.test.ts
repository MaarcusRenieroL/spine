import { describe, expect, it } from "vitest";
import { decryptDualLayerUtf8, encryptDualLayer } from "../aead.js";
import { ARGON2ID_TEST_PARAMS } from "../kdf.js";
import {
  createVaultKeyBundle,
  rewrapDekWithNewMasterPassword,
  unwrapDekWithMasterPassword,
  unwrapDekWithRecoveryKey,
  zeroizeBytes,
} from "../vault-keys.js";

describe("@spine/crypto vault key hierarchy", () => {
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
});
