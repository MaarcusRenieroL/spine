import * as SecureStore from "expo-secure-store";
import { create } from "zustand";
import { type FontId, isFontId } from "../theme/fonts";
import { THEME_PRESETS, type ThemeId, type ThemePalette, isThemeId } from "../theme/themes";

const THEME_STORAGE_KEY = "spine_theme_preset_v1";
const FONT_STORAGE_KEY = "spine_font_preset_v1";

interface ThemeState {
  themeId: ThemeId;
  palette: ThemePalette;
  fontId: FontId;
  hydrated: boolean;
  hydrateTheme: () => Promise<void>;
  setTheme: (id: ThemeId) => Promise<void>;
  setFont: (id: FontId) => Promise<void>;
}

export const useThemeStore = create<ThemeState>((set) => ({
  themeId: "monochrome-light",
  palette: THEME_PRESETS["monochrome-light"],
  fontId: "system",
  hydrated: false,

  hydrateTheme: async () => {
    try {
      const [savedTheme, savedFont] = await Promise.all([
        SecureStore.getItemAsync(THEME_STORAGE_KEY),
        SecureStore.getItemAsync(FONT_STORAGE_KEY),
      ]);
      set({
        ...(isThemeId(savedTheme)
          ? { themeId: savedTheme, palette: THEME_PRESETS[savedTheme] }
          : {}),
        ...(isFontId(savedFont) ? { fontId: savedFont } : {}),
        hydrated: true,
      });
      return;
    } catch {
      // Fallback to defaults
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

  setFont: async (id) => {
    set({ fontId: id });
    try {
      await SecureStore.setItemAsync(FONT_STORAGE_KEY, id);
    } catch {
      // Non-fatal persistence error
    }
  },
}));
