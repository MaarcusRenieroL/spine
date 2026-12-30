import { getBlockerPermissionsStatus } from "../../modules/spine-blocker";
import { syncBlockerToNative } from "./blocker-sync";
import { recordDiagnosticError } from "./diagnostics";

/**
 * Contract for OS-level enforcement (Android Accessibility + Overlay, iOS Screen
 * Time). Keeps the gate UI decoupled from `Platform.OS` and native module checks.
 */
export type EnforcementMode = "in_app" | "os";

export interface EnforcementStatus {
  mode: EnforcementMode;
  /** True only when a native module can actually block outside the app. */
  osAvailable: boolean;
  /** Short user-facing explanation. */
  notice: string;
}

export interface EnforcementBridge {
  status(): Promise<EnforcementStatus>;
  /** Ask the OS layer to protect an alert. Returns true when OS enforcement is active. */
  apply(alertId: string): Promise<boolean>;
  /** Release OS protection for an alert. Safe to call when unavailable. */
  clear(alertId: string): Promise<void>;
}

const nativeOrInAppBridge: EnforcementBridge = {
  async status() {
    const perms = getBlockerPermissionsStatus();
    if (perms.supported && perms.accessibilityEnabled) {
      return {
        mode: "os",
        osAvailable: true,
        notice:
          "System-wide OS Enforcement is active across your phone (Safety Whitelist preserved).",
      };
    }
    return {
      mode: "in_app",
      osAvailable: false,
      notice:
        "This block covers Spine in-app. Enable OS Enforcement in Focus → Blocker for system-wide shields.",
    };
  },
  async apply() {
    const perms = getBlockerPermissionsStatus();
    await syncBlockerToNative().catch((err) => recordDiagnosticError("enforcement.apply", err));
    return perms.supported && perms.accessibilityEnabled;
  },
  async clear() {
    await syncBlockerToNative().catch((err) => recordDiagnosticError("enforcement.clear", err));
  },
};

export function getEnforcementBridge(): EnforcementBridge {
  return nativeOrInAppBridge;
}
