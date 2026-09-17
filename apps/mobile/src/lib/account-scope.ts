import { sha256 } from "@noble/hashes/sha2";

export interface AccountScope {
  /** Canonical server URL used to authenticate this account. */
  serverUrl: string;
  /** Stable server-side user identifier. */
  userId: string;
}

export function normalizeServerUrl(serverUrl: string): string {
  const trimmed = serverUrl.trim().replace(/\/+$/, "");
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed);
    parsed.pathname = parsed.pathname.replace(/\/+$/, "");
    return parsed.toString().replace(/\/+$/, "");
  } catch {
    return trimmed;
  }
}

function bytesToHex(bytes: Uint8Array): string {
  let hex = "";
  for (const byte of bytes) {
    hex += byte.toString(16).padStart(2, "0");
  }
  return hex;
}

/**
 * Produces a stable, non-reversible identifier for an account on one server.
 *
 * This is deliberately not used as a cryptographic secret. It only prevents
 * SQLite files, SecureStore entries, and local sync cursors from being reused
 * across accounts or self-hosted servers. A cryptographic digest is used here
 * because a server controls the user identifier and must not be able to craft
 * a colliding local-storage namespace.
 */
export function createAccountScopeId(scope: AccountScope): string {
  const canonical = `${normalizeServerUrl(scope.serverUrl)}|${scope.userId.trim()}`;
  return bytesToHex(sha256(new TextEncoder().encode(canonical)));
}
