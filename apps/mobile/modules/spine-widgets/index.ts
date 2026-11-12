export interface WidgetSnapshot {
  openTasksCount: number;
  habitsDone: number;
  habitsTotal: number;
  nextHabitId: string | null;
  nextHabitTitle: string | null;
  hydrationMl: number;
  hydrationTargetMl: number;
  caloriesConsumed: number;
  caloriesTarget: number;
  financeStatusLabel: string;
  activeFocusLabel: string | null;
  weeklyGraceRemainingMins: number;
  updatedAtMs: number;
}

interface SpineWidgetsNative {
  isSupported(): boolean;
  updateSnapshot(snapshot: WidgetSnapshot): Promise<boolean>;
  clearSnapshot(): Promise<boolean>;
}

function getNativeModule(): SpineWidgetsNative | null {
  try {
    const expoModules = (globalThis as { expo?: { modules?: Record<string, unknown> } }).expo
      ?.modules;
    const mod = expoModules?.SpineWidgets;
    if (mod && typeof mod === "object") {
      return mod as SpineWidgetsNative;
    }
    return null;
  } catch {
    return null;
  }
}

export function isWidgetsSupported(): boolean {
  const mod = getNativeModule();
  if (!mod) return false;
  try {
    return Boolean(mod.isSupported());
  } catch {
    return false;
  }
}

export async function updateWidgetSnapshot(snapshot: WidgetSnapshot): Promise<boolean> {
  const mod = getNativeModule();
  if (!mod) return false;
  try {
    return await mod.updateSnapshot(snapshot);
  } catch {
    return false;
  }
}

export async function clearWidgetSnapshot(): Promise<boolean> {
  const mod = getNativeModule();
  if (!mod) return false;
  try {
    return await mod.clearSnapshot();
  } catch {
    return false;
  }
}
