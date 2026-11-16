import * as LocalAuthentication from "expo-local-authentication";

export interface BiometricAuthResult {
  ok: boolean;
  error?: string;
  cancelled?: boolean;
}

const CANCEL_CODES = new Set(["app_cancel", "user_cancel", "system_cancel"]);

let inFlightAuth: Promise<BiometricAuthResult> | null = null;

function formatBiometricError(code: string | undefined): {
  message: string;
  cancelled: boolean;
} {
  if (!code) {
    return { message: "Biometric authentication was cancelled", cancelled: true };
  }
  if (CANCEL_CODES.has(code)) {
    return { message: "Biometric prompt was cancelled. Tap Unlock to try again.", cancelled: true };
  }
  switch (code) {
    case "lockout":
      return {
        message: "Too many failed attempts. Unlock with your device passcode.",
        cancelled: false,
      };
    case "not_enrolled":
      return {
        message: "No biometrics enrolled on this device.",
        cancelled: false,
      };
    case "not_available":
      return {
        message: "Biometric hardware is currently unavailable.",
        cancelled: false,
      };
    default:
      return {
        message: "Biometric authentication failed. Tap Unlock to try again.",
        cancelled: false,
      };
  }
}

export async function isBiometricAvailable(): Promise<boolean> {
  try {
    const hasHardware = await LocalAuthentication.hasHardwareAsync();
    if (!hasHardware) return false;
    return await LocalAuthentication.isEnrolledAsync();
  } catch {
    return false;
  }
}

export async function authenticateBiometric(promptMessage: string): Promise<BiometricAuthResult> {
  if (inFlightAuth) {
    return inFlightAuth;
  }

  inFlightAuth = (async (): Promise<BiometricAuthResult> => {
    try {
      const res = await LocalAuthentication.authenticateAsync({
        promptMessage,
        fallbackLabel: "Use Passcode",
        disableDeviceFallback: false,
      });
      if (res.success) {
        return { ok: true };
      }
      const mapped = formatBiometricError(res.error);
      return { ok: false, error: mapped.message, cancelled: mapped.cancelled };
    } catch {
      return { ok: false, error: "Biometric authentication failed", cancelled: false };
    } finally {
      inFlightAuth = null;
    }
  })();

  return inFlightAuth;
}
