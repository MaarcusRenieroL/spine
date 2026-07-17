import * as LocalAuthentication from "expo-local-authentication";

export async function isBiometricAvailable(): Promise<boolean> {
  try {
    const hasHardware = await LocalAuthentication.hasHardwareAsync();
    if (!hasHardware) return false;
    return await LocalAuthentication.isEnrolledAsync();
  } catch {
    return false;
  }
}

export async function authenticateBiometric(
  promptMessage: string,
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await LocalAuthentication.authenticateAsync({
      promptMessage,
      fallbackLabel: "Use Passcode",
      disableDeviceFallback: false,
    });
    if (res.success) {
      return { ok: true };
    }
    return { ok: false, error: res.error ?? "Biometric authentication was cancelled" };
  } catch {
    return { ok: false, error: "Biometric authentication failed" };
  }
}
