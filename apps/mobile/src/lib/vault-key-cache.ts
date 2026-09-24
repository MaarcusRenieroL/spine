import { sha256 } from "@noble/hashes/sha2";
import { type VaultKeyBundle, VaultKeyBundleSchema } from "@spine/types";
import * as SecureStore from "expo-secure-store";

const BUNDLE_KEY_PREFIX = "spine_vault_bundle_v2";
const RECOVERY_DRAFT_KEY_PREFIX = "spine_vault_recovery_draft_v2";

export interface VaultRecoveryKeyDraft {
  version: 1;
  words: string[];
  /** Stable fingerprint of the recovery-wrapped DEK in the associated bundle. */
  bundleFingerprint: string;
  createdAtMs: number;
}

function scopedKey(prefix: string, scopeId: string): string {
  return `${prefix}_${scopeId}`;
}

function bytesToHex(bytes: Uint8Array): string {
  let hex = "";
  for (const byte of bytes) hex += byte.toString(16).padStart(2, "0");
  return hex;
}

/**
 * Fingerprints only recovery-wrapped material. Master-password rewraps keep
 * the recovery wrapper unchanged, so a pending recovery draft remains bound to
 * the same DEK across normal password changes and KDF upgrades.
 */
export function fingerprintVaultRecoveryBundle(bundle: VaultKeyBundle): string {
  const recovery = bundle.wrapped_dek_recovery;
  const canonical = JSON.stringify([
    bundle.v,
    bundle.kdf_alg,
    bundle.recovery_salt_b64,
    recovery.v,
    recovery.alg,
    recovery.aad_context,
    recovery.salt_b64,
    recovery.iv_aes_b64,
    recovery.nonce_xchacha_b64,
    recovery.ciphertext_b64,
  ]);
  return bytesToHex(sha256(new TextEncoder().encode(canonical)));
}

/**
 * Caches the encrypted Vault key bundle so a cold start can unlock offline.
 * The bundle contains wrapped DEKs, salts, and KDF metadata, but never a
 * plaintext DEK or Master Password.
 */
export async function saveCachedVaultKeyBundle(
  bundle: VaultKeyBundle,
  scopeId: string,
): Promise<void> {
  await SecureStore.setItemAsync(scopedKey(BUNDLE_KEY_PREFIX, scopeId), JSON.stringify(bundle));
}

export async function loadCachedVaultKeyBundle(scopeId: string): Promise<VaultKeyBundle | null> {
  try {
    const raw = await SecureStore.getItemAsync(scopedKey(BUNDLE_KEY_PREFIX, scopeId));
    if (!raw) return null;
    const parsed = VaultKeyBundleSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export async function clearCachedVaultKeyBundle(scopeId: string): Promise<void> {
  await SecureStore.deleteItemAsync(scopedKey(BUNDLE_KEY_PREFIX, scopeId));
}

/**
 * Persists an unacknowledged recovery key so a process crash cannot silently
 * destroy the user's only recovery path. The draft is bound to the recovery
 * wrapper and is never overwritten by a different setup attempt.
 */
export async function saveRecoveryKeyDraft(
  draft: VaultRecoveryKeyDraft,
  scopeId: string,
): Promise<void> {
  const existing = await loadRecoveryKeyDraft(scopeId);
  if (existing) {
    if (existing.bundleFingerprint === draft.bundleFingerprint) return;
    throw new Error("An unacknowledged Vault recovery key already exists for this account");
  }
  await SecureStore.setItemAsync(
    scopedKey(RECOVERY_DRAFT_KEY_PREFIX, scopeId),
    JSON.stringify(draft),
  );
}

/**
 * Loads the recovery key draft. Returns null only if the key is absent.
 * Throws on read or parse failures to prevent silent overwrites.
 */
export async function loadRecoveryKeyDraft(scopeId: string): Promise<VaultRecoveryKeyDraft | null> {
  let raw: string | null;
  try {
    raw = await SecureStore.getItemAsync(scopedKey(RECOVERY_DRAFT_KEY_PREFIX, scopeId));
  } catch (error) {
    // Read failure - throw to prevent silent overwrite
    throw new Error(
      `Failed to read recovery key draft: ${error instanceof Error ? error.message : "unknown error"}`,
    );
  }
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    const candidate = parsed as Partial<VaultRecoveryKeyDraft>;
    if (
      candidate.version !== 1 ||
      !Array.isArray(candidate.words) ||
      candidate.words.length !== 24 ||
      !candidate.words.every((word) => typeof word === "string" && word.length > 0) ||
      typeof candidate.bundleFingerprint !== "string" ||
      !/^[a-f0-9]{64}$/.test(candidate.bundleFingerprint) ||
      typeof candidate.createdAtMs !== "number" ||
      !Number.isFinite(candidate.createdAtMs)
    ) {
      return null;
    }
    return candidate as VaultRecoveryKeyDraft;
  } catch (error) {
    // Parse failure - throw to prevent silent overwrite
    throw new Error(
      `Failed to parse recovery key draft: ${error instanceof Error ? error.message : "unknown error"}`,
    );
  }
}

export async function clearRecoveryKeyDraft(scopeId: string): Promise<void> {
  await SecureStore.deleteItemAsync(scopedKey(RECOVERY_DRAFT_KEY_PREFIX, scopeId));
}
