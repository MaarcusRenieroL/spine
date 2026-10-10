import * as SecureStore from "expo-secure-store";
import { create } from "zustand";
import { THEME_PRESETS, type ThemeId, type ThemePalette, isThemeId } from "../theme/themes";

const THEME_STORAGE_KEY = "spine_theme_preset_v1";

interface ThemeState {
  themeId: ThemeId;
  palette: ThemePalette;
  hydrated: boolean;
  hydrateTheme: () => Promise<void>;
  setTheme: (id: ThemeId) => Promise<void>;
}

export const useThemeStore = create<ThemeState>((set) => ({
  themeId: "monochrome-light",
  palette: THEME_PRESETS["monochrome-light"],
  hydrated: false,

  hydrateTheme: async () => {
    try {
      const saved = await SecureStore.getItemAsync(THEME_STORAGE_KEY);
      if (isThemeId(saved)) {
        set({
          themeId: saved,
          palette: THEME_PRESETS[saved],
          hydrated: true,
        });
        return;
      }
    } catch {
      // Fallback to default monochrome-light
    }
    set({ hydrated: true });
  },

  setTheme: async (id) => {
    set({ themeId: id, palette: THEME_PRESETS[id] });
    try {
      await SecureStore.setItemAsync(THEME_STORAGE_KEY, id);
    } catch {
      // Non-fatal persistence error
    }
  },
}));
