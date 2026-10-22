import { beforeEach, describe, expect, it, vi } from "vitest";

const nativeArgon2 = vi.hoisted(() => ({ argon2: vi.fn() }));

vi.mock("react-native", () => ({
  NativeModules: { RNArgon2: nativeArgon2 },
}));

import { NativeVaultKdfError, deriveVaultKeyNative } from "../lib/vault-kdf";

const params = { m: 65536, t: 3, p: 1, dkLen: 32 };

describe("native vault KDF", () => {
  beforeEach(() => {
    nativeArgon2.argon2.mockReset();
  });

  it("passes the bundle parameters unchanged and decodes the native bytes", async () => {
    const rawHash = Array.from({ length: 32 }, (_, i) => i.toString(16).padStart(2, "0")).join("");
    nativeArgon2.argon2.mockResolvedValue({ rawHash, encodedHash: "unused" });

    const result = await deriveVaultKeyNative(
      "VaultMasterPassword#1",
      Uint8Array.from([0, 1, 254, 255]),
      params,
    );

    expect(nativeArgon2.argon2).toHaveBeenCalledWith("VaultMasterPassword#1", "0001feff", {
      memory: 65536,
      iterations: 3,
      parallelism: 1,
      hashLength: 32,
      mode: "argon2id",
      saltEncoding: "hex",
    });
    expect(result).toEqual(Uint8Array.from({ length: 32 }, (_, i) => i));
  });

  it("rejects malformed native output instead of deriving a different key", async () => {
    nativeArgon2.argon2.mockResolvedValue({ rawHash: "abcd", encodedHash: "unused" });

    await expect(
      deriveVaultKeyNative("VaultMasterPassword#1", new Uint8Array(16), params),
    ).rejects.toBeInstanceOf(NativeVaultKdfError);
  });

  it("rejects hostile server-supplied KDF parameters before native allocation", async () => {
    await expect(
      deriveVaultKeyNative("VaultMasterPassword#1", new Uint8Array(16), {
        m: 2_147_483_647,
        t: 3,
        p: 1,
        dkLen: 32,
      }),
    ).rejects.toThrow("outside the safe range");
    expect(nativeArgon2.argon2).not.toHaveBeenCalled();
  });

  it("reports native failures separately from an incorrect password", async () => {
    nativeArgon2.argon2.mockRejectedValue(new Error("native failure"));

    await expect(
      deriveVaultKeyNative("VaultMasterPassword#1", new Uint8Array(16), params),
    ).rejects.toThrow("Native Vault key derivation failed");
  });
});
