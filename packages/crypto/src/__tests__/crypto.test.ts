import { describe, expect, it } from "vitest";
import { CRYPTO_SUITE, sha256Hex } from "../index.js";

describe("@spine/crypto", () => {
  it("computes deterministic SHA-256 hashes", () => {
    expect(CRYPTO_SUITE).toBe("Argon2id + AES-256-GCM");
    expect(sha256Hex("spine")).toHaveLength(64);
  });
});
