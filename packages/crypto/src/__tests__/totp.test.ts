import { describe, expect, it } from "vitest";
import {
  buildOtpAuthUri,
  generateTotpCode,
  normalizeTotpAlgorithm,
  verifyTotpCode,
  verifyTotpCodeWithStep,
} from "../index.js";

const RFC_6238_SECRETS = {
  SHA1: "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ",
  SHA256: "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZA====",
  SHA512:
    "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNA=",
} as const;

describe("@spine/crypto TOTP algorithms", () => {
  it("matches the RFC 6238 SHA-1, SHA-256, and SHA-512 vectors", () => {
    const vectors = [
      { algorithm: "SHA1", expected: "94287082" },
      { algorithm: "SHA256", expected: "46119246" },
      { algorithm: "SHA512", expected: "90693936" },
    ] as const;

    for (const vector of vectors) {
      const secret = RFC_6238_SECRETS[vector.algorithm];
      const code = generateTotpCode(secret, 59_000, 30, 8, vector.algorithm);
      expect(code).toBe(vector.expected);
      expect(verifyTotpCode(secret, code, 59_000, 0, 30, 8, vector.algorithm)).toBe(true);
    }
  });

  it("keeps SHA-1 as the default and rejects algorithm confusion", () => {
    const secret = RFC_6238_SECRETS.SHA1;
    expect(generateTotpCode(secret, 59_000, 30, 8)).toBe("94287082");
    expect(verifyTotpCode(secret, "46119246", 59_000, 0, 30, 8)).toBe(false);
    expect(() => normalizeTotpAlgorithm("MD5")).toThrow(/Unsupported TOTP algorithm/);
    expect(normalizeTotpAlgorithm("sha-256")).toBe("SHA256");
  });

  it("writes the selected algorithm into generated otpauth URIs", () => {
    const uri = buildOtpAuthUri({
      issuer: "Spine",
      accountName: "owner@example.com",
      secret: RFC_6238_SECRETS.SHA256,
      algorithm: "SHA256",
    });
    expect(uri).toContain("algorithm=SHA256");
    expect(uri).toContain("otpauth://totp/");
  });

  it("returns the matched time step for replay protection", () => {
    const secret = RFC_6238_SECRETS.SHA1;
    const code = generateTotpCode(secret, 60_000, 30, 6);
    expect(verifyTotpCodeWithStep(secret, code, 60_000, 1, 30, 6)).toBe(2);
    expect(verifyTotpCodeWithStep(secret, "000000", 60_000, 1, 30, 6)).toBeNull();
  });
});
