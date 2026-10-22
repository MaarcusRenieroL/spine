import * as ScreenCapture from "expo-screen-capture";

const VAULT_CAPTURE_KEY = "spine-vault";

/**
 * Applies the user's screen-capture preference.
 *
 * Android blocks screenshots and screen recording. iOS blocks screen recording;
 * iOS does not expose an API that can prevent a user-initiated screenshot.
 */
export async function setVaultScreenCaptureProtection(enabled: boolean): Promise<void> {
  try {
    if (!(await ScreenCapture.isAvailableAsync())) return;
    if (enabled) {
      await ScreenCapture.preventScreenCaptureAsync(VAULT_CAPTURE_KEY);
    } else {
      await ScreenCapture.allowScreenCaptureAsync(VAULT_CAPTURE_KEY);
    }
  } catch {
    // Screen capture protection is defense in depth. The Vault still locks,
    // clears decrypted state, and wipes sensitive clipboard content.
  }
}
