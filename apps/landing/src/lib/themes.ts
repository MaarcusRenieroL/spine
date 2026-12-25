export interface SpineTheme {
  id: string;
  name: string;
  isDark: boolean;
  bg: string;
  surface: string;
  surface2: string;
  ink: string;
  muted: string;
  border: string;
  borderStrong: string;
  accent: string;
  accentInk: string;
}

export const SPINE_THEMES: SpineTheme[] = [
  {
    id: "monochrome-dark",
    name: "Dark",
    isDark: true,
    bg: "#0A0A0A",
    surface: "#141414",
    surface2: "#1C1C1C",
    ink: "#FAFAFA",
    muted: "#A1A1AA",
    border: "rgba(255, 255, 255, 0.1)",
    borderStrong: "rgba(255, 255, 255, 0.22)",
    accent: "#FAFAFA",
    accentInk: "#0A0A0A",
  },
  {
    id: "monochrome-light",
    name: "Light",
    isDark: false,
    bg: "#FFFFFF",
    surface: "#F6F6F6",
    surface2: "#ECECEC",
    ink: "#0A0A0A",
    muted: "#52525B",
    border: "rgba(10, 10, 10, 0.1)",
    borderStrong: "rgba(10, 10, 10, 0.22)",
    accent: "#0A0A0A",
    accentInk: "#FFFFFF",
  },
];

export const DEFAULT_THEME = SPINE_THEMES[0];
