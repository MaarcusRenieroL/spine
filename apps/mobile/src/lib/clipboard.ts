import { sha256Hex } from "@spine/crypto";
import * as Clipboard from "expo-clipboard";

let activeClearTimer: ReturnType<typeof setTimeout> | null = null;
let sensitiveClearAfterMs = 20_000;
let clipboardWriteQueue: Promise<void> = Promise.resolve();
let clearGeneration = 0;
let nextSensitiveCopyId = 0;
let activeSensitiveCopyId = 0;
/**
 * Digest of the sensitive value this module last put on the clipboard. Kept as a
 * digest so the secret is not retained in module state for longer than the copy
 * itself. Null when no sensitive copy is live.
 */
let liveSensitiveDigest: string | null = null;
/** True while a sensitive write is queued or in flight and not yet superseded. */
let sensitiveWritePending = false;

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
 * Reads the clipboard, or null when it cannot be read. Android 10+ and iOS both
 * refuse clipboard reads to an app that is not focused, which is the state the
 * app is in when it locks on backgrounding — so a null result means "unknown",
 * never "empty".
 */
async function readClipboardString(): Promise<string | null> {
  try {
    return await Clipboard.getStringAsync();
  } catch {
    return null;
  }
}

export async function readClipboardTotpCode(): Promise<string | null> {
  const raw = await readClipboardString();
  if (!raw) return null;
  const normalized = raw.replace(/\s+/g, "").trim();
  return /^\d{6}$/.test(normalized) ? normalized : null;
}

/**
 * Copies sensitive material (passwords, TOTP codes, recovery keys) and
 * schedules an automatic clipboard wipe after `clearAfterMs` (default 20s).
 * A failed copy does not cancel a pending cleanup timer.
 */
export async function copySensitiveToClipboard(text: string, clearAfterMs?: number): Promise<void> {
  const copyId = ++nextSensitiveCopyId;
  const generationAtCopy = clearGeneration;
  sensitiveWritePending = true;
  const copied = await copyToClipboard(text);
  if (!copied) {
    sensitiveWritePending = false;
    return;
  }

  // A clear superseded this write. The serialized write queue already
  // guarantees that the clear happens later, so do not schedule another wipe
  // that could overwrite newer clipboard content with an empty string.
  if (generationAtCopy !== clearGeneration) {
    sensitiveWritePending = false;
    return;
  }
  sensitiveWritePending = false;

  if (activeClearTimer !== null) {
    clearTimeout(activeClearTimer);
    activeClearTimer = null;
  }
  activeSensitiveCopyId = copyId;
  liveSensitiveDigest = sha256Hex(text);
  activeClearTimer = setTimeout(() => {
    activeClearTimer = null;
    if (generationAtCopy !== clearGeneration || activeSensitiveCopyId !== copyId) return;
    void clearSensitiveClipboard();
  }, clearAfterMs ?? sensitiveClearAfterMs);
}

/** Updates the default wipe delay used by future sensitive clipboard copies. */
export function setSensitiveClipboardClearDuration(seconds: number): void {
  if (!Number.isFinite(seconds) || seconds < 15 || seconds > 30) return;
  sensitiveClearAfterMs = Math.round(seconds * 1000);
}

/**
 * Removes sensitive clipboard content when the Vault locks, or when the auto-clear
 * delay elapses.
 *
 * The clipboard is only touched when this module is the reason it holds a secret.
 * Locking used to write an empty string unconditionally, which destroyed whatever
 * the user had copied from another app in the meantime — a password pasted into a
 * browser, a tracking number, anything.
 *
 * When a sensitive copy is live the wipe still fails closed: an unreadable
 * clipboard (backgrounded app, unavailable platform API) cannot prove the secret
 * is gone, so it is wiped rather than left behind.
 */
export async function clearSensitiveClipboard(): Promise<void> {
  clearGeneration += 1;
  activeSensitiveCopyId = 0;
  if (activeClearTimer !== null) {
    clearTimeout(activeClearTimer);
    activeClearTimer = null;
  }

  const liveDigest = liveSensitiveDigest;
  liveSensitiveDigest = null;

  // A sensitive write may still land after this call. The write queue guarantees
  // our clear runs after it, so wipe rather than risk the secret surviving.
  if (sensitiveWritePending) {
    await copyToClipboard("");
    return;
  }

  // Nothing sensitive was ever copied, or it was already cleared: leave the
  // user's clipboard exactly as they left it.
  if (liveDigest === null) return;

  // Only trust a comparison we could actually make. An empty read means the
  // clipboard is empty or unreadable, and either way wiping is harmless to
  // content that is not ours.
  const current = await readClipboardString();
  if (current !== null && current.length > 0 && sha256Hex(current) !== liveDigest) {
    // The user replaced our secret with their own content. Do not destroy it.
    return;
  }

  await copyToClipboard("");
}
