import { hmac } from "@noble/hashes/hmac";
import { sha1 } from "@noble/hashes/sha1";
import { sha256, sha512 } from "@noble/hashes/sha2";
import {
  ARGON2ID_BACKUP_CODE_PARAMS,
  type Argon2idParams,
  constantTimeEqual,
  deriveKeyArgon2id,
  fromBase64,
  randomBytes,
  toBase64,
} from "./kdf.js";

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const BACKUP_CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

export const TOTP_ALGORITHMS = ["SHA1", "SHA256", "SHA512"] as const;
export type TotpAlgorithm = (typeof TOTP_ALGORITHMS)[number];
export type TotpAlgorithmInput = TotpAlgorithm | Lowercase<TotpAlgorithm>;

/**
 * Normalizes the algorithm spelling used by `otpauth://` URIs.  Keeping this
 * in the crypto package ensures URI parsing and code generation use exactly
 * the same algorithm set.
 */
export function normalizeTotpAlgorithm(algorithm: string | null | undefined): TotpAlgorithm {
  if (algorithm === null || algorithm === undefined) return "SHA1";

  const normalized = algorithm
    .trim()
    .toUpperCase()
    .replace(/[\s_-]/g, "");
  switch (normalized) {
    case "SHA1":
      return "SHA1";
    case "SHA256":
      return "SHA256";
    case "SHA512":
      return "SHA512";
    default:
      throw new Error(`Unsupported TOTP algorithm: ${algorithm}`);
  }
}

