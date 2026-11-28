import * as SecureStore from "expo-secure-store";
import { create } from "zustand";
import { MODULE_CATALOG } from "../lib/modules";

const DOCK_STORAGE_KEY = "spine_dock_starred_modules_v1";
const DEFAULT_STARRED = ["tasks", "habits", "finance"];
export const MAX_STARRED_MODULES = 3;

export interface DockState {
  starredModules: string[];
  hydrated: boolean;
  switcherOpen: boolean;
  dockHint: string | null;

  hydrateDock: () => Promise<void>;
  toggleStarModule: (moduleId: string) => Promise<void>;
  reorderStarredModule: (moduleId: string, direction: "left" | "right") => Promise<void>;
  setSwitcherOpen: (open: boolean) => void;
  clearDockHint: () => void;
}

function sanitizeStarred(ids: unknown): string[] {
  if (!Array.isArray(ids)) return DEFAULT_STARRED;
  const valid = ids.filter(
    (id): id is string =>
      typeof id === "string" && id !== "today" && Boolean(MODULE_CATALOG[id]?.implemented),
  );
  const unique = [...new Set(valid)].slice(0, MAX_STARRED_MODULES);
  return unique;
}

export const useDockStore = create<DockState>((set, get) => ({
  starredModules: DEFAULT_STARRED,
  hydrated: false,
  switcherOpen: false,
  dockHint: null,

  hydrateDock: async () => {
    try {
      const raw = await SecureStore.getItemAsync(DOCK_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as unknown;
        set({ starredModules: sanitizeStarred(parsed), hydrated: true });
        return;
      }
    } catch {
      // Fallback to default
    }
    set({ starredModules: DEFAULT_STARRED, hydrated: true });
  },

  toggleStarModule: async (moduleId) => {
    if (moduleId === "today" || !MODULE_CATALOG[moduleId]?.implemented) return;
    const current = get().starredModules;
    const exists = current.includes(moduleId);

    if (!exists && current.length >= MAX_STARRED_MODULES) {
      set({ dockHint: `Max ${MAX_STARRED_MODULES} modules can be starred on the bottom bar` });
      return;
    }

    const next = exists ? current.filter((id) => id !== moduleId) : [...current, moduleId];

    set({ starredModules: next, dockHint: null });
    try {
      await SecureStore.setItemAsync(DOCK_STORAGE_KEY, JSON.stringify(next));
    } catch {
      set({
        starredModules: current,
        dockHint: "Could not save pinned modules to device storage.",
      });
    }
  },

  setSwitcherOpen: (switcherOpen) =>
    set({ switcherOpen, dockHint: switcherOpen ? null : get().dockHint }),

  reorderStarredModule: async (moduleId, direction) => {
    const current = get().starredModules;
    const index = current.indexOf(moduleId);
    if (index === -1) return;
    const targetIndex = direction === "left" ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= current.length) return;

    const next = [...current];
    const [moved] = next.splice(index, 1);
    if (!moved) return;
    next.splice(targetIndex, 0, moved);

    set({ starredModules: next, dockHint: null });
    try {
      await SecureStore.setItemAsync(DOCK_STORAGE_KEY, JSON.stringify(next));
    } catch {
      set({
        starredModules: current,
        dockHint: "Could not save pinned module order.",
      });
    }
  },

  clearDockHint: () => set({ dockHint: null }),
}));
