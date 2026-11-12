export interface NativeLiveSurfacePayload {
  kind: "HARD_BLOCK" | "FOCUS" | "GYM_REST";
  id: string;
  title: string;
  subtitle: string;
  isPaused: boolean;
  endsAtMs: number | null;
  progress: number;
  accentHex: string;
  deepLink: string;
}

interface SpineLiveSurfaceNative {
  isSupported(): boolean;
  startOrUpdate(payload: NativeLiveSurfacePayload): Promise<boolean>;
  end(): Promise<void>;
}

function getNativeModule(): SpineLiveSurfaceNative | null {
  try {
    const expoModules = (globalThis as { expo?: { modules?: Record<string, unknown> } }).expo
      ?.modules;
    const mod = expoModules?.SpineLiveSurface;
    if (mod && typeof mod === "object") {
      return mod as SpineLiveSurfaceNative;
    }
    return null;
  } catch {
    return null;
  }
}

export function isLiveSurfaceSupported(): boolean {
  const mod = getNativeModule();
  if (!mod) return false;
  try {
    return Boolean(mod.isSupported());
  } catch {
    return false;
  }
}

export async function startOrUpdateNativeLiveSurface(
  payload: NativeLiveSurfacePayload,
): Promise<boolean> {
  const mod = getNativeModule();
  if (!mod) return false;
  try {
    return await mod.startOrUpdate(payload);
  } catch {
    return false;
  }
}

export async function endNativeLiveSurface(): Promise<void> {
  const mod = getNativeModule();
  if (!mod) return;
  try {
    await mod.end();
  } catch {
    // Ignore when no active activity exists
  }
}
