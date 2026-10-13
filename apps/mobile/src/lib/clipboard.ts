import * as Clipboard from "expo-clipboard";

let activeClearTimer: ReturnType<typeof setTimeout> | null = null;

export async function copyToClipboard(text: string): Promise<void> {
  try {
    await Clipboard.setStringAsync(text);
  } catch {
    // Ignore clipboard errors in non-native environments.
  }
}

/**
 * Copies sensitive material (passwords, TOTP codes, recovery keys) and
 * schedules an automatic clipboard wipe after `clearAfterMs` (default 20s).
 * Subsequent calls cancel any pending wipe timer.
 */
export async function copySensitiveToClipboard(text: string, clearAfterMs = 20_000): Promise<void> {
  if (activeClearTimer !== null) {
    clearTimeout(activeClearTimer);
    activeClearTimer = null;
  }
  await copyToClipboard(text);
  activeClearTimer = setTimeout(() => {
    activeClearTimer = null;
    void copyToClipboard("");
  }, clearAfterMs);
}
