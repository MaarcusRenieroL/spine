import { argon2id, argon2idAsync } from "@noble/hashes/argon2";
import { hkdf } from "@noble/hashes/hkdf";
import { hmac } from "@noble/hashes/hmac";
import { sha512 } from "@noble/hashes/sha2";

export interface Argon2idParams {
  m: number;
  t: number;
  p: number;
  dkLen: number;
}

export const ARGON2ID_PROD_PARAMS: Argon2idParams = {
  m: 65536,
  t: 3,
  p: 4,
  dkLen: 32,
};

export const ARGON2ID_DEV_PARAMS: Argon2idParams = {
  m: 16384,
  t: 2,
  p: 1,
  dkLen: 32,
};

export const ARGON2ID_TEST_PARAMS: Argon2idParams = {
  m: 1024,
  t: 1,
  p: 1,
  dkLen: 32,
};

/**
 * Vault Master Password KDF. Mobile clients execute these parameters in native
 * code; reducing them to compensate for pure-JS Hermes would weaken every vault.
 */
export const ARGON2ID_VAULT_PARAMS: Argon2idParams = {
  m: 65536,
  t: 3,
  p: 1,
  dkLen: 32,
};

/**
 * Backup-code KDF. Backup codes are low-entropy (40 bits), so they must not be
 * stored with a fast hash. 19 MiB / t=2 is the OWASP Argon2id floor and keeps
 * the worst-case 8-code verification sweep under ~2s on a phone.
 */
export const ARGON2ID_BACKUP_CODE_PARAMS: Argon2idParams = {
  m: 19456,
  t: 2,
  p: 1,
  dkLen: 32,
};

const utf8Encoder = new TextEncoder();

export function randomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return bytes;
}

export function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i] ?? 0);
  }
  return btoa(binary);
}

export function fromBase64(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  }
  return diff === 0;
}

function applyPepper(password: string, pepper?: string): Uint8Array {
  const passwordBytes = utf8Encoder.encode(password);
  if (!pepper) return passwordBytes;
  return hmac(sha512, utf8Encoder.encode(pepper), passwordBytes);
}

export function deriveKeyArgon2id(
  secret: string | Uint8Array,
  salt: Uint8Array,
  params: Argon2idParams = ARGON2ID_PROD_PARAMS,
): Uint8Array {
  const input = typeof secret === "string" ? utf8Encoder.encode(secret) : secret;
  return argon2id(input, salt, {
    m: params.m,
    t: params.t,
    p: params.p,
    dkLen: params.dkLen,
  });
}

export async function deriveKeyArgon2idAsync(
  secret: string | Uint8Array,
  salt: Uint8Array,
  params: Argon2idParams = ARGON2ID_VAULT_PARAMS,
): Promise<Uint8Array> {
  const input = typeof secret === "string" ? utf8Encoder.encode(secret) : secret;
  return argon2idAsync(input, salt, {
    m: params.m,
    t: params.t,
    p: params.p,
    dkLen: params.dkLen,
    asyncTick: 25,
  });
}

/** Allows platform clients to supply a native Argon2id implementation. */
export type AsyncArgon2idDeriver = (
  secret: string | Uint8Array,
  salt: Uint8Array,
  params: Argon2idParams,
) => Promise<Uint8Array>;

export function hkdfSha512(
  ikm: Uint8Array,
  salt: Uint8Array,
  info: string | Uint8Array,
  length: number,
): Uint8Array {
  const infoBytes = typeof info === "string" ? utf8Encoder.encode(info) : info;
  return hkdf(sha512, ikm, salt, infoBytes, length);
}

export function hashPasswordArgon2id(
  password: string,
  pepper?: string,
  params: Argon2idParams = ARGON2ID_PROD_PARAMS,
): string {
  const salt = randomBytes(16);
  const input = applyPepper(password, pepper);
  const derived = argon2id(input, salt, {
    m: params.m,
    t: params.t,
    p: params.p,
    dkLen: params.dkLen,
  });
  return `$argon2id$v=19$m=${params.m},t=${params.t},p=${params.p}$${toBase64(salt)}$${toBase64(derived)}`;
}

export function verifyPasswordArgon2id(
  password: string,
  encodedHash: string,
  pepper?: string,
): boolean {
  const parts = encodedHash.split("$");
  if (parts.length !== 6 || parts[1] !== "argon2id" || parts[2] !== "v=19") {
    return false;
  }

  const paramPairs = (parts[3] ?? "").split(",");
  const parsed: Record<string, number> = {};
  for (const pair of paramPairs) {
    const [k, v] = pair.split("=");
    if (k && v) parsed[k] = Number(v);
  }
  const m = parsed.m;
  const t = parsed.t;
  const p = parsed.p;
  if (!m || !t || !p || !Number.isFinite(m) || !Number.isFinite(t) || !Number.isFinite(p)) {
    return false;
  }

  const salt = fromBase64(parts[4] ?? "");
  const expectedHash = fromBase64(parts[5] ?? "");
  if (salt.length === 0 || expectedHash.length === 0) {
    return false;
  }

  const input = applyPepper(password, pepper);
  const actualHash = argon2id(input, salt, {
    m,
    t,
    p,
    dkLen: expectedHash.length,
  });
  return constantTimeEqual(actualHash, expectedHash);
}
