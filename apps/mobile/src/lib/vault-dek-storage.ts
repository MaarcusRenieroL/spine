import { fromBase64, toBase64 } from "@spine/crypto";
import * as SecureStore from "expo-secure-store";

const VAULT_DEK_KEY_PREFIX = "spine_vault_dek_v2";
const VAULT_DEK_FLAG_KEY_PREFIX = "spine_vault_dek_enabled_v2";
const LEGACY_VAULT_DEK_KEY = "spine_vault_dek_v1";
const LEGACY_VAULT_DEK_FLAG_KEY = "spine_vault_dek_enabled_v1";
const AUTH_PROMPT = "Unlock Spine Vault";

const GATED_OPTIONS: SecureStore.SecureStoreOptions = {
  requireAuthentication: true,
  authenticationPrompt: AUTH_PROMPT,
};

function scopedKey(prefix: string, scopeId: string): string {
  return `${prefix}_${scopeId}`;
}

/**
 * Stores the vault DEK behind OS-level biometric/passcode access control.
 * Reading it back requires a successful device authentication; app code alone
 * cannot retrieve the key.
 */
export async function saveBiometricVaultDek(dek: Uint8Array, scopeId: string): Promise<void> {
  await SecureStore.setItemAsync(
    scopedKey(VAULT_DEK_KEY_PREFIX, scopeId),
    toBase64(dek),
    GATED_OPTIONS,
  );
  await SecureStore.setItemAsync(scopedKey(VAULT_DEK_FLAG_KEY_PREFIX, scopeId), "1");
}

/**
 * Returns whether a biometric vault DEK is configured. This reads a plain,
 * non-secret flag so it never triggers an authentication prompt.
 */
export async function isBiometricVaultDekStored(scopeId: string): Promise<boolean> {
  try {
    return (await SecureStore.getItemAsync(scopedKey(VAULT_DEK_FLAG_KEY_PREFIX, scopeId))) === "1";
  } catch {
    return false;
  }
}

export async function loadBiometricVaultDek(scopeId: string): Promise<Uint8Array | null> {
  try {
    const b64 = await SecureStore.getItemAsync(
      scopedKey(VAULT_DEK_KEY_PREFIX, scopeId),
      GATED_OPTIONS,
    );
    if (!b64) return null;
    const bytes = fromBase64(b64);
    return bytes.length === 32 ? bytes : null;
  } catch {
    return null;
  }
}

export async function clearBiometricVaultDek(scopeId: string): Promise<void> {
  const keys = [
    scopedKey(VAULT_DEK_KEY_PREFIX, scopeId),
    scopedKey(VAULT_DEK_FLAG_KEY_PREFIX, scopeId),
    // The old unscoped entries cannot be attributed safely to an account.
    LEGACY_VAULT_DEK_KEY,
    LEGACY_VAULT_DEK_FLAG_KEY,
  ];
  const results = await Promise.allSettled(keys.map((key) => SecureStore.deleteItemAsync(key)));
  const failures = results.filter((result) => result.status === "rejected");
  if (failures.length > 0) {
    throw new Error(`Failed to clear ${failures.length} biometric Vault key entries`);
  }
}
