import { fromBase64, toBase64 } from "@spine/crypto";
import * as SecureStore from "expo-secure-store";

const VAULT_DEK_KEY = "spine_vault_dek_v1";
const VAULT_DEK_FLAG_KEY = "spine_vault_dek_enabled_v1";
const AUTH_PROMPT = "Unlock Spine Vault";

const GATED_OPTIONS: SecureStore.SecureStoreOptions = {
  requireAuthentication: true,
  authenticationPrompt: AUTH_PROMPT,
};

/**
 * Stores the vault DEK behind OS-level biometric/passcode access control.
 * Reading it back requires a successful device authentication; app code alone
 * cannot retrieve the key.
 */
export async function saveBiometricVaultDek(dek: Uint8Array): Promise<void> {
  await SecureStore.setItemAsync(VAULT_DEK_KEY, toBase64(dek), GATED_OPTIONS);
  await SecureStore.setItemAsync(VAULT_DEK_FLAG_KEY, "1");
}

/**
 * Returns whether a biometric vault DEK is configured. This reads a plain,
 * non-secret flag so it never triggers an authentication prompt.
 */
export async function isBiometricVaultDekStored(): Promise<boolean> {
  try {
    return (await SecureStore.getItemAsync(VAULT_DEK_FLAG_KEY)) === "1";
  } catch {
    return false;
  }
}

/**
 * Reads the vault DEK. The OS prompts for biometrics/passcode as part of the
 * read; null is returned when the user cancels or authentication fails.
 */
export async function loadBiometricVaultDek(): Promise<Uint8Array | null> {
  try {
    const b64 = await SecureStore.getItemAsync(VAULT_DEK_KEY, GATED_OPTIONS);
    if (!b64) return null;
    const bytes = fromBase64(b64);
    return bytes.length === 32 ? bytes : null;
  } catch {
    return null;
  }
}

export async function clearBiometricVaultDek(): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(VAULT_DEK_KEY);
  } catch {
    // Ignore failures on platforms without secure storage.
  }
  try {
    await SecureStore.deleteItemAsync(VAULT_DEK_FLAG_KEY);
  } catch {
    // Ignore failures on platforms without secure storage.
  }
}
