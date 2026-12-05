import * as SecureStore from "expo-secure-store";
import { create } from "zustand";

const ONBOARDING_STORAGE_KEY = "spine_onboarding_state_v1";

interface PersistedOnboardingState {
  completedModules: string[];
  selectedGoals: string[];
  preferredFocusMinutes: number;
}

interface OnboardingStoreState extends PersistedOnboardingState {
  hydrated: boolean;
  activeGuideModuleId: string | null;
  hydrateOnboarding: () => Promise<void>;
  markModuleCompleted: (moduleId: string) => Promise<void>;
  openModuleGuide: (moduleId: string) => void;
  closeModuleGuide: () => void;
  resetAllModuleGuides: () => Promise<void>;
  setSelectedGoals: (goals: string[]) => Promise<void>;
  setPreferredFocusMinutes: (minutes: number) => Promise<void>;
}

async function persistState(state: PersistedOnboardingState): Promise<void> {
  try {
    await SecureStore.setItemAsync(ONBOARDING_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Non-fatal persistence error
  }
}

export const useOnboardingStore = create<OnboardingStoreState>((set, get) => ({
  hydrated: false,
  completedModules: [],
  selectedGoals: [],
  preferredFocusMinutes: 25,
  activeGuideModuleId: null,

  hydrateOnboarding: async () => {
    try {
      const raw = await SecureStore.getItemAsync(ONBOARDING_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<PersistedOnboardingState>;
        set({
          completedModules: Array.isArray(parsed.completedModules)
            ? parsed.completedModules.filter((v): v is string => typeof v === "string")
            : [],
          selectedGoals: Array.isArray(parsed.selectedGoals)
            ? parsed.selectedGoals.filter((v): v is string => typeof v === "string")
            : [],
          preferredFocusMinutes:
            typeof parsed.preferredFocusMinutes === "number" && parsed.preferredFocusMinutes > 0
              ? parsed.preferredFocusMinutes
              : 25,
          hydrated: true,
        });
        return;
      }
    } catch {
      // Fallback to defaults
    }
    set({ hydrated: true });
  },

  markModuleCompleted: async (moduleId) => {
    const prev = get();
    const nextCompleted = prev.completedModules.includes(moduleId)
      ? prev.completedModules
      : [...prev.completedModules, moduleId];
    const nextActive = prev.activeGuideModuleId === moduleId ? null : prev.activeGuideModuleId;
    set({ completedModules: nextCompleted, activeGuideModuleId: nextActive });
    await persistState({
      completedModules: nextCompleted,
      selectedGoals: prev.selectedGoals,
      preferredFocusMinutes: prev.preferredFocusMinutes,
    });
  },

  openModuleGuide: (moduleId) => {
    set({ activeGuideModuleId: moduleId });
  },

  closeModuleGuide: () => {
    set({ activeGuideModuleId: null });
  },

  resetAllModuleGuides: async () => {
    const prev = get();
    set({ completedModules: [], activeGuideModuleId: null });
    await persistState({
      completedModules: [],
      selectedGoals: prev.selectedGoals,
      preferredFocusMinutes: prev.preferredFocusMinutes,
    });
  },

  setSelectedGoals: async (goals) => {
    const prev = get();
    set({ selectedGoals: goals });
    await persistState({
      completedModules: prev.completedModules,
      selectedGoals: goals,
      preferredFocusMinutes: prev.preferredFocusMinutes,
    });
  },

  setPreferredFocusMinutes: async (minutes) => {
    const prev = get();
    set({ preferredFocusMinutes: minutes });
    await persistState({
      completedModules: prev.completedModules,
      selectedGoals: prev.selectedGoals,
      preferredFocusMinutes: minutes,
    });
  },
}));
