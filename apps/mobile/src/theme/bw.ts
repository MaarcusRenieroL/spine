import { useMemo } from "react";
import {
  type ImageStyle,
  Platform,
  StyleSheet,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import { useThemeStore } from "../state/theme-store";
import { FONT_PRESETS, type FontId } from "./fonts";
import type { ThemePalette } from "./themes";

export const BW = {
  bg: "#F6F6F7",
  surface: "#FFFFFF",
  surfaceAlt: "#F0F0F2",
  border: "#E6E6EA",
  borderStrong: "#D4D4D8",
  fg: "#09090B",
  fgMuted: "#52525B",
  fgSubtle: "#8E8E93",
  invertedBg: "#09090B",
  invertedFg: "#FFFFFF",
  danger: "#DC2626",
  dangerSurface: "#FEF2F2",
} as const;

export function useThemePalette(): ThemePalette {
  return useThemeStore((s) => s.palette);
}

export function useFontFamily(): string | undefined {
  const fontId = useThemeStore((s) => s.fontId);
  const preset = FONT_PRESETS[fontId];
  return Platform.select({
    ios: preset.ios,
    android: preset.android,
    default: preset.android,
  });
}

export function useFontId(): FontId {
  return useThemeStore((s) => s.fontId);
}

export function useThemedStyles<T>(factory: (palette: ThemePalette) => T): T {
  const palette = useThemePalette();
  return useMemo(() => factory(palette), [factory, palette]);
}

export const MONO_FONT = Platform.select({
  ios: "Menlo",
  android: "monospace",
  default: "monospace",
});

export const TABULAR_NUMS: TextStyle = {
  fontVariant: ["tabular-nums"],
};
