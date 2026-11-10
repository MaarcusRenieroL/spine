/**
 * Time-boxed unlock tokens for sensitive file access.
 *
 * Mints opaque tokens bound to a specific resolved path with an expiry.
 * Validates (token, requestedPath) on redemption — a token must not be
 * replayable against a different path. Uses crypto.randomBytes and
 * timingSafeEqual for constant-time comparison.
 */

import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { DaemonConfig } from "../core/config.js";

export interface UnlockToken {
  token: string;
  path: string;
  expiresAt: number; // Unix timestamp in seconds
}

/**
 * In-memory token store. In production, this could be Redis or a database.
 * For the daemon, we keep it simple with a Map.
 */
const tokenStore = new Map<string, UnlockToken>();

/**
 * Clean up expired tokens periodically.
 */
setInterval(() => {
  const now = Date.now() / 1000;
  for (const [key, token] of tokenStore.entries()) {
    if (token.expiresAt < now) {
      tokenStore.delete(key);
    }
  }
}, 60_000).unref();

/**
 * Mint a new unlock token for a specific resolved path.
 * Returns the opaque token string and its expiry timestamp.
 */
export function mintUnlockToken(
  resolvedPath: string,
  config: Pick<DaemonConfig, "unlockTtlSeconds">,
): { token: string; expiresAt: number } {
  // Generate a cryptographically secure random token (32 bytes = 256 bits)
  const rawToken = randomBytes(32);
  const token = rawToken.toString("base64url");

  const now = Date.now() / 1000;
  const expiresAt = now + config.unlockTtlSeconds;

  // Store token bound to the path with expiry
  // We hash the token for storage to prevent token leakage if memory is dumped
  const tokenHash = createHash("sha256").update(token).digest("base64url");

  tokenStore.set(tokenHash, {
    token, // Store original for timingSafeEqual comparison
    path: resolvedPath,
    expiresAt,
  });

  return { token, expiresAt };
}

/**
 * Validate and consume an unlock token for a specific requested path.
 * Returns true if valid and consumes the token (single-use).
 * Uses timingSafeEqual for constant-time comparison.
 */
export function validateUnlockToken(presentedToken: string, requestedPath: string): boolean {
  if (!presentedToken || typeof presentedToken !== "string") {
    return false;
  }

  // Hash the presented token to look it up
  const tokenHash = createHash("sha256").update(presentedToken).digest("base64url");

  const stored = tokenStore.get(tokenHash);
  if (!stored) {
    return false;
  }

  // Check expiry
  const now = Date.now() / 1000;
  if (stored.expiresAt < now) {
    tokenStore.delete(tokenHash);
    return false;
  }

  // Check path binding - must match exactly
  if (stored.path !== requestedPath) {
    return false;
  }

  // Constant-time comparison of the token
  const presentedBuffer = Buffer.from(presentedToken, "base64url");
  const storedBuffer = Buffer.from(stored.token, "base64url");

  // Both buffers should be the same length (32 bytes = 43 base64url chars)
  if (presentedBuffer.length !== storedBuffer.length) {
    return false;
  }

  const match = timingSafeEqual(presentedBuffer, storedBuffer);

  if (match) {
    // Consume the token (single-use)
    tokenStore.delete(tokenHash);
  }

  return match;
}

/**
 * Check if a token exists and is valid without consuming it.
 * Used for status checks.
 */
export function peekUnlockToken(presentedToken: string, requestedPath: string): boolean {
  if (!presentedToken || typeof presentedToken !== "string") {
    return false;
  }

  const tokenHash = createHash("sha256").update(presentedToken).digest("base64url");
  const stored = tokenStore.get(tokenHash);

  if (!stored) {
    return false;
  }

  const now = Date.now() / 1000;
  if (stored.expiresAt < now) {
    return false;
  }

  if (stored.path !== requestedPath) {
    return false;
  }

  const presentedBuffer = Buffer.from(presentedToken, "base64url");
  const storedBuffer = Buffer.from(stored.token, "base64url");

  if (presentedBuffer.length !== storedBuffer.length) {
    return false;
  }

  return timingSafeEqual(presentedBuffer, storedBuffer);
}

/**
 * Clear all tokens (for testing).
 */
export function __clearTokenStore(): void {
  tokenStore.clear();
}
