import { fromBase64, toBase64 } from "@spine/crypto";
import * as SecureStore from "expo-secure-store";

const VAULT_DEK_KEY = "spine_vault_dek_v1";

export async function saveBiometricVaultDek(dek: Uint8Array): Promise<void> {
  await SecureStore.setItemAsync(VAULT_DEK_KEY, toBase64(dek));
}

export async function loadBiometricVaultDek(): Promise<Uint8Array | null> {
  const b64 = await SecureStore.getItemAsync(VAULT_DEK_KEY);
  if (!b64) return null;
  try {
    const bytes = fromBase64(b64);
    return bytes.length === 32 ? bytes : null;
  } catch {
    return null;
  }
}

export async function clearBiometricVaultDek(): Promise<void> {
  await SecureStore.deleteItemAsync(VAULT_DEK_KEY);
}