export function base32Encode(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let output = "";

  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

export function base32Decode(input: string): Uint8Array {
  const cleaned = input.replace(/=+$/g, "").replace(/\s+/g, "").toUpperCase();
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];

  for (const char of cleaned) {
    const idx = BASE32_ALPHABET.indexOf(char);
    if (idx === -1) {
      throw new Error(`Invalid Base32 character: ${char}`);
    }
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return new Uint8Array(bytes);
}

export function generateTotpSecret(byteLength = 20): string {
  return base32Encode(randomBytes(byteLength));
}

export function generateTotpCode(
  secretBase32: string,
  timestampMs = Date.now(),
  stepSecs = 30,
  digits = 6,
  algorithm: TotpAlgorithmInput = "SHA1",
): string {
  const key = base32Decode(secretBase32);
  const counter = Math.floor(timestampMs / 1000 / stepSecs);
  const resolvedAlgorithm = normalizeTotpAlgorithm(algorithm);

  const counterBytes = new Uint8Array(8);
  let temp = BigInt(counter);
  for (let i = 7; i >= 0; i--) {
    counterBytes[i] = Number(temp & 0xffn);
    temp >>= 8n;
  }

  const hash =
    resolvedAlgorithm === "SHA1" ? sha1 : resolvedAlgorithm === "SHA256" ? sha256 : sha512;
  const digest = hmac(hash, key, counterBytes);
  const offset = (digest[digest.length - 1] ?? 0) & 0x0f;
  const binary =
    (((digest[offset] ?? 0) & 0x7f) << 24) |
    (((digest[offset + 1] ?? 0) & 0xff) << 16) |
    (((digest[offset + 2] ?? 0) & 0xff) << 8) |
    ((digest[offset + 3] ?? 0) & 0xff);

  const otp = binary % 10 ** digits;
  return otp.toString().padStart(digits, "0");
}

export function verifyTotpCodeWithStep(
  secretBase32: string,
  code: string,
  timestampMs = Date.now(),
  window = 1,
  stepSecs = 30,
  digits = 6,
  algorithm: TotpAlgorithmInput = "SHA1",
): number | null {
  const normalized = code.trim();
  if (normalized.length !== digits || !/^\d+$/.test(normalized)) {
    return null;
  }
  const encoder = new TextEncoder();
  const actualBytes = encoder.encode(normalized);
  const baseStep = Math.floor(timestampMs / 1000 / stepSecs);

  for (let offset = -window; offset <= window; offset++) {
    const step = baseStep + offset;
    const candidate = generateTotpCode(
      secretBase32,
      step * stepSecs * 1000,
      stepSecs,
      digits,
      algorithm,
    );
    if (constantTimeEqual(actualBytes, encoder.encode(candidate))) {
      return step;
    }
  }
  return null;
}

export function verifyTotpCode(
  secretBase32: string,
  code: string,
  timestampMs = Date.now(),
  window = 1,
  stepSecs = 30,
  digits = 6,
  algorithm: TotpAlgorithmInput = "SHA1",
): boolean {
  return (
    verifyTotpCodeWithStep(secretBase32, code, timestampMs, window, stepSecs, digits, algorithm) !==
    null
  );
}

export function buildOtpAuthUri(params: {
  issuer: string;
  accountName: string;
  secret: string;
  algorithm?: TotpAlgorithmInput;
}): string {
  const label = encodeURIComponent(`${params.issuer}:${params.accountName}`);
  const issuer = encodeURIComponent(params.issuer);
  const algorithm = normalizeTotpAlgorithm(params.algorithm);
  return `otpauth://totp/${label}?secret=${params.secret}&issuer=${issuer}&algorithm=${algorithm}&digits=6&period=30`;
}

export function generateBackupCodes(count = 8): string[] {
  const codes: string[] = [];
  for (let i = 0; i < count; i++) {
    const bytes = randomBytes(8);
    let raw = "";
    for (let j = 0; j < 8; j++) {
      raw += BACKUP_CODE_ALPHABET[(bytes[j] ?? 0) % BACKUP_CODE_ALPHABET.length];
    }
    codes.push(`${raw.slice(0, 4)}-${raw.slice(4, 8)}`);
  }
  return codes;
}

export interface HashedBackupCode {
  salt_b64: string;
  hash_b64: string;
  used_at_ms: number | null;
  /** Present on Argon2id hashes. Absent entries are legacy salted SHA-256. */
  alg?: "argon2id";
  params?: Argon2idParams;
}

function normalizeBackupCode(code: string): string {
  return code.replace(/[\s-]+/g, "").toUpperCase();
}

function legacySha256BackupCode(salt: Uint8Array, normalized: string): Uint8Array {
  const input = new TextEncoder().encode(normalized);
  const combined = new Uint8Array(salt.length + input.length);
  combined.set(salt, 0);
  combined.set(input, salt.length);
  return sha256(combined);
}

export function hashBackupCode(
  code: string,
  params: Argon2idParams = ARGON2ID_BACKUP_CODE_PARAMS,
): HashedBackupCode {
  // Guard against accidental use as an Array.map callback (index as params).
  const effectiveParams: Argon2idParams =
    params && typeof params === "object" && Number.isFinite(params.m)
      ? params
      : ARGON2ID_BACKUP_CODE_PARAMS;
  const normalized = normalizeBackupCode(code);
  const salt = randomBytes(16);
  const digest = deriveKeyArgon2id(normalized, salt, effectiveParams);
  return {
    salt_b64: toBase64(salt),
    hash_b64: toBase64(digest),
    used_at_ms: null,
    alg: "argon2id",
    params: { ...effectiveParams },
  };
}

export function verifyAndConsumeBackupCode(
  code: string,
  storedCodes: HashedBackupCode[],
  nowMs = Date.now(),
): { valid: boolean; updatedCodes: HashedBackupCode[] } {
  const normalized = normalizeBackupCode(code);
  const updatedCodes = storedCodes.map((entry) => ({ ...entry }));

  for (let i = 0; i < updatedCodes.length; i++) {
    const entry = updatedCodes[i];
    if (!entry || entry.used_at_ms !== null) continue;

    const salt = fromBase64(entry.salt_b64);
    const expected = fromBase64(entry.hash_b64);
    if (salt.length === 0 || expected.length === 0) continue;

    if (entry.alg === "argon2id") {
      const params: Argon2idParams = entry.params ?? ARGON2ID_BACKUP_CODE_PARAMS;
      const actual = deriveKeyArgon2id(normalized, salt, {
        ...params,
        dkLen: expected.length,
      });
      if (constantTimeEqual(actual, expected)) {
        updatedCodes[i] = { ...entry, used_at_ms: nowMs };
        return { valid: true, updatedCodes };
      }
      continue;
    }

    // Legacy salted SHA-256 entry: verify once, then migrate on use.
    if (constantTimeEqual(legacySha256BackupCode(salt, normalized), expected)) {
      updatedCodes[i] = { ...hashBackupCode(code), used_at_ms: nowMs };
      return { valid: true, updatedCodes };
    }
  }

  return { valid: false, updatedCodes };
}
