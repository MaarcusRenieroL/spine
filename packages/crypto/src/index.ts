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

export * from "./aead.js";
export * from "./kdf.js";
export * from "./recovery-key.js";
export * from "./totp.js";
export * from "./vault-keys.js";
