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

export interface NativeVoiceOption {
  id: string;
  name: string;
  language: string;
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
  isVoiceRecognitionAvailable?: () => boolean;
  startVoiceListening?: () => Promise<boolean>;
  stopVoiceListening?: () => Promise<boolean>;
  getAvailableVoices?: () => Promise<NativeVoiceOption[]>;
  speakText?: (text: string, voiceId?: string | null) => Promise<boolean>;
  stopSpeaking?: () => Promise<boolean>;
  addListener?: (
    eventName: string,
    listener: (payload: Record<string, unknown>) => void,
  ) => {
    remove: () => void;
  };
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

export function isVoiceRecognitionAvailable(): boolean {
  const mod = getNativeModule();
  if (!mod?.isVoiceRecognitionAvailable) return false;
  try {
    return Boolean(mod.isVoiceRecognitionAvailable());
  } catch {
    return false;
  }
}

export async function startVoiceListening(): Promise<boolean> {
  const mod = getNativeModule();
  if (!mod?.startVoiceListening) return false;
  try {
    return await mod.startVoiceListening();
  } catch {
    return false;
  }
}

export async function stopVoiceListening(): Promise<boolean> {
  const mod = getNativeModule();
  if (!mod?.stopVoiceListening) return false;
  try {
    return await mod.stopVoiceListening();
  } catch {
    return false;
  }
}

export async function getAvailableVoices(): Promise<NativeVoiceOption[]> {
  const mod = getNativeModule();
  if (!mod?.getAvailableVoices) return [];
  try {
    return await mod.getAvailableVoices();
  } catch {
    return [];
  }
}

export async function speakText(text: string, voiceId?: string | null): Promise<boolean> {
  const mod = getNativeModule();
  if (!mod?.speakText) return false;
  try {
    return await mod.speakText(text, voiceId ?? null);
  } catch {
    return false;
  }
}

export async function stopSpeaking(): Promise<boolean> {
  const mod = getNativeModule();
  if (!mod?.stopSpeaking) return false;
  try {
    return await mod.stopSpeaking();
  } catch {
    return false;
  }
}

export interface VoiceEventHandlers {
  onPartial?: (text: string) => void;
  onResult?: (text: string) => void;
  onRms?: (rms: number) => void;
  onError?: (message: string, code?: number) => void;
  onEnd?: () => void;
  onTtsStart?: () => void;
  onTtsDone?: () => void;
}

export function subscribeVoiceEvents(handlers: VoiceEventHandlers): () => void {
  const mod = getNativeModule();
  if (!mod?.addListener) return () => {};
  const subs = [
    mod.addListener("onVoicePartial", (p) => {
      if (typeof p?.text === "string") handlers.onPartial?.(p.text);
    }),
    mod.addListener("onVoiceResult", (p) => {
      if (typeof p?.text === "string") handlers.onResult?.(p.text);
    }),
    mod.addListener("onVoiceRms", (p) => {
      if (typeof p?.rms === "number") handlers.onRms?.(p.rms);
    }),
    mod.addListener("onVoiceError", (p) => {
      handlers.onError?.(
        typeof p?.message === "string" ? p.message : "Voice error",
        typeof p?.code === "number" ? p.code : undefined,
      );
    }),
    mod.addListener("onVoiceEnd", () => handlers.onEnd?.()),
    mod.addListener("onTtsStart", () => handlers.onTtsStart?.()),
    mod.addListener("onTtsDone", () => handlers.onTtsDone?.()),
  ];
  return () => {
    for (const s of subs) {
      s.remove();
    }
  };
}
