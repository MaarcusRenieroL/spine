import * as Clipboard from "expo-clipboard";

let activeClearTimer: ReturnType<typeof setTimeout> | null = null;
let sensitiveClearAfterMs = 20_000;
let clipboardWriteQueue: Promise<void> = Promise.resolve();
let clearGeneration = 0;
let nextSensitiveCopyId = 0;
let activeSensitiveCopyId = 0;

/**
 * Serializes native clipboard writes so a clear requested after a sensitive copy
 * is guaranteed to be the final write in that order. This prevents a pending
 * secret write from completing after the lock-time wipe and repopulating it.
 */
export async function copyToClipboard(text: string): Promise<boolean> {
  const write = clipboardWriteQueue.then(async () => {
    try {
      await Clipboard.setStringAsync(text);
      return true;
    } catch {
      // Ignore clipboard errors in non-native environments.
      return false;
    }
  });
  clipboardWriteQueue = write.then(() => undefined);
  return write;
}

/**
 * Copies sensitive material (passwords, TOTP codes, recovery keys) and
 * schedules an automatic clipboard wipe after `clearAfterMs` (default 20s).
 * A failed copy does not cancel a pending cleanup timer.
 */
export async function copySensitiveToClipboard(text: string, clearAfterMs?: number): Promise<void> {
  const copyId = ++nextSensitiveCopyId;
  const generationAtCopy = clearGeneration;
  const copied = await copyToClipboard(text);
  if (!copied) return;

  // A clear superseded this write. The serialized write queue already
  // guarantees that the clear happens later, so do not schedule another wipe
  // that could overwrite newer clipboard content with an empty string.
  if (generationAtCopy !== clearGeneration) return;

  if (activeClearTimer !== null) {
    clearTimeout(activeClearTimer);
    activeClearTimer = null;
  }
  activeSensitiveCopyId = copyId;
  activeClearTimer = setTimeout(() => {
    activeClearTimer = null;
    if (generationAtCopy !== clearGeneration || activeSensitiveCopyId !== copyId) return;
    void copyToClipboard("");
  }, clearAfterMs ?? sensitiveClearAfterMs);
}

/** Updates the default wipe delay used by future sensitive clipboard copies. */
export function setSensitiveClipboardClearDuration(seconds: number): void {
  if (!Number.isFinite(seconds) || seconds < 15 || seconds > 30) return;
  sensitiveClearAfterMs = Math.round(seconds * 1000);
}

/** Immediately removes sensitive clipboard content when the Vault locks. */
export async function clearSensitiveClipboard(): Promise<void> {
  clearGeneration += 1;
  activeSensitiveCopyId = 0;
  if (activeClearTimer !== null) {
    clearTimeout(activeClearTimer);
    activeClearTimer = null;
  }
  await copyToClipboard("");
}
