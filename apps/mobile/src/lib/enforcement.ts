/**
 * Contract for OS-level enforcement (Android overlay/Accessibility, iOS Screen
 * Time). No native module exists yet, so the shipped implementation is the
 * in-app gate. Keeping the seam here means the gate UI and future modules can
 * code against one interface instead of branching on `Platform.OS`.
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
  /** Ask the OS layer to protect an alert. Returns false when unavailable. */
  apply(alertId: string): Promise<boolean>;
  /** Release OS protection for an alert. Safe to call when unavailable. */
  clear(alertId: string): Promise<void>;
}

const inAppOnly: EnforcementBridge = {
  async status() {
    return {
      mode: "in_app",
      osAvailable: false,
      notice:
        "This block covers Spine in-app. Enable OS Enforcement in Focus → Blocker for system-wide shields.",
    };
  },
  async apply() {
    return false;
  },
  async clear() {
    // Nothing to release.
  },
};

export function getEnforcementBridge(): EnforcementBridge {
  return inAppOnly;
}
