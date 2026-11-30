export interface NativeAutofillEntry {
  id: string;
  type: "LOGIN" | "CARD" | "IDENTITY";
  title: string;
  username?: string | null;
  password?: string | null;
  totpSecret?: string | null;
  cardNumber?: string | null;
  cardExpiry?: string | null;
  cardCvv?: string | null;
  identityName?: string | null;
  identityEmail?: string | null;
  identityPhone?: string | null;
  domains: string[];
  appIds: string[];
}

export interface NativePendingShare {
  source: "share" | "selection";
  text?: string | null;
  url?: string | null;
  imageUri?: string | null;
}

interface SpineSystemHooksNative {
  isSupported(): boolean;
  isAutofillServiceEnabled(): boolean;
  openAutofillSettings(): Promise<boolean>;
  syncAutofillEntries(entries: NativeAutofillEntry[]): Promise<boolean>;
  clearAutofillEntries(): Promise<boolean>;
  consumePendingShare(): Promise<NativePendingShare | null>;
  canRequestPackageInstalls?: () => boolean;
  openUnknownSourcesSettings?: () => Promise<boolean>;
  installApk?: (contentUri: string) => Promise<boolean>;
}

function getNativeModule(): SpineSystemHooksNative | null {
  try {
    const expoModules = (globalThis as { expo?: { modules?: Record<string, unknown> } }).expo
      ?.modules;
    const mod = expoModules?.SpineSystemHooks;
    if (mod && typeof mod === "object") {
      return mod as SpineSystemHooksNative;
    }
    return null;
  } catch {
    return null;
  }
}

export function isSystemHooksSupported(): boolean {
  const mod = getNativeModule();
  if (!mod) return false;
  try {
    return Boolean(mod.isSupported());
  } catch {
    return false;
  }
}

export function isAutofillServiceEnabled(): boolean {
  const mod = getNativeModule();
  if (!mod) return false;
  try {
    return Boolean(mod.isAutofillServiceEnabled());
  } catch {
    return false;
  }
}

export async function openAutofillSettings(): Promise<boolean> {
  const mod = getNativeModule();
  if (!mod) return false;
  try {
    return await mod.openAutofillSettings();
  } catch {
    return false;
  }
}

export async function syncAutofillEntries(entries: NativeAutofillEntry[]): Promise<boolean> {
  const mod = getNativeModule();
  if (!mod) return false;
  try {
    return await mod.syncAutofillEntries(entries);
  } catch {
    return false;
  }
}

export async function clearAutofillEntries(): Promise<boolean> {
  const mod = getNativeModule();
  if (!mod) return false;
  try {
    return await mod.clearAutofillEntries();
  } catch {
    return false;
  }
}

export async function consumePendingShare(): Promise<NativePendingShare | null> {
  const mod = getNativeModule();
  if (!mod) return null;
  try {
    return await mod.consumePendingShare();
  } catch {
    return null;
  }
}

export function hasNativeApkInstaller(): boolean {
  const mod = getNativeModule();
  return typeof mod?.installApk === "function";
}

export function canRequestPackageInstalls(): boolean {
  const mod = getNativeModule();
  if (!mod?.canRequestPackageInstalls) return false;
  try {
    return Boolean(mod.canRequestPackageInstalls());
  } catch {
    return false;
  }
}

export async function openUnknownSourcesSettings(): Promise<boolean> {
  const mod = getNativeModule();
  if (!mod?.openUnknownSourcesSettings) return false;
  try {
    return await mod.openUnknownSourcesSettings();
  } catch {
    return false;
  }
}

export async function installApk(contentUri: string): Promise<boolean> {
  const mod = getNativeModule();
  if (!mod?.installApk) return false;
  try {
    return await mod.installApk(contentUri);
  } catch {
    return false;
  }
}
