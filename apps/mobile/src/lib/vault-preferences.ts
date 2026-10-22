import * as SecureStore from "expo-secure-store";

const PREFERENCES_KEY_PREFIX = "spine_vault_preferences_v2";

export interface VaultPreferences {
  /** Seconds of inactivity before the Vault locks. Zero disables the timer. */
  autoLockTimeoutSec: number;
  /** Seconds before sensitive clipboard content is wiped. */
  clipboardClearSec: number;
  /** Prevent screenshots/screen recording on platforms that support it. */
  preventScreenCapture: boolean;
}

export const DEFAULT_VAULT_PREFERENCES: VaultPreferences = {
  autoLockTimeoutSec: 300,
  clipboardClearSec: 20,
  preventScreenCapture: true,
};

function scopedKey(scopeId: string): string {
  return `${PREFERENCES_KEY_PREFIX}_${scopeId}`;
}

export const AUTO_LOCK_TIMEOUT_OPTIONS = [60, 300, 900, 1800, 0] as const;

export function normalizeVaultPreferences(
  preferences: Partial<VaultPreferences>,
): VaultPreferences {
  const autoLockTimeoutSec = preferences.autoLockTimeoutSec;
  const clipboardClearSec = preferences.clipboardClearSec;
  const preventScreenCapture = preferences.preventScreenCapture;

  return {
    autoLockTimeoutSec:
      typeof autoLockTimeoutSec === "number" &&
      Number.isInteger(autoLockTimeoutSec) &&
      autoLockTimeoutSec >= 0
        ? autoLockTimeoutSec
        : DEFAULT_VAULT_PREFERENCES.autoLockTimeoutSec,
    clipboardClearSec:
      typeof clipboardClearSec === "number" &&
      Number.isInteger(clipboardClearSec) &&
      clipboardClearSec >= 15 &&
      clipboardClearSec <= 30
        ? clipboardClearSec
        : DEFAULT_VAULT_PREFERENCES.clipboardClearSec,
    preventScreenCapture:
      typeof preventScreenCapture === "boolean"
        ? preventScreenCapture
        : DEFAULT_VAULT_PREFERENCES.preventScreenCapture,
  };
}

export async function loadVaultPreferences(scopeId: string): Promise<VaultPreferences> {
  try {
    const raw = await SecureStore.getItemAsync(scopedKey(scopeId));
    if (!raw) return DEFAULT_VAULT_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<VaultPreferences>;
    return normalizeVaultPreferences(parsed);
  } catch {
    return DEFAULT_VAULT_PREFERENCES;
  }
}

export async function saveVaultPreferences(
  scopeId: string,
  preferences: VaultPreferences,
): Promise<void> {
  await SecureStore.setItemAsync(
    scopedKey(scopeId),
    JSON.stringify(normalizeVaultPreferences(preferences)),
  );
}

export async function clearVaultPreferences(scopeId: string): Promise<void> {
  await SecureStore.deleteItemAsync(scopedKey(scopeId));
}
