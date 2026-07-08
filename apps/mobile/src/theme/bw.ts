import { Platform } from "react-native";

export const BW = {
  bg: "#F7F7F8",
  surface: "#FFFFFF",
  surfaceAlt: "#F0F0F2",
  border: "#E4E4E7",
  borderStrong: "#D4D4D8",
  fg: "#09090B",
  fgMuted: "#52525B",
  fgSubtle: "#8E8E93",
  invertedBg: "#09090B",
  invertedFg: "#FFFFFF",
  danger: "#DC2626",
  dangerSurface: "#FEF2F2",
} as const;

export const MONO_FONT = Platform.select({
  ios: "Menlo",
  android: "monospace",
  default: "monospace",
});
