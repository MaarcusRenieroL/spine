import { sha256 } from "@noble/hashes/sha2";
import { describe, expect, it } from "vitest";
import {
  ARGON2ID_TEST_PARAMS,
  buildOtpAuthUri,
  decryptDualLayerUtf8,
  encryptDualLayer,
  generateBackupCodes,
  generateRecoveryKey,
  generateTotpCode,
  generateTotpSecret,
  hashBackupCode,
  hashPasswordArgon2id,
  parseRecoveryKey,
  randomBytes,
  sha256Hex,
  toBase64,
  verifyAndConsumeBackupCode,
  verifyPasswordArgon2id,
  verifyTotpCode,
} from "../index.js";

describe("@spine/crypto", () => {
  it("hashes and verifies passwords with Argon2id + HMAC-SHA-512 pepper", () => {
    const pepper = "test-pepper";
    const hash = hashPasswordArgon2id("StrongPass#1", pepper, ARGON2ID_TEST_PARAMS);
    expect(hash.startsWith("$argon2id$v=19$")).toBe(true);
    expect(verifyPasswordArgon2id("StrongPass#1", hash, pepper)).toBe(true);
    expect(verifyPasswordArgon2id("WrongPass#1", hash, pepper)).toBe(false);
    expect(verifyPasswordArgon2id("StrongPass#1", hash, "other-pepper")).toBe(false);
  });

  it("encrypts and decrypts via dual-layer AEAD with AAD binding", () => {
    const key = randomBytes(64);
    const env = encryptDualLayer(key, "JBSWY3DPEHPK3PXP", "two_factor:u1");
    expect(decryptDualLayerUtf8(key, env, "two_factor:u1")).toBe("JBSWY3DPEHPK3PXP");
    expect(() => decryptDualLayerUtf8(key, env, "two_factor:u2")).toThrow();
    expect(() => decryptDualLayerUtf8(key, { ...env, aad_context: "tampered" })).toThrow();
  });

  it("generates and validates 24-word checksummed recovery keys", () => {
    const key = generateRecoveryKey();
    expect(key.split(" ")).toHaveLength(24);
    expect(parseRecoveryKey(key)).toHaveLength(23);

    const words = key.split(" ");
    words[0] = words[0] === "acorn" ? "adobe" : "acorn";
    expect(() => parseRecoveryKey(words.join(" "))).toThrow();
  });

  it("generates and verifies TOTP and single-use backup codes", () => {
    const secret = generateTotpSecret();
    expect(buildOtpAuthUri({ issuer: "Spine", accountName: "a@b.c", secret })).toContain(secret);
    const now = 1_700_000_000_000;
    const code = generateTotpCode(secret, now);
    expect(verifyTotpCode(secret, code, now)).toBe(true);

    const codes = generateBackupCodes(8);
    expect(codes).toHaveLength(8);
    const hashed = codes.map((c) => hashBackupCode(c, ARGON2ID_TEST_PARAMS));
    expect(hashed[0]?.alg).toBe("argon2id");
    const first = verifyAndConsumeBackupCode(codes[0] as string, hashed);
    expect(first.valid).toBe(true);
    expect(verifyAndConsumeBackupCode(codes[0] as string, first.updatedCodes).valid).toBe(false);
    expect(sha256Hex("spine")).toHaveLength(64);
  });

  it("migrates legacy salted SHA-256 backup codes to Argon2id on use", () => {
    const code = "ABCD-EFGH";
    const normalized = "ABCDEFGH";
    const salt = randomBytes(16);
    const input = new TextEncoder().encode(normalized);
    const combined = new Uint8Array(salt.length + input.length);
    combined.set(salt, 0);
    combined.set(input, salt.length);
    const legacy = {
      salt_b64: toBase64(salt),
      hash_b64: toBase64(sha256(combined)),
      used_at_ms: null,
    };

    const result = verifyAndConsumeBackupCode(code, [legacy], 1234);
    expect(result.valid).toBe(true);
    expect(result.updatedCodes[0]?.alg).toBe("argon2id");
    expect(result.updatedCodes[0]?.used_at_ms).toBe(1234);
    expect(verifyAndConsumeBackupCode(code, result.updatedCodes).valid).toBe(false);
  });
});
