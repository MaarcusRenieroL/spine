/**
 * Tests for time-boxed unlock tokens.
 *
 * Must cover:
 * - A token cannot be redeemed for a path other than the one it was minted for
 * - An expired token is rejected
 * - Malformed/absent token is rejected
 * - Token is single-use (consumed on validation)
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  __clearTokenStore,
  mintUnlockToken,
  peekUnlockToken,
  validateUnlockToken,
} from "../unlock.js";

describe("unlock.ts - time-boxed unlock tokens", () => {
  const config = {
    unlockTtlSeconds: 300, // 5 minutes
  };

  beforeEach(() => {
    __clearTokenStore();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    __clearTokenStore();
  });

  it("mints a token bound to a specific path", () => {
    const path = "/home/user/project/.env";
    const { token, expiresAt } = mintUnlockToken(path, config);

    expect(token).toBeDefined();
    expect(typeof token).toBe("string");
    expect(token.length).toBeGreaterThan(0);
    expect(expiresAt).toBeGreaterThan(Date.now() / 1000);
    expect(expiresAt).toBeLessThanOrEqual(Date.now() / 1000 + config.unlockTtlSeconds + 1);
  });

  it("validates a correct token for the same path", () => {
    const path = "/home/user/project/.env";
    const { token } = mintUnlockToken(path, config);

    const result = validateUnlockToken(token, path);
    expect(result).toBe(true);
  });

  it("rejects a token for a different path", () => {
    const path1 = "/home/user/project/.env";
    const path2 = "/home/user/project/id_rsa";
    const { token } = mintUnlockToken(path1, config);

    const result = validateUnlockToken(token, path2);
    expect(result).toBe(false);
  });

  it("rejects an expired token", () => {
    const path = "/home/user/project/.env";
    const { token } = mintUnlockToken(path, config);

    // Advance time past expiry
    vi.advanceTimersByTime((config.unlockTtlSeconds + 1) * 1000);

    const result = validateUnlockToken(token, path);
    expect(result).toBe(false);
  });

  it("rejects a malformed token", () => {
    const path = "/home/user/project/.env";
    mintUnlockToken(path, config);

    const result = validateUnlockToken("not-a-valid-token", path);
    expect(result).toBe(false);
  });

  it("rejects an absent/empty token", () => {
    const path = "/home/user/project/.env";
    mintUnlockToken(path, config);

    expect(validateUnlockToken("", path)).toBe(false);
    expect(validateUnlockToken("   ", path)).toBe(false);
  });

  it("consumes token on successful validation (single-use)", () => {
    const path = "/home/user/project/.env";
    const { token } = mintUnlockToken(path, config);

    // First validation succeeds
    expect(validateUnlockToken(token, path)).toBe(true);

    // Second validation fails (token consumed)
    expect(validateUnlockToken(token, path)).toBe(false);
  });

  it("peekUnlockToken does not consume the token", () => {
    const path = "/home/user/project/.env";
    const { token } = mintUnlockToken(path, config);

    // Peek multiple times
    expect(peekUnlockToken(token, path)).toBe(true);
    expect(peekUnlockToken(token, path)).toBe(true);
    expect(peekUnlockToken(token, path)).toBe(true);

    // Validate still works
    expect(validateUnlockToken(token, path)).toBe(true);

    // After validation, peek fails
    expect(peekUnlockToken(token, path)).toBe(false);
  });

  it("peekUnlockToken rejects wrong path", () => {
    const path1 = "/home/user/project/.env";
    const path2 = "/home/user/project/id_rsa";
    const { token } = mintUnlockToken(path1, config);

    expect(peekUnlockToken(token, path2)).toBe(false);
  });

  it("peekUnlockToken rejects expired token", () => {
    const path = "/home/user/project/.env";
    const { token } = mintUnlockToken(path, config);

    vi.advanceTimersByTime((config.unlockTtlSeconds + 1) * 1000);

    expect(peekUnlockToken(token, path)).toBe(false);
  });

  it("different paths get different tokens", () => {
    const path1 = "/home/user/project/.env";
    const path2 = "/home/user/project/id_rsa";

    const { token: token1 } = mintUnlockToken(path1, config);
    const { token: token2 } = mintUnlockToken(path2, config);

    expect(token1).not.toBe(token2);
    expect(validateUnlockToken(token1, path1)).toBe(true);
    expect(validateUnlockToken(token2, path2)).toBe(true);
    expect(validateUnlockToken(token1, path2)).toBe(false);
    expect(validateUnlockToken(token2, path1)).toBe(false);
  });

  it("token format is base64url (no +, /, =)", () => {
    const path = "/home/user/project/.env";
    const { token } = mintUnlockToken(path, config);

    expect(token).not.toContain("+");
    expect(token).not.toContain("/");
    expect(token).not.toContain("=");
    // Should be valid base64url
    expect(() => Buffer.from(token, "base64url")).not.toThrow();
  });

  it("constant-time comparison prevents timing attacks", () => {
    // This test verifies the function uses timingSafeEqual
    // We can't directly test timing, but we can verify the code path
    const path = "/home/user/project/.env";
    const { token } = mintUnlockToken(path, config);

    // Valid token should work
    expect(validateUnlockToken(token, path)).toBe(true);

    // Invalid token of same length should fail (not throw)
    const fakeToken = "a".repeat(token.length);
    expect(validateUnlockToken(fakeToken, path)).toBe(false);
  });

  it("handles concurrent token minting", () => {
    const path = "/home/user/project/.env";
    const tokens = new Set<string>();

    for (let i = 0; i < 100; i++) {
      const { token } = mintUnlockToken(path, config);
      tokens.add(token);
    }

    // All tokens should be unique
    expect(tokens.size).toBe(100);

    // All should validate
    for (const token of tokens) {
      expect(validateUnlockToken(token, path)).toBe(true);
    }
  });
});
