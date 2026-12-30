import { describe, expect, it, vi } from "vitest";

vi.mock("expo-secure-store", () => ({
  getItemAsync: vi.fn().mockResolvedValue(null),
  setItemAsync: vi.fn().mockResolvedValue(undefined),
  deleteItemAsync: vi.fn().mockResolvedValue(undefined),
}));

import { THEME_LIST } from "../../theme/themes";
import { useThemeStore } from "../theme-store";

describe("useThemeStore", () => {
  it("switches cleanly across all 21 open-source themes", async () => {
    expect(THEME_LIST.length).toBe(21);
    expect(useThemeStore.getState().themeId).toBe("cyber-system");
    expect(useThemeStore.getState().palette.name).toBe("Solo System");
    expect(useThemeStore.getState().palette.isDark).toBe(true);

    await useThemeStore.getState().setTheme("gruvbox-dark");
    expect(useThemeStore.getState().themeId).toBe("gruvbox-dark");
    expect(useThemeStore.getState().palette.isDark).toBe(true);

    await useThemeStore.getState().setTheme("kanagawa");
    expect(useThemeStore.getState().palette.name).toBe("Kanagawa");

    await useThemeStore.getState().setTheme("everforest-dark");
    expect(useThemeStore.getState().palette.name).toBe("Everforest Dark");

    await useThemeStore.getState().setTheme("solarized-light");
    expect(useThemeStore.getState().palette.isDark).toBe(false);

    await useThemeStore.getState().setTheme("monochrome-light");
    expect(useThemeStore.getState().palette.isDark).toBe(false);
  });
});
