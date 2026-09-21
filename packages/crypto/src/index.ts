import { sha1 } from "@noble/hashes/sha1";
import { sha256 } from "@noble/hashes/sha2";

export const CRYPTO_SUITE = "Argon2id + HKDF-SHA-512 + AES-256-GCM + XChaCha20-Poly1305";

export interface EncryptedEnvelope {
  iv_b64: string;
  ciphertext_b64: string;
  auth_tag_b64: string;
  aad_context: string;
}

export function sha256Hex(input: string | Uint8Array): string {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : input;
  return Array.from(sha256(bytes))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Uppercase SHA-1 hex digest.
 *
 * Exposed only for HaveIBeenPwned's k-anonymity range API, which still
 * specifies SHA-1. Do not use it for password storage or integrity checks.
 */
export function sha1HexUpper(input: string | Uint8Array): string {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : input;
  return Array.from(sha1(bytes))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase();
}

/**
 * Raw SHA-256 digest as Uint8Array.
 */
export function sha256Raw(input: string | Uint8Array): Uint8Array {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : input;
  return sha256(bytes);
}

export * from "./aead.js";
export * from "./kdf.js";
export * from "./recovery-key.js";
export * from "./totp.js";
export * from "./vault-keys.js";
