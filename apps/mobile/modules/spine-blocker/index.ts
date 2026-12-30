export interface NativeAppLimit {
  packageOrDomain: string;
  dailyCapMins: number;
}

export interface NativeScheduledHardBlock {
  id: string;
  title: string;
  triggerAtMs: number;
  deepLink: string;
}

export interface NativeUnlockPass {
  packageName: string;
  appLabel: string;
  expiresAtMs: number;
}

export interface InstalledAppInfo {
  packageName: string;
  label: string;
}

export interface NativeBlockerPolicy {
  hardBlockActive: boolean;
  hardBlockTitle: string | null;
  hardBlockDeepLink?: string | null;
  scheduledHardBlocks?: NativeScheduledHardBlock[];
  fullPhoneLockdown?: boolean;
  lockdownUntilMs?: number | null;
  lockdownScheduleStartHHMM?: string | null;
  lockdownScheduleEndHHMM?: string | null;
  activeUnlockPasses?: NativeUnlockPass[];
  availableXp?: number;
  todayXp?: number;
  level?: number;
  rankTitle?: string;
  strictFocusActive: boolean;
  allowlistEnabled: boolean;
  allowedPackages: string[];
  graceExhausted: boolean;
  earnToUnlockBlocked: boolean;
  appLimits: NativeAppLimit[];
  reelsBlockerEnabled: boolean;
  nsfwBlockerEnabled: boolean;
  nsfwKeywords: string[];
  blockedDomains: string[];
  antiTamperLockUntilMs: number | null;
  updatedAtMs: number;
}

export interface BlockerPermissionsStatus {
  supported: boolean;
  accessibilityEnabled: boolean;
  overlayEnabled: boolean;
  usageStatsEnabled: boolean;
  deviceAdminEnabled: boolean;
  dnsVpnActive: boolean;
}

interface SpineBlockerNative {
  isSupported(): boolean;
  getPermissionsStatus(): BlockerPermissionsStatus;
  openAccessibilitySettings(): Promise<boolean>;
  openOverlaySettings(): Promise<boolean>;
  openUsageAccessSettings(): Promise<boolean>;
  openAppDetailsSettings(): Promise<boolean>;
  requestDeviceAdmin(): Promise<boolean>;
  startDnsVpn(): Promise<boolean>;
  stopDnsVpn(): Promise<boolean>;
  syncPolicy(policy: NativeBlockerPolicy): Promise<boolean>;
  getNativeReelsBlockedCount(): number;
  getAppUsageTodayMins(packageName: string): number;
  getInstalledApps(): InstalledAppInfo[];
}

const DEFAULT_PERMISSIONS: BlockerPermissionsStatus = {
  supported: false,
  accessibilityEnabled: false,
  overlayEnabled: false,
  usageStatsEnabled: false,
  deviceAdminEnabled: false,
  dnsVpnActive: false,
};

function getNativeModule(): SpineBlockerNative | null {
  try {
    const expoModules = (globalThis as { expo?: { modules?: Record<string, unknown> } }).expo
      ?.modules;
    const mod = expoModules?.SpineBlocker;
    if (mod && typeof mod === "object") {
      return mod as SpineBlockerNative;
    }
    return null;
  } catch {
    return null;
  }
}

export function isBlockerSupported(): boolean {
  const mod = getNativeModule();
  if (!mod) return false;
  try {
    return Boolean(mod.isSupported());
  } catch {
    return false;
  }
}

export function getBlockerPermissionsStatus(): BlockerPermissionsStatus {
  const mod = getNativeModule();
  if (!mod) return DEFAULT_PERMISSIONS;
  try {
    return mod.getPermissionsStatus();
  } catch {
    return DEFAULT_PERMISSIONS;
  }
}

export async function openAccessibilitySettings(): Promise<boolean> {
  const mod = getNativeModule();
  if (!mod) return false;
  try {
    return await mod.openAccessibilitySettings();
  } catch {
    return false;
  }
}

export async function openOverlaySettings(): Promise<boolean> {
  const mod = getNativeModule();
  if (!mod) return false;
  try {
    return await mod.openOverlaySettings();
  } catch {
    return false;
  }
}

export async function openUsageAccessSettings(): Promise<boolean> {
  const mod = getNativeModule();
  if (!mod) return false;
  try {
    return await mod.openUsageAccessSettings();
  } catch {
    return false;
  }
}

export async function openAppDetailsSettings(): Promise<boolean> {
  const mod = getNativeModule();
  if (!mod) return false;
  try {
    return await mod.openAppDetailsSettings();
  } catch {
    return false;
  }
}

export async function requestDeviceAdmin(): Promise<boolean> {
  const mod = getNativeModule();
  if (!mod) return false;
  try {
    return await mod.requestDeviceAdmin();
  } catch {
    return false;
  }
}

export async function startDnsVpn(): Promise<boolean> {
  const mod = getNativeModule();
  if (!mod) return false;
  try {
    return await mod.startDnsVpn();
  } catch {
    return false;
  }
}

export async function stopDnsVpn(): Promise<boolean> {
  const mod = getNativeModule();
  if (!mod) return false;
  try {
    return await mod.stopDnsVpn();
  } catch {
    return false;
  }
}

export async function syncBlockerPolicy(policy: NativeBlockerPolicy): Promise<boolean> {
  const mod = getNativeModule();
  if (!mod) return false;
  try {
    return await mod.syncPolicy(policy);
  } catch {
    return false;
  }
}

export function getNativeReelsBlockedCount(): number {
  const mod = getNativeModule();
  if (!mod) return 0;
  try {
    return mod.getNativeReelsBlockedCount();
  } catch {
    return 0;
  }
}

export function getAppUsageTodayMins(packageName: string): number {
  const mod = getNativeModule();
  if (!mod) return 0;
  try {
    return mod.getAppUsageTodayMins(packageName);
  } catch {
    return 0;
  }
}

export function getInstalledApps(): InstalledAppInfo[] {
  const mod = getNativeModule();
  if (!mod) return [];
  try {
    const res = mod.getInstalledApps();
    return Array.isArray(res) ? res : [];
  } catch {
    return [];
  }
}
